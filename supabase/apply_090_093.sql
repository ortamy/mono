-- ============================================================================
-- mono. — one-off apply file: migrations 090, 091, 092, 093
--
-- ЭТО НЕ МИГРАЦИЯ. Источник истины — четыре файла в supabase/migrations/.
-- Этот файл собран для ручного применения в Supabase SQL Editor одним
-- проходом. Порядок обязателен: 090 → 091 → 092 → 093.
--
-- Предпосылки:
--   079 (marketplace_products), 088 (usage_credits), 089 (action_queue_v2)
--   уже применены. 090 зависит от marketplace_products; 091 — от 086/088;
--   092 — от agent_runs/orchestrator_sessions/accounts; 093 — самостоятельна.
--
-- Каждый блок идемпотентен: begin/commit + self-record в applied_migrations.
-- Если SQL Editor оборачивает весь файл в одну транзакцию, применяйте блоки
-- по одному — иначе внутренние commit завершат внешнюю транзакцию раньше.
--
-- 090 — сегментация лидов (параллельная работа; на момент сборки файл ещё
--       не был закоммичен — сверьте с автором перед продом).
-- 091 — цены Marketplace: Mindful = Standard × 3.5, Super = Custom.
-- 092 — телеметрия agent_runs + agent_trace_events (observability).
-- 093 — eval_runs (история eval-прогонов AEO).
-- ============================================================================
-- ============================================================================
-- SOURCE: supabase/migrations/090_lead_segmentation.sql
-- ============================================================================
-- ─────────────────────────────────────────────────────────────────────────────
-- 090: сегментация заявок — сегмент клиента, провенанс, интерес к агенту.
--
-- Зачем. До этой миграции `landing_leads` знала воронку (`source`), но не знала
-- размера бизнеса и не была связана с каталогом агентов. В админке «Лиды» все
-- заявки лежали одним списком: SMB с оборотом до $10k и enterprise-запрос на
-- внедрение нельзя было отфильтровать, а «какой агент интересен» приходилось
-- читать глазами из свободного текста `product`.
--
-- Что вводится:
--   • segment — 'smb' | 'mid' | 'enterprise' | 'unknown'. NOT NULL DEFAULT
--     'unknown': старые строки получают честное «не знаем», а не выдуманный
--     сегмент. Канон совпадает с `accounts.dashboard_tier` (054), поэтому ось
--     одна на кабинет и лид: 'mid', а не 'mid-market'.
--   • segment_source — откуда сегмент: form | page | turnover | manual | import.
--     NULL — строка до 090 или код не проставил. Без провенанса `unknown` нельзя
--     отличить «не спросили» от «сбой разметки», а для рассылки это разные вещи.
--   • agent_interest — slug агента/направления (ax-designer, aeo-auditor, …).
--     Канон значений живёт в `marketplace_products.slug` (079/085/086), а не в
--     CHECK: каталог меняется миграциями, дублировать список нельзя. CHECK ниже
--     проверяет только формат, чтобы не плодились «AX-дизайнер» и «AX Designer».
--   • product_id — FK на каталог. NULL означает «продукта ещё нет / лид не с
--     витрины»; связь появится бэкфиллом, когда товар создадут. ON DELETE SET
--     NULL, а не CASCADE: удаление товара не должно стирать заявку.
--   • page_path — pathname страницы, с которой ушла форма. Только path: query и
--     UTM остаются в `payload`. По нему сервер выводит сегмент и продукт.
--
-- Зависимость: 079 (`marketplace_products`). Применять после 089.
-- RLS не меняется: `landing_leads` уже закрыта, доступ только service_role.
-- Скрипт идемпотентный: повторный запуск не падает и не дублирует индексы.
-- ─────────────────────────────────────────────────────────────────────────────

begin;

-- ── 1. Колонки ──────────────────────────────────────────────────────────────

alter table public.landing_leads
  add column if not exists segment text not null default 'unknown';
alter table public.landing_leads
  add column if not exists segment_source text;
alter table public.landing_leads
  add column if not exists agent_interest text;
alter table public.landing_leads
  add column if not exists product_id uuid
    references public.marketplace_products (id) on delete set null;
alter table public.landing_leads
  add column if not exists page_path text;

comment on column public.landing_leads.segment is
  'Сегмент бизнеса: smb | mid | enterprise | unknown. unknown — не спросили/не определили, а не «мелкий».';
comment on column public.landing_leads.segment_source is
  'Откуда сегмент: form | page | turnover | manual | import. NULL — строка до 090 или код не проставил.';
comment on column public.landing_leads.agent_interest is
  'Slug агента/направления, которое интересовало заявителя. При наличии товара совпадает с marketplace_products.slug.';
comment on column public.landing_leads.product_id is
  'FK на marketplace_products. NULL — продукт ещё не создан или лид пришёл не с витрины.';
comment on column public.landing_leads.page_path is
  'Pathname страницы, с которой ушла форма. Query/UTM живут в payload.';

-- ── 2. Инварианты ───────────────────────────────────────────────────────────

-- CHECK пересоздаём по имени: повторный прогон не падает, значения — в одном месте.
alter table public.landing_leads
  drop constraint if exists landing_leads_segment_check;
alter table public.landing_leads
  add constraint landing_leads_segment_check
  check (segment in ('smb', 'mid', 'enterprise', 'unknown'));

alter table public.landing_leads
  drop constraint if exists landing_leads_segment_source_check;
alter table public.landing_leads
  add constraint landing_leads_segment_source_check
  check (
    segment_source is null
    or segment_source in ('form', 'page', 'turnover', 'manual', 'import')
  );

-- Формат slug, а не свободный текст: по колонке группируют и фильтруют.
-- Строже регулярки 079 (та допускает ведущий дефис), все живые slug'и проходят.
alter table public.landing_leads
  drop constraint if exists landing_leads_agent_interest_check;
alter table public.landing_leads
  add constraint landing_leads_agent_interest_check
  check (
    agent_interest is null
    or agent_interest ~ '^[a-z0-9][a-z0-9-]{1,62}$'
  );

-- Только pathname: без схемы, хоста, query и хеша. Потолок — чтобы строка
-- оставалась меткой, а не вторым payload.
alter table public.landing_leads
  drop constraint if exists landing_leads_page_path_check;
alter table public.landing_leads
  add constraint landing_leads_page_path_check
  check (
    page_path is null
    or (
      page_path like '/%'
      and page_path not like '//%'
      and char_length(page_path) <= 200
    )
  );

-- ── 3. Индексы под фильтры админки и выгрузку рассылки ──────────────────────

-- «Покажи enterprise за период» — самый частый запрос админки.
create index if not exists landing_leads_segment_created_idx
  on public.landing_leads (segment, created_at desc);

-- «Все лиды на ax-designer» — продуктовая аналитика; NULL-строки не нужны.
create index if not exists landing_leads_product_created_idx
  on public.landing_leads (product_id, created_at desc)
  where product_id is not null;

-- Точный фильтр по slug, когда товар ещё не заведён в каталоге.
create index if not exists landing_leads_agent_interest_idx
  on public.landing_leads (agent_interest)
  where agent_interest is not null;

commit;

-- Самозапись в журнал (соглашение 042).
insert into public.applied_migrations (version, name)
values ('090', '090_lead_segmentation')
on conflict (version) do nothing;

-- Проверка после выполнения:
--   select column_name, is_nullable, column_default
--     from information_schema.columns
--    where table_schema = 'public' and table_name = 'landing_leads'
--      and column_name in ('segment','segment_source','agent_interest','product_id','page_path');
--   -- ожидаем 5 строк: segment NO / 'unknown'::text, остальные YES / null
--
--   select conname, pg_get_constraintdef(oid)
--     from pg_constraint
--    where conrelid = 'public.landing_leads'::regclass
--      and conname in (
--        'landing_leads_segment_check',
--        'landing_leads_segment_source_check',
--        'landing_leads_agent_interest_check',
--        'landing_leads_page_path_check',
--        'landing_leads_product_id_fkey'
--      );
--   -- ожидаем 5 строк, product_id_fkey — REFERENCES marketplace_products(id)
--
--   select indexname from pg_indexes
--    where schemaname = 'public' and tablename = 'landing_leads'
--      and indexname in (
--        'landing_leads_segment_created_idx',
--        'landing_leads_product_created_idx',
--        'landing_leads_agent_interest_idx'
--      );
--
--   select segment, count(*) from public.landing_leads group by 1 order by 1;
--   -- старые строки — unknown (default при добавлении NOT NULL)
--
--   select version, name from public.applied_migrations where version = '090';

-- ============================================================================
-- SOURCE: supabase/migrations/091_marketplace_prices_mindful.sql
-- ============================================================================
-- ─────────────────────────────────────────────────────────────────────────────
-- 091: цены Маркетплейса, этап 3 — Mindful = Standard × 3.5, Super — Custom.
--
-- Зачем отдельная миграция, а не правка 086: 086 применена и записана в журнал,
-- её UPDATE на проде не переиграется. Цены — это товарные данные, а не схема,
-- но меняются они тем же протоколом «миграция сначала, код потом».
--
-- Правило цен (единственное, без «на глаз»):
--   • Standard — не трогаем: утверждённые цены остаются как есть;
--   • Mindful  — price_usd = round(Standard.price_usd × 3.5, 2):
--                $49 → $171.50, $99 → $346.50, $149 → $521.50, $199 → $696.50;
--   • Super Smart — price_usd = 0, то есть Custom / Contact Sales. Ноль никогда
--     не доходит до счёта (`resolveAgentPaymentSku` отклоняет price <= 0), а
--     запуск из кабинета открывается только ручной выдачей админа.
--
-- Так как цена Mindful теперь положительная, `isUnpaidTier` в кабинете
-- перестаёт её блокировать; лимиты кредитов уже стоят миграцией 088.
--
-- Идемпотентность: UPDATE по (product_id, tier), повторный прогон даёт те же
-- числа; id товаров не меняются, ссылки install/orders не рвутся.
-- ─────────────────────────────────────────────────────────────────────────────

begin;

-- ── 1. Mindful = Standard × 3.5 ─────────────────────────────────────────────
--
-- Считаем от Standard-строки того же товара. Если Standard-строки нет (битый
-- каталог), товар остаётся «по запросу»: выдумывать цену хуже, чем продать
-- через заявку.

update public.marketplace_tiers t
   set price_usd = round(s.price_usd * 3.5, 2),
       term_days = 30,
       is_active = true,
       updated_at = now()
  from public.marketplace_tiers s
 where t.tier = 'mindful'
   and s.tier = 'standard'
   and s.product_id = t.product_id
   and s.price_usd > 0;

-- ── 2. Super Smart = Custom / Contact Sales ─────────────────────────────────

update public.marketplace_tiers
   set price_usd = 0,
       term_days = 30,
       is_active = true,
       updated_at = now()
 where tier = 'super-smart';

-- ── 3. Standard остаётся продаваемым ────────────────────────────────────────
--
-- Только страховка: цену не меняем, но товар с ценой <= 0 продать нельзя,
-- поэтому строки без цены явно остаются «по запросу» (их не трогаем).

update public.marketplace_products
   set status = 'live',
       updated_at = now()
 where slug in (
   'ax-designer',
   'aeo-auditor',
   'support-quality',
   'cro-inspector',
   'legal-compliance',
   'hr-lead-hunter',
   'content-agent',
   'research-agent',
   'sales-outreach'
 );

commit;

-- Самозапись в журнал (соглашение 042).
insert into public.applied_migrations (version, name)
values ('091', '091_marketplace_prices_mindful')
on conflict (version) do nothing;

-- Проверка после выполнения:
--   select p.slug, t.tier, t.price_usd, t.term_days, t.is_active
--     from public.marketplace_tiers t
--     join public.marketplace_products p on p.id = t.product_id
--    where p.slug = 'ax-designer'
--    order by t.sort_order;
--   -- ожидаем: standard 99, mindful 346.50, super-smart 0
--
--   select p.slug, t.price_usd
--     from public.marketplace_tiers t
--     join public.marketplace_products p on p.id = t.product_id
--    where t.tier = 'mindful'
--    order by p.sort_order;
--   -- ожидаем: 171.50 (49), 276.50 (79), 346.50 (99), 521.50 (149), 696.50 (199)
--
--   select count(*) from public.marketplace_tiers
--    where tier = 'mindful' and price_usd > 0;
--   -- ожидаем 9, если у всех девяти товаров есть Standard-строка

-- ============================================================================
-- SOURCE: supabase/migrations/092_agent_trace_events.sql
-- ============================================================================
-- ─────────────────────────────────────────────────────────────────────────────
-- 092: учёт стоимости LLM-вызова и свой лёгкий трейсинг агентов.
--
-- Зачем. До этой миграции `agent_runs` знал статус, текст и ±1, но не знал,
-- сколько стоил прогон: `usage` из ответа провайдера выбрасывался в
-- `lib/agents/llm.ts`, модель терялась, а длительность шага нигде не жила.
-- Для тарифа super-smart, который продаётся «по запросу», это означало
-- продажу вслепую: маржу посчитать нельзя.
--
-- Что вводится:
--   1. Телеметрия прогона в `agent_runs`: провайдер, модель, входные и
--      выходные токены, расчётная стоимость, длительность успешной попытки,
--      `trace_id` для связи с событиями.
--   2. `agent_trace_events` — append-only события с OTel-совместимыми именами
--      (`trace_id`, `span_id`, `parent_id`, `start_time`, `end_time`,
--      `duration_ms`, `attributes`). Не Langfuse и не OTel SDK: один процесс
--      на 512 МБ, а данные нужны в админке, а не в отдельном UI.
--
-- Почему в одной миграции с трейсом. Номер 090 занят сегментацией лидов, 091 —
-- ценами маркетплейса; 092 — следующий свободный. Оба изменения относятся к
-- одному контуру наблюдаемости и деплоятся вместе; отдельная 093 для ALTER
-- только усложнила бы порядок применения.
--
-- Почему `cost_usd numeric(12,6)`, а не деньги в центах: стоимость вызова —
-- дробная величина (доли цента), и `numeric` не теряет точность при сумме.
-- `cost_usd` — расчёт по прайсу из `lib/agents/pricing.ts`, не счёт
-- провайдера; при неизвестной модели остаётся NULL, а не выдуманный 0.
--
-- Почему `attributes jsonb` с CHECK по размеру: событие не должно превращаться
-- во вторую копию отчёта. Промпты и HTML в трейс не пишутся — только длины,
-- хеши и коды; потолок 16 КБ на строку.
--
-- RLS: политик нет, как у всех таблиц проекта; доступ только service_role.
-- Скрипт идемпотентный: повторный запуск безопасен.
-- ─────────────────────────────────────────────────────────────────────────────

begin;

-- ── 1. Телеметрия прогона в agent_runs ──────────────────────────────────────

alter table public.agent_runs
  add column if not exists provider text,
  add column if not exists model text,
  add column if not exists prompt_tokens integer,
  add column if not exists completion_tokens integer,
  add column if not exists cost_usd numeric(12, 6),
  add column if not exists latency_ms integer,
  add column if not exists trace_id uuid;

-- Именованные констрейнты: `add column ... check` не переживает повторный
-- запуск, поэтому drop/add, как в 081/088.
alter table public.agent_runs drop constraint if exists agent_runs_provider_len_check;
alter table public.agent_runs
  add constraint agent_runs_provider_len_check
  check (provider is null or char_length(provider) <= 40);

alter table public.agent_runs drop constraint if exists agent_runs_model_len_check;
alter table public.agent_runs
  add constraint agent_runs_model_len_check
  check (model is null or char_length(model) <= 120);

alter table public.agent_runs drop constraint if exists agent_runs_prompt_tokens_check;
alter table public.agent_runs
  add constraint agent_runs_prompt_tokens_check
  check (prompt_tokens is null or prompt_tokens >= 0);

alter table public.agent_runs drop constraint if exists agent_runs_completion_tokens_check;
alter table public.agent_runs
  add constraint agent_runs_completion_tokens_check
  check (completion_tokens is null or completion_tokens >= 0);

alter table public.agent_runs drop constraint if exists agent_runs_cost_usd_check;
alter table public.agent_runs
  add constraint agent_runs_cost_usd_check
  check (cost_usd is null or cost_usd >= 0);

alter table public.agent_runs drop constraint if exists agent_runs_latency_ms_check;
alter table public.agent_runs
  add constraint agent_runs_latency_ms_check
  check (latency_ms is null or latency_ms >= 0);

comment on column public.agent_runs.provider is
  'Кто реально ответил: openrouter | deepseek | vibecode. NULL — прогон без вызова модели.';
comment on column public.agent_runs.model is
  'Конкретная модель провайдера (после нормализации не нужна — храним как пришло).';
comment on column public.agent_runs.prompt_tokens is
  'Входные токены из usage провайдера; NULL — usage не пришёл.';
comment on column public.agent_runs.completion_tokens is
  'Выходные токены из usage провайдера; NULL — usage не пришёл.';
comment on column public.agent_runs.cost_usd is
  'Расчётная себестоимость вызова по прайсу lib/agents/pricing.ts, USD; NULL — модель неизвестна.';
comment on column public.agent_runs.latency_ms is
  'Длительность успешной попытки провайдера, мс; NULL — вызова не было.';
comment on column public.agent_runs.trace_id is
  'Сквозной id трейса: связывает строку с agent_trace_events.';

-- Быстрый обзор стоимости: «сколько потратили за период по продукту/тарифу».
create index if not exists agent_runs_cost_created_idx
  on public.agent_runs (created_at desc)
  where cost_usd is not null;

create index if not exists agent_runs_trace_idx
  on public.agent_runs (trace_id)
  where trace_id is not null;

-- ── 2. Append-only события трейса ───────────────────────────────────────────

create table if not exists public.agent_trace_events (
  id bigserial primary key,
  -- Один трейс = один прогон или один план: у плана trace_id = session_id.
  trace_id uuid not null,
  -- OTel-совместимые поля: span_id у события, parent_id — родительский span.
  span_id uuid not null default gen_random_uuid(),
  parent_id uuid,
  session_id uuid references public.orchestrator_sessions (id) on delete set null,
  run_id uuid references public.agent_runs (id) on delete set null,
  agent_slug text,
  account_id uuid references public.accounts (id) on delete set null,
  step_index smallint,
  -- Закрытый список: добавление события — правка CHECK и кода одновременно.
  name text not null,
  start_time timestamptz not null default now(),
  end_time timestamptz,
  duration_ms integer,
  status text not null default 'ok',
  -- Только метаданные: длины, хеши, коды. Промпты и HTML сюда не пишутся.
  attributes jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint agent_trace_events_name_check
    check (name in (
      'start_run',
      'llm_call',
      'tool_call',
      'generate_artifact',
      'end_run',
      'session_step'
    )),
  constraint agent_trace_events_status_check
    check (status in ('running', 'ok', 'error')),
  constraint agent_trace_events_step_check
    check (step_index is null or (step_index >= 0 and step_index <= 63)),
  constraint agent_trace_events_duration_check
    check (duration_ms is null or duration_ms >= 0),
  constraint agent_trace_events_attributes_check
    check (octet_length(attributes::text) <= 16384)
);

comment on table public.agent_trace_events is
  'Append-only трейс агентов: шаги, вызовы модели, инструменты, артефакты, завершение прогона.';
comment on column public.agent_trace_events.name is
  'start_run | llm_call | tool_call | generate_artifact | end_run | session_step.';
comment on column public.agent_trace_events.attributes is
  'Метаданные события ≤16 КБ: провайдер, модель, токены, стоимость, коды ошибок. Без промптов и PII.';
comment on column public.agent_trace_events.trace_id is
  'UUID прогона или session_id плана; связывает события в один таймлайн.';

-- Таймлайн одного трейса (админский экран).
create index if not exists agent_trace_events_trace_time_idx
  on public.agent_trace_events (trace_id, start_time asc);

-- Шаги плана: восстановить порядок и статусы.
create index if not exists agent_trace_events_session_step_idx
  on public.agent_trace_events (session_id, step_index)
  where session_id is not null;

create index if not exists agent_trace_events_run_idx
  on public.agent_trace_events (run_id)
  where run_id is not null;

-- Стоимость по тенанту/периоду.
create index if not exists agent_trace_events_account_time_idx
  on public.agent_trace_events (account_id, start_time desc)
  where account_id is not null;

-- Последние события для общего таймлайна.
create index if not exists agent_trace_events_time_idx
  on public.agent_trace_events (start_time desc);

-- ── 3. Доступ: только service_role ──────────────────────────────────────────

alter table public.agent_trace_events enable row level security;

revoke all on public.agent_trace_events from anon, authenticated;
grant all on public.agent_trace_events to service_role;

-- bigserial-последовательность: INSERT требует usage, одного grant на таблицу мало.
revoke all on sequence public.agent_trace_events_id_seq from anon, authenticated;
grant usage, select on sequence public.agent_trace_events_id_seq to service_role;

commit;

-- ── 4. Самозапись в журнал (соглашение 042) ─────────────────────────────────
--
-- После commit: журнал — служебный факт «файл применён», его строка не должна
-- откатываться вместе с данными. on conflict держит повторный запуск безопасным.

insert into public.applied_migrations (version, name)
values ('092', '092_agent_trace_events')
on conflict (version) do nothing;

-- Проверка после выполнения:
--   select column_name, data_type from information_schema.columns
--   where table_schema = 'public' and table_name = 'agent_runs'
--     and column_name in ('provider','model','prompt_tokens','completion_tokens',
--                         'cost_usd','latency_ms','trace_id');
--
--   select column_name, data_type from information_schema.columns
--   where table_schema = 'public' and table_name = 'agent_trace_events'
--   order by ordinal_position;
--
--   select version, name from public.applied_migrations where version = '092';
--
--   -- после первого прогона:
--   select a.slug, r.provider, r.model, r.prompt_tokens, r.completion_tokens,
--          r.cost_usd, r.latency_ms, r.created_at
--     from public.agent_runs r join public.agents a on a.id = r.agent_id
--    where r.cost_usd is not null
--    order by r.created_at desc limit 10;

-- ============================================================================
-- SOURCE: supabase/migrations/093_eval_runs.sql
-- ============================================================================
-- ─────────────────────────────────────────────────────────────────────────────
-- 093: журнал eval-прогонов AEO-аудита.
--
-- Зачем. Харнесс `scripts/run-evals.mts` гоняет фикстуры через детерминированную
-- рубрику `aeo-readiness-v1` и judge-модель. Без записи в БД регрессию видно
-- только в консоли CI: «вчера было 0.92, сегодня 0.71» не восстановить.
-- Таблица хранит один результат на фикстуру и прогон, чтобы сравнивать версии
-- по времени и не смешивать разные модели judge.
--
-- Почему metrics jsonb, а не колонки на каждую метрику: набор метрик ещё
-- меняется (сейчас 6 + опытные cost/latency), а история должна оставаться
-- читаемой. Явные колонки — только то, по чему фильтруют: suite, version,
-- fixture, passed, judge_model.
--
-- RLS: политик нет, как у всех таблиц проекта; доступ только service_role.
-- Скрипт идемпотентный: повторный запуск безопасен.
-- ─────────────────────────────────────────────────────────────────────────────

begin;

create table if not exists public.eval_runs (
  id uuid primary key default gen_random_uuid(),
  -- Набор: сейчас `aeo`, дальше могут появиться `ax`, `outreach`.
  suite text not null,
  -- Версия рубрики/харнесса: `aeo-readiness-v1`.
  version text not null,
  -- Slug фикстуры: `good-dental-clinic`, `blocked-clinic`.
  fixture text not null,
  -- Все метрики одним объектом: audit_readable, artifact_valid,
  -- score_reproducible, grounded, actionable, safe, score, band.
  metrics jsonb not null default '{}'::jsonb,
  passed boolean not null default false,
  -- Какая модель выносила judge-вердикт; NULL — judge пропущен (нет ключа).
  judge_model text,
  created_at timestamptz not null default now(),
  constraint eval_runs_suite_len_check check (char_length(suite) between 1 and 80),
  constraint eval_runs_version_len_check check (char_length(version) between 1 and 80),
  constraint eval_runs_fixture_len_check check (char_length(fixture) between 1 and 120),
  constraint eval_runs_metrics_size_check check (octet_length(metrics::text) <= 65536)
);

comment on table public.eval_runs is
  'История eval-прогонов: метрики AEO-аудита по фикстурам, для отслеживания регрессий.';
comment on column public.eval_runs.metrics is
  'JSONB с метриками прогона; форма задаётся scripts/run-evals.mts и версией suite.';
comment on column public.eval_runs.judge_model is
  'Модель LLM-judge; NULL — judge пропущен, детерминированные метрики всё равно посчитаны.';

create index if not exists eval_runs_suite_created_idx
  on public.eval_runs (suite, created_at desc);

create index if not exists eval_runs_fixture_created_idx
  on public.eval_runs (fixture, created_at desc);

-- Быстрый список регрессий: только упавшие прогоны.
create index if not exists eval_runs_failed_idx
  on public.eval_runs (created_at desc)
  where passed = false;

alter table public.eval_runs enable row level security;

revoke all on public.eval_runs from anon, authenticated;
grant all on public.eval_runs to service_role;

commit;

-- Самозапись в журнал (соглашение 042).
insert into public.applied_migrations (version, name)
values ('093', '093_eval_runs')
on conflict (version) do nothing;

-- Проверка после выполнения:
--   select column_name, data_type from information_schema.columns
--   where table_schema = 'public' and table_name = 'eval_runs'
--   order by ordinal_position;
--
--   select fixture, passed, metrics->>'score' as score, created_at
--     from public.eval_runs
--    order by created_at desc limit 20;

