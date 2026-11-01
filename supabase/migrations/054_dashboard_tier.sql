-- ────────────────────────────────────────────────────────────────────────────
-- 054: сегмент кабинета — SMB / Mid-Market / Enterprise.
--
-- Зачем отдельная колонка, а не новый тариф: `accounts.plan` — это биллинг
-- (free/start/growth/enterprise), а сегмент — это то, какой кабинет человек
-- видит. Сегодня они совпадают случайно: тариф `enterprise` ($199 «Премиум»)
-- включает демо-консоль Control Plane, хотя настоящий Enterprise — это контракт
-- Agent OS/ARGUS, а Mid-Market вообще не смоделирован. Смешивать сегмент с
-- тарифом значит менять оплату при каждой продуктовой правке.
--
-- Почему nullable, а не `not null default 'smb'`: пустое значение означает
-- «вывести из тарифа» (lib/accounts/types.ts, dashboardTierOf). Так миграция
-- безопасна для уже работающих баз: старые строки не переписываются, а
-- enterprise-аккаунты продолжают видеть свой кабинет. Явный сегмент ставит
-- администратор (SQL или админка), когда клиент подписал контракт Agent OS.
--
-- Скрипт идемпотентный: повторный запуск не меняет данные и не падает.
-- ────────────────────────────────────────────────────────────────────────────

alter table public.accounts
  add column if not exists dashboard_tier text;

-- Ограничение пересоздаём, чтобы повторный запуск не падал на
-- «constraint already exists» и чтобы список значений был в одном месте.
alter table public.accounts drop constraint if exists accounts_dashboard_tier_check;
alter table public.accounts
  add constraint accounts_dashboard_tier_check
  check (dashboard_tier is null or dashboard_tier in ('smb', 'mid', 'enterprise'));

comment on column public.accounts.dashboard_tier is
  'Сегмент кабинета: smb | mid | enterprise. NULL — вывести из plan (enterprise → enterprise, остальное → smb).';

-- Выборка «кто в каком кабинете» — редкая, но полный индекс по text дешёвый.
create index if not exists accounts_dashboard_tier_idx
  on public.accounts (dashboard_tier)
  where dashboard_tier is not null;

-- Самозапись в журнал миграций (соглашение 042).
insert into public.applied_migrations (version, name)
values ('054', '054_dashboard_tier')
on conflict (version) do nothing;

-- Проверка после выполнения:
--   select dashboard_tier, count(*) from public.accounts group by 1 order by 1;
--   select column_name from information_schema.columns
--   where table_schema = 'public' and table_name = 'accounts'
--     and column_name = 'dashboard_tier';
