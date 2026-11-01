-- ─────────────────────────────────────────────────────────────────────────────
-- 067: шесть будущих агентов — анонсы Phase 2–5, без промптов и задач.
--
-- Зачем миграция, а не только сид в `lib/agents/store.ts`: `SEED_AGENTS`
-- работает лишь в файловом fallback. На проде ростер лежит в `public.agents`, и
-- новые строки туда сами не попадут — карточек не было бы в списке админки.
--
-- Почему `067`, а не `066`: префикс 066 занят миграцией
-- `066_outreach_visual_shots.sql` (приватный бакет скриншотов Outreach). Два
-- файла с одним номером «Сторож миграций» не различает — он сверяет числовой
-- префикс, и одна запись журнала закрыла бы оба файла, — поэтому новый файл
-- сдвинут на 067. Ровно так же в своё время поступили с `059_site_analytics`.
--
-- Почему без задач по умолчанию: у ролей пока нет ни промпта, ни инструкции.
-- Кнопка «Запустить» заблокирована в UI (список `STUB_AGENT_SLUGS` в
-- `lib/agents/types.ts`), паспорт и узел графа тоже, а
-- `POST /api/admin/agents/run` отвечает 409. Пустая `manual`-задача создала бы
-- видимость рабочей роли и подставила бы в промпт текст, которого у роли нет.
-- Задачи появятся вместе с промптами — отдельными миграциями.
--
-- Идемпотентность: повторный запуск не дублирует агентов. Если строки уже
-- создали вручную (например, при отладке), второй блок приводит их поля к
-- заявленным значениям, чтобы карточка не разошлась с сидом.
--
-- `priority: on-demand` — роль запускают по требованию (письмо, кейс, счёт), а
-- не по расписанию; `frequency: As needed` это подчёркивает. В сиде
-- `lib/agents/store.ts` лежат те же строки — дрейф текста между SQL и сидом
-- ловит `tests/agents-tasks.test.mts`.
-- ─────────────────────────────────────────────────────────────────────────────

begin;

insert into public.agents (slug, name, description, status, priority, frequency, agent_type, category) values
  (
    'email-hunter',
    'Email-разведчик',
    'Находит публичные рабочие адреса клиник и отелей по сайту и каталогам, проверяет формат и передаёт контакты в аутрич. В разработке (Phase 2).',
    'idle',
    'on-demand',
    'As needed',
    'worker',
    'internal'
  ),
  (
    'case-study-writer',
    'Автор кейсов',
    'Собирает кейс из реальных метрик клиента: было и стало, срок, цитата — в формате страницы портфолио. В разработке (Phase 3).',
    'idle',
    'on-demand',
    'As needed',
    'worker',
    'internal'
  ),
  (
    'invoice-collector',
    'Сборщик счетов',
    'Готовит счёт и напоминание об оплате клиенту, следит за сроком и статусом платежа. В разработке (Phase 2).',
    'idle',
    'on-demand',
    'As needed',
    'worker',
    'internal'
  ),
  (
    'onboarding-specialist',
    'Специалист по онбордингу',
    'Ведёт нового клиента по шагам запуска от оплаты до первого результата и напоминает о зависших шагах. В разработке (Phase 3).',
    'idle',
    'on-demand',
    'As needed',
    'worker',
    'internal'
  ),
  (
    'video-scripter',
    'Сценарист видео',
    'Пишет сценарии коротких роликов для студии: хук, раскадровка и титры. В разработке (Phase 4).',
    'idle',
    'on-demand',
    'As needed',
    'worker',
    'internal'
  ),
  (
    'product-manager',
    'Продакт-менеджер',
    'Сводит фидбэк клиентов и метрики в приоритизированный бэклог продукта. В разработке (Phase 5).',
    'idle',
    'on-demand',
    'As needed',
    'worker',
    'internal'
  )
on conflict (slug) do nothing;

-- Если агент уже создан вручную, миграция всё равно приводит его служебные поля
-- к заявленным значениям. Список слагов продублирован явно: `where in` по
-- массиву читается лучше, чем шесть отдельных `update`.
update public.agents
set category = 'internal',
    priority = 'on-demand',
    frequency = 'As needed',
    agent_type = 'worker'
where slug in (
  'email-hunter',
  'case-study-writer',
  'invoice-collector',
  'onboarding-specialist',
  'video-scripter',
  'product-manager'
);

commit;

-- ── 2. Самозапись в журнал (соглашение из 042) ──────────────────────────────

insert into public.applied_migrations (version, name)
values ('067', '067_more_agent_stubs')
on conflict (version) do nothing;

-- Проверка после выполнения:
--   select slug, name, priority, frequency, agent_type, category
--   from public.agents
--   where slug in (
--     'email-hunter', 'case-study-writer', 'invoice-collector',
--     'onboarding-specialist', 'video-scripter', 'product-manager'
--   )
--   order by slug;
--   -- ожидаем 6 строк: on-demand / As needed / worker / internal
--
--   select count(*) from public.tasks t
--   join public.agents a on a.id = t.agent_id
--   where a.slug in (
--     'email-hunter', 'case-study-writer', 'invoice-collector',
--     'onboarding-specialist', 'video-scripter', 'product-manager'
--   );
--   -- ожидаем: 0 — у заглушек нет задач, пока нет промптов
--
--   select version, name from public.applied_migrations where version = '067';
