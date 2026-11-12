-- ─────────────────────────────────────────────────────────────────────────────
-- 124: «Pet Project Idea Validator» — роль-заглушка в админке.
--
-- Зачем. Phase 9 бэклога (`docs/01-product/BACKLOG.md`): агент валидирует идею
-- пет-проекта до первой строки кода — конкуренты на Product Hunt, обсуждения в
-- Reddit и Twitter, поисковый спрос, отчёт «стоит ли это кодить». Рантайма нет:
-- нужны платные API (Product Hunt, Reddit, Trends) и ворота `$5,000 MRR`.
--
-- Почему миграция, а не только сид: `SEED_AGENTS` работает лишь в файловом
-- fallback. На проде ростер лежит в `public.agents`, и новая карточка сама туда
-- не попадёт — в админке её просто не будет.
--
-- Почему `internal`: это внутренний инструмент студии и будущий продукт для
-- вайбкодеров, а не агент клиентского тенанта. `category = 'client'` показал бы
-- карточку в кабинете клиента, где обещание без рантайма и цены только путает.
--
-- Почему без товара витрины: три анонса вертикалей (118) публикуются карточками
-- `live`, потому что продают направление. Здесь наоборот — витрина обещала бы
-- покупку раньше, чем появились платные API и цена. Товар заводится вместе с
-- рантаймом, тогда же слаг уходит из `STUB_AGENT_SLUGS`.
--
-- Идемпотентность: повторный прогон не дублирует роль. `on conflict do update`
-- приводит к продукту служебные поля (category/priority/frequency/agent_type) —
-- это значения сида, а не ручная правка админа. `status` не трогаем: `running`
-- выставляется прогоном, и миграция не должна его сбрасывать.
--
-- Номер 124: последний занятый — `123_b2a_readiness_audit.sql`;
-- `applied_migrations.version` — первичный ключ, две «124» сломали бы журнал.
-- Миграции 105+ регистрируются сами, поэтому в бэкфилл 042 файл не добавляется.
-- ─────────────────────────────────────────────────────────────────────────────

begin;

insert into public.agents (slug, name, description, status, priority, frequency, agent_type, category)
values (
  'pet-project-validator',
  'Pet Project Idea Validator',
  'Проверяет идею пет-проекта до первой строки кода: конкуренты на Product Hunt, обсуждения в Reddit и Twitter, поисковый спрос и вердикт «стоит ли это кодить». Запуск откроется вместе с платными API.',
  'idle',
  'on-demand',
  'As needed',
  'worker',
  'internal'
)
on conflict (slug) do update set
  name = excluded.name,
  description = excluded.description,
  priority = excluded.priority,
  frequency = excluded.frequency,
  agent_type = excluded.agent_type,
  category = excluded.category;

commit;

-- Самозапись в журнал (соглашение 042): после commit, потому что строка журнала —
-- факт «файл применён» и не должна откатываться вместе с DML.
insert into public.applied_migrations (version, name)
values ('124', '124_pet_project_validator_stub')
on conflict (version) do nothing;

-- Проверка после выполнения:
--
--   select slug, name, category, priority, frequency, agent_type, status
--   from public.agents where slug = 'pet-project-validator';
--   -- category = 'internal', priority = 'on-demand', agent_type = 'worker', status = 'idle'
--
--   select count(*) from public.marketplace_products
--   where slug = 'pet-project-validator';
--   -- ожидаем 0: товара витрины у заглушки нет, покупка не предлагается
--
--   select count(*) from public.agents where slug = 'pet-project-validator';
--   -- ожидаем ровно 1 (повторный прогон миграции не дублирует)
--
--   select version, name from public.applied_migrations where version = '124';
--   -- ожидаем 124 | 124_pet_project_validator_stub
