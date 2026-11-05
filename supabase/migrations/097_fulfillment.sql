-- 097: выполнение гостевых AEO-счетов — на что опирается воронка.
--
-- Зачем миграция, если `fulfilled_at` уже есть в 095:
--   1. Колонка нужна как явный контракт раздела «Воронки»: отметку ставит
--      оператор кнопкой, и без неё этап «аудит выдан» не измеряется вообще.
--      `add column if not exists` делает файл самодостаточным: он не падает на
--      базе, где 095 когда-то применили не полностью.
--   2. Индекс под запрос «оплаченные, но не выданные»: воронка и сигнал SLA
--      каждый раз считают `status = 'paid' AND fulfilled_at IS NULL`. На
--      росте строк это самый частый фильтр раздела.
--
-- Что НЕ делает: не трогает `payments` и не пишет выручку. Разовая услуга
-- AEO остаётся операционным реестром (`095`, п.1), а не подпиской.
--
-- Скрипт идемпотентный: повторный запуск не падает и не создаёт второй индекс.

begin;

alter table public.aeo_checkout_sessions
  add column if not exists fulfilled_at timestamptz;

comment on column public.aeo_checkout_sessions.fulfilled_at is
  'Когда оператор сдал аудит. NULL — ещё не выдан; ставится вручную из раздела «Воронки».';

-- Частичный индекс: индексируем только оплаченные счета. Неоплаченные строки в
-- этом индексе бесполезны, а место занимают.
create index if not exists aeo_checkout_sessions_status_fulfilled_idx
  on public.aeo_checkout_sessions (status, fulfilled_at)
  where status = 'paid';

commit;

-- ── Самозапись в журнал (соглашение 042) ────────────────────────────────────
--
-- После commit: строка журнала — служебный факт «файл применён», она не должна
-- откатываться вместе с DML. on conflict держит повторный запуск безопасным.

insert into public.applied_migrations (version, name)
values ('097', '097_fulfillment')
on conflict (version) do nothing;

-- Проверка после применения:
--   select column_name, data_type, is_nullable
--     from information_schema.columns
--    where table_schema = 'public' and table_name = 'aeo_checkout_sessions'
--      and column_name = 'fulfilled_at';
--   -- ожидаем 1 строку: fulfilled_at / timestamp with time zone / YES
--
--   select indexname, indexdef from pg_indexes
--    where schemaname = 'public' and tablename = 'aeo_checkout_sessions'
--      and indexname = 'aeo_checkout_sessions_status_fulfilled_idx';
--   -- ожидаем 1 строку: (status, fulfilled_at) WHERE status = 'paid'
--
--   select status, count(*) filter (where fulfilled_at is null) as pending
--     from public.aeo_checkout_sessions
--    where status = 'paid'
--    group by status;
--
--   select version, name from public.applied_migrations where version = '097';
