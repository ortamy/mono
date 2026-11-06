-- ─────────────────────────────────────────────────────────────────────────────
-- 098: «AI Financial Analyst» — продаваемая роль витрины + вид действия
--      `publish_financial_model`.
--
-- Зачем роль. Студия продаёт сборку финансовых моделей и бизнес-аудит для
-- стартапов, но исполнять это было некому: `finance-controller` считает
-- внутреннюю бухгалтерию студии, `revenue-scout` оценивает рынок города,
-- `business-value-translator` переводит ценность в деньги. Модель клиента
-- (P&L, Cash Flow, Unit Economics) не собирал никто. Роль делает это по
-- вводным клиента: описанию бизнеса и текущим цифрам.
--
-- Ключевое условие продукта — HITL. Партнёр-экономист проверяет и подписывает
-- модель, поэтому агент не отправляет результат клиенту. Его выход — черновик
-- `publish_financial_model` в `action_queue`: партнёр редактирует текст
-- (PATCH /api/admin/action-queue) и нажимает Approve. Доставку клиенту делает
-- человек; исполнитель лишь фиксирует подпись в `admin_actions`.
--
-- Почему новый вид действия, а не `send_email`/`save_knowledge`.
--   • `send_email` зафиксировал бы внешнюю доставку, которой не было, и
--     потребовал бы адресата, которого у черновика нет;
--   • `save_knowledge` перезаписал бы базу знаний клиента, а модель — документ,
--     а не текст для виджета;
--   • у вида нет полей «кому отправить»: HITL не зависит от дисциплины модели.
-- Риск `high` (не `medium`): это единственный внутренний вид, чей одобренный
-- текст становится документом клиента, по которому инвестор принимает решение.
-- Политика — `approval_required`: `action_queue.policy` имеет такой default (089),
-- и `policyForAction` не возвращает иного ни для одного вида.
--
-- Почему миграция, а не только сид. SEED_AGENTS/SEED_TASKS работают лишь в
-- файловом fallback, а витрина на проде читает `marketplace_products`. Тот же
-- текст экспортируют `lib/agents/prompts/financial-analyst.ts` (роль) и
-- `data/marketplace.ts` (карточка); дрейф ловит `tests/financial-analyst.test.mts`.
--
-- Номер 098: 097 занят файлом `097_fulfillment.sql`, `applied_migrations.version`
-- — первичный ключ. Файл добавлен в бэкфилл 042, иначе
-- `tests/migration-checker.test.mts` падает.
--
-- Идемпотентность: повторный запуск не дублирует ни констрейнт, ни агента, ни
-- задачу, ни товар, ни тарифы. begin/commit оставляют частичное применение
-- невозможным; самозапись в журнал — после commit, как в 078/094.
-- ─────────────────────────────────────────────────────────────────────────────

begin;

-- ── 1. Вид действия очереди ────────────────────────────────────────────────
--
-- У `action_type` check объявлен inline в 043; Postgres дал ему имя
-- `action_queue_action_type_check`, в 094 он пересоздан с пятью значениями.
-- Пересоздаём ещё раз, а не добавляем второй: два ограничения на одной колонке
-- отбрасывали бы часть значений.

alter table public.action_queue
  drop constraint if exists action_queue_action_type_check;

alter table public.action_queue
  add constraint action_queue_action_type_check
  check (action_type in (
    'send_telegram',
    'send_email',
    'save_knowledge',
    'publish_artifact',
    'publish_finops_report',
    'publish_financial_model'
  ));

comment on column public.action_queue.action_type is
  'send_telegram | send_email | save_knowledge | publish_artifact | publish_finops_report | publish_financial_model. Финансовая модель одобряется человеком и НЕ отправляется клиенту исполнителем: подпись фиксируется в admin_actions, доставку делает партнёр-экономист.';

-- Инвариант HITL для финансовой модели: подпись человека обязательна.
--
-- `action_queue.policy` по умолчанию `approval_required` (089), но констрейнт
-- 089 разрешает `auto_approved` всем неразрушающим видам. Для модели это
-- недопустимо: авто-одобренный черновик означал бы подпись без человека, а
-- именно подпись партнёра-экономиста — суть продукта. Здесь запрет становится
-- инвариантом БД, а не соглашением кода: то же правило проверяет
-- `assertPolicyAllowsDraft` и `isAutoApprovableAction`
-- (`lib/agents/action-policy.ts`, список `MANUAL_SIGNATURE_ACTION_TYPES`).

alter table public.action_queue
  drop constraint if exists action_queue_financial_model_manual_check;

alter table public.action_queue
  add constraint action_queue_financial_model_manual_check
  check (action_type <> 'publish_financial_model' or policy = 'approval_required');

-- ── 2. Агент ────────────────────────────────────────────────────────────────
--
-- `category = 'client'`: роль работает с данными клиента, а не студии, и её
-- результат уходит клиенту после подписи. `on-demand` — запуск кнопкой из
-- карточки с брифом (описание бизнеса + текущие цифры), не по расписанию.

insert into public.agents (slug, name, description, status, priority, frequency, agent_type, category) values
  (
    'ai-financial-analyst',
    'AI Financial Analyst',
    'Финансовый аналитик: по описанию бизнеса и текущим цифрам собирает структуру финансовой модели — P&L, Cash Flow и Unit Economics — и резюме для инвестора. Не выдумывает цифры и не отправляет результат клиенту: черновик проверяет и подписывает экономист-партнёр.',
    'idle',
    'on-demand',
    'As needed',
    'worker',
    'client'
  )
on conflict (slug) do nothing;

-- Если агент уже создан вручную (отладка, локальная база), миграция приводит
-- служебные поля к заявленным значениям. Это не «перезапись решения человека»:
-- category/priority/frequency заданы продуктом, а не админом.
update public.agents
set category = 'client',
    priority = 'on-demand',
    frequency = 'As needed',
    agent_type = 'worker'
where slug = 'ai-financial-analyst';

-- ── 3. Задача по умолчанию ──────────────────────────────────────────────────
--
-- `manual`: отчёт роли строит `runAgentReport` из карточки, cron-путь
-- `HANDLERS.manual` LLM не вызывает. Новый тип задачи потребовал бы обработчика,
-- check-констрейнта и формы в /admin/tasks — лишний слой для роли-кнопки.
--
-- Текст инструкции — тот же, что `FINANCIAL_ANALYST_INSTRUCTION` в
-- `lib/agents/prompts/financial-analyst.ts` (≤1000 символов, лимит
-- `manualConfigSchema.instruction`).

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
      'ai-financial-analyst',
      'Финансовая модель и аудит бизнеса',
      $prompt$Собери черновик финансовой модели по вводным: описание бизнеса, текущие цифры, валюта и горизонт.

Правила:
- Каждую цифру помечай источником [ВВОД], [ИСТОРИЯ], [РАСЧЁТ] или [ОЦЕНКА]; чего нет во вводных — пиши «не задано» и задавай вопрос, а не выдумывай.
- Держи арифметику: сумма строк равна итогу, прибыль не равна деньгам — расхождение объясняй.
- Ничего не отправляй и не публикуй: результат — черновик для экономиста-партнёра в Action Queue.$prompt$
    )
) as seed (slug, name, instruction)
join public.agents on agents.slug = seed.slug
where not exists (
  select 1
  from public.tasks existing
  where existing.agent_id = agents.id
    and existing.name = seed.name
);

-- ── 4. Товар витрины ────────────────────────────────────────────────────────
--
-- `category = 'ops'`, а не 'operations': фильтр витрины печатает подпись из
-- словаря `components/marketplace/copy.ts` по ключу категории, а свободная
-- строка 'operations' показалась бы на обеих локалях английским словом без
-- подписи. 'ops' — канон («Операции» / «Operations»).
--
-- `icon = 'chart-column'` — слаг из карты `components/marketplace/product-icon.tsx`.
-- `agent_id` — подзапрос, а не join: на базе без роли товар не должен молча
-- исчезнуть (085). Пустой agent_id видно в проверке внизу и лечится повторным
-- применением миграции.
--
-- `sort_order = 100` — после `sales-outreach` (90): товар новый, но не
-- featured. `status = 'live'`: карточка живая и заявку собрать можно.

insert into public.marketplace_products
  (slug, agent_id, kind, category, status, featured, sort_order, icon, copy, version)
select
  seed.slug,
  (select agents.id from public.agents where agents.slug = seed.agent_slug),
  'agent',
  seed.category,
  'live',
  seed.featured,
  seed.sort_order,
  seed.icon,
  seed.copy::jsonb,
  '1.0.0'
from (
  values
    (
      'ai-financial-analyst',
      'ai-financial-analyst',
      'ops',
      false,
      100,
      'chart-column',
      $copy${
        "ru": {
          "name": "AI Financial Analyst",
          "summary": "Финансовая модель и аудит от ИИ под контролем профессионального экономиста. Срок: 48 часов.",
          "description": "Собирает структуру финансовой модели по вводным клиента — P&L, Cash Flow и Unit Economics — и текстовое резюме для инвестора. Каждая цифра помечена источником: что прислал клиент, что посчитано формулой, что оценено диапазоном. Агент не отправляет результат клиенту: черновик проверяет, правит и подписывает экономист-партнёр, поэтому к вам приходит модель с проверенной арифметикой и явными допущениями. Срок: 48 часов.",
          "features": [
            "P&L по месяцам и итогу периода",
            "Cash Flow: burn, остаток денег и runway",
            "Unit Economics: CAC, LTV, payback",
            "Резюме для инвестора на 250–400 слов",
            "Проверка и подпись экономиста-партнёра"
          ]
        },
        "en": {
          "name": "AI Financial Analyst",
          "summary": "Financial model and audit by AI under a professional economist's control. Delivery: 48 hours.",
          "description": "Builds the structure of a financial model from the client's inputs — P&L, Cash Flow and Unit Economics — plus a written summary for investors. Every figure is tagged with its source: what the client provided, what was calculated, what was estimated as a range. The agent never sends the result: a partner economist reviews, edits and signs the draft, so you receive a model with checked arithmetic and explicit assumptions. Delivery: 48 hours.",
          "features": [
            "P&L by month and for the period",
            "Cash Flow: burn, cash balance and runway",
            "Unit Economics: CAC, LTV, payback",
            "Investor summary of 250–400 words",
            "Reviewed and signed by a partner economist"
          ]
        }
      }$copy$
    )
) as seed (slug, agent_slug, category, featured, sort_order, icon, copy)
on conflict (slug) do update set
  -- coalesce, а не excluded напрямую: повторный прогон на базе без роли не должен
  -- отвязать уже работающий товар от agent_id.
  agent_id = coalesce(excluded.agent_id, marketplace_products.agent_id),
  category = excluded.category,
  status = excluded.status,
  featured = excluded.featured,
  sort_order = excluded.sort_order,
  icon = excluded.icon,
  copy = excluded.copy,
  version = excluded.version;

-- ── 5. Тарифы ───────────────────────────────────────────────────────────────
--
-- Правило цен этапа 3 (091, `lib/marketplace/pricing.ts`):
--   • Standard — $299, утверждённая цена продукта;
--   • Mindful  — Standard × 3.5 = $1 046.50;
--   • Super Smart — $0, то есть Custom / Contact Sales. Ноль не доходит до
--     счёта (`resolveAgentPaymentSku` отклоняет price <= 0).
--
-- Кредиты — та же арифметика, что 088: `max(3, round(price / 20)) = 15`,
-- затем ×4 у Mindful и ×10 у Super Smart. Потолки на прогон — как у остальных
-- товаров. `maxOutputTokens = 4800` у всех трёх уровней: финансовая модель в
-- 2 000 токенов не влезает, и тариф не должен обрезать P&L на середине.
--
-- `features` тарифа пуст намеренно (соглашение 085): колонка одна на оба языка,
-- и на /en/marketplace она печатала бы русский текст. Фичи продукта живут в
-- `copy.ru.features` / `copy.en.features`.

insert into public.marketplace_tiers
  (product_id, tier, title, price_usd, currency, term_days, limits, features, is_active, sort_order)
select
  products.id,
  seed.tier,
  seed.title,
  seed.price_usd,
  'USD',
  30,
  seed.limits::jsonb,
  '[]'::jsonb,
  true,
  seed.sort_order
from public.marketplace_products products
join (
  values
    ('ai-financial-analyst', 'standard', 'Standard', 299,
      '{"runsPerMonth":4,"safetyRunsPerDay":20,"maxPagesPerRun":1,"artifacts":[],"modes":[],"maxOutputTokens":4800,"creditsPerMonth":15,"maxCreditsPerRun":3,"maxToolCallsPerRun":6}', 10),
    ('ai-financial-analyst', 'mindful', 'Mindful', 1046.50,
      '{"runsPerMonth":10,"safetyRunsPerDay":60,"maxPagesPerRun":2,"artifacts":[],"modes":[],"maxOutputTokens":4800,"creditsPerMonth":60,"maxCreditsPerRun":6,"maxToolCallsPerRun":8}', 20),
    ('ai-financial-analyst', 'super-smart', 'Super Smart', 0,
      '{"runsPerMonth":30,"safetyRunsPerDay":120,"maxPagesPerRun":3,"artifacts":[],"modes":[],"maxOutputTokens":4800,"creditsPerMonth":150,"maxCreditsPerRun":8,"maxToolCallsPerRun":12}', 30)
) as seed (product_slug, tier, title, price_usd, limits, sort_order)
  on seed.product_slug = products.slug
on conflict (product_id, tier) do update set
  price_usd = excluded.price_usd,
  term_days = excluded.term_days,
  limits = excluded.limits,
  features = excluded.features,
  is_active = excluded.is_active,
  sort_order = excluded.sort_order;

commit;

-- Самозапись в журнал (соглашение 042). После commit: строка журнала — факт
-- «файл применён», она не должна откатываться вместе с DML.
insert into public.applied_migrations (version, name)
values ('098', '098_ai_financial_analyst')
on conflict (version) do nothing;

-- Проверка после выполнения:
--
--   select conname, pg_get_constraintdef(oid) from pg_constraint
--   where conrelid = 'public.action_queue'::regclass
--     and conname = 'action_queue_action_type_check';
--   -- ожидаем ровно один констрейнт с шестью значениями
--
--   select slug, name, category, priority, frequency, agent_type
--   from public.agents where slug = 'ai-financial-analyst';
--   -- category = 'client', priority = 'on-demand'
--
--   select a.slug, t.name, t.type, t.schedule, t.config->>'instruction' as instruction
--   from public.tasks t join public.agents a on a.id = t.agent_id
--   where a.slug = 'ai-financial-analyst';
--   -- ровно одна задача, type = 'manual', instruction ≤ 1000 символов
--
--   select slug, category, status, sort_order, agent_id
--   from public.marketplace_products where slug = 'ai-financial-analyst';
--   -- category = 'ops', status = 'live', agent_id не null
--
--   select t.tier, t.price_usd, t.term_days, t.is_active, t.limits->>'creditsPerMonth'
--   from public.marketplace_tiers t
--   join public.marketplace_products p on p.id = t.product_id
--   where p.slug = 'ai-financial-analyst' order by t.sort_order;
--   -- ожидаем standard 299.00 / 15, mindful 1046.50 / 60, super-smart 0 / 150
--
--   select version, name from public.applied_migrations where version = '098';
