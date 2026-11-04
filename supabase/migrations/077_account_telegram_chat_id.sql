-- ─────────────────────────────────────────────────────────────────────────────
-- 077: Telegram-чат клиента — заявки и HITL должны уходить клиенту, а не студии.
--
-- Зачем: self-serve-аккаунт платит за «заявки в Telegram», но у него не было
-- своего chat_id, поэтому /api/widget/lead отправлял заявку в TELEGRAM_CHAT_ID
-- студии. Для пилотов это решалось JSON-конфигом (telegram_chat_id), для
-- аккаунтов — нет. Колонка закрывает разрыв: id берётся из аккаунта, пустое
-- значение остаётся fallback'ом на общий чат только для локальной разработки.
--
-- Применение: Supabase Dashboard → SQL Editor, вручную. Файл идемпотентен.
-- ─────────────────────────────────────────────────────────────────────────────

alter table public.accounts
  add column if not exists telegram_chat_id text;

comment on column public.accounts.telegram_chat_id is
  'Telegram-чат клиента для заявок и ответов менеджера. NULL — общий TELEGRAM_CHAT_ID студии (fallback, не боевой режим).';

-- Самозапись в журнал (соглашение из 042). Вынесена в конец: строка журнала —
-- служебный факт «файл применён», она не должна откатываться вместе с DDL.
insert into public.applied_migrations (version, name)
values ('077', '077_account_telegram_chat_id')
on conflict (version) do nothing;

-- Проверка после выполнения:
--   select column_name, data_type, is_nullable
--   from information_schema.columns
--   where table_schema = 'public' and table_name = 'accounts'
--     and column_name = 'telegram_chat_id';
--
--   select version, name from public.applied_migrations where version = '077';
