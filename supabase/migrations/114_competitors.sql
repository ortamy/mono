-- ─────────────────────────────────────────────────────────────────────────────
-- 114: Конкуренты — досье и прогоны продуктовой разведки.
--
-- Что здесь и зачем:
--   1. `competitors` — досье: URL, домен, имя, сегмент, теги, заметка и
--      жизненный цикл (active → paused → archived). Это редакторская сущность:
--      имя и заметки живут дольше любого прогона.
--   2. `competitor_reports` — append-only прогоны: статус, AEO-балл, JSON-отчёт
--      «что забрать в продукт», снимок фактов, сырой ответ LLM и FinOps.
--      Повторный анализ создаёт новую строку, а не перезаписывает старую:
--      история конкурента — это его изменения во времени.
--   3. Один активный прогон на конкурента держит уникальный частичный индекс
--      `competitor_reports_one_active_idx`. Второй POST получает 23505 и
--      дочитывает активную строку (409 + reportId) вместо второго скана.
--   4. `attempts` + `started_at` — та же механика захвата зависших прогонов,
--      что в 099 и 101: GET-поллинг может взять брошенную строку.
--
-- Почему две таблицы, а не JSONB в `competitors`:
--   • досье не должно перезаписываться прогоном, а прогон — терять историю;
--   • удаление конкурента каскадом убирает его отчёты, но архив не удаляет
--     ничего;
--   • список карточек читается двумя запросами (досье + последние прогоны),
--     без view и без денормализации.
--
-- Применять после 113. Файл идемпотентен: повторный запуск не удаляет данные.
-- ─────────────────────────────────────────────────────────────────────────────

begin;

-- ── 1. Досье конкурента ──────────────────────────────────────────────────────

create table if not exists public.competitors (
  id uuid primary key default gen_random_uuid(),

  -- `url` — канонический адрес сайта (https://host/), `origin` — ключ
  -- идемпотентности: хост без схемы и www. Один origin = один конкурент.
  url text not null
    constraint competitors_url_check
    check (url ~ '^https?://' and char_length(url) <= 500),
  origin text not null
    constraint competitors_origin_check
    check (origin = lower(origin) and origin <> '' and char_length(origin) <= 255),

  -- Имя подставляется из <title> при первом прогоне и правится вручную.
  name text not null default ''
    constraint competitors_name_check
    check (char_length(name) <= 120),
  segment text not null default ''
    constraint competitors_segment_check
    check (char_length(segment) <= 80),
  tags text[] not null default '{}'
    constraint competitors_tags_check
    check (array_length(tags, 1) is null or array_length(tags, 1) <= 8),
  notes text not null default ''
    constraint competitors_notes_check
    check (char_length(notes) <= 500),

  -- Жизненный цикл досье, а не статус анализа: прогон живёт в
  -- `competitor_reports.status`.
  status text not null default 'active'
    constraint competitors_status_check
    check (status in ('active', 'paused', 'archived')),

  created_by text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.competitors is
  'Досье конкурентов для продуктовой разведки админки: URL, сегмент, теги, заметки и жизненный цикл.';
comment on column public.competitors.origin is
  'Нормализованный хост без схемы и www (например competitor.ge) — ключ идемпотентности.';
comment on column public.competitors.status is
  'Жизненный цикл досье: active | paused | archived. Не путать с competitor_reports.status.';

create unique index if not exists competitors_origin_uidx
  on public.competitors (origin);

create index if not exists competitors_status_idx
  on public.competitors (status, created_at desc);

-- ── 2. Прогоны ───────────────────────────────────────────────────────────────

create table if not exists public.competitor_reports (
  id uuid primary key default gen_random_uuid(),

  competitor_id uuid not null
    references public.competitors (id) on delete cascade,

  status text not null default 'pending'
    constraint competitor_reports_status_check
    check (status in ('pending', 'running', 'completed', 'failed')),

  -- Язык сгенерированного текста: русский или английский админки на момент
  -- запуска. Это не язык интерфейса, а язык отчёта.
  report_lang text not null default 'ru'
    constraint competitor_reports_lang_check
    check (report_lang in ('ru', 'en')),

  -- Детерминированный AEO-балл той же рубрики, что у клиентских отчётов.
  -- `null` — сайт не прочитан; ноль здесь был бы враньём.
  score int
    constraint competitor_reports_score_check
    check (score is null or (score >= 0 and score <= 100)),
  band text
    constraint competitor_reports_band_check
    check (band is null or band in ('critical', 'watch', 'stable', 'strong')),

  -- Сколько пунктов прошло валидацию цитат: карточке нужно число без чтения
  -- JSON-отчёта.
  takeaways_count int not null default 0
    constraint competitor_reports_takeaways_check
    check (takeaways_count >= 0),

  -- Контракт competitor-report-v1: сводка, позиционирование, ходы, «не
  -- копировать» и ограничения. NULL, пока прогон не завершён.
  report jsonb,
  -- Снимок фактов: title, h1, заголовки, страницы, JSON-LD, llms, robots.
  facts jsonb not null default '{}'::jsonb,
  -- Сырой ответ LLM и диагностика: провайдер, модель, отброшенные пункты.
  tech_report jsonb not null default '{}'::jsonb,
  finops jsonb not null default '{}'::jsonb,

  tokens_total int not null default 0
    constraint competitor_reports_tokens_check
    check (tokens_total >= 0),
  cost_usd numeric(10, 4) not null default 0
    constraint competitor_reports_cost_check
    check (cost_usd >= 0),

  prompt_version text not null default 'competitor-intel-v1',
  report_version text not null default 'competitor-report-v1',
  rubric_version text not null default 'aeo-readiness-v1',

  -- { "phase": "pages", "done": 2, "total": 3 } — что показать в карточке.
  progress jsonb not null default '{}'::jsonb,

  attempts int not null default 0
    constraint competitor_reports_attempts_check
    check (attempts >= 0),
  error_code text,
  error_message text,

  created_by text not null default '',
  created_at timestamptz not null default now(),
  started_at timestamptz,
  completed_at timestamptz
);

comment on table public.competitor_reports is
  'Прогоны продуктовой разведки конкурента: AEO-балл, JSON-отчёт «что забрать в продукт», факты и FinOps. Один прогон — одна неизменяемая строка.';
comment on column public.competitor_reports.report is
  'Контракт competitor-report-v1: сводка, позиционирование, 5–12 ходов с цитатами, «не копировать», ограничения.';
comment on column public.competitor_reports.tech_report is
  'Сырой ответ LLM (≤ 20 КБ), провайдер/модель и отброшенные проверкой цитат пункты. В списках не читается.';
comment on column public.competitor_reports.facts is
  'Снимок прочитанного: title, заголовки, страницы, JSON-LD, llms.txt, robots — для воспроизводимости и ограничений отчёта.';

-- Один активный прогон на конкурента. Второй клик не запускает второй скан:
-- insert падает с 23505, вызывающий дочитывает активную строку.
create unique index if not exists competitor_reports_one_active_idx
  on public.competitor_reports (competitor_id)
  where status in ('pending', 'running');

-- Свип зависших прогонов: единственный запрос, который идёт по статусу, а не
-- по id. `started_at` — потому что свип фильтрует «running старше N минут».
create index if not exists competitor_reports_status_idx
  on public.competitor_reports (status, started_at)
  where status in ('pending', 'running');

-- История и «последний отчёт по конкуренту».
create index if not exists competitor_reports_competitor_idx
  on public.competitor_reports (competitor_id, created_at desc);

-- Список последних прогонов без фильтра по конкуренту (на будущее).
create index if not exists competitor_reports_created_idx
  on public.competitor_reports (created_at desc);

-- Политик нет: браузер в Supabase не ходит, сервер работает под service_role.
-- Явные revoke/grant — второй барьер, как в 019 и 101.
alter table public.competitors enable row level security;
alter table public.competitor_reports enable row level security;

revoke all on public.competitors from public, anon, authenticated;
revoke all on public.competitor_reports from public, anon, authenticated;

grant all on public.competitors to service_role;
grant all on public.competitor_reports to service_role;

commit;

-- ── 3. Самозапись в журнал (соглашение 042) ─────────────────────────────────
--
-- После commit: строка журнала — служебный факт «файл применён», она не должна
-- откатываться вместе с DDL. `on conflict` держит повторный запуск безопасным.

insert into public.applied_migrations (version, name)
values ('114', '114_competitors')
on conflict (version) do nothing;

-- Проверка после применения:
--   select column_name, data_type from information_schema.columns
--     where table_name = 'competitors' order by ordinal_position;
--   select column_name, data_type from information_schema.columns
--     where table_name = 'competitor_reports' order by ordinal_position;
--   select indexname, indexdef from pg_indexes
--     where tablename in ('competitors', 'competitor_reports');
--   select relrowsecurity from pg_class
--     where relname in ('competitors', 'competitor_reports');  -- ожидаем true,true
--   select version, name from public.applied_migrations where version = '114';
