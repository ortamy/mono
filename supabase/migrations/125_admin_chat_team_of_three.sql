-- ─────────────────────────────────────────────────────────────────────────────
-- 125: Комната «Команда» — до трёх агентов вместо строго двух.
--
-- Что здесь: единственная правка — верхняя граница участников в
-- `admin_chat_threads.participant_slugs` поднимается с 2 до 3.
--
-- Почему отдельная миграция: в 122 стояло
-- `check (cardinality(participant_slugs) <= 2)`, и третий слаг физически не
-- вставлялся. Поля `participant_slugs`, `token_budget`, `tokens_used` уже есть —
-- новых колонок не нужно.
--
-- Почему `mode` остаётся `direct`/`duo`: третий агент не меняет природу
-- комнаты (люди + агенты), а новый вариант enum потребовал бы правки CHECK и
-- кода. В интерфейсе режим подписан «Команда», в БД — по-прежнему `duo`.
--
-- Применять после 122. Скрипт идемпотентный.
-- ─────────────────────────────────────────────────────────────────────────────

begin;

alter table public.admin_chat_threads
  drop constraint if exists admin_chat_threads_participants;

alter table public.admin_chat_threads
  add constraint admin_chat_threads_participants
  check (cardinality(participant_slugs) <= 3);

commit;

-- Самозапись в журнал (соглашение 042) — после commit, чтобы факт «файл
-- применён» не откатывался вместе с DDL.
insert into public.applied_migrations (version, name)
values ('125', '125_admin_chat_team_of_three')
on conflict (version) do nothing;

-- Проверка после выполнения:
--
--   select conname, pg_get_constraintdef(oid)
--   from pg_constraint
--   where conrelid = 'public.admin_chat_threads'::regclass
--     and conname = 'admin_chat_threads_participants';
--   -- CHECK (cardinality(participant_slugs) <= 3)
--
--   insert into public.admin_chat_threads (title, mode, participant_slugs)
--   values ('tmp', 'duo', array['a','b','c']);
--   -- проходит; удалить строку после проверки
--
--   select * from public.applied_migrations where version = '125';
