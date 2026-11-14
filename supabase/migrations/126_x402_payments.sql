-- ────────────────────────────────────────────────────────────────────────────
-- 126: журнал x402-платежей (`x402_payments`).
--
-- Зачем. Платный роут `/api/ai-search/audit/paid` до этой миграции не писал
-- ничего: ни факта оплаты, ни плательщика, ни суммы, ни tx. В отчёте
-- `reports/X402_PHASE2_2026-11-13.md` это названо сознательным решением
-- («БД не трогаем»), но в `reports/marketplace/INTERNAL_CAPABILITIES_AUDIT.md`
-- тот же факт назван главным коммерческим пробелом: без журнала нельзя ни
-- посчитать агентскую выручку, ни отличить «агенты не приходят» от
-- «агенты приходят, но settle падает».
--
-- Что здесь:
--   1. Таблица `x402_payments` — одна строка на попытку оплаты.
--   2. Уникальный индекс по `tx_hash` — повторный settle того же платежа не
--      создаёт вторую строку (сравнение с null не конфликтует, поэтому частичный
--      индекс: неудачные попытки tx_hash не имеют и живут спокойно).
--   3. RLS включён без политик: читает и пишет только `service_role` (сервер),
--      как в 003/123. Anon-ключ в браузер не попадает.
--
-- Семантика полей:
--   • `status = 'success'` — деньги списаны, `tx_hash` есть, `amount` — это
--     фактически сеттленная сумма в единицах USDC (`numeric(20,6)`, 6 знаков);
--   • `status = 'failed'` — платежа не было: либо settle отменился, либо
--     обработчик упал и SDK отменил settlement (`reason: handler_failed`).
--     `amount` в такой строке — объявленная цена вызова, а не списание;
--     выручку считать только по `status = 'success'`.
--
-- Почему 126: последний занятый номер — `125_admin_chat_team_of_three.sql`;
-- `applied_migrations.version` — первичный ключ, две «126» сломали бы журнал.
-- Миграции 105+ регистрируют себя сами, поэтому в бэкфилл 042 строка не нужна.
--
-- Применять вручную: `supabase db push` или SQL-редактор, после 125.
-- ────────────────────────────────────────────────────────────────────────────

begin;

create table if not exists public.x402_payments (
  id           bigserial primary key,
  service_id   text            not null,
  amount       numeric(20, 6)  not null default 0,
  asset        text            not null default 'USDC',
  tx_hash      text,
  status       text            not null,
  payer        text,
  error_reason text,
  created_at   timestamptz     not null default now(),

  constraint x402_payments_status_check check (status in ('success', 'failed'))
);

-- Один и тот же settle (tx) не должен попадать в журнал дважды: ретрай клиента
-- с той же подписью или гонка двух запросов дадут 23505, а не вторую строку.
create unique index if not exists x402_payments_tx_hash_uidx
  on public.x402_payments (tx_hash)
  where tx_hash is not null;

-- Журнал читают «свежие сверху»: admin-метрики и подсчёт выручки за период.
create index if not exists x402_payments_created_at_idx
  on public.x402_payments (created_at desc);

-- Когортный разрез «сколько уникальных плательщиков» — главный KPI B2A.
create index if not exists x402_payments_payer_idx
  on public.x402_payments (payer)
  where status = 'success';

comment on table public.x402_payments is
  'Журнал x402-платежей платного AEO-аудита: одна строка на попытку (success — списано, failed — нет).';

comment on column public.x402_payments.service_id is
  'Логический SKU; сейчас единственный — aeo.audit.paid.';
comment on column public.x402_payments.amount is
  'USDC, 6 знаков. Для failed — объявленная цена, а не списание.';
comment on column public.x402_payments.error_reason is
  'Причина отказа: errorReason фасилитатора или handler_failed:<HTTP-статус>.';

alter table public.x402_payments enable row level security;

commit;

-- Самозапись в журнал (соглашение 042/105+): после commit, потому что строка
-- журнала — факт «файл применён» и не должна откатываться вместе с DDL.
insert into public.applied_migrations (version, name)
values ('126', '126_x402_payments')
on conflict (version) do nothing;

-- Проверка после выполнения:
--
--   select column_name, data_type, is_nullable
--   from information_schema.columns
--   where table_schema = 'public' and table_name = 'x402_payments'
--   order by ordinal_position;
--   -- ожидаем 9 колонок: id, service_id, amount, asset, tx_hash, status,
--   -- payer, error_reason, created_at
--
--   select indexname from pg_indexes where tablename = 'x402_payments';
--   -- ожидаем четыре записи: pkey, x402_payments_tx_hash_uidx,
--   -- x402_payments_created_at_idx, x402_payments_payer_idx
--
--   select version, name from public.applied_migrations where version = '126';
--   -- ожидаем 126 | 126_x402_payments
--
--   -- Повторный прогон файла: без ошибок, дублей нет (idempotent).
