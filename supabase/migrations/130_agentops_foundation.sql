-- ─────────────────────────────────────────────────────────────────────────────
-- 130: AgentOps — фундамент B2A-платформы (проекты, ключи, агенты, события).
--
-- Зачем. Продукт меняет фокус: вместо AEO-аудита для людей продаём AgentOps
-- Control Plane компаниям, чьи API вызывают AI-агенты. До этой миграции все
-- данные были однотенантными (`x402_payments` — журнал денег одного сервиса),
-- и показать клиенту «кто из агентов меня вызывает» было нельзя.
--
-- Что здесь:
--   1. `agentops_projects` — тенантский проект. `kind='first_party'` — наш
--      собственный (`mono-main`, `account_id is null`); `kind='tenant'` — проект
--      клиента и тогда `account_id` обязателен.
--   2. `agentops_ingest_keys` — ключи приёма событий. В БД только SHA-256 и
--      публичный префикс; сам секрет показывается один раз при выдаче.
--   3. `agentops_agent_actors` — измерение «агент». Ключ — `identity_key`,
--      нормализованный из claim/подписи/кошелька. Один актор на проект.
--   4. `agentops_events` — единый факт-стол запросов: маршрут, статус, latency,
--      identity tier, деньги и нормализованная причина отказа.
--
-- Чего здесь СОЗНАТЕЛЬНО нет (см. .arch-notes/2026-11-19-agentops-phase0.md):
--   • партиций по месяцам — обычная таблица до 5 млн строк / 1 ГБ, затем
--     отдельная миграция с `partition by range (occurred_at)`;
--   • identity_rules, wallets, rollups, status pages, export jobs, audit log —
--     это Phase 1–3; мёртвая схема «на будущее» в проекте запрещена.
--
-- Семантика, которую нельзя путать:
--   • `agentops_events` — продуктовая телеметрия, а НЕ книга денег.
--     Деньги остаются в `x402_payments` (settle, tx, сумма); событие ссылается
--     на них полями payment_*, но не заменяет журнал.
--   • `identity_tier` — уровень доверия, а не «красивое имя»:
--       0 — нет identity (только UA/ip_hash);
--       1 — claim: клиент прислал X-Agent-* / Signature-Agent;
--       2 — кошелёк, привязанный к агенту (Phase 1);
--       3 — проверенная подпись (Phase 4);
--       4 — first-party principal (наш сервер знает вызывающего).
--     Ingest с провода НИКОГДА не ставит выше 1.
--   • `event_id` — ключ идемпотентности клиента; повторный батч не создаёт
--     вторую строку.
--
-- Применять после 129. Файл идемпотентен: повторный прогон не удаляет данные.
-- ─────────────────────────────────────────────────────────────────────────────

begin;

/* ------------------------------ 1. Проекты --------------------------------- */

create table if not exists public.agentops_projects (
  id uuid primary key default gen_random_uuid(),

  -- NULL только у first_party: наш собственный проект не принадлежит клиенту.
  account_id uuid references public.accounts (id) on delete cascade,

  -- Глобально уникальный слаг: он попадает в URL, доки и имя проекта в SDK.
  slug text not null
    constraint agentops_projects_slug_check
    check (slug ~ '^[a-z0-9][a-z0-9-]{1,62}$'),

  name text not null
    constraint agentops_projects_name_check
    check (char_length(btrim(name)) between 1 and 120),

  kind text not null default 'tenant'
    constraint agentops_projects_kind_check
    check (kind in ('first_party', 'tenant')),

  environment text not null default 'production'
    constraint agentops_projects_environment_check
    check (environment in ('production', 'staging', 'development')),

  status text not null default 'active'
    constraint agentops_projects_status_check
    check (status in ('active', 'paused', 'archived')),

  -- Сколько дней храним сырые события. Тариф подставляет своё значение, но
  -- верхняя граница — 365: иначе «храним вечно» превращается в счёт за Storage.
  retention_days int not null default 30
    constraint agentops_projects_retention_check
    check (retention_days between 1 and 365),

  -- Доля принимаемых успешных событий. Ошибки и платежи не сэмплируются.
  sampling_rate numeric(5, 4) not null default 1
    constraint agentops_projects_sampling_check
    check (sampling_rate > 0 and sampling_rate <= 1),

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  -- Проект либо наш и без владельца, либо клиентский и с владельцем.
  -- «Беспризорный» tenant-проект дал бы данные, которые некому показать.
  constraint agentops_projects_owner_check
    check (
      (kind = 'first_party' and account_id is null)
      or (kind = 'tenant' and account_id is not null)
    )
);

comment on table public.agentops_projects is
  'Тенантский проект AgentOps: источник трафика. first_party — наш (mono-main), tenant — клиентский.';
comment on column public.agentops_projects.sampling_rate is
  'Доля принимаемых успешных событий; ошибки и платежи принимаются всегда.';
comment on column public.agentops_projects.retention_days is
  'Срок хранения сырых событий проекта. Верхняя граница 365 — защита от «храним вечно».';

create unique index if not exists agentops_projects_slug_uidx
  on public.agentops_projects (slug);

create index if not exists agentops_projects_account_created_idx
  on public.agentops_projects (account_id, created_at desc)
  where account_id is not null;

/* --------------------------- 2. Ключи ingest ------------------------------- */

create table if not exists public.agentops_ingest_keys (
  id uuid primary key default gen_random_uuid(),

  project_id uuid not null
    references public.agentops_projects (id) on delete cascade,

  label text not null default ''
    constraint agentops_ingest_keys_label_check
    check (char_length(label) <= 80),

  -- Публичная часть ключа для показа в UI и поиска: `aops_live_ab12cd`.
  key_prefix text not null
    constraint agentops_ingest_keys_prefix_check
    check (key_prefix ~ '^aops_live_[A-Za-z0-9_-]{6,16}$'),

  -- SHA-256 полного ключа. Сам секрет в БД не хранится: утечка дампа не даёт
  -- возможности писать события в чужие проекты.
  key_hash text not null
    constraint agentops_ingest_keys_hash_check
    check (char_length(key_hash) = 64),

  scopes text[] not null default array['ingest']::text[]
    constraint agentops_ingest_keys_scopes_check
    check (scopes <@ array['ingest', 'read']::text[]),

  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);

comment on table public.agentops_ingest_keys is
  'Ключи приёма событий: в БД только SHA-256 и префикс. Секрет показывается один раз при выдаче.';
comment on column public.agentops_ingest_keys.key_prefix is
  'Публичная часть ключа (aops_live_xxxxxx) для UI и поиска; не секрет.';

create unique index if not exists agentops_ingest_keys_prefix_uidx
  on public.agentops_ingest_keys (key_prefix);

create index if not exists agentops_ingest_keys_project_created_idx
  on public.agentops_ingest_keys (project_id, created_at desc);

/* ------------------------------ 3. Агенты ---------------------------------- */

create table if not exists public.agentops_agent_actors (
  id uuid primary key default gen_random_uuid(),

  project_id uuid not null
    references public.agentops_projects (id) on delete cascade,

  -- Нормализованный ключ: `id:<x-agent-id>` | `name:<operator>|<name>` |
  -- `sig:<host>` | `wallet:<chain>:<address>` (Phase 1). Внутри проекта уникален.
  identity_key text not null
    constraint agentops_agent_actors_key_check
    check (char_length(identity_key) between 1 and 200),

  display_name text not null default ''
    constraint agentops_agent_actors_display_check
    check (char_length(display_name) <= 120),

  claimed_name text
    constraint agentops_agent_actors_claimed_check
    check (claimed_name is null or char_length(claimed_name) <= 120),

  operator text
    constraint agentops_agent_actors_operator_check
    check (operator is null or char_length(operator) <= 160),

  framework text
    constraint agentops_agent_actors_framework_check
    check (framework is null or char_length(framework) <= 80),

  -- Максимальный доказанный уровень: claim (1) в Phase 0, дальше — выше.
  trust_tier smallint not null default 1
    constraint agentops_agent_actors_tier_check
    check (trust_tier between 0 and 4),

  identity_source text not null default 'claim'
    constraint agentops_agent_actors_source_check
    check (
      identity_source in (
        'claim', 'signature_unverified', 'wallet', 'first_party', 'inferred'
      )
    ),

  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now(),

  constraint agentops_agent_actors_project_key_key
    unique (project_id, identity_key)
);

comment on table public.agentops_agent_actors is
  'Измерение «агент»: одна строка на identity_key внутри проекта. Слияние акторов — ручное, Phase 2.';
comment on column public.agentops_agent_actors.identity_key is
  'Нормализованный ключ identity (id:/name:/sig:/wallet:). Уникален внутри проекта.';
comment on column public.agentops_agent_actors.trust_tier is
  'Доказанный уровень доверия 0–4. Claim с провода не поднимает выше 1.';

create index if not exists agentops_agent_actors_project_last_idx
  on public.agentops_agent_actors (project_id, last_seen_at desc);

/* ------------------------------ 4. События --------------------------------- */

create table if not exists public.agentops_events (
  id uuid primary key default gen_random_uuid(),

  project_id uuid not null
    references public.agentops_projects (id) on delete cascade,

  -- Ключ идемпотентности клиента. Повторный батч не создаёт вторую строку.
  event_id text not null
    constraint agentops_events_event_id_check
    check (char_length(event_id) between 1 and 96),

  occurred_at timestamptz not null,
  received_at timestamptz not null default now(),

  -- Путь без query: query может содержать PII (email в параметрах поиска).
  route text not null default ''
    constraint agentops_events_route_check
    check (char_length(route) <= 500),

  method text not null default 'POST'
    constraint agentops_events_method_check
    check (char_length(method) between 1 and 12),

  status_code int not null
    constraint agentops_events_status_check
    check (status_code between 100 and 599),

  -- Денормализация: агрегаты не должны считать `case` на миллионах строк.
  status_class text not null
    constraint agentops_events_status_class_check
    check (status_class in ('1xx', '2xx', '3xx', '4xx', '5xx')),

  latency_ms int
    constraint agentops_events_latency_check
    check (latency_ms is null or latency_ms between 0 and 600000),

  agent_actor_id uuid
    references public.agentops_agent_actors (id) on delete set null,

  identity_tier smallint not null default 0
    constraint agentops_events_identity_tier_check
    check (identity_tier between 0 and 4),

  identity_source text not null default 'none'
    constraint agentops_events_identity_source_check
    check (
      identity_source in (
        'none', 'claim', 'signature_unverified', 'wallet', 'first_party', 'inferred'
      )
    ),

  -- Только allowlist-поля identity, ≤ 4 КБ. Сырые заголовки целиком — нет.
  raw_claims jsonb
    constraint agentops_events_claims_size_check
    check (raw_claims is null or pg_column_size(raw_claims) <= 4096),

  user_agent text
    constraint agentops_events_user_agent_check
    check (user_agent is null or char_length(user_agent) <= 300),

  -- Хеш, а не IP: для «уникальных визитов» достаточно, для идентификации — нет.
  ip_hash text
    constraint agentops_events_ip_hash_check
    check (ip_hash is null or char_length(ip_hash) <= 64),

  country text
    constraint agentops_events_country_check
    check (country is null or char_length(country) = 2),

  request_id text
    constraint agentops_events_request_id_check
    check (request_id is null or char_length(request_id) <= 128),

  -- W3C trace-id: связка с трассировкой клиента, если он её прислал.
  trace_id text
    constraint agentops_events_trace_id_check
    check (trace_id is null or char_length(trace_id) <= 64),

  session_id text
    constraint agentops_events_session_id_check
    check (session_id is null or char_length(session_id) <= 128),

  payment_rail text not null default 'none'
    constraint agentops_events_payment_rail_check
    check (payment_rail in ('x402', 'none')),

  payment_status text not null default 'none'
    constraint agentops_events_payment_status_check
    check (payment_status in ('settled', 'failed', 'required', 'none')),

  -- Для failed сумма — объявленная цена, для settled — фактическое списание.
  -- Выручку считать только по payment_status = 'settled'.
  amount_usd numeric(20, 6)
    constraint agentops_events_amount_check
    check (amount_usd is null or amount_usd >= 0),

  asset text
    constraint agentops_events_asset_check
    check (asset is null or char_length(asset) <= 16),

  network text
    constraint agentops_events_network_check
    check (network is null or char_length(network) <= 64),

  tx_hash text
    constraint agentops_events_tx_hash_check
    check (tx_hash is null or char_length(tx_hash) <= 128),

  payer text
    constraint agentops_events_payer_check
    check (payer is null or char_length(payer) <= 66),

  -- Нормализованный класс отказа для Pareto. Свободный текст — в error_detail.
  decline_code text
    constraint agentops_events_decline_check
    check (
      decline_code is null
      or decline_code in (
        'auth_invalid', 'payment_required', 'insufficient_funds',
        'invalid_signature', 'expired_authorization', 'rate_limited',
        'validation', 'not_found', 'conflict', 'upstream_5xx', 'timeout',
        'policy_blocked', 'client_canceled', 'unknown'
      )
    ),

  error_detail text
    constraint agentops_events_error_detail_check
    check (error_detail is null or char_length(error_detail) <= 500),

  -- Стоимость вызова для клиента (LLM/инфраструктура), если он её присылает.
  cost_usd numeric(20, 6)
    constraint agentops_events_cost_check
    check (cost_usd is null or cost_usd >= 0),

  meta jsonb
    constraint agentops_events_meta_size_check
    check (meta is null or pg_column_size(meta) <= 8192)
);

comment on table public.agentops_events is
  'Единый факт-стол запросов AgentOps. Не книга денег: settle и tx остаются в x402_payments.';
comment on column public.agentops_events.status_class is
  'Денормализованный класс статуса для агрегатов: 1xx–5xx.';
comment on column public.agentops_events.identity_tier is
  'Уровень доверия identity 0–4. Claim с провода не поднимает выше 1.';
comment on column public.agentops_events.amount_usd is
  'settled — списание; failed — объявленная цена. Выручка только по settled.';
comment on column public.agentops_events.decline_code is
  'Нормализованная причина отказа для Pareto; свободный текст — в error_detail.';

-- Идемпотентность клиента: один event_id — одна строка в проекте.
create unique index if not exists agentops_events_project_event_uidx
  on public.agentops_events (project_id, event_id);

-- Основной экран: «свежие сверху» внутри проекта.
create index if not exists agentops_events_project_time_idx
  on public.agentops_events (project_id, occurred_at desc);

-- Топ агентов и карточка агента.
create index if not exists agentops_events_project_actor_time_idx
  on public.agentops_events (project_id, agent_actor_id, occurred_at desc)
  where agent_actor_id is not null;

-- Pareto отказов.
create index if not exists agentops_events_project_decline_time_idx
  on public.agentops_events (project_id, decline_code, occurred_at desc)
  where decline_code is not null;

-- Платежи/выручка и settle rate.
create index if not exists agentops_events_project_payment_time_idx
  on public.agentops_events (project_id, payment_status, occurred_at desc)
  where payment_status <> 'none';

-- Поиск по request_id: связка платежа, события и лога.
create index if not exists agentops_events_project_request_idx
  on public.agentops_events (project_id, request_id)
  where request_id is not null;

/* ------------------------------- 5. Доступ -------------------------------- */

-- Политик нет: браузер в Supabase не ходит, сервер работает под service_role.
-- Явные revoke/grant — второй барьер, как в 019, 106, 126, 129.
alter table public.agentops_projects    enable row level security;
alter table public.agentops_ingest_keys enable row level security;
alter table public.agentops_agent_actors enable row level security;
alter table public.agentops_events      enable row level security;

revoke all on public.agentops_projects    from public, anon, authenticated;
revoke all on public.agentops_ingest_keys from public, anon, authenticated;
revoke all on public.agentops_agent_actors from public, anon, authenticated;
revoke all on public.agentops_events      from public, anon, authenticated;

grant all on public.agentops_projects    to service_role;
grant all on public.agentops_ingest_keys to service_role;
grant all on public.agentops_agent_actors to service_role;
grant all on public.agentops_events      to service_role;

commit;

-- Самозапись в журнал (соглашение 042/105+): без неё сторож объявит миграцию
-- неприменённой. Строка после commit — «файл применён», а не часть DDL.
insert into public.applied_migrations (version, name)
values ('130', '130_agentops_foundation')
on conflict (version) do nothing;

-- Проверка после выполнения:
--
--   select to_regclass('public.agentops_projects'),
--          to_regclass('public.agentops_ingest_keys'),
--          to_regclass('public.agentops_agent_actors'),
--          to_regclass('public.agentops_events');
--   -- ожидаем четыре имени, не NULL
--
--   select relname, relrowsecurity from pg_class
--    where relname like 'agentops_%' order by relname;
--   -- ожидаем relrowsecurity = true у всех четырёх таблиц
--
--   select indexname from pg_indexes
--    where tablename = 'agentops_events' order by indexname;
--   -- ожидаем pkey, project_event_uidx, project_time_idx,
--   --         project_actor_time_idx, project_decline_time_idx,
--   --         project_payment_time_idx, project_request_idx
--
--   select version, name from public.applied_migrations where version = '130';
--   -- ожидаем 130 | 130_agentops_foundation
--
--   -- Повторный прогон файла: без ошибок, дублей нет (idempotent).
