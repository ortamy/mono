-- ────────────────────────────────────────────────────────────────────────────
-- 039: Контент-редактор (content-scheduler) — график публикаций блога.
--
-- Зачем роль: статьи лежат в content/blog/*.mdx с датой в frontmatter, а блог
-- скрывает посты с будущей датой (lib/blog.ts). Нужен агент, который раз в
-- неделю смотрит график: что выходит на этой неделе, что уже вышло и какие
-- посты пора готовить для LinkedIn.
--
-- Почему миграция, а не только сиды в lib/agents/store.ts: SEED_AGENTS и
-- SEED_TASKS работают лишь в файловом fallback. На проде агент и задача лежат
-- в public.agents / public.tasks (025), и новые строки туда сами не попадут.
--
-- Скрипт идемпотентный: повторный запуск не дублирует ни агента, ни задачу.
-- ────────────────────────────────────────────────────────────────────────────

insert into public.agents (slug, name, description, status, priority, frequency, agent_type) values
  (
    'content-scheduler',
    'Контент-редактор',
    'Следит за графиком публикаций блога: что выходит на этой неделе, что уже опубликовано и какие посты пора готовить для LinkedIn.',
    'idle',
    'routine',
    'Weekly',
    'worker'
  )
on conflict (slug) do nothing;

-- Если агент уже создан вручную (например, при отладке), миграция всё равно
-- приводит его приоритет, частоту и тип к заявленным значениям.
update public.agents
set priority = 'routine',
    frequency = 'Weekly',
    agent_type = 'worker'
where slug = 'content-scheduler';

-- Задача по умолчанию — тип `manual` с инструкцией в config, как у остальных
-- ролей совета: запуск возвращает инструкцию и чек-лист, а живой график
-- публикаций агент видит в executive-отчёте (lib/agents/tools/blog-fetcher.ts).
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
      'content-scheduler',
      'Проверь график публикаций. Какие статьи выходят на этой неделе? Напомни мне подготовить посты для LinkedIn.',
      'Проверь график публикаций блога (content/blog): перечисли статьи, которые выходят на этой неделе, отметь уже опубликованные и напомни, какие посты подготовить для LinkedIn по свежим материалам.'
    )
) as seed (slug, name, instruction)
join public.agents on agents.slug = seed.slug
where not exists (
  select 1
  from public.tasks existing
  where existing.agent_id = agents.id
    and existing.name = seed.name
);

-- Проверка после выполнения:
--   select slug, name, priority, frequency, agent_type from public.agents
--   where slug = 'content-scheduler';
--
--   select a.slug, t.name, t.type, t.schedule, t.config->>'instruction' as instruction
--   from public.tasks t
--   join public.agents a on a.id = t.agent_id
--   where a.slug = 'content-scheduler';
