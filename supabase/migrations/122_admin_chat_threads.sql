-- ─────────────────────────────────────────────────────────────────────────────
-- 122: Комнаты чата — несколько переписок вместо одного глобального треда.
--
-- Что здесь:
--   1. `admin_chat_threads` — комната: заголовок, режим (`direct` / `duo`),
--      участники (слаги агентов), бюджет токенов, архив.
--   2. `admin_chat_messages.thread_id` — реплика принадлежит комнате;
--      `author_slug` — кто из агентов сказал (NULL у реплик человека).
--   3. Бэкфилл: существующая переписка переезжает в комнату «Основная».
--
-- Почему одна таблица сообщений, а не новая на комнату: контекст комнаты —
-- это фильтр по `thread_id`, а не отдельная сущность. Существующие сообщения
-- сохраняются, а Phase 5 добавит `parent_message_id` и N участников теми же
-- ADDITIVE-колонками.
--
-- Почему `participant_slugs` массив, а не join-таблица: участников максимум
-- два, и читаются они всегда вместе с комнатой. Join-таблица добавила бы
-- третий запрос к рейлу, не дав ничего.
--
-- Почему `mode` — текст с CHECK, а не enum: режимов станет больше (`panel`),
-- а enum в Postgres не расширить без отдельной миграции.
--
-- Применять после 121. Скрипт идемпотентный.
-- ─────────────────────────────────────────────────────────────────────────────

begin;

-- ── 1. Комнаты ──────────────────────────────────────────────────────────────

create table if not exists public.admin_chat_threads (
  id uuid primary key default gen_random_uuid(),

  title text not null default 'Новая комната' check (char_length(title) between 1 and 120),

  -- direct — человек и модель; duo — два агента и человек (включается позже).
  mode text not null default 'direct' check (mode in ('direct', 'duo')),

  -- Слаги из каталога агентов. direct — пусто, duo — ровно два.
  participant_slugs text[] not null default '{}'::text[],

  -- Логин администратора, создавшего комнату: аудит, а не права.
  created_by text not null default '',

  -- Потолок расхода комнаты. 150k — примерно 8–10 обменов duo с запасом.
  token_budget integer not null default 150000 check (token_budget > 0),
  tokens_used integer not null default 0 check (tokens_used >= 0),

  archived boolean not null default false,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint admin_chat_threads_participants check (cardinality(participant_slugs) <= 2)
);

comment on table public.admin_chat_threads is
  'Комнаты AI Chat в админке: direct (человек + модель) и duo (два агента + человек).';
comment on column public.admin_chat_threads.token_budget is
  'Потолок токенов комнаты; при исчерпании ход отклоняется с 429.';

-- Порядок рейла: свежие комнаты сверху. Второй ключ — стабильность при равном времени.
create index if not exists admin_chat_threads_updated_idx
  on public.admin_chat_threads (updated_at desc, id desc);

-- ── 2. Сообщения: принадлежность комнате и автор-агент ──────────────────────

alter table public.admin_chat_messages
  add column if not exists thread_id uuid,
  add column if not exists author_slug text;

-- FK добавляем отдельно: `add constraint if not exists` в Postgres нет.
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'admin_chat_messages_thread_id_fkey'
  ) then
    alter table public.admin_chat_messages
      add constraint admin_chat_messages_thread_id_fkey
      foreign key (thread_id) references public.admin_chat_threads(id) on delete cascade;
  end if;
end $$;

-- ── 3. Бэкфилл существующей переписки ───────────────────────────────────────

do $$
declare
  v_thread uuid;
begin
  select id into v_thread
  from public.admin_chat_threads
  where mode = 'direct' and archived = false
  order by created_at
  limit 1;

  if v_thread is null and exists (select 1 from public.admin_chat_messages) then
    insert into public.admin_chat_threads (title, mode, created_by)
    values ('Основная', 'direct', 'migration-122')
    returning id into v_thread;
  end if;

  if v_thread is not null then
    update public.admin_chat_messages
    set thread_id = v_thread
    where thread_id is null;
  end if;
end $$;

-- После бэкфилла пустых thread_id быть не должно: сообщение без комнаты
-- некуда показать, и оно молча выпало бы из всех тредов.
alter table public.admin_chat_messages alter column thread_id set not null;

-- ── 4. Индексы и триггер ────────────────────────────────────────────────────

create index if not exists admin_chat_messages_thread_idx
  on public.admin_chat_messages (thread_id, created_at, id);

drop trigger if exists update_admin_chat_threads_updated_at on public.admin_chat_threads;
create trigger update_admin_chat_threads_updated_at
  before update on public.admin_chat_threads
  for each row
  execute function public.update_updated_at_column();

-- ── 5. Доступ ───────────────────────────────────────────────────────────────

alter table public.admin_chat_threads enable row level security;

revoke all on public.admin_chat_threads from anon, authenticated;

grant all on public.admin_chat_threads to service_role;

commit;

-- Самозапись в журнал (соглашение 042): после commit, потому что строка
-- журнала — факт «файл применён» и не должна откатываться вместе с DDL.
insert into public.applied_migrations (version, name)
values ('122', '122_admin_chat_threads')
on conflict (version) do nothing;

-- Проверка после выполнения:
--
--   select id, title, mode, participant_slugs, tokens_used, token_budget
--   from public.admin_chat_threads order by updated_at desc;
--   -- одна комната «Основная» с прежней перепиской
--
--   select thread_id, count(*) from public.admin_chat_messages group by thread_id;
--   -- пустых thread_id нет
--
--   select * from public.applied_migrations where version = '122';
--   -- одна строка 122_admin_chat_threads
