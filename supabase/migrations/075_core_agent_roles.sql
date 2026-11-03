-- ─────────────────────────────────────────────────────────────────────────────
-- 075: девять ролей из заглушек в рабочие агенты.
--
-- Что делает миграция:
--   1. приводит карточки девяти ролей к рабочим: убирает «В разработке
--      (Phase N)», выставляет приоритет и частоту, клиентским ролям — category
--      client;
--   2. создаёт каждой роли задачу по умолчанию типа manual с инструкцией из
--      `lib/agents/prompts/*` (лимит manualConfigSchema.instruction — 1000
--      символов, все инструкции короче);
--   3. записывает себя в applied_migrations по соглашению из 042.
--
-- Почему карточки обновляются, а не вставляются: строки уже созданы
-- миграциями 065 (video-creator), 067 (шесть анонсов), 068 (client-hr-hunter) и
-- 070 (client-aeo-auditor). Вставлять их повторно значило бы зависеть от того,
-- в каком порядке применялись старые миграции.
--
-- Почему задачи типа manual: cron вызывает HANDLERS[type], а manual отдаёт
-- чек-лист без модели. Отчёт роли строит runAgentReport из карточки
-- (executive.ts), поэтому новый тип задачи не нужен и check-констрейнт tasks не
-- трогается.
--
-- Почему тексты здесь, а не только в сиде: SEED_AGENTS/SEED_TASKS работают лишь
-- в файловом fallback. На проде агенты и задачи лежат в public.agents и
-- public.tasks, и строки туда сами не попадут. Тот же текст экспортируют
-- lib/agents/prompts/*; дрейф ловит tests/agents-core-roles.test.mts.
--
-- Идемпотентность: update по slug безопасен при повторе, task вставляется
-- только если задачи с таким же именем у агента ещё нет. Удалённую вручную
-- задачу повторный запуск миграции не воскрешает, если имя изменили, но не
-- воскрешает и при совпадении — это осознанно: миграция применяется один раз.
-- ─────────────────────────────────────────────────────────────────────────────

begin;

-- ── 1. Карточки агентов ─────────────────────────────────────────────────────

update public.agents
set name = 'Видео-Агент (Reels)',
    description = 'Видео-агент: собирает производственный пакет 15-секундного Reels — хук, раскадровку, титры, озвучку и подпись. Видео не рендерит и ничего не публикует: на выходе готовый к съёмке план.',
    category = 'internal',
    priority = 'on-demand',
    frequency = 'As needed'
where slug = 'video-creator';

update public.agents
set name = 'Видео-Сценарист',
    description = 'Сценарист коротких видео: по теме пишет хук в трёх вариантах, раскадровку, титры, озвучку и CTA. Ничего не рендерит и не публикует; если темы нет — возвращает вопросы, а не выдуманный сценарий.',
    category = 'internal',
    priority = 'on-demand',
    frequency = 'As needed'
where slug = 'video-scripter';

update public.agents
set name = 'Email Hunter',
    description = 'Email Hunter: ищет публичные рабочие адреса на сайтах проспектов, проверяет формат и делит адреса на ролевые и личные. Не придумывает адреса, не делает SMTP-проверку и ничего не отправляет.',
    category = 'internal',
    priority = 'on-demand',
    frequency = 'As needed'
where slug = 'email-hunter';

update public.agents
set name = 'Автор кейсов',
    description = 'Автор кейсов для портфолио: собирает проблему, что сделали, было/стало, срок и цитату. Каждую цифру помечает источником, без данных возвращает список недостающих, а не выдуманную историю.',
    category = 'internal',
    priority = 'on-demand',
    frequency = 'As needed'
where slug = 'case-study-writer';

update public.agents
set name = 'Коллектор счетов',
    description = 'Коллектор счетов: по книге клиентов и платежам показывает просроченные и истекающие подписки и готовит черновики напоминаний. Ничего не отправляет, не списывает и не меняет статусы.',
    category = 'internal',
    priority = 'on-demand',
    frequency = 'As needed'
where slug = 'invoice-collector';

update public.agents
set name = 'Специалист по онбордингу',
    description = 'Специалист по онбордингу: показывает, кто застрял на шагах настройки (название, база знаний, сниппет), и готовит одно следующее сообщение. Ничего не отправляет и не заполняет за клиента.',
    category = 'internal',
    priority = 'on-demand',
    frequency = 'As needed'
where slug = 'onboarding-specialist';

update public.agents
set name = 'Продакт-менеджер',
    description = 'Продакт-менеджер Agent OS: по сигналам платформы (негативный фидбэк, упавшие прогоны, уроки агентов) собирает приоритизированный бэклог с доказательством, метрикой и оценкой усилий. Ничего не пишет в код и не меняет роадмап.',
    category = 'internal',
    priority = 'on-demand',
    frequency = 'As needed'
where slug = 'product-manager';

update public.agents
set name = 'HR Lead Hunter',
    description = 'HR Lead Hunter для клиента: по профилю бизнеса и базе знаний находит компании-цели и готовит первые сообщения. Работает только с данными выбранного клиента; ничего не отправляет и не пишет в очередь действий.',
    category = 'client',
    priority = 'on-demand',
    frequency = 'As needed'
where slug = 'client-hr-hunter';

update public.agents
set name = 'AEO-аудитор',
    description = 'AEO-аудитор сайта клиента: проверяет structured data, llms.txt, robots.txt для AI-краулеров, sitemap, FAQ и сущности. Ничего не меняет, не вызывает ChatGPT/Perplexity и не обещает цитирования.',
    category = 'client',
    priority = 'routine',
    frequency = 'Weekly'
where slug = 'client-aeo-auditor';

-- ── 2. Задачи по умолчанию ──────────────────────────────────────────────────
--
-- Долларовая кавычка $role$: в инструкциях нет символа $, тег не встречается.
-- jsonb_build_object, а не jsonb_set: задачи может не быть, обновлять нечего.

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
    ('video-creator', 'Reels-пакет: 15 секунд', $role$Собери производственный пакет одного 15-секундного Reels: хук, раскадровка на 5 кадров, титры, озвучка, подпись и хэштеги. Факты бери только из данных роли и инструкции; видео не рендерится, ничего не публикуй. В конце перечисли, чего не хватает для съёмки.$role$),
    ('video-scripter', 'Сценарий ролика по теме', $role$Напиши сценарий короткого ролика (30–60 секунд) по теме из инструкции: три варианта хука, раскадровка, титры, озвучка, CTA. Если тема не задана — верни список вопросов. Ничего не публикуй и не обещай цифр, которых нет в данных.$role$),
    ('email-hunter', 'Пакет контактов из пула проспектов', $role$Обработай проспекты из данных: для каждого сайта выдели публичные email, раздели на ролевые (info@, hello@, sales@, hr@) и личные, отметь, где адрес не найден. Не придумывай адреса и не отправляй писем; в конце дай следующее действие для каждого контакта.$role$),
    ('case-study-writer', 'Черновик кейса для портфолио', $role$Собери кейс из данных инструкции: клиент (можно анонимно), проблема, что сделали, было/стало, срок, цитата. Каждую цифру помечай [ВВОД], [ДОК] или [ОЦЕНКА]; чего нет — в блок «Чего не хватает». Ничего не публикуй.$role$),
    ('invoice-collector', 'Дебиторка: просрочки и напоминания', $role$Подготовь список клиентов с истекающим или просроченным сроком оплаты и черновики напоминаний. Суммы и даты бери только из данных; ничего не отправляй и не меняй статусы. Для каждой просрочки укажи, что должен сделать человек.$role$),
    ('onboarding-specialist', 'Онбординг: застрявшие клиенты', $role$Проверь аккаунты из данных: кто застрял на шагах онбординга, что именно не сделано и какое одно сообщение отправить. Ничего не отправляй и не заполняй за клиента; данные только из блока.$role$),
    ('product-manager', 'Бэклог Agent OS по сигналам', $role$Собери приоритизированный бэклог улучшений агентской платформы по сигналам из данных: негативный фидбэк, упавшие прогоны, уроки агентов. На каждый пункт — доказательство, изменение, метрика и оценка усилий. Не выдумывай исследования и не переписывай роадмап.$role$),
    ('client-hr-hunter', 'Цели для HR-аутрича', $role$Собери список компаний-целей по профилю клиента и базе знаний: название, город, отрасль, почему подходит, контактный канал. На каждую цель — черновик первого сообщения ≤90 слов. Ничего не отправляй; если клиент не выбран, начни с предупреждения.$role$),
    ('client-aeo-auditor', 'AEO-аудит сайта клиента', $role$Проверь сайт клиента по данным: JSON-LD, llms.txt, robots.txt для AI-ботов, sitemap, FAQ/вопросы, сущности и контакты. Дай пробелы и три приоритетных правки. Не вызывай ChatGPT/Perplexity и не обещай позиций; если сайт не прочитан — так и скажи.$role$)
) as seed (slug, name, instruction)
join public.agents on agents.slug = seed.slug
where not exists (
  select 1
  from public.tasks existing
  where existing.agent_id = agents.id
    and existing.name = seed.name
);

-- ── 3. Проверка после выполнения ─────────────────────────────────────────────
--
--   select slug, name, priority, frequency, category
--   from public.agents
--   where slug in ('video-creator', 'video-scripter', 'email-hunter', 'case-study-writer', 'invoice-collector', 'onboarding-specialist', 'product-manager', 'client-hr-hunter', 'client-aeo-auditor')
--   order by slug;
--
--   select a.slug, t.name, t.type, t.schedule, char_length(t.config->>'instruction') as chars
--   from public.tasks t
--   join public.agents a on a.id = t.agent_id
--   where a.slug in ('video-creator', 'video-scripter', 'email-hunter', 'case-study-writer', 'invoice-collector', 'onboarding-specialist', 'product-manager', 'client-hr-hunter', 'client-aeo-auditor')
--   order by a.slug;
--   -- ожидаем девять строк type = manual, chars <= 1000
--
--   select version, name from public.applied_migrations where version = '075';

commit;

-- ── 4. Самозапись в журнал (соглашение из 042) ──────────────────────────────

insert into public.applied_migrations (version, name)
values ('075', '075_core_agent_roles')
on conflict (version) do nothing;
