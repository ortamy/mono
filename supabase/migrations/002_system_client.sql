-- Системный клиент для chat_logs.
--
-- /api/widget/chat пишет в chat_logs сообщения, чей api_key не найден. Раньше
-- туда уходил client_id: null, но колонка не nullable (и, вероятно, ссылается
-- на clients.id), поэтому вставка падала и следы перебора ключей терялись.
--
-- Строка ниже — владелец таких сообщений: id совпадает с SYSTEM_CLIENT_ID в
-- app/api/widget/chat/route.ts. Домен пустой, статус active: клиент служебный,
-- виджет от его имени не отвечает, поэтому подписка и домен ни на что не влияют.
--
-- Выполнить один раз в Supabase SQL Editor вместе с остальными миграциями.

insert into public.clients (id, name, domain, api_key, status)
values (
  '00000000-0000-0000-0000-000000000000',
  'system',
  '',
  'system_internal',
  'active'
)
on conflict (id) do nothing;
