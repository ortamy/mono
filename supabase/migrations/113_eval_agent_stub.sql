-- ─────────────────────────────────────────────────────────────────────────────
-- 113: «Eval Agent» — роль и товар-анонс в статусе `draft`.
--
-- Зачем. План Evals зафиксирован: агент будет прогонять других AI-агентов по
-- «Золотому датасету», сравнивать ответы с эталоном, находить регрессии между
-- версиями промпта и предлагать правки. Рантайма пока нет — нет датасета,
-- рубрики и judge-модели, поэтому продавать нечего. Карточка нужна админке,
-- чтобы роль не потерялась между релизами:
--
--   • публичный каталог отдаёт только `live` (`lib/marketplace/catalog.ts`,
--     `filterCatalog`), поэтому клиент карточку не видит и вопросов не задаёт;
--   • админка читает каталог с `includeDraft` и видит товар;
--   • роль `eval-agent` лежит в `STUB_AGENT_SLUGS`: в `/admin/agents` карточка
--     показывает бейдж «В разработке», кнопка «Запустить» выключена, а
--     `POST /api/admin/agents/run` отвечает 409. Без этого списка карточка
--     позвала бы общий промпт совета директоров на выдуманную оценку качества.
--
-- Категория роли — `internal`, а не `client`, намеренно: это внутренний
-- инструмент студии, а `category = 'client'` означает «показывать в кабинете
-- клиента». На запуске категория меняется на `client`, слаг уходит из
-- `STUB_AGENT_SLUGS`, статус товара — на `live`.
--
-- Тарифов у товара нет намеренно: внутренний инструмент не продаётся. Пустой
-- `marketplace_tiers` — это и есть «купить нельзя»; публичный каталог вдобавок
-- отфильтровал бы карточку по `tiers.length > 0`, если её перевести в `live`
-- раньше времени.
--
-- Идемпотентность: повторный прогон не дублирует ни роль, ни товар. Статус
-- товара НЕ перезаписывается: `live` — это решение человека, и миграция не
-- должна откатывать его назад в `draft`.
--
-- Номер 113: последний занятый — `112_blog_titles_rewrite.sql`; `applied_migrations.version`
-- — первичный ключ, две «113» сломали бы журнал. Миграции 105+ регистрируются
-- сами (042 от них этого уже не требует), поэтому в бэкфилл 042 файл не
-- добавляется.
-- ─────────────────────────────────────────────────────────────────────────────

begin;

-- ── 1. Роль-заглушка ─────────────────────────────────────────────────────────
--
-- `on-demand` — запуск кнопкой из карточки, не по расписанию. `idle` — статус
-- прогона, а не готовности продукта: «в разработке» живёт в `STUB_AGENT_SLUGS`,
-- чтобы один список блокировал кнопку, паспорт, граф и API одновременно.

insert into public.agents (slug, name, description, status, priority, frequency, agent_type, category)
values (
  'eval-agent',
  'Eval Agent',
  'Прогоняет других AI-агентов по «Золотому датасету», сравнивает ответы с эталоном, находит регрессии и предлагает правки в промпты. Запуск откроется вместе с рантаймом.',
  'idle',
  'on-demand',
  'As needed',
  'worker',
  'internal'
)
on conflict (slug) do nothing;

-- Если строку создали вручную под отладку — приводим служебные поля к продукту.
-- Это не «перезапись решения человека»: category/priority/frequency заданы
-- продуктом, а не админом.
update public.agents
set category = 'internal',
    priority = 'on-demand',
    frequency = 'As needed',
    agent_type = 'worker'
where slug = 'eval-agent';

-- ── 2. Товар витрины ────────────────────────────────────────────────────────
--
-- `status = 'draft'` — единственное отличие от живой карточки. `agent_id`
-- связывает товар с ролью: каталог достаёт `agentSlug` join-ом, а заказы
-- отказываются продавать товар без рантайма.
--
-- `category = 'internal'` — не категория витрины, а честная пометка, что товар
-- внутренний. `delivery_mode = 'self-serve'` — заявленное намерение продукта;
-- пока роль в `STUB_AGENT_SLUGS`, запуск всё равно закрыт и на сервере, и в UI.

insert into public.marketplace_products
  (slug, agent_id, kind, delivery_mode, category, status, featured, sort_order, icon, cover_url, copy, version)
select
  'eval-agent',
  agents.id,
  'agent',
  'self-serve',
  'internal',
  'draft',
  false,
  120,
  'shield',
  null,
  $copy${
    "ru": {
      "name": "Контролёр качества",
      "summary": "Автоматически тестирует других AI-агентов на «Золотом датасете», находит регрессии и предлагает правки в промпты.",
      "description": "Прогоняет агентов по заранее размеченному «Золотому датасету»: сравнивает ответ с эталоном и рубрикой, фиксирует падение качества между версиями промпта и объясняет, какой именно пункт инструкции сломался. На выходе — отчёт с регрессиями и конкретной правкой промпта, а не общая оценка «стало хуже».",
      "features": [
        "Прогон агента по «Золотому датасету» с рубрикой оценки",
        "Сравнение версий промпта и поиск регрессий",
        "Конкретные правки в промпт с доказательством из фикстуры"
      ]
    },
    "en": {
      "name": "Quality Evaluator",
      "summary": "Automatically tests other AI agents against a golden dataset, catches regressions and proposes prompt fixes.",
      "description": "Runs agents against a pre-labelled golden dataset: compares each answer with the reference and the rubric, records quality drops between prompt versions, and explains which instruction broke. The output is a regression report with a concrete prompt fix, not a vague \"it got worse\".",
      "features": [
        "Golden-dataset runs scored against a rubric",
        "Prompt-version comparison and regression detection",
        "Concrete prompt fixes backed by a failing fixture"
      ]
    }
  }$copy$::jsonb,
  '0.1.0'
from public.agents
where agents.slug = 'eval-agent'
on conflict (slug) do update set
  -- coalesce, а не excluded: повторный прогон на базе без роли не должен отвязать
  -- уже связанный товар. Статус не трогаем — его выставляет человек.
  agent_id = coalesce(excluded.agent_id, marketplace_products.agent_id),
  kind = excluded.kind,
  delivery_mode = excluded.delivery_mode,
  category = excluded.category,
  featured = excluded.featured,
  sort_order = excluded.sort_order,
  icon = excluded.icon,
  copy = excluded.copy,
  version = excluded.version,
  updated_at = now();

commit;

-- Самозапись в журнал (соглашение 042): после commit, потому что строка журнала —
-- это факт «файл применён» и она не должна откатываться вместе с DML.
insert into public.applied_migrations (version, name)
values ('113', '113_eval_agent_stub')
on conflict (version) do nothing;

-- Проверка после выполнения:
--
--   select slug, category, priority, frequency, agent_type
--   from public.agents where slug = 'eval-agent';
--   -- category = 'internal', priority = 'on-demand'
--
--   select slug, category, status, delivery_mode, agent_id, version
--   from public.marketplace_products where slug = 'eval-agent';
--   -- status = 'draft', category = 'internal', agent_id не null
--
--   select count(*) from public.marketplace_tiers t
--   join public.marketplace_products p on p.id = t.product_id
--   where p.slug = 'eval-agent';
--   -- ожидаем 0: внутренний инструмент не продаётся
--
--   select count(*) from public.marketplace_products where slug = 'eval-agent';
--   -- ожидаем ровно 1 (повторный прогон миграции не дублирует)
