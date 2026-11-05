-- ─────────────────────────────────────────────────────────────────────────────
-- 078: «AX-дизайнер» — машиночитаемый контракт системы для AI-агентов.
--
-- Зачем роль. В ростре есть UX-Архитектор (понятность человеку) и UI-Инспектор
-- (визуальные дефекты), а также AEO-аудитор (найдут ли и процитируют ли). Никто
-- не отвечает на вопрос «сможет ли внешний агент ВЫПОЛНИТЬ действие»: какие
-- намерения система обещает, какими действиями они выражаются, какие состояния
-- и ошибки получает агент и что передаёт дальше. AX-дизайнер проектирует этот
-- контракт: карта намерений, действия с входами/предусловиями/ошибками,
-- черновики JSON-LD, llms.txt и capability-манифеста.
--
-- Почему миграция, а не только сид. SEED_AGENTS/SEED_TASKS работают лишь в
-- файловом fallback. На проде агент и его задача лежат в public.agents /
-- public.tasks, и новые строки туда сами не попадут. Тот же текст экспортируют
-- lib/agents/prompts/ax-designer.ts и lib/agents/prompts/index.ts; дрейф ловит
-- tests/ax-designer.test.mts.
--
-- Почему номер 078, а не 077. 077 уже занят файлом
-- 077_account_telegram_chat_id.sql (он же в бэкфилле 042). Два файла с одним
-- числовым префиксом «Сторож миграций» не различает — он сравнивает префикс, —
-- поэтому роль получает следующий свободный номер.
--
-- Почему задача `manual`, а не новый тип. Бриф (target + mode) приходит из
-- карточки агента, контракт ответа собирает buildAxDesignerPrompt; cron-путь
-- `HANDLERS.manual` LLM не вызывает. Новый тип задачи потребовал бы обработчика,
-- check-констрейнта и формы в /admin/tasks — лишний слой для роли, которая
-- запускается кнопкой.
--
-- Почему нет привязки к карточке канона. Карточка «Контекст репозитория mono.»
-- создана в 063 и привязана к lead-developer/prompt-architect. AX-дизайнер
-- получает карту системы детерминированно (`tools/ax-repo-fetcher.ts`): роуты,
-- Action Layer и allowlist инструментов. Привязка канона добавила бы ~6–24 КБ
-- контекста в каждый запуск, включая режим внешнего сайта, где канон репозитория
-- не нужен.
--
-- Переименование UX. Ответ владельца: слаг `ux-auditor` → `ux-architect` для
-- консистентности с названием «UX-Архитектор». Строка переименовывается, а не
-- дублируется: иначе в ростре появились бы две карточки одной роли. Guard
-- `not exists` держит повторный прогон безопасным, если строка уже переименована
-- или рядом каким-то образом существует ux-architect.
--
-- Идемпотентность: повторный запуск не дублирует ни агента, ни задачу, ни
-- таблицу, ни версию артефакта. begin/commit оставляют частичное применение
-- невозможным; самозапись в журнал — после commit, как в 063/076.
-- ─────────────────────────────────────────────────────────────────────────────

begin;

-- ── 1. Переименование UX-роли (077 → 078) ────────────────────────────────────

update public.agents
set slug = 'ux-architect',
    name = 'UX-Архитектор'
where slug = 'ux-auditor'
  and not exists (
    select 1 from public.agents existing where existing.slug = 'ux-architect'
  );

-- ── 2. Агент ────────────────────────────────────────────────────────────────

insert into public.agents (slug, name, description, status, priority, frequency, agent_type, category) values
  (
    'ax-designer',
    'AX-дизайнер',
    'Проектирует машиночитаемый контракт системы для AI-агентов: карту намерений, действия, состояния, ошибки и handoff. Проверяет, сможет ли внешний агент выполнить задачу, отдаёт черновики JSON-LD, llms.txt и capability-манифеста. Визуал не оценивает.',
    'idle',
    'routine',
    'After deploy',
    'worker',
    'internal'
  )
on conflict (slug) do nothing;

-- Если агент уже создан вручную (отладка, локальная база), миграция приводит
-- служебные поля к заявленным значениям. Это не «перезапись решения человека»:
-- category/priority/frequency заданы продуктом, а не админом.
update public.agents
set category = 'internal',
    priority = 'routine',
    frequency = 'After deploy',
    agent_type = 'worker'
where slug = 'ax-designer';

-- ── 3. Задача по умолчанию ──────────────────────────────────────────────────

insert into public.tasks (name, agent_id, type, schedule, enabled, config, created_by)
select
  seed.name,
  agents.id,
  'manual',
  'manual',
  true,
  jsonb_build_object('instruction', seed.instruction),
  'seed'
from (
  values
    (
      'ax-designer',
      'AX-контракт системы',
      $prompt$Спроектируй машиночитаемый контракт по данным снимка и брифа: карту намерений (агент → шаг → действие), действия с состояниями и ошибками, handoff.

Правила:
- Источник каждого утверждения помечай [DOM], [ВВОД], [ДОК] или [ОЦЕНКА]; чего нет в данных — пиши «не найдено».
- В режиме acceptance проверь одну задачу агента end-to-end; в orchestration спроектируй tool-контракт роли.
- Отдай черновики JSON-LD, llms.txt и capability-манифеста. Применяет человек: ты ничего не публикуешь.$prompt$
    )
) as seed (slug, name, instruction)
join public.agents on agents.slug = seed.slug
where not exists (
  select 1
  from public.tasks existing
  where existing.agent_id = agents.id
    and existing.name = seed.name
);

-- ── 4. Хранилище артефактов ─────────────────────────────────────────────────
--
-- Зачем таблица. Ответ владельца: артефакты — версионируемый пакет. Отчёт в
-- agent_runs.output_text остаётся человекочитаемой историей, а файлы живут
-- отдельными строками: их можно скачать, сравнить версии и отдать следующей
-- роли без парсинга Markdown.
--
-- Почему version + unique(artifact_key, version), а не upsert. Каждый прогон —
-- новая версия, старые не перезаписываются: клиент видит, что изменилось между
-- аудитами, а «одобрено» относится к конкретной версии, а не к «последней».
--
-- Почему status здесь, хотя одобрение живёт в action_queue. Строку создаёт
-- агент в статусе draft (всегда). Дальше статус меняет только детерминированный
-- исполнитель одобренного действия; агент не может поставить approved. Это
-- зеркало для истории и кабинета, а не второй гейт: гейт — очередь.
--
-- sha256 обязателен: без него нельзя доказать, что одобрен и опубликован один
-- и тот же файл. bytes — для лимитов и UI; content — сам файл (до 200 КБ,
-- потолок того же порядка, что у базы знаний).

create table if not exists public.agent_artifacts (
  id uuid primary key default gen_random_uuid(),
  agent_slug text not null,
  -- Ключ пакета: обычно host/система + режим (`getmono.site:contract`).
  artifact_key text not null,
  kind text not null,
  path text not null,
  content text not null,
  bytes integer not null,
  sha256 text not null,
  version integer not null default 1,
  status text not null default 'draft',
  source_run_id uuid references public.agent_runs (id) on delete set null,
  created_at timestamptz not null default now(),
  approved_at timestamptz,
  constraint agent_artifacts_kind_check
    check (kind in ('jsonld', 'llms_txt', 'capability_manifest')),
  constraint agent_artifacts_status_check
    check (status in ('draft', 'approved', 'published', 'rejected')),
  constraint agent_artifacts_version_positive check (version >= 1),
  constraint agent_artifacts_bytes_positive check (bytes >= 0),
  constraint agent_artifacts_key_version_key unique (artifact_key, version)
);

comment on table public.agent_artifacts is
  'Версионируемые файлы, собранные агентами (AX: JSON-LD, llms.txt, capability-манифест). Агент создаёт только draft; approved/published ставит исполнитель одобренного действия.';
comment on column public.agent_artifacts.artifact_key is
  'Ключ пакета: хост/система + режим. Версии одного ключа сравниваются между собой.';
comment on column public.agent_artifacts.status is
  'draft — создано агентом; approved/published/rejected — только детерминированный исполнитель после одобрения человеком.';

create index if not exists agent_artifacts_agent_created_idx
  on public.agent_artifacts (agent_slug, created_at desc);

create index if not exists agent_artifacts_key_version_idx
  on public.agent_artifacts (artifact_key, version desc);

alter table public.agent_artifacts enable row level security;

revoke all on public.agent_artifacts from anon, authenticated;
grant all on public.agent_artifacts to service_role;

commit;

-- ── 5. Самозапись в журнал (соглашение из 042) ──────────────────────────────
--
-- Вынесена после commit: журнал — служебный факт «файл применён», его строка не
-- должна откатываться вместе с данными агента. on conflict держит повторный
-- запуск безопасным.

insert into public.applied_migrations (version, name)
values ('078', '078_ax_designer')
on conflict (version) do nothing;

-- Проверка после выполнения:
--   select slug, name, priority, frequency, agent_type, category
--   from public.agents where slug in ('ax-designer', 'ux-architect');
--
--   select a.slug, t.name, t.type, t.schedule, t.config->>'instruction' as instruction
--   from public.tasks t
--   join public.agents a on a.id = t.agent_id
--   where a.slug = 'ax-designer';
--
--   select column_name, data_type from information_schema.columns
--   where table_schema = 'public' and table_name = 'agent_artifacts'
--   order by ordinal_position;
--
--   select grantee, privilege_type from information_schema.role_table_grants
--   where table_schema = 'public' and table_name = 'agent_artifacts';
--   -- ожидаем только service_role
--
--   select version, name from public.applied_migrations where version = '078';
