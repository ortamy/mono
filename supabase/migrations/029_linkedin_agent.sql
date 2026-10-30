-- ─────────────────────────────────────────────────────────────────────────────
-- 029: LinkedIn Ghostwriter — агент AI-совета для B2B-контента.
--
-- Пишет посты для LinkedIn от лица AI Engineer: боли CTO/CEO, архитектурные
-- фишки и HITL. Задача по умолчанию — пост про безопасность ИИ; как и у
-- остальных ролей, тип `manual` и инструкция в config: отдельного обработчика
-- пока нет, запуск отдаёт инструкцию и чек-лист, а не выдуманный текст.
--
-- Требует миграцию 028 (колонки priority/frequency) — применять по порядку.
-- Скрипт идемпотентный: повторный запуск не дублирует ни агента, ни задачу.
-- ─────────────────────────────────────────────────────────────────────────────

insert into public.agents (slug, name, description, status, priority, frequency) values
  ('linkedin-scribe', 'LinkedIn Ghostwriter', 'Генерирует посты для LinkedIn. Пишет про боли CTO и CEO, используя наши архитектурные фишки и HITL.', 'idle', 'routine', '3 times a week')
on conflict (slug) do nothing;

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
    'Сгенерировать пост про безопасность ИИ',
    'Ты — Senior B2B Ghostwriter. Напиши пост для LinkedIn от лица AI Engineer. Тема: ''Почему Enterprise-компании боятся ИИ и как Human-in-the-Loop (HITL) решает эту проблему''. Структура: 1. Цепляющий хук. 2. Описание боли (страх сломать базу данных). 3. Решение (детерминированный код + одобрение человеком). 4. Ссылка на getmono.site/agentic. 5. Вопрос для комментариев. 6. Хештеги. Тон: уверенный, экспертный, без воды.'
  )
) as seed (name, instruction)
join public.agents on agents.slug = 'linkedin-scribe'
where not exists (
  select 1
  from public.tasks existing
  where existing.agent_id = agents.id
    and existing.name = seed.name
);

-- Проверка после выполнения:
--   select slug, name, priority, frequency from public.agents where slug = 'linkedin-scribe';
--
--   select a.slug, t.name, t.type, t.schedule, t.config->>'instruction' as instruction
--   from public.tasks t
--   join public.agents a on a.id = t.agent_id
--   where a.slug = 'linkedin-scribe';
