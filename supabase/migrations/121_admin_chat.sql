-- ─────────────────────────────────────────────────────────────────────────────
-- 121: AI Chat в админке — одна переписка основателя с моделью.
--
-- Что здесь:
--   1. `admin_chat_messages` — реплики переписки: роль, текст, время. Ни комнат,
--      ни участников, ни вложений: это MVP, а не War Room.
--   2. Индекс по времени — история читается «последние N по возрастанию» на
--      каждом открытии вкладки и после каждого хода.
--
-- Почему одна таблица, а не `dialogs`/`chat_logs`:
--   • `chat_logs` — журнал клиентских виджетов: привязан к аккаунту, живёт по
--     правилам клиента и не должен смешиваться с внутренними решениями;
--   • эта переписка — рабочий инструмент студии, у неё нет account_id, и
--     удалять её вместе с клиентом нельзя.
--
-- Почему `role` — текст с CHECK, а не enum: значение 'user'/'assistant'
-- зафиксировано контрактом OpenAI, а enum в Postgres потом не расширить без
-- отдельной миграции. CHECK ловит опечатку не хуже, но не мешает добавить роль.
--
-- Почему нет `thread_id`: добавить колонку с дефолтом позже дешевле, чем
-- тащить в MVP пустую сущность, которую никто не использует. Когда появится
-- Phase 5, к таблице добавятся `thread_id`, `agent_id` и `parent_message_id`
-- (ADDITIVE), а `role` останется ролью — именно это сохраняет данные MVP.
--
-- Применять после 120. Скрипт идемпотентный.
-- ─────────────────────────────────────────────────────────────────────────────

begin;

-- ── 1. Сообщения ────────────────────────────────────────────────────────────

create table if not exists public.admin_chat_messages (
  id uuid primary key default gen_random_uuid(),

  -- Кто сказал: человек или модель. Третьей роли нет намеренно.
  role text not null check (role in ('user', 'assistant')),

  -- Текст реплики. Сервер ограничивает ввод 4000 символами; здесь 8000 —
  -- запас на будущее (длинный ответ модели) без риска съесть память строкой.
  content text not null check (char_length(content) between 1 and 8000),

  created_at timestamptz not null default now()
);

comment on table public.admin_chat_messages is
  'AI Chat в админке: переписка основателя с моделью. Один общий тред, без комнат.';

comment on column public.admin_chat_messages.role is
  'user — реплика человека, assistant — ответ модели.';

-- Порядок чтения: последние N по времени, дальше в UI — по возрастанию.
-- Второй ключ `id` нужен, потому что два сообщения одного хода могут получить
-- одинаковую метку времени, и без него они иногда меняются местами.
create index if not exists admin_chat_messages_created_at_idx
  on public.admin_chat_messages (created_at desc, id desc);

-- ── 2. Доступ ───────────────────────────────────────────────────────────────

-- Таблица внутренняя: ни anon, ни authenticated её не видят. Сервер ходит
-- service_role (обходит RLS), как и остальные админские таблицы.
alter table public.admin_chat_messages enable row level security;

revoke all on public.admin_chat_messages from anon, authenticated;

grant all on public.admin_chat_messages to service_role;

commit;

-- Самозапись в журнал (соглашение 042): после commit, потому что строка
-- журнала — факт «файл применён» и не должна откатываться вместе с DDL.
insert into public.applied_migrations (version, name)
values ('121', '121_admin_chat')
on conflict (version) do nothing;

-- Проверка после выполнения:
--
--   select id, role, char_length(content) as len, created_at
--   from public.admin_chat_messages
--   order by created_at desc, id desc
--   limit 5;
--   -- пусто до первого сообщения; затем user/assistant парами
--
--   select tablename, policyname from pg_policies
--   where tablename = 'admin_chat_messages';
--   -- пусто: политик нет, доступ только у service_role
--
--   select * from public.applied_migrations where version = '121';
--   -- одна строка 121_admin_chat
