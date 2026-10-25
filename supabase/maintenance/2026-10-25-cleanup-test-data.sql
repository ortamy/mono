-- Одноразовая очистка тестовых данных перед запуском.
-- Дата: 2026-10-25. Это НЕ миграция: выполнять вручную в Supabase SQL Editor.
--
-- Что удаляется:
--   * self-serve аккаунты smoke*/probe*/demo* и всё, что на них ссылается
--     (сессии, журнал диалогов, платежи, заявки, записи audit log);
--   * тестовые сообщения виджета у локального demo-клиента
--     (clients.domain = 'localhost' или api_key вида sk_test_*).
--
-- Что НЕ удаляется:
--   * clients + knowledge_base demo-клиента Dental House — это витрина,
--     нужная для /demo/dental-house и проверки виджета;
--   * parser_findings — результаты парсера, к тестовым пользователям не относятся.
--
-- Перед запуском сохраните бэкап (Supabase → Database → Backups или
-- `select * from ... where ...` в CSV). Транзакция ниже откатится при ошибке.

begin;

create temp table test_accounts on commit drop as
select id, email
from public.accounts
where email ilike 'smoke%'
   or email ilike 'probe%'
   or email ilike 'demo%';

create temp table test_clients on commit drop as
select id, name, api_key
from public.clients
where domain = 'localhost'
   or api_key like 'sk_test_%';

-- 1. Зависимые таблицы: сначала они, потом accounts.
delete from public.account_chat_logs
where client_id in (select id from test_accounts);

delete from public.account_sessions
where account_id in (select id from test_accounts);

delete from public.payments
where account_id in (select id from test_accounts);

delete from public.leads
where account_id in (select id from test_accounts);

delete from public.admin_actions
where entity_type = 'account'
  and entity_id in (select id from test_accounts);

-- 2. Сами аккаунты.
delete from public.accounts
where id in (select id from test_accounts);

-- 3. Тестовые сообщения legacy-виджета (chat_logs ссылается на clients).
delete from public.chat_logs
where client_id in (select id from test_clients);

commit;

-- Проверка после выполнения: все счётчики, кроме clients/knowledge_base,
-- должны быть нулевыми.
select 'accounts' as table_name, count(*) as rows from public.accounts
union all
select 'account_sessions', count(*) from public.account_sessions
union all
select 'account_chat_logs', count(*) from public.account_chat_logs
union all
select 'leads', count(*) from public.leads
union all
select 'payments', count(*) from public.payments
union all
select 'admin_actions', count(*) from public.admin_actions
union all
select 'chat_logs', count(*) from public.chat_logs
union all
select 'clients', count(*) from public.clients
union all
select 'knowledge_base', count(*) from public.knowledge_base;
