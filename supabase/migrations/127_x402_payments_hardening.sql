-- ────────────────────────────────────────────────────────────────────────────
-- 127: целостность журнала x402 (`x402_payments`).
--
-- Зачем. 126 создала журнал, но оставила четыре дыры в учёте:
--   1. уникальный индекс по `tx_hash` покрывал ВСЕ статусы. SDK легально
--      возвращает `success:false` + `transaction` (`settlement_pending`), и
--      последующий успешный settle того же tx получал 23505 → строка `success`
--      терялась, выручка недоучитывалась навсегда;
--   2. `status = 'success'` с `tx_hash IS NULL` ничем не запрещён — такие
--      строки не дедуплицируются и раздувают выручку;
--   3. нет лимитов длины у `tx_hash`/`payer`/`error_reason` — мусор от
--      фасилитатора попадёт в экспорт/UI;
--   4. права не зафиксированы явно: работает только RLS без политик, а второй
--      барьер (revoke/grant) держится на 004. Как в 121/122, фиксируем оба.
--
-- Плюс задел под идемпотентность (`payload_hash`): полный write-ahead журнал
-- (onBeforeSettle/onAfterSettle) — отдельный шаг; колонка и уникальный индекс
-- безопасны и пусты, пока её никто не пишет.
--
-- Идемпотентна: if not exists / do-блоки / on conflict. Обратима вручную:
--   drop index public.x402_payments_tx_hash_success_uidx;
--   drop index public.x402_payments_payload_hash_uidx;
--   alter table public.x402_payments drop column network, drop column payload_hash;
--   (ограничения — drop constraint по именам; индексы 126 можно вернуть as is)
-- ────────────────────────────────────────────────────────────────────────────

begin;

alter table public.x402_payments
  add column if not exists network text,
  add column if not exists payload_hash text;

-- `failed` + tx (`settlement_pending`) больше не блокирует `success` того же tx.
drop index if exists public.x402_payments_tx_hash_uidx;
create unique index if not exists x402_payments_tx_hash_success_uidx
  on public.x402_payments (tx_hash)
  where status = 'success' and tx_hash is not null;

-- Идемпотентность по подписи: два ретрая одного PaymentPayload = одна строка.
create unique index if not exists x402_payments_payload_hash_uidx
  on public.x402_payments (payload_hash)
  where payload_hash is not null;

-- CHECK-и добавляем как NOT VALID: старые строки не блокируют миграцию, новые —
-- проверяются. Валидация истории — отдельным решением владельца данных.
do $$
begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.x402_payments'::regclass and conname = 'x402_payments_success_has_tx') then
    alter table public.x402_payments
      add constraint x402_payments_success_has_tx
      check (status <> 'success' or tx_hash is not null) not valid;
  end if;

  if not exists (select 1 from pg_constraint where conrelid = 'public.x402_payments'::regclass and conname = 'x402_payments_tx_len') then
    alter table public.x402_payments
      add constraint x402_payments_tx_len
      check (tx_hash is null or char_length(tx_hash) between 1 and 128) not valid;
  end if;

  if not exists (select 1 from pg_constraint where conrelid = 'public.x402_payments'::regclass and conname = 'x402_payments_payer_len') then
    alter table public.x402_payments
      add constraint x402_payments_payer_len
      check (payer is null or char_length(payer) between 1 and 66) not valid;
  end if;

  if not exists (select 1 from pg_constraint where conrelid = 'public.x402_payments'::regclass and conname = 'x402_payments_reason_len') then
    alter table public.x402_payments
      add constraint x402_payments_reason_len
      check (error_reason is null or char_length(error_reason) <= 500) not valid;
  end if;

  if not exists (select 1 from pg_constraint where conrelid = 'public.x402_payments'::regclass and conname = 'x402_payments_payload_hash_len') then
    alter table public.x402_payments
      add constraint x402_payments_payload_hash_len
      check (payload_hash is null or char_length(payload_hash) between 16 and 128) not valid;
  end if;
end $$;

-- Два барьера, как в 121/122: RLS включён в 126, права фиксируем здесь.
revoke all on public.x402_payments from public, anon, authenticated;
grant all on public.x402_payments to service_role;
grant usage, select on sequence public.x402_payments_id_seq to service_role;

comment on column public.x402_payments.network is
  'Сеть settlement (eip155:8453/84532). Заполняется, когда фасилитатор её вернул.';
comment on column public.x402_payments.payload_hash is
  'SHA-256 PaymentPayload для дедупликации ретраев; задел под write-ahead журнал.';

commit;

-- Самозапись в журнал (соглашение 042/105+): после commit, чтобы строка не
-- откатывалась вместе с DDL.
insert into public.applied_migrations (version, name)
values ('127', '127_x402_payments_hardening')
on conflict (version) do nothing;

-- Проверка после выполнения:
--
--   select indexname from pg_indexes where tablename = 'x402_payments';
--   -- ожидаем: pkey, x402_payments_tx_hash_success_uidx,
--   --         x402_payments_payload_hash_uidx, created_at_idx, payer_idx
--
--   select conname, convalidated from pg_constraint
--   where conrelid = 'public.x402_payments'::regclass order by conname;
--   -- ожидаем 5 CHECK (convalidated = false) + status check
--
--   select version, name from public.applied_migrations where version = '127';
--   -- ожидаем 127 | 127_x402_payments_hardening
--
--   -- Повторный прогон файла: без ошибок, дублей нет (idempotent).
