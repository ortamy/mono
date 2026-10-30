-- ─────────────────────────────────────────────────────────────────────────────
-- 033: UI-Инспектор и UX-Аудитор — агенты AI-совета со «зрением».
--
-- Оба агента смотрят на сайт скриншотом: executive.ts забирает PNG через
-- Microlink и отправляет его в vision-модель OpenRouter. Задачи по умолчанию —
-- тип `manual` с инструкцией в config, как у остальных ролей совета.
--
-- Почему файл называется 033, а не 031_visual_agents.sql из ТЗ: номер 031 уже
-- занят миграцией 031_orchestrator.sql, а 032 — миграцией уроков агентов. Два
-- файла с одним префиксом ломают порядок применения и делают `supabase db push`
-- непредсказуемым.
--
-- Скрипт идемпотентный: повторный запуск не дублирует ни агентов, ни задачи и
-- не затирает ручные правки описаний.
-- ─────────────────────────────────────────────────────────────────────────────

insert into public.agents (slug, name, description, status, priority, frequency) values
  (
    'ui-auditor',
    'UI-Инспектор',
    'Визуальный аудит интерфейса. Ищет кривые отступы, проблемы с контрастом и устаревший дизайн.',
    'idle',
    'routine',
    'After deploy'
  ),
  (
    'ux-auditor',
    'UX-Аудитор',
    'Оценивает конверсию и доверие. Проверяет CTA, понятность оффера и когнитивную нагрузку.',
    'idle',
    'routine',
    'Weekly'
  )
on conflict (slug) do nothing;

-- Если агент уже был создан вручную (например, при отладке), миграция всё равно
-- приводит его приоритет и частоту к заявленным значениям.
update public.agents
set priority = seed.priority,
    frequency = seed.frequency
from (
  values
    ('ui-auditor', 'routine', 'After deploy'),
    ('ux-auditor', 'routine', 'Weekly')
) as seed (slug, priority, frequency)
where agents.slug = seed.slug;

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
      'ui-auditor',
      'Визуальный аудит главной страницы',
      'Проведи визуальный аудит главной страницы (getmono.site). Найди ошибки выравнивания и UI-баги.'
    ),
    (
      'ux-auditor',
      'Аудит конверсии главной страницы',
      'Оцени главную страницу (getmono.site) на конверсию. Понятен ли оффер? Где слабые места?'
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
--   select slug, name, priority, frequency from public.agents
--   where slug in ('ui-auditor', 'ux-auditor')
--   order by slug;
--
--   select a.slug, t.name, t.type, t.schedule, t.config->>'instruction' as instruction
--   from public.tasks t
--   join public.agents a on a.id = t.agent_id
--   where a.slug in ('ui-auditor', 'ux-auditor')
--   order by a.slug;
-- ─────────────────────────────────────────────────────────────────────────────
