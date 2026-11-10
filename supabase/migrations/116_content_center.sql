-- ─────────────────────────────────────────────────────────────────────────────
-- 116: Контент-центр — очередь, правило расписания и публичная дата.
--
-- Что здесь:
--   1. `content_items` — рабочий элемент: тема/бриф, слот, состояние текста,
--      проверка и связь с `blog_posts`. Это не публикация: сайт по-прежнему
--      читает `blog_posts`, очередь лишь готовит и планирует.
--   2. `content_schedule` — правило публикации (дни, время, timezone, lead).
--      Правило читают и админка, и будущий cron; поэтому оно в БД, а не в
--      localStorage.
--   3. `blog_posts.published_at` — запланированная дата публикации. Публичный
--      блог скрывает будущее по этой дате (как уже делает для MDX), поэтому
--      публикация не зависит от того, когда проснулся cron.
--
-- Почему `content_items`, а не поля в `blog_posts`: идея без текста не должна
-- быть строкой блога (у `blog_posts.content` NOT NULL), а планирование и
-- автопроверка — отдельный жизненный цикл. `content_items.article_slug` —
-- связь с опубликованной/черновой статьёй.
--
-- Почему нет UNIQUE(scheduled_for): в историческом корпусе `content/blog`
-- есть несколько статей на одну дату (9 ноября — 5 файлов). Жёсткий уникальный
-- индекс не дал бы импортировать реальные данные. Уникальность слота будет
-- обеспечивать планировщик на записи (M1/M3); на чтении допускаем несколько
-- карточек в одном слоте и показываем их списком.
--
-- Применять после 115. Скрипт идемпотентный.
-- ─────────────────────────────────────────────────────────────────────────────

begin;

-- ── 1. Правило расписания ───────────────────────────────────────────────────

create table if not exists public.content_schedule (
  id smallint primary key default 1 check (id = 1),

  -- IANA-зона. Для Тбилиси UTC+4 круглый год, но храним зону, а не смещение:
  -- иначе переезд на другую аудиторию потребовал бы миграции.
  timezone text not null default 'Asia/Tbilisi',

  -- ISO-дни: Пн=1 … Вс=7. По умолчанию вторник и четверг.
  weekdays smallint[] not null default '{2,4}'::smallint[],

  -- Локальное время слота. 10:00 в Тбилиси = 06:00 UTC.
  publish_time time not null default '10:00'::time,

  -- За сколько часов до слота начинать генерацию (пока не используется в M1,
  -- но контракт нужен cron'у M4 и настройкам M2).
  lead_time_hours integer not null default 24 check (lead_time_hours >= 1),
  -- Ближайший слот не раньше, чем через N часов: защита от «добавил в 09:59».
  min_lead_hours integer not null default 6 check (min_lead_hours >= 0),
  -- За сколько часов до слота снимать неодобренный черновик.
  review_deadline_hours integer not null default 12 check (review_deadline_hours >= 0),
  -- Потолок на неделю; по умолчанию 2 (Вт/Чт).
  max_per_week integer not null default 2 check (max_per_week between 1 and 14),

  auto_publish boolean not null default true,
  require_review boolean not null default true,

  paused_until timestamptz,
  paused_reason text,
  consecutive_failures integer not null default 0 check (consecutive_failures >= 0),

  last_tick_at timestamptz,
  last_success_at timestamptz,
  last_error_code text,

  updated_by text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint content_schedule_weekdays_not_empty check (cardinality(weekdays) > 0),
  constraint content_schedule_weekdays_valid check (
    weekdays <@ array[1, 2, 3, 4, 5, 6, 7]::smallint[]
  )
);

comment on table public.content_schedule is
  'Правило публикации Контент-центра: дни, время, timezone, lead time. Singleton id=1.';
comment on column public.content_schedule.weekdays is
  'ISO-дни недели: 1=Пн … 7=Вс. По умолчанию {2,4} — вторник и четверг.';
comment on column public.content_schedule.publish_time is
  'Локальное время слота в timezone; 10:00 Asia/Tbilisi = 06:00 UTC.';
comment on column public.content_schedule.min_lead_hours is
  'Не назначать слот раньше, чем через N часов от текущего момента.';

-- Одна строка настроек. Не затираем ручные правки при повторном прогоне.
insert into public.content_schedule (id)
values (1)
on conflict (id) do nothing;

-- ── 2. Очередь и слоты ──────────────────────────────────────────────────────

create table if not exists public.content_items (
  id uuid primary key default gen_random_uuid(),

  -- idea: тема в инбоксе; queued: готова к автоматике; draft: текст есть, но
  -- не одобрен; scheduled: слот зарезервирован; published: дата наступила;
  -- failed: техническая ошибка/дедлайн; archived: снята/отменена.
  state text not null default 'idea'
    check (state in ('idea', 'queued', 'draft', 'scheduled', 'published', 'failed', 'archived')),

  title text not null check (char_length(title) between 1 and 300),
  slug text,
  lang text not null default 'ru' check (lang in ('ru', 'en')),

  niche text,
  audience text,
  keyword text,
  keywords text[] not null default '{}'::text[],
  angle text,
  -- Массив объектов {url, title?, note?} или {claim, source?}. Схему проверяет
  -- API на входе; в БД храним JSON, чтобы не менять таблицу под каждый тип.
  sources jsonb not null default '[]'::jsonb,
  topic_cluster text,

  -- auto: слот + генерация + публикация после gate/critic; review: черновик
  -- без слота до одобрения человеком.
  mode text not null default 'review' check (mode in ('auto', 'review')),
  priority integer not null default 0,

  scheduled_for timestamptz,
  generation_due_at timestamptz,

  content_state text not null default 'none'
    check (content_state in ('none', 'generating', 'ready')),
  review_state text not null default 'not_required'
    check (review_state in ('not_required', 'pending', 'passed', 'failed')),

  -- Ссылка на публикацию. SET NULL: удаление статьи не должно удалять историю
  -- очереди.
  article_slug text references public.blog_posts (slug) on delete set null,

  attempts integer not null default 0 check (attempts >= 0),
  last_error_code text,
  last_error_message text check (last_error_message is null or char_length(last_error_message) <= 500),

  -- Lease генерации: один воркер на элемент.
  locked_at timestamptz,
  locked_by text,

  -- Идемпотентность побочных эффектов (revalidate/уведомление) в M4.
  notified_at timestamptz,

  version integer not null default 1 check (version >= 1),
  meta jsonb not null default '{}'::jsonb,

  created_by text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint content_items_slug_format check (
    slug is null or slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'
  ),
  constraint content_items_scheduled_requires_slot check (
    state <> 'scheduled' or scheduled_for is not null
  ),
  constraint content_items_published_requires_article check (
    state <> 'published' or article_slug is not null
  )
);

comment on table public.content_items is
  'Очередь Контент-центра: тема, слот, состояние текста и проверки. Публичный текст — в blog_posts.';
comment on column public.content_items.state is
  'idea → queued → draft → scheduled → published; failed/archived — выходы.';
comment on column public.content_items.scheduled_for is
  'Целевой слот в UTC. Публичная дата — blog_posts.published_at, не эта колонка.';
comment on column public.content_items.mode is
  'auto — слот и публикация после проверки; review — черновик ждёт одобрения.';

create index if not exists idx_content_items_state_created
  on public.content_items (state, created_at asc);

create index if not exists idx_content_items_scheduled_for
  on public.content_items (scheduled_for)
  where scheduled_for is not null;

create index if not exists idx_content_items_article_slug
  on public.content_items (article_slug)
  where article_slug is not null;

create index if not exists idx_content_items_state_notified
  on public.content_items (state, notified_at)
  where notified_at is null;

-- Один slug — один рабочий элемент. NULL (идея без slug) не конфликтует.
create unique index if not exists idx_content_items_slug_unique
  on public.content_items (slug)
  where slug is not null;

-- ── 3. Публичная дата статьи ────────────────────────────────────────────────

alter table public.blog_posts
  add column if not exists published_at timestamptz;

-- Бэкфилл: старые статьи публиковались «когда созданы». COALESCE с now()
-- страхует от строк с NULL created_at (колонка не NOT NULL в 009).
update public.blog_posts
set published_at = coalesce(published_at, created_at, now())
where published_at is null;

-- Новые посты из старого редактора без явной даты должны вести себя как
-- раньше: публикуются сразу. Планировщик всегда передаёт дату явно.
alter table public.blog_posts
  alter column published_at set default now();

comment on column public.blog_posts.published_at is
  'Публичная дата: до неё статья скрыта, после — видна. Планировщик задаёт будущую дату; старый редактор — now().';

create index if not exists idx_blog_posts_status_published
  on public.blog_posts (status, published_at desc);

-- Существующие статьи Supabase не должны «исчезнуть» из нового календаря:
-- каждой строке blog_posts, у которой ещё нет рабочего элемента, создаём
-- зеркало в content_items. MDX-файлы импортируются отдельным скриптом.
insert into public.content_items (
  state, title, slug, lang, keywords, mode,
  scheduled_for, content_state, review_state, article_slug,
  meta, created_by, created_at
)
select
  case
    when bp.status = 'active' and bp.published_at <= now() then 'published'
    when bp.status = 'active' then 'scheduled'
    else 'draft'
  end,
  bp.title,
  bp.slug,
  coalesce(nullif(bp.lang, ''), 'ru'),
  coalesce(bp.keywords, '{}'::text[]),
  'review',
  bp.published_at,
  'ready',
  case
    when bp.review_status = 'pass' then 'passed'
    when bp.review_status = 'fail' then 'failed'
    else 'not_required'
  end,
  bp.slug,
  jsonb_build_object('source', 'blog_posts_backfill'),
  'migration-116',
  coalesce(bp.created_at, now())
from public.blog_posts bp
where not exists (
  select 1
  from public.content_items ci
  where ci.article_slug = bp.slug or ci.slug = bp.slug
);

-- ── 4. Обновление updated_at ────────────────────────────────────────────────

drop trigger if exists update_content_items_updated_at on public.content_items;
create trigger update_content_items_updated_at
  before update on public.content_items
  for each row
  execute function public.update_updated_at_column();

drop trigger if exists update_content_schedule_updated_at on public.content_schedule;
create trigger update_content_schedule_updated_at
  before update on public.content_schedule
  for each row
  execute function public.update_updated_at_column();

-- ── 5. Доступ ───────────────────────────────────────────────────────────────

alter table public.content_items enable row level security;
alter table public.content_schedule enable row level security;

revoke all on public.content_items from anon, authenticated;
revoke all on public.content_schedule from anon, authenticated;

grant all on public.content_items to service_role;
grant all on public.content_schedule to service_role;

commit;

-- Самозапись в журнал (соглашение 042): после commit, потому что строка
-- журнала — факт «файл применён» и не должна откатываться вместе с DDL.
insert into public.applied_migrations (version, name)
values ('116', '116_content_center')
on conflict (version) do nothing;

-- Проверка после выполнения:
--
--   select id, timezone, weekdays, publish_time, auto_publish, require_review
--   from public.content_schedule;
--   -- одна строка: Asia/Tbilisi, {2,4}, 10:00, true, true
--
--   select state, count(*) from public.content_items group by state order by state;
--
--   select slug, published_at from public.blog_posts order by published_at desc limit 5;
--   -- у старых строк published_at = created_at, не NULL
