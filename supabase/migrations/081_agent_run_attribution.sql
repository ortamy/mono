-- ─────────────────────────────────────────────────────────────────────────────
-- 081: атрибуция прогонов и артефактов тенанту.
--
-- Зачем. До маркетплейса агентов запускал админ, и `agent_runs` не знал аккаунта:
-- отчёт был историей роли, а не клиента. Как только агент «куплен», без
-- account_id нельзя ни посчитать квоту «5 аудитов в месяц», ни показать «Мои
-- запуски», ни изолировать артефакты одного тенанта от другого.
--
-- `agent_runs`:
--   • account_id — чей это прогон (NULL у внутренних/админских);
--   • product_id — какой товар маркетплейса исполнялся (NULL у админских);
--   • tier — каким тарифом (NULL у админских);
--   • source — admin | marketplace | test. Квоты считают только marketplace,
--     тестовые выдачи не съедают лимит клиента.
--
-- `agent_artifacts`:
--   • account_id / product_id — владелец артефакта;
--   • глобальный UNIQUE (artifact_key, version) заменяется на два частичных:
--     с account_id и без. Иначе артефакт одного тенанта с тем же ключом
--     столкнулся бы с артефактом другого (ключ включает хост, но это не гарантия).
--
-- Миграция только добавляет nullable-колонки и индексы: существующие строки
-- получают NULL/default, данные не переписываются.
-- ─────────────────────────────────────────────────────────────────────────────

begin;

-- ── 1. Прогоны ───────────────────────────────────────────────────────────────

alter table public.agent_runs
  add column if not exists account_id uuid references public.accounts (id) on delete set null;
alter table public.agent_runs
  add column if not exists product_id uuid references public.marketplace_products (id) on delete set null;
alter table public.agent_runs
  add column if not exists tier text;
alter table public.agent_runs
  add column if not exists source text not null default 'admin';

-- Повторный запуск не должен падать на существующем ограничении.
alter table public.agent_runs drop constraint if exists agent_runs_tier_check;
alter table public.agent_runs
  add constraint agent_runs_tier_check
  check (tier is null or tier in ('standard', 'mindful', 'super-smart'));

alter table public.agent_runs drop constraint if exists agent_runs_source_check;
alter table public.agent_runs
  add constraint agent_runs_source_check
  check (source in ('admin', 'marketplace', 'test'));

-- Квота «N запусков в месяц» читает именно эту выборку.
create index if not exists agent_runs_account_product_created_idx
  on public.agent_runs (account_id, product_id, created_at desc)
  where account_id is not null;

comment on column public.agent_runs.account_id is
  'Тенант прогона. NULL — внутренний запуск студии или админский прогон без клиента.';
comment on column public.agent_runs.source is
  'admin — запуск из админки; marketplace — платный/установленный запуск; test — песочница, в квоты не входит.';

-- ── 2. Артефакты ─────────────────────────────────────────────────────────────

alter table public.agent_artifacts
  add column if not exists account_id uuid references public.accounts (id) on delete set null;
alter table public.agent_artifacts
  add column if not exists product_id uuid references public.marketplace_products (id) on delete set null;

-- Старый глобальный unique снимаем: он не даёт двум тенантам иметь одну версию
-- ключа, хотя ключ у них разный по смыслу.
alter table public.agent_artifacts
  drop constraint if exists agent_artifacts_key_version_key;

create unique index if not exists agent_artifacts_account_key_version_uidx
  on public.agent_artifacts (account_id, artifact_key, version)
  where account_id is not null;

create unique index if not exists agent_artifacts_global_key_version_uidx
  on public.agent_artifacts (artifact_key, version)
  where account_id is null;

create index if not exists agent_artifacts_account_created_idx
  on public.agent_artifacts (account_id, created_at desc)
  where account_id is not null;

comment on column public.agent_artifacts.account_id is
  'Владелец артефакта. NULL — артефакт студии; у клиентских пакетов обязан быть заполнен.';

commit;

-- Самозапись в журнал (соглашение 042).
insert into public.applied_migrations (version, name)
values ('081', '081_agent_run_attribution')
on conflict (version) do nothing;

-- Проверка после выполнения:
--   select column_name, data_type from information_schema.columns
--   where table_schema = 'public' and table_name = 'agent_runs'
--     and column_name in ('account_id','product_id','tier','source');
--   select indexname from pg_indexes where tablename = 'agent_artifacts';
