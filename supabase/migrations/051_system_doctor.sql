-- ────────────────────────────────────────────────────────────────────────────
-- 051: «Системный доктор» — агент разбора ошибок продакшена.
--
-- Зачем: ошибки уже пишутся в `admin_actions` (`llm_error`,
-- `agent.run_failed`, `task.run_failed`, `action.execute_failed`) и в поля
-- `error` таблиц `agent_runs`, `task_runs`, `action_queue`. Но в админке виден
-- только счётчик и последние восемь записей, поэтому разбор инцидента — это
-- ручная «археология логов». Агент сводит корпус в паттерны детерминированным
-- кодом (`lib/agents/tools/error-fetcher.ts`), а модель пишет разбор и тикет.
--
-- Почему отдельный агент, а не `meta-agent`: meta-agent — оркестратор
-- (миграция 031), он строит план из worker-агентов и не может быть шагом
-- собственного плана. Планировщик — не аналитик инцидентов.
--
-- Изменений схемы нет: агент читает существующие таблицы. Миграция нужна
-- только чтобы завести строку агента и задачу по умолчанию в проде.
--
-- Скрипт идемпотентный: повторный запуск не дублирует ни агента, ни задачу.
-- ────────────────────────────────────────────────────────────────────────────

-- ── 1. Агент ─────────────────────────────────────────────────────────────────

insert into public.agents (slug, name, description, status, priority, frequency, agent_type, category) values
  (
    'system-doctor',
    'Системный доктор',
    'Разбирает ошибки продакшена: находит повторяющийся паттерн и предлагает исправление с тикетом.',
    'idle',
    'critical',
    'Daily',
    'worker',
    'internal'
  )
on conflict (slug) do nothing;

-- Если агент уже создан вручную (отладка, локальная база), миграция всё равно
-- приводит служебные поля к заявленным значениям.
update public.agents
set category = 'internal',
    priority = 'critical',
    frequency = 'Daily',
    agent_type = 'worker'
where slug = 'system-doctor';

-- ── 2. Задача по умолчанию ───────────────────────────────────────────────────
--
-- Тип `manual`, как у остальных аналитических ролей: запуск из карточки зовёт
-- `runAgentReport` (lib/agents/executive.ts), а корпус ошибок подмешивает
-- `buildPromptWithLiveData`. Cron сюда не ходит: `HANDLERS.manual` возвращает
-- чек-лист, а не LLM-отчёт.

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
  values (
    'system-doctor',
    'Разобрать последние ошибки и предложить исправление',
    $system_doctor$Ты — системный доктор mono. В блоке данных — реальные ошибки за период (admin_actions, agent_runs, task_runs, action_queue).

Разбери их и верни Markdown:
## Сводка — сколько ошибок, за какой период, какие агенты и клиенты затронуты.
## Топ-3 паттерна — по частоте: класс ошибки, число повторов, первый и последний случай, одна строка о вероятной причине.
## Тикет по главному паттерну — Заголовок, Приоритет (P0–P3), Симптом, Доказательства (цифры и даты из блока), Гипотеза, Исправление (файл и функция), Как проверить.
## Что сделать человеку — 2–3 действия: баланс провайдера, ключ, миграция, конфиг.

Правила:
- только факты из блока: не выдумывай стектрейсы, цифры и имена файлов;
- отличай сбой провайдера (402/429/5xx) от бага кода;
- если ошибок нет — скажи это одной строкой;
- ничего не отправляй и не меняй: ты только анализируешь.$system_doctor$
  )
) as seed (slug, name, instruction)
join public.agents on agents.slug = seed.slug
where not exists (
  select 1
  from public.tasks existing
  where existing.agent_id = agents.id
    and existing.name = seed.name
);

-- ── 3. Самозапись в журнал миграций ─────────────────────────────────────────
--
-- Правило из 042: каждая миграция начиная с 042 дописывает себя в
-- `applied_migrations`, иначе «Сторож миграций» объявит её неприменённой.

insert into public.applied_migrations (version, name)
values ('051', '051_system_doctor')
on conflict (version) do nothing;

-- Проверка после выполнения:
--   select slug, name, priority, frequency, agent_type, category from public.agents
--   where slug = 'system-doctor';
--
--   select t.name, t.type, t.schedule, length(t.config ->> 'instruction') as instruction_chars
--   from public.tasks t join public.agents a on a.id = t.agent_id
--   where a.slug = 'system-doctor';
--   -- ожидаем: type = manual, schedule = manual, instruction_chars <= 1000
