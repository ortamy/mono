-- ─────────────────────────────────────────────────────────────────────────────
-- 041: Категории агентов — internal (студия mono.) и client (SaaS-клиент).
--
-- Зачем: до этой миграции ростер был смешанным. Внутренние агенты студии
-- (SEO-аудитор, CTO-архитектор, LinkedIn Ghostwriter) и агенты, которые реально
-- работают на бизнес клиента (администратор 24/7, менеджер по продажам,
-- аналитик), лежали в одной таблице без признака принадлежности. Кабинет
-- клиента не мог отфильтровать «чужое»: любой список агентов показывал весь
-- совет директоров студии.
--
-- Контракт:
--   internal — агент работает на mono. (студию): сайт, код, контент, лиды mono.;
--   client   — агент работает на бизнес клиента (клиника, отель, enterprise)
--              и обязан читать данные конкретного account_id.
--
-- Политика по умолчанию — internal: все существующие строки созданы до
-- разделения и принадлежат студии. Клиентские агенты вставляются ниже явно.
--
-- Скрипт идемпотентный: повторный запуск не дублирует ни агента, ни задачу.
-- ─────────────────────────────────────────────────────────────────────────────

-- 1. Колонка. `not null default 'internal'` сразу проставляет значение
--    существующим строкам, поэтому отдельный UPDATE-backfill не нужен.
alter table public.agents
  add column if not exists category text not null default 'internal';

-- 2. Ограничение значений. Пересоздаём, чтобы повторный запуск не падал на
--    «constraint already exists» и чтобы старое ограничение (если было) не
--    разошлось с новым списком.
alter table public.agents drop constraint if exists agents_category_check;
alter table public.agents
  add constraint agents_category_check check (category in ('internal', 'client'));

-- 3. Индекс: кабинет клиента читает выборку `where category = 'client'`.
create index if not exists agents_category_idx on public.agents (category);

-- 4. Клиентские агенты продукта. Роли отличаются от внутренних не названием, а
--    источником данных: они читают website_url и knowledge своего account_id
--    (lib/agents/tenant.ts), а не сайт студии.
insert into public.agents (slug, name, description, status, priority, frequency, agent_type, category) values
  (
    'client-reception',
    'Администратор 24/7',
    'Отвечает на вопросы гостей и пациентов, записывает на приём и выдаёт QR-билеты.',
    'idle',
    'critical',
    'Daily',
    'worker',
    'client'
  ),
  (
    'client-sales',
    'Менеджер по продажам',
    'Квалифицирует входящие заявки клиники и доводит их до записи на приём.',
    'idle',
    'critical',
    'Daily',
    'worker',
    'client'
  ),
  (
    'client-insights',
    'Аналитик клиники',
    'Еженедельный отчёт владельцу: сколько заявок поймано, сколько конверсий и что улучшить.',
    'idle',
    'routine',
    'Weekly',
    'worker',
    'client'
  )
on conflict (slug) do nothing;

-- 5. Если агент уже создан вручную (отладка, локальная база), миграция всё равно
--    приводит категорию и служебные поля к заявленным значениям.
update public.agents
set category = 'client',
    priority = 'critical',
    frequency = 'Daily',
    agent_type = 'worker'
where slug in ('client-reception', 'client-sales');

update public.agents
set category = 'client',
    priority = 'routine',
    frequency = 'Weekly',
    agent_type = 'worker'
where slug = 'client-insights';

-- 6. Задачи по умолчанию. Тип `manual` — как у остальных ролей: запуск отдаёт
--    инструкцию и чек-лист, а живые данные (сайт, база знаний, заявки, оплаты)
--    агент получает в executive-отчёте через account_id тенанта.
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
      'client-reception',
      'Ответить на вопросы посетителей и записать на приём',
      'Ты — администратор бизнеса клиента, работающий 24/7. Ответь на типовые вопросы посетителей (услуги, цены, часы работы, адрес), предложи свободное время для записи и выдай QR-билет на визит. Опирайся на базу знаний и сайт клиента из блока данных; если данных нет — прямо перечисли, каких сведений не хватает.'
    ),
    (
      'client-sales',
      'Квалифицировать заявки и дожать на запись',
      'Проанализируй последние заявки клиента: квалифицируй их по услугам, оцени готовность к записи и предложи короткое сообщение, которое доводит человека до визита. Не выдумывай заявки, которых нет в блоке данных.'
    ),
    (
      'client-insights',
      'Недельный отчёт владельцу бизнеса',
      'Собери недельный отчёт для владельца бизнеса: сколько заявок поймано, сколько из них конверсий в запись и оплату, где теряются посетители и что улучшить на следующей неделе. Используй только реальные цифры из блока данных; если метрик нет — честно перечисли, какие данные нужны.'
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
--   select category, count(*) from public.agents group by category;
--   -- ожидаем: internal 19, client 3
--
--   select slug, name, category, priority, frequency from public.agents
--   where category = 'client' order by slug;
--
--   select a.slug, t.name, t.type, t.schedule
--   from public.tasks t
--   join public.agents a on a.id = t.agent_id
--   where a.category = 'client' order by a.slug;
