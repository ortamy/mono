-- 096: доставка письма «оплата получена» для гостевых AEO-счетов (Resend).
--
-- Зачем отдельная миграция, а не 095: `email_sent_at` там заведён «на будущее»,
-- но доставке нужны ещё состояние попытки и lease. Без lease вебхук (`after()`)
-- и cron-свип могли бы отправить два письма одновременно; без `email_attempts`
-- сломанный адрес ретраился бы бесконечно; без `email_last_error` ошибку не
-- видно ни в БД, ни в поддержке.
--
-- Что сознательно НЕ вводится: отдельная outbox-таблица. Письмо одно на
-- сессию, и сама сессия — это «долг по письму»
-- (`status = 'paid' and email_sent_at is null`). Outbox понадобится, когда
-- видов писем станет 3+ (отчёт готов, напоминание, чек подписки).
--
-- Идемпотентно: повторный запуск не удаляет данные. Применять после 095.

begin;

-- ── 1. Состояние доставки ───────────────────────────────────────────────────

alter table public.aeo_checkout_sessions
  add column if not exists email_attempts int not null default 0;
alter table public.aeo_checkout_sessions
  add column if not exists email_last_error text;
alter table public.aeo_checkout_sessions
  add column if not exists email_locked_until timestamptz;
alter table public.aeo_checkout_sessions
  add column if not exists email_provider_id text;

comment on column public.aeo_checkout_sessions.email_attempts is
  'Сколько попыток доставки письма уже сделано. Растёт на claim, а не на успех: сломанный адрес не ретраится вечно.';
comment on column public.aeo_checkout_sessions.email_last_error is
  'Последняя ошибка Resend (обрезана до 500 символов). Для поддержки и отладки, не для UI.';
comment on column public.aeo_checkout_sessions.email_locked_until is
  'Lease воркера: пока значение в будущем, второй воркер письмо не возьмёт. Истёк — свип повторит.';
comment on column public.aeo_checkout_sessions.email_provider_id is
  'id письма у провайдера (Resend). По нему ищут доставку в дашборде.';

alter table public.aeo_checkout_sessions
  drop constraint if exists aeo_checkout_sessions_email_attempts_check;
alter table public.aeo_checkout_sessions
  add constraint aeo_checkout_sessions_email_attempts_check
  check (email_attempts >= 0);

-- ── 2. Срез для свипа ───────────────────────────────────────────────────────
--
-- Частичный индекс: историю отправленных писем он не хранит, поэтому не
-- раздувается со временем. Условие совпадает с запросом
-- `listPaidEmailBacklog` в lib/payments/checkout.ts.

create index if not exists aeo_checkout_sessions_email_backlog_idx
  on public.aeo_checkout_sessions (paid_at)
  where status = 'paid' and email_sent_at is null;

commit;

-- ── 3. Самозапись в журнал (соглашение 042) ─────────────────────────────────
--
-- После commit: журнал — служебный факт «файл применён», его строка не должна
-- откатываться вместе с DML. on conflict держит повторный запуск безопасным.

insert into public.applied_migrations (version, name)
values ('096', '096_email_delivery')
on conflict (version) do nothing;

-- Проверка после применения:
--   select column_name, data_type from information_schema.columns
--     where table_name = 'aeo_checkout_sessions'
--       and column_name like 'email%' order by column_name;
--   select indexname from pg_indexes
--     where tablename = 'aeo_checkout_sessions'
--       and indexname = 'aeo_checkout_sessions_email_backlog_idx';
