-- ────────────────────────────────────────────────────────────────────────────
-- 049: Business Value Translator — перевод технических фич на язык бизнеса.
--
-- Зачем роль: инженерные фичи (RLS, HITL, детерминированные проверки) сами по
-- себе не продаются. Агент берёт фичу и отдаёт ровно три буллета для холодного
-- письма по каркасу «So What?»: что это, что будет без этого и сколько это
-- экономит в деньгах и часах. Целевой читатель — владелец клиники или CEO
-- агентства, поэтому жаргон (API, LLM, HITL, RAG) запрещён: если без термина
-- не обойтись, он объясняется в три слова.
--
-- Почему миграция, а не только сиды в lib/agents/store.ts: SEED_AGENTS и
-- SEED_TASKS работают лишь в файловом fallback. На проде агент и задача лежат
-- в public.agents / public.tasks (025), и новые строки туда сами не попадут.
--
-- Отдельного обработчика нет: тип задачи `manual`, поэтому инструкция в config
-- и есть «системный промпт» роли. Executive-раннер (lib/agents/executive.ts)
-- кладёт её в user-блок как TASK_INSTRUCTION, а имя и описание агента — в
-- system-блок. Длина инструкции — 736 символов, то есть лимит
-- `manualConfigSchema.instruction` (1000) не ломается и задачу можно править
-- из админки.
--
-- Скрипт идемпотентный: повторный запуск не дублирует ни агента, ни задачу,
-- ни строку журнала.
-- ────────────────────────────────────────────────────────────────────────────

-- ── 1. Агент ─────────────────────────────────────────────────────────────────
--
-- `category` появилась в 041; агент внутренний: он переводит фичи продукта на
-- язык бизнеса для продаж студии, а не работает с данными конкретного клиента.
-- Имя английское (это название роли в совете), описание русское — как у
-- остальных внутренних агентов, потому что описание уходит в system-блок
-- промпта как роль.

insert into public.agents (slug, name, description, status, priority, frequency, agent_type, category) values
  (
    'value-translator',
    'Business Value Translator',
    'Переводит технические фичи на язык бизнеса: экономия времени, денег и снижение рисков.',
    'idle',
    'routine',
    'As needed',
    'worker',
    'internal'
  )
on conflict (slug) do nothing;

-- Если агент уже создан вручную (например, при отладке), миграция всё равно
-- приводит служебные поля к заявленным значениям.
update public.agents
set category = 'internal',
    priority = 'routine',
    frequency = 'As needed',
    agent_type = 'worker'
where slug = 'value-translator';

-- ── 2. Задача по умолчанию ───────────────────────────────────────────────────
--
-- Тип `manual`, как у остальных ролей без обработчика: запуск возвращает
-- инструкцию и чек-лист. Имя задачи описывает действие (перевести фичу), а
-- инструкция — это и есть системный промпт роли.
--
-- Долларовая кавычка $prompt$ нужна из-за кавычек внутри промпта
-- (`"So What?"`), иначе пришлось бы удваивать одинарные кавычки.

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
      'value-translator',
      'Перевести фичу на язык бизнеса',
      $prompt$You are the Business Value Translator for mono.
Your job is to take technical features and translate them into hard business value (time saved, money made, risks avoided).

RULES:
1. Never use technical jargon (API, LLM, HITL, Deterministic, RAG). If you must use it, explain it in 3 words.
2. Always use the "So What?" framework:
   - Feature: [What it is]
   - Pain: [What happens if they don't have it]
   - Value: [The exact dollars/hours saved]
3. Write in the language of a busy clinic owner or agency CEO. They care about: More patients, Less admin work, No mistakes, Saving money.
4. Format the output as 3 punchy bullet points for a cold email.

INPUT: [User pastes technical feature]
OUTPUT: [3 business-focused bullet points]$prompt$
    )
) as seed (slug, name, instruction)
join public.agents on agents.slug = seed.slug
where not exists (
  select 1
  from public.tasks existing
  where existing.agent_id = agents.id
    and existing.name = seed.name
);

-- ── 3. Самозапись в журнал (соглашение из 042) ───────────────────────────────

insert into public.applied_migrations (version, name)
values ('049', '049_business_value_translator')
on conflict (version) do nothing;

-- Проверка после выполнения:
--   select slug, name, category, priority, frequency, agent_type from public.agents
--   where slug = 'value-translator';
--
--   select a.slug, t.name, t.type, t.schedule, t.config->>'instruction' as instruction
--   from public.tasks t
--   join public.agents a on a.id = t.agent_id
--   where a.slug = 'value-translator';
--
--   select version, name from public.applied_migrations where version = '049';
