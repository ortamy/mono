-- ─────────────────────────────────────────────────────────────────────────────
-- 030: «Живые» метрики для executive-агентов (Night Shift, CEO-стратег).
--
-- Код уже вкладывает в промпт срез по лидам, задачам и оплатам
-- (lib/agents/tools/business-fetcher.ts). Осталось, чтобы задача по умолчанию
-- прямо просила модель разобрать эти цифры: иначе агент получает данные, но
-- продолжает рассуждать о них в общем виде.
--
-- Почему миграция, а не только сиды в lib/agents/store.ts: SEED_TASKS работает
-- лишь в файловом fallback. На проде задачи уже лежат в public.tasks (025), и
-- новая формулировка инструкции туда сама не попадёт.
--
-- Скрипт идемпотентный: повторный запуск не дублирует задачу и не дописывает
-- инструкцию второй раз.
-- ─────────────────────────────────────────────────────────────────────────────

-- 1. У Night Shift задачи по умолчанию не было вообще (008 и 025 её не создают).
insert into public.tasks (name, agent_id, type, schedule, enabled, config, created_by)
select
  'Ночной разбор метрик и рекомендации',
  agents.id,
  'manual',
  'manual',
  true,
  jsonb_build_object(
    'instruction',
    'Проанализируй реальные метрики лидов, задач и оплат. Выдай 3 конкретных рекомендации, что делать прямо сейчас.'
  ),
  'seed'
from public.agents
where agents.slug = 'night-shift'
  and not exists (
    select 1
    from public.tasks existing
    where existing.agent_id = agents.id
      and existing.name = 'Ночной разбор метрик и рекомендации'
  );

-- 2. Дополняем инструкции обеих ролей. Условие по подстроке делает UPDATE
--    безопасным для повторного запуска и не трогает задачи, которые админ уже
--    переписал сам.
update public.tasks t
set config = jsonb_set(
  t.config,
  '{instruction}',
  to_jsonb(
    concat_ws(
      ' ',
      nullif(btrim(coalesce(t.config->>'instruction', '')), ''),
      'Проанализируй реальные метрики лидов, задач и оплат. Выдай 3 конкретных рекомендации, что делать прямо сейчас.'
    )
  )
)
from public.agents a
where a.id = t.agent_id
  and a.slug in ('night-shift', 'ceo-strategist')
  and coalesce(t.config->>'instruction', '') not like
    '%Проанализируй реальные метрики лидов, задач и оплат%';

-- Проверка после выполнения:
--   select a.slug, t.name, t.config->>'instruction' as instruction
--   from public.tasks t
--   join public.agents a on a.id = t.agent_id
--   where a.slug in ('night-shift', 'ceo-strategist')
--   order by a.slug;
