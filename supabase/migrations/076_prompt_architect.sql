-- ─────────────────────────────────────────────────────────────────────────────
-- 076: «Prompt Architect» — сырая идея владельца в двухфазный промпт для DSH.
--
-- Зачем роль: у студии есть `lead-developer` (техническое задание на одну фичу:
-- файлы, миграции, API, критерии приёмки) и `cto-architect` (аудит уже
-- написанного кода), но нет роли, которая превращает идею в промпт внедрения:
-- Phase 1 — самостоятельная разведка по канону репозитория, Phase 2 —
-- исполнение шагами с коммитом и `git push origin main`. Отличие принципиальное:
-- ТЗ читает человек, промпт исполняет кодовый агент DSH, поэтому важны не
-- разделы документа, а порядок работы и проверяемые результаты каждого шага.
-- Роль ничего не пишет в репозиторий, не применяет миграции и не вызывает git:
-- результат — Markdown, который владелец копирует в DSH.
--
-- Почему миграция, а не только сид в lib/agents/store.ts: SEED_AGENTS и
-- SEED_TASKS работают лишь в файловом fallback. На проде агент и его задача
-- лежат в public.agents / public.tasks, и новые строки туда сами не попадут.
-- Тот же текст экспортируют lib/agents/prompts/prompt-architect.ts и
-- lib/agents/prompts/index.ts; дрейф ловит тест дрейфа роли prompt-architect.
--
-- Почему `manual`, а не новый тип задачи: бриф приходит из карточки агента, а
-- контракт ответа собирает `buildPromptArchitectPrompt` в
-- lib/agents/prompts/prompt-architect.ts; `HANDLERS.manual` LLM не вызывает.
-- Новый тип потребовал бы обработчика, check-констрейнта и формы в /admin/tasks
-- — для роли, которая запускается кнопкой, это лишний слой.
--
-- Почему карточка контекста НЕ вставляется здесь: канон репозитория
-- («Контекст репозитория mono.») уже создан миграцией 063 и привязан к
-- `lead-developer`. Вторая карточка раздвоила бы источник контекста и запутала
-- синхронизацию (`npm run promptbooks:sync` перезаписывает файлы конкретной
-- карточки). Поэтому здесь только аддитивная привязка роли к существующей
-- карточке: массив `agent_slugs` дополняется, а не перезаписывается, и карточка,
-- которой пользуется ещё кто-то, не теряет свои роли.
--
-- Идемпотентность: повторный запуск не дублирует ни агента, ни задачу и не
-- добавляет slug второй раз. Файл рассчитан и на чистую базу (insert on
-- conflict, задача — where not exists), и на прод, где роли 001–075 уже
-- применены; `begin`/`commit` оставляют частичное применение невозможным.
--
-- Имя, описание и инструкция продублированы из
-- lib/agents/prompts/prompt-architect.ts символ в символ: миграция применяется
-- вручную один раз (SQL Editor), а модуль — источник правды. Любая правка
-- констант обязана приехать новой миграцией, а не редактированием этой.
-- ─────────────────────────────────────────────────────────────────────────────

begin;

-- ── 1. Агент ────────────────────────────────────────────────────────────────

insert into public.agents (slug, name, description, status, priority, frequency, agent_type, category) values
  (
    'prompt-architect',
    'Prompt Architect',
    'Превращает сырую идею владельца в строгий двухфазный промпт для DSH: Phase 1 — разведка по канону репозитория, Phase 2 — исполнение с коммитом и git push origin main. Код не пишет, миграции не применяет, ничего не публикует.',
    'idle',
    'on-demand',
    'As needed',
    'worker',
    'internal'
  )
on conflict (slug) do nothing;

-- Если агент уже создан вручную (например, при отладке), миграция всё равно
-- приводит его приоритет, частоту, тип и категорию к заявленным значениям.
update public.agents
set category = 'internal',
    priority = 'on-demand',
    frequency = 'As needed',
    agent_type = 'worker'
where slug = 'prompt-architect';

-- ── 2. Задача по умолчанию ──────────────────────────────────────────────────
--
-- Тип `manual`: config->>'instruction' — контракт ответа, а не исполняемый
-- промпт. Генерация идёт из карточки агента (`buildPromptArchitectPrompt`).
-- Долларовая кавычка выбрана заранее: в инструкции есть знаки `;`, `«»` и тире,
-- а сам тег `$prompt$` в тексте не встречается ни разу (проверено).
--
-- jsonb_build_object, а не jsonb_set: задача может отсутствовать, тогда
-- обновлять нечего. Имя задачи не меняем при повторном запуске.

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
      'prompt-architect',
      'Двухфазный промпт по идее',
      $prompt$Преврати сырую идею из брифа в двухфазный промпт для DSH: Phase 1 — разведка по карте репозитория (файлы, вопросы, проверки), Phase 2 — исполнение (шаги, миграция 076, API, UI, тесты, приёмка). Промпт императивный и самодостаточный, последняя строка — git push origin main.

Правила:
- Не пиши код приложения и не применяй миграции: результат — Markdown-промпт.
- Опирайся только на KNOWLEDGE_FILE и SYSTEM_MAP; неизвестные пути помечай [ПРОВЕРИТЬ].
- Если идея пуста — верни строку «Нужна идея» и остановись.$prompt$
    )
) as seed (slug, name, instruction)
join public.agents on agents.slug = seed.slug
where not exists (
  select 1
  from public.tasks existing
  where existing.agent_id = agents.id
    and existing.name = seed.name
);

-- ── 3. Привязка к существующей карточке канона ──────────────────────────────
--
-- Карточка «Контекст репозитория mono.» создана в 063 и уже привязана к
-- `lead-developer`. Здесь НЕ вставляется вторая карточка: уникальность
-- заголовка в 050 — выражение `lower(title)` (индекс promptbooks_title_lower_key),
-- и дубль сломал бы и синхронизацию, и ручной запуск промпта.
--
-- `array_append` без `distinct` безопасен: условие `not (… @> …)` не даёт
-- выполнить update второй раз, поэтому повторный прогон миграции бесплатен, а
-- роли, навешенные человеком, остаются на месте.
update public.promptbooks
set agent_slugs = array_append(agent_slugs, 'prompt-architect'),
    updated_at = now()
where lower(title) = lower('Контекст репозитория mono.')
  and not (agent_slugs @> array['prompt-architect']);

commit;

-- ── 4. Самозапись в журнал (соглашение из 042) ──────────────────────────────
--
-- Вынесена после `commit`, как в 063: журнал — служебный факт «файл применён»,
-- его строка не должна откатываться вместе с данными агента. `on conflict`
-- держит повторный запуск безопасным.

insert into public.applied_migrations (version, name)
values ('076', '076_prompt_architect')
on conflict (version) do nothing;

-- Проверка после выполнения:
--   select slug, name, priority, frequency, agent_type, category
--   from public.agents where slug = 'prompt-architect';
--
--   select a.slug, t.name, t.type, t.schedule, t.config->>'instruction' as instruction
--   from public.tasks t
--   join public.agents a on a.id = t.agent_id
--   where a.slug = 'prompt-architect';
--
--   select title, category, agent_slugs
--   from public.promptbooks
--   where lower(title) = lower('Контекст репозитория mono.');
--   -- ожидаем одну строку с agent_slugs = {lead-developer,prompt-architect}
--
--   select version, name from public.applied_migrations where version = '076';
