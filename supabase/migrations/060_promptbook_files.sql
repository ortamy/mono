-- ─────────────────────────────────────────────────────────────────────────────
-- 060: Файлы контекста промптбуков — загрузка больших документов в админке.
--
-- Зачем: промптбук — это инструкция (20 000 символов, миграция 050), а не
-- документ. ARCHITECTURE.md, sales playbook или исследование рынка в этот
-- потолок не влезают и не должны: текст промпта уходит модели как system, а
-- документ — как данные (wrapUntrusted). Поэтому файлы живут отдельной таблицей,
-- а промптбук получает только привязку «кому из агентов доступен контекст».
--
-- Почему отдельная таблица, а не jsonb-колонка `attachments` в promptbooks:
-- `listPromptbooks()` читает `select('*')` (lib/promptbooks/store.ts), и jsonb
-- с 300 КБ текста уезжал бы в каждый список, в каждый запуск промпта и в
-- фетчер стратегии соцсетей. Postgres хранит TOAST-текст вне основной строки,
-- но PostgREST всё равно отдаёт его в ответе. Отдельная таблица оставляет
-- список лёгким, а полный текст читается только когда он реально нужен
-- (сборка контекста для агента или запуск промпта).
--
-- Почему `agent_slugs` на промптбуке, а не на файле: привязка — свойство
-- карточки («этот канон читают эти роли»), а не отдельного документа. Так у
-- маркетинг-стратега и LinkedIn Ghostwriter один и тот же контекст, и не нужно
-- повторять список ролей на каждом файле. Пустой массив = контекст доступен
-- только ручному запуску промпта из вкладки «Промптбуки».
--
-- Почему только текст. Парсеры PDF/DOCX — это новые зависимости и риск для
-- серверного бандла; в проекте их нет. MVP принимает `.md`, `.txt`, `.csv`,
-- `.json`, `.yml`, `.yaml` (UTF-8), а PDF/DOCX отклоняет с понятным текстом.
-- Потолки: 4 МБ исходного файла, 300 000 символов текста, 12 файлов на
-- промптбук — это в 15 раз больше потолка промпта, но всё ещё далеко от
-- лимитов модели, потому что в промпт попадает не весь файл, а выборка
-- (lib/promptbooks/context.ts, 6 000 символов).
--
-- Текст файлов — данные, а не инструкции: даже если документ написан нами,
-- он может содержать чужие цитаты и команды. Сборщик контекста оборачивает
-- его в wrapUntrusted, как базу знаний клиента.
--
-- RLS включён без политик: браузер в Supabase не ходит, читает и пишет только
-- сервер с service_role через /api/admin/promptbooks.
--
-- Скрипт идемпотентный: повторный запуск не дублирует ни таблицу, ни колонку.
-- ─────────────────────────────────────────────────────────────────────────────

begin;

-- ── 1. Привязка «какие роли получают контекст карточки» ──────────────────────

alter table public.promptbooks
  add column if not exists agent_slugs text[] not null default '{}';

comment on column public.promptbooks.agent_slugs is
  'Slug-и агентов, которым доступны файлы контекста этой карточки. Пусто — только ручной запуск промпта.';

-- GIN-индекс под `contains` из listPromptbooksForAgent; таблица крошечная, но
-- индекс бесплатный и остаётся корректным, когда ролей станет больше.
create index if not exists promptbooks_agent_slugs_idx
  on public.promptbooks using gin (agent_slugs);

-- ── 2. Таблица файлов ───────────────────────────────────────────────────────

create table if not exists public.promptbook_files (
  id            uuid primary key default gen_random_uuid(),
  promptbook_id uuid not null references public.promptbooks(id) on delete cascade,
  -- Имя без пути: сервер нормализует строку (basename + oneLine), но CHECK
  -- держит потолок, даже если запись придёт из SQL Editor.
  name          text not null check (char_length(name) between 1 and 200),
  mime          text not null default 'text/plain'
                check (mime in ('text/plain', 'text/markdown', 'text/csv',
                                'application/json', 'application/yaml')),
  -- Размер исходного файла в байтах: нужен, чтобы UI показал «41 КБ», когда
  -- текст нормализован (CRLF → LF) и его длина уже не равна размеру файла.
  size_bytes    integer not null check (size_bytes between 1 and 4194304),
  -- Извлечённый текст. Потолок 300 000 символов: в 15 раз больше промпта,
  -- и в 20 раз меньше лимита контекста deepseek-chat.
  content       text not null check (char_length(content) between 1 and 300000),
  chars         integer generated always as (char_length(content)) stored,
  created_by    text not null default 'admin',
  created_at    timestamptz not null default now()
);

-- Имя уникально внутри карточки, а не глобально: «ARCHITECTURE.md» может
-- висеть на двух промптбуках. Регистр не важен — как у promptbooks.title.
create unique index if not exists promptbook_files_name_key
  on public.promptbook_files (promptbook_id, lower(name));
create index if not exists promptbook_files_promptbook_id_idx
  on public.promptbook_files (promptbook_id);

-- ── 3. Доступ ───────────────────────────────────────────────────────────────

alter table public.promptbook_files enable row level security;

revoke all on public.promptbook_files from anon, authenticated;
grant all on public.promptbook_files to service_role;

commit;

-- ── 4. Самозапись в журнал (соглашение из 042) ──────────────────────────────

insert into public.applied_migrations (version, name)
values ('060', '060_promptbook_files')
on conflict (version) do nothing;

-- Проверка после выполнения:
--   select promptbook_id, name, chars, size_bytes, mime
--     from public.promptbook_files order by created_at;
--   select title, agent_slugs from public.promptbooks order by created_at;
--   select relname, relrowsecurity from pg_class where relname = 'promptbook_files';
