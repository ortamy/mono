-- ─────────────────────────────────────────────────────────────────────────────
-- 035: Sales-Closer получает «зрение» — заявки из landing_leads.
--
-- Код уже вкладывает в промпт последние новые заявки
-- (lib/agents/tools/leads-fetcher.ts). Осталось, чтобы задача по умолчанию
-- просила их разобрать, а роль не отправляла модель в Telegram: заявки там
-- больше не ищем.
--
-- Почему миграция, а не только сиды в lib/agents/store.ts: SEED_AGENTS и
-- SEED_TASKS работают лишь в файловом fallback. На проде агент и задача уже
-- лежат в public.agents / public.tasks (025), и новая формулировка туда сама
-- не попадёт.
--
-- Скрипт идемпотентный: повторный запуск не дублирует задачу и не дописывает
-- инструкцию второй раз. Ручные правки админа, не совпадающие с сидом, не
-- затираются: у каждого UPDATE условие по старому значению.
-- ─────────────────────────────────────────────────────────────────────────────

-- 1. Роль: источник данных — база, а не Telegram.
update public.agents
set description = 'Квалифицирует последние заявки из базы по ICP. Готовит черновики ответов и отмечает Anti-Persona.'
where slug = 'sales-closer'
  and description like '%Telegram%';

-- 2. Название задачи, созданной сидом 025. Условие по точному старому имени
--    не трогает задачу, которую админ уже переименовал сам.
update public.tasks t
set name = 'Проанализировать последние заявки'
from public.agents a
where a.id = t.agent_id
  and a.slug = 'sales-closer'
  and t.name = 'Проверить новые заявки в Telegram';

-- 3. Инструкция: агент сам берёт заявки и пишет черновики, а не «просматривает
--    Telegram». Условие по подстроке делает UPDATE безопасным для повторного
--    запуска.
update public.tasks t
set config = jsonb_set(
  coalesce(t.config, '{}'::jsonb),
  '{instruction}',
  to_jsonb('Проанализируй последние заявки, квалифицируй их и напиши черновики ответов.')
)
from public.agents a
where a.id = t.agent_id
  and a.slug = 'sales-closer'
  and coalesce(t.config->>'instruction', '') not like
    '%Проанализируй последние заявки, квалифицируй их и напиши черновики ответов%';

-- Проверка после выполнения:
--   select slug, name, description from public.agents where slug = 'sales-closer';
--   select t.name, t.config->>'instruction' as instruction
--   from public.tasks t
--   join public.agents a on a.id = t.agent_id
--   where a.slug = 'sales-closer';
-- ─────────────────────────────────────────────────────────────────────────────
