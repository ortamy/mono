-- ─────────────────────────────────────────────────────────────────────────────
-- 062: «Разведчик выручки» — оценка рынка и GTM для отрасли и города.
--
-- Зачем роль: у студии есть `competitor-scout` (заметки по конкурентам) и
-- `revenue-guardian` (CRO: продление и отток текущих клиентов), но нет роли,
-- которая до первого касания отвечает «сколько клиентов и денег в этом городе
-- и как туда зайти». Запуск из карточки получает бриф: отрасль, город и
-- необязательное проверенное число клиентов; отчёт собирает ICP, потенциал
-- выручки по трём тарифам, три боли и один питч.
--
-- Почему миграция, а не только сид в lib/agents/store.ts: SEED_AGENTS и
-- SEED_TASKS работают лишь в файловом fallback. На проде агент и его задача
-- лежат в public.agents / public.tasks, и новые строки туда сами не попадут.
--
-- Почему `manual`, а не новый тип задачи: бриф приходит из карточки агента
-- (`buildRevenueScoutPrompt` в executive.ts), а `HANDLERS.manual` LLM не
-- вызывает. Новый тип потребовал бы обработчика, check-констрейнта и формы в
-- /admin/tasks — для роли, которая запускается кнопкой, это лишний слой.
--
-- Текст описания и инструкции продублирован в lib/agents/revenue-scout.ts:
-- один модуль — три потребителя (сид, миграция, тест). Дрейф ловит
-- tests/revenue-scout.test.mts.
--
-- Идемпотентность: повторный запуск не дублирует ни агента, ни задачу.
-- ─────────────────────────────────────────────────────────────────────────────

begin;

-- ── 1. Агент ────────────────────────────────────────────────────────────────

insert into public.agents (slug, name, description, status, priority, frequency, agent_type, category) values
  (
    'revenue-scout',
    'Разведчик выручки',
    'Оценивает рынок отрасли в городе: число потенциальных клиентов, потенциал выручки по трём тарифам mono. и Go-To-Market с тремя болями и питчем. Черновик для проверки человеком, не для отправки клиенту.',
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
where slug = 'revenue-scout';

-- ── 2. Задача по умолчанию ──────────────────────────────────────────────────
--
-- Тип `manual`: config->>'instruction' — контракт ответа, а не исполняемый
-- промпт. Генерация идёт из карточки агента (`buildRevenueScoutPrompt`).
-- Долларовая кавычка обходит конфликт со знаками `$` в ценах ($1,000, $5,000).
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
      'revenue-scout',
      'Разведка рынка: потенциал выручки и GTM',
      $prompt$Оцени рынок отрасли и города из брифа: сколько потенциальных клиентов (ICP), какой потенциал выручки по трём тарифам mono. и какой Go-To-Market даст первые сделки.

Правила:
- Каждая цифра получает метку [ВВОД], [ДОК], [ОЦЕНКА] или [ДОПУЩЕНИЕ]. Оценка LLM — только диапазоном.
- Цены только из канона: SMB $1,000 setup + $100/mo; Agent OS от $5,000; Enterprise от $100,000. Year-1 и ARR — разные колонки; проектные сделки не называй ARR.
- Ровно три боли, специфичные для отрасли. Один рекомендуемый тариф и один питч.
- Не выдумывай клиентов, кейсы, конверсии, гарантии и ссылки.
- В начале и в конце отчёта — предупреждение «проверьте до отправки клиенту».
- Верни ровно разделы из формата в системном промпте. Ничего не отправляй: только Markdown-черновик.$prompt$
    )
) as seed (slug, name, instruction)
join public.agents on agents.slug = seed.slug
where not exists (
  select 1
  from public.tasks existing
  where existing.agent_id = agents.id
    and existing.name = seed.name
);

commit;

-- ── 3. Самозапись в журнал (соглашение из 042) ──────────────────────────────

insert into public.applied_migrations (version, name)
values ('062', '062_revenue_scout')
on conflict (version) do nothing;

-- Проверка после выполнения:
--   select slug, name, priority, frequency, agent_type, category
--   from public.agents where slug = 'revenue-scout';
--
--   select a.slug, t.name, t.type, t.schedule, t.config->>'instruction' as instruction
--   from public.tasks t
--   join public.agents a on a.id = t.agent_id
--   where a.slug = 'revenue-scout';
--
--   select version, name from public.applied_migrations where version = '062';
