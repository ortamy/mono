-- ─────────────────────────────────────────────────────────────────────────────
-- 037: Legal-Compliance — виртуальный in-house counsel в AI-совете.
--
-- Зачем роль: Enterprise-сделки на $100k+ упираются в юридические возражения —
-- GDPR, EU AI Act, 152-ФЗ, DPA и вопросы удаления персональных данных. Агент
-- аудирует архитектуру Agent OS и готовит черновики политик, а не заменяет
-- юриста: финальные документы всё равно проходят через HITL.
--
-- Почему миграция, а не только сиды в lib/agents/store.ts: SEED_AGENTS и
-- SEED_TASKS работают лишь в файловом fallback. На проде агент и задача лежат
-- в public.agents / public.tasks (025), и новые строки туда сами не попадут.
--
-- Номер 037 взят из ТЗ: 036 в репозитории отсутствует, порядок применения
-- лексикографический, поэтому пропуск номера безопасен.
--
-- Скрипт идемпотентный: повторный запуск не дублирует ни агента, ни задачу.
-- ─────────────────────────────────────────────────────────────────────────────

insert into public.agents (slug, name, description, status, priority, frequency, agent_type) values
  (
    'legal-compliance',
    'Legal-Compliance',
    'Аудит законодательства (GDPR, EU AI Act, 152-ФЗ). Генерация Privacy Policy, DPA и проверка архитектуры на утечки данных.',
    'idle',
    'critical',
    'After deploy',
    'worker'
  )
on conflict (slug) do nothing;

-- Если агент уже был создан вручную (например, при отладке), миграция всё равно
-- приводит его приоритет, частоту и тип к заявленным значениям.
update public.agents
set priority = 'critical',
    frequency = 'After deploy',
    agent_type = 'worker'
where slug = 'legal-compliance';

-- Задача по умолчанию — тип `manual` с инструкцией в config, как у остальных
-- ролей совета: запуск возвращает чек-лист, а не выдуманный «машинный вывод».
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
      'legal-compliance',
      'Проверить архитектуру на соответствие GDPR',
      'Ты — Senior Legal Counsel. Проанализируй нашу архитектуру Agent OS. Проверь: 1) Где хранятся персональные данные (Supabase RLS)? 2) Логируются ли действия ИИ (Audit Trail)? 3) Есть ли механизм удаления данных по запросу (Right to be forgotten)? 4) Соответствует ли HITL требованиям EU AI Act к человеческому надзору? Выдай отчет с рисками и рекомендациями.'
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
--   where slug = 'legal-compliance';
--
--   select a.slug, t.name, t.type, t.schedule, t.config->>'instruction' as instruction
--   from public.tasks t
--   join public.agents a on a.id = t.agent_id
--   where a.slug = 'legal-compliance';
-- ─────────────────────────────────────────────────────────────────────────────
