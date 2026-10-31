-- ─────────────────────────────────────────────────────────────────────────────
-- 044: Outreach MVP — база проспектов и ключ идемпотентности в очереди действий.
--
-- Зачем миграция. Агент `outreach-hunter` готовит первые сообщения холодным
-- проспектам (клиники Тбилиси), но отправляет их не робот: черновик уходит в
-- Telegram администратора, человек копирует текст и отправляет вручную. Для
-- этого нужны две вещи:
--   1. `outreach_prospects` — база компаний, из которой агент берёт данные.
--      В `landing_leads` их класть нельзя: там входящие заявки (phone NOT NULL,
--      статусы new/contacted/booked/won/lost), а холодный проспект — это не
--      заявка, у него своя жизнь и свой признак «не писать больше».
--   2. `action_queue.dedupe_key` — иначе `draftAction` схлопывает все черновики
--      одной роли в один: он ищет pending по (agent_id, account_id, action_type),
--      а у аутрича account_id всегда null. Пятьдесят проспектов превратились бы
--      в один черновик.
--
-- Почему ключ партиальный (только pending). Уникальность нужна среди ждущих
-- решений: повторный запуск агента не должен ставить второй черновик на того же
-- проспекта. Но отклонённый черновик не должен навсегда блокировать повторную
-- попытку после правки промпта, поэтому `status = 'pending'` в предикате.
-- Проверка «уже одобрен» живёт в коде (`draftAction`), потому что после
-- одобрения строка выходит из индекса.
--
-- Новых action_type нет намеренно: аутрич-черновик — это обычный
-- `send_telegram` без chatId, то есть доставка текста в наш собственный чат
-- (TELEGRAM_CHAT_ID). Новый тип потребовал бы правок исполнителя, i18n и UI,
-- ничего не дав MVP.
--
-- Скрипт идемпотентный: повторный запуск не дублирует ни таблицу, ни агента,
-- ни задачу.
-- ─────────────────────────────────────────────────────────────────────────────

begin;

-- ── 1. Проспекты ────────────────────────────────────────────────────────────
--
-- Контакты разделены по колонкам, а не лежат одной строкой `contact_info`:
-- заголовок «Ready to send to …» собирает серверный код и ставит телефон
-- первым, Instagram вторым. Одна строка заставила бы парсить её обратно.
--
-- `dedupe_key` — нормализованный ключ (домен → телефон → имя|город). По нему
-- повторный импорт того же CSV или выгрузки Overpass не плодит дубли.

create table if not exists public.outreach_prospects (
  id uuid primary key default gen_random_uuid(),
  -- Кампания строкой, а не отдельной таблицей: в MVP кампания — это метка
  -- («overpass-tbilisi», «csv-1»). Отдельная сущность понадобится, когда
  -- появятся бюджеты и расписания на кампанию.
  campaign text not null default 'mvp',
  company_name text not null,
  city text not null default 'Tbilisi',
  category text not null default 'dental',
  website text not null default '',
  email text not null default '',
  phone text not null default '',
  instagram text not null default '',
  -- Язык первого сообщения. По умолчанию русский: большинство клиник
  -- Тбилиси говорят по-русски; каждая строка может переопределить.
  locale text not null default 'ru'
    check (locale in ('ka', 'ru', 'en')),
  -- Факты с сайта проспекта. Заполняются отдельным шагом (enrich), поэтому
  -- nullable по смыслу, но с NOT NULL default '' — проще маппинг.
  site_title text not null default '',
  site_description text not null default '',
  notes text not null default '',
  status text not null default 'new'
    check (status in ('new', 'drafted', 'skipped', 'replied', 'suppressed')),
  dedupe_key text not null,
  created_at timestamptz not null default now(),
  enriched_at timestamptz
);

create unique index if not exists outreach_prospects_dedupe_uidx
  on public.outreach_prospects (dedupe_key);
create index if not exists outreach_prospects_status_idx
  on public.outreach_prospects (status, created_at);
create index if not exists outreach_prospects_campaign_idx
  on public.outreach_prospects (campaign, status);

alter table public.outreach_prospects enable row level security;

-- Политика та же, что у остальных таблиц админки: браузер в Supabase не ходит,
-- читает и пишет только сервер с service_role через CLI и админ-роуты.
revoke all on public.outreach_prospects from anon, authenticated;
grant all on public.outreach_prospects to service_role;

-- ── 2. Очередь действий: ключ идемпотентности и ссылка на проспекта ─────────
--
-- `prospect_id` — nullable: у внутренних сообщений (онбординг, продление)
-- проспекта нет. `on delete cascade`: удаление проспекта по запросу человека
-- удаляет и черновики с его текстом (right-to-be-forgotten).

alter table public.action_queue
  add column if not exists dedupe_key text,
  add column if not exists prospect_id uuid
    references public.outreach_prospects (id) on delete cascade;

-- Партиальный уникальный индекс: один pending-черновик на ключ. После
-- одобрения или отклонения строка выходит из индекса, поэтому повторный запуск
-- после reject может создать новый черновик. Защиту от повторной отправки
-- уже одобренного держит `draftAction` (см. lib/agents/tools/action-tools.ts).
create unique index if not exists action_queue_pending_dedupe_uidx
  on public.action_queue (dedupe_key)
  where dedupe_key is not null and status = 'pending';

create index if not exists action_queue_prospect_idx
  on public.action_queue (prospect_id, created_at desc);

-- ── 3. Агент и задача ──────────────────────────────────────────────────────
--
-- Строка агента нужна как минимум потому, что action_queue.agent_id — FK.
-- Пакет черновиков запускает кнопка «Запустить» в карточке агента:
-- /api/admin/agents/run распознаёт slug и вызывает пайплайн (миграция 046
-- обновляет инструкцию для уже применённых баз).

insert into public.agents (slug, name, description, status, priority, frequency, agent_type, category) values
  (
    'outreach-hunter',
    'Outreach Agent (Hunter)',
    'Собирает базу клиник и готовит персональные первые сообщения для ручной отправки: черновики уходят в Telegram администратора.',
    'idle',
    'critical',
    'Daily',
    'worker',
    'internal'
  )
on conflict (slug) do update
  set category = excluded.category,
      priority = excluded.priority,
      frequency = excluded.frequency,
      agent_type = excluded.agent_type;

insert into public.tasks (name, agent_id, type, schedule, enabled, config, created_by)
select
  'Подготовить пакет первых сообщений для проспектов',
  agents.id,
  'manual',
  'manual',
  true,
  jsonb_build_object(
    'instruction',
    'Собери персональные первые сообщения для базы клиник. Запусти карточку агента «Outreach Agent (Hunter)»: пайплайн сам возьмёт до 5 проспектов, обогатит их фактами с сайта и положит черновики в «Очередь действий».',
    'limit', 5,
    'enrich', true,
    'step', 1
  ),
  'seed'
from public.agents
where agents.slug = 'outreach-hunter'
  and not exists (
    select 1
    from public.tasks existing
    where existing.agent_id = agents.id
      and existing.name = 'Подготовить пакет первых сообщений для проспектов'
  );

-- ── 4. Самозапись в журнал миграций ─────────────────────────────────────────
--
-- Без этой строки «Сторож миграций» видит файл 044 в репозитории, не находит
-- версию в `applied_migrations` и показывает ложное предупреждение. Имя — без
-- `.sql`, как в 042 и 045: `version` сравнивается нормализованно, а `name`
-- остаётся человекочитаемым именем файла.

insert into public.applied_migrations (version, name)
values ('044', '044_outreach_mvp')
on conflict (version) do nothing;

commit;

-- ── 5. Проверка после выполнения ────────────────────────────────────────────
--
-- Таблицы и колонки:
--   select table_name from information_schema.tables
--     where table_schema = 'public' and table_name = 'outreach_prospects';
--   select column_name from information_schema.columns
--     where table_schema = 'public' and table_name = 'action_queue'
--       and column_name in ('dedupe_key', 'prospect_id');
--
-- Индекс:
--   select indexname, indexdef from pg_indexes
--     where tablename = 'action_queue' and indexname = 'action_queue_pending_dedupe_uidx';
--
-- Агент и задача:
--   select slug, name, category, priority from public.agents where slug = 'outreach-hunter';
--   select a.slug, t.name, t.type from public.tasks t
--     join public.agents a on a.id = t.agent_id
--     where a.slug = 'outreach-hunter';
--
-- После этого можно импортировать проспектов и запустить агента из админки:
--   npm run outreach:import -- --file outreach/prospects.tsv
--   /admin → «Агенты» → Outreach Agent (Hunter) → «Запустить»
