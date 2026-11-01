-- ─────────────────────────────────────────────────────────────────────────────
-- 053: Маркетинг-стратег — недельный контент-план по канону соцсетей.
--
-- Зачем роль: у студии есть LinkedIn-агент под три сегмента (048) и контент-
-- редактор (039), но нет роли, которая собирает план на неделю: какие посты,
-- на каких каналах, под какой сегмент, с каким CTA и языком. Канон лежит в
-- промптбуке 052, поэтому роль читает его в рантайме
-- (`lib/agents/tools/social-strategy-fetcher.ts`) и не дублирует правила.
--
-- Почему миграция, а не только сид в lib/agents/store.ts: SEED_AGENTS и
-- SEED_TASKS работают лишь в файловом fallback. На проде агент и его задача
-- лежат в public.agents / public.tasks, и новые строки туда сами не попадут.
--
-- Текст описания и инструкции продублирован в lib/agents/marketing-strategist.ts:
-- один модуль — три потребителя (сид, миграция, тест). Дрейф ловит
-- tests/marketing-strategist.test.mts.
--
-- Скрипт идемпотентный: повторный запуск не дублирует ни агента, ни задачу.
-- ─────────────────────────────────────────────────────────────────────────────

begin;

-- ── 1. Агент ────────────────────────────────────────────────────────────────

insert into public.agents (slug, name, description, status, priority, frequency, agent_type, category) values
  (
    'marketing-strategist',
    'Маркетинг-стратег',
    'Планирует соцсети по канону стратегии: сегменты, каналы, недельный ритм и CTA. Собирает контент-план и готовые тексты для SMB, mid-market и enterprise, включая перевод хуков на грузинский.',
    'idle',
    'routine',
    'Weekly',
    'worker',
    'internal'
  )
on conflict (slug) do nothing;

-- Если агент уже создан вручную (например, при отладке), миграция всё равно
-- приводит его приоритет, частоту, тип и категорию к заявленным значениям.
update public.agents
set category = 'internal',
    priority = 'routine',
    frequency = 'Weekly',
    agent_type = 'worker'
where slug = 'marketing-strategist';

-- ── 2. Задача по умолчанию ──────────────────────────────────────────────────
--
-- Тип `manual`, как у остальных ролей: отдельного обработчика нет, поэтому
-- config->>'instruction' — это контракт ответа, а не исполняемый промпт.
-- Генерация идёт из карточки агента (`buildMarketingStrategistPrompt`).
-- Долларовая кавычка обходит конфликт со знаками `$` в ценах ($1,000, $100/mo).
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
      'marketing-strategist',
      'Собрать недельный контент-план по стратегии соцсетей',
      $prompt$Собери недельный контент-план по канону соцсетей из промптбука «Social Media Strategy — 3 сегмента» (канон приходит блоком SOCIAL_STRATEGY).

Правила:
- Сегменты и каналы: SMB — Facebook и Instagram; Mid-Market — LinkedIn и X; Enterprise — LinkedIn и X.
- Ритм — раздел 7, форматы — раздел 8, языки — раздел 9.
- Цена SMB: $1,000 setup + $100/mo. Хук $200 — только в личных сообщениях, в постах его нет.
- Для каждого SMB-поста дай перевод хука и CTA на грузинский с пометкой «нужна вычитка носителя».
- Не выдумывай цифры, клиентов, кейсы и гарантии. Чего не хватает — в блок «Чего не хватает».
- Верни ровно блоки из раздела 13: таблицу плана, по одному готовому посту на сегмент, переводы для SMB, список нехватки данных.
- Ничего не публикуй и не отправляй: только черновик для человека.$prompt$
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
values ('053', '053_marketing_strategist')
on conflict (version) do nothing;

-- Проверка после выполнения:
--   select slug, name, priority, frequency, agent_type, category
--   from public.agents where slug = 'marketing-strategist';
--
--   select a.slug, t.name, t.type, t.schedule, t.config->>'instruction' as instruction
--   from public.tasks t
--   join public.agents a on a.id = t.agent_id
--   where a.slug = 'marketing-strategist';
--
--   select version, name from public.applied_migrations where version = '053';
