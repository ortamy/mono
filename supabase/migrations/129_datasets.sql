-- ─────────────────────────────────────────────────────────────────────────────
-- 129: Микро-датасеты «AEO Readiness Index for <niche>» в админке.
--
-- Что здесь и зачем:
--   1. `datasets` — заголовок прогона: ниша, входной список URL, статус,
--      счётчики, `meta`/`summary` и причины ошибки. Одна строка = один индекс.
--   2. `dataset_sites` — по строке на сайт: 24 проверки (`audit`), B2A-слой,
--      проекция фактов и Company Name. Строки нужны, чтобы UI сортировал и
--      фильтровал таблицу без парсинга мегабайта JSON, а «скачать CSV/JSON»
--      собирался на лету теми же функциями, что у CLI.
--   3. Один активный прогон глобально: partial unique по выражению не даёт двум
--      админам одновременно запустить 2×30 сайтов и положить egress. Второй
--      insert получает 23505, API отвечает 409 и показывает текущий датасет.
--
-- Почему не файлы на диске: Fly перезапускает машину, `reports/` эфемерен.
-- Почему не один JSONB на датасет: прогресс обновляется после каждого сайта,
--   а перезапись всего блоба на каждый шаг — лишние мегабайты и гонки.
--
-- Применять после 128. Файл идемпотентен: повторный запуск не удаляет данные.
-- ─────────────────────────────────────────────────────────────────────────────

begin;

-- ── 1. Прогон ────────────────────────────────────────────────────────────────

create table if not exists public.datasets (
  id uuid primary key default gen_random_uuid(),

  niche text not null
    constraint datasets_niche_check
    check (char_length(btrim(niche)) between 1 and 80),

  -- Слаг файла: `dataset-<slug>.csv`. Только ASCII, чтобы имя пережило URL,
  -- архивы и чужие скрипты.
  slug text not null
    constraint datasets_slug_check
    check (slug ~ '^[a-z0-9-]{1,60}$'),

  status text not null default 'pending'
    constraint datasets_status_check
    check (status in ('pending', 'running', 'completed', 'failed')),

  b2a boolean not null default true,
  concurrency int not null default 5
    constraint datasets_concurrency_check
    check (concurrency between 1 and 10),

  -- Исходный список URL (≤ 500 строк). Нужен воркеру, чтобы пересобрать
  -- `generateDataset` после рестарта и показать, что именно сканировали.
  input_text text not null
    constraint datasets_input_text_check
    check (char_length(input_text) <= 200000),
  input_hash text not null default '',

  total_urls int not null default 0
    constraint datasets_total_check
    check (total_urls >= 0 and total_urls <= 500),
  processed int not null default 0
    constraint datasets_processed_check
    check (processed >= 0),
  readable int not null default 0
    constraint datasets_readable_check
    check (readable >= 0),
  js_rendered int not null default 0
    constraint datasets_js_rendered_check
    check (js_rendered >= 0),
  errored int not null default 0
    constraint datasets_errored_check
    check (errored >= 0),

  -- Быстрые числа для списка: средний/медиана и распределение полос.
  average_score numeric(4, 1)
    constraint datasets_average_score_check
    check (average_score is null or (average_score >= 0 and average_score <= 100)),
  median_score numeric(4, 1)
    constraint datasets_median_score_check
    check (median_score is null or (median_score >= 0 and median_score <= 100)),
  bands jsonb not null default '{}'::jsonb,

  -- `{ "done": 12, "total": 30 }` — прогресс для карточки.
  progress jsonb not null default '{}'::jsonb,

  -- Заполняются только на completed. `meta` — версии, порог B2A, sample;
  -- `summary` — полный DatasetSummary для индекса и PDF.
  meta jsonb,
  summary jsonb,

  error_code text,
  error_message text,

  attempts int not null default 0
    constraint datasets_attempts_check
    check (attempts >= 0),

  created_by text not null default '',
  created_at timestamptz not null default now(),
  started_at timestamptz,
  completed_at timestamptz
);

comment on table public.datasets is
  'Прогоны микро-датасетов: ниша, входной список URL, статус, счётчики и итоговый индекс. Один прогон — одна строка.';
comment on column public.datasets.input_text is
  'Исходный список URL для воркера и воспроизводимости; сырые тексты сайтов здесь не хранятся.';
comment on column public.datasets.meta is
  'DatasetMeta: версии рубрик, порог B2A Ready, sample, inputHash. NULL до завершения.';
comment on column public.datasets.summary is
  'DatasetSummary: средние только по читаемым, доли missing и топ потерянных проверок.';

-- Один активный прогон глобально. Индекс только по активным строкам: у
-- завершённых выражение не индексируется, и их может быть сколько угодно.
create unique index if not exists datasets_one_active_idx
  on public.datasets ((status in ('pending', 'running')))
  where status in ('pending', 'running');

create index if not exists datasets_created_idx
  on public.datasets (created_at desc);

create index if not exists datasets_status_idx
  on public.datasets (status, started_at)
  where status in ('pending', 'running');

-- ── 2. Строки сайтов ─────────────────────────────────────────────────────────

create table if not exists public.dataset_sites (
  id uuid primary key default gen_random_uuid(),

  dataset_id uuid not null
    references public.datasets (id) on delete cascade,

  -- 1-based номер строки входного файла: CSV обязан повторять порядок клиента,
  -- а не порядок ответов сети.
  line int not null
    constraint dataset_sites_line_check
    check (line >= 1),
  input_url text not null
    constraint dataset_sites_input_url_check
    check (char_length(input_url) between 1 and 500),
  requested_url text,
  final_url text,

  status text not null
    constraint dataset_sites_status_check
    check (status in ('ok', 'unreadable', 'js_rendered', 'error')),
  error_code text,
  error_message text,

  company_name text,
  company_source text
    constraint dataset_sites_company_source_check
    check (
      company_source is null
      or company_source in ('jsonld', 'og:site_name', 'h1', 'title', 'domain')
    ),

  score int
    constraint dataset_sites_score_check
    check (score is null or (score >= 0 and score <= 100)),
  band text
    constraint dataset_sites_band_check
    check (band is null or band in ('critical', 'watch', 'stable', 'strong')),

  -- Полный AuditResponse (24 проверки, категории, topIssues, meta) и B2A-отчёт.
  audit jsonb,
  b2a jsonb,
  -- Проекция SiteFacts без сырых `.text`-полей.
  facts jsonb,

  duration_ms int not null default 0
    constraint dataset_sites_duration_check
    check (duration_ms >= 0),

  created_at timestamptz not null default now(),

  unique (dataset_id, line)
);

comment on table public.dataset_sites is
  'Сайт внутри микро-датасета: 24 проверки, B2A, проекция фактов и Company Name. Строки неизменяемы после завершения прогона.';
comment on column public.dataset_sites.audit is
  'AuditResponse целиком: 24 проверки с evidence, категории, topIssues, meta.cap — источник для PDF.';
comment on column public.dataset_sites.facts is
  'Проекция SiteFacts (title, h1, headings, JSON-LD, llms/robots статусы) без сырых текстов сайта.';

create index if not exists dataset_sites_dataset_idx
  on public.dataset_sites (dataset_id, line);

create index if not exists dataset_sites_status_idx
  on public.dataset_sites (dataset_id, status);

create index if not exists dataset_sites_score_idx
  on public.dataset_sites (dataset_id, score desc nulls last);

-- ── 3. Доступ ────────────────────────────────────────────────────────────────

-- Политик нет: браузер в Supabase не ходит, сервер работает под service_role.
-- Явные revoke/grant — второй барьер, как в 019, 101 и 114.
alter table public.datasets enable row level security;
alter table public.dataset_sites enable row level security;

revoke all on public.datasets from public, anon, authenticated;
revoke all on public.dataset_sites from public, anon, authenticated;

grant all on public.datasets to service_role;
grant all on public.dataset_sites to service_role;

commit;

-- Самозапись в журнал (соглашение 042/105+): сторож сравнивает файлы с
-- `applied_migrations`, и без этой строки миграция выглядела бы неприменённой.
insert into public.applied_migrations (version, name)
values ('129', '129_datasets')
on conflict (version) do nothing;

-- Проверка после выполнения:
--
--   select to_regclass('public.datasets'), to_regclass('public.dataset_sites');
--   -- ожидаем обе таблицы, не null
--
--   select version, name from public.applied_migrations where version = '129';
--   -- ожидаем 129 | 129_datasets
--
--   -- Повторный прогон файла: без ошибок, дублей нет (idempotent).
