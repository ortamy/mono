-- ─────────────────────────────────────────────────────────────────────────────
-- 074: агент «Краулер базы» — карточка запуска сборщика контактов.
--
-- Зачем миграция, а не только сид. Карточки в админке рисуются из
-- `public.agents` (`components/admin/agents-panel.tsx` → `fetchAdminAgents()`):
-- `SEED_AGENTS` из `lib/agents/store.ts` работает лишь в файловом fallback, а на
-- проде ростер лежит в базе. Без строки-агента карточки не будет вовсе.
--
-- Почему у роли нет задачи. Краулеру не нужен «системный промпт»: он не зовёт
-- модель, а поднимает браузер. Форма входа живёт в брифе (`crawlerBriefSchema` в
-- `lib/agents/briefs.ts`), а исполнение — в `POST /api/admin/agents/crawler`.
-- Пустая `manual`-задача создала бы видимость роли, которой нечем отвечать.
--
-- Почему `on-demand`. Прогон занимает минуты и упирается в память контейнера
-- (Render Starter, 512 МБ): его запускают руками, когда нужна база, а не по
-- расписанию. Плюс флаг `CRAWLER_ENABLED` выключен по умолчанию — карточка есть,
-- запуск просит включить флаг.
--
-- Слаг `crawler` добавлен в `NON_ORCHESTRATABLE_AGENT_SLUGS`
-- (`lib/agents/types.ts`): иначе мета-оркестратор выполнил бы его общим
-- Markdown-путём и вернул отчёт вместо наполненной базы.
--
-- Идемпотентность: повторный запуск не дублирует строку, а приводит служебные
-- поля к заявленным — карточка не разойдётся с сидом.
-- ─────────────────────────────────────────────────────────────────────────────

begin;

insert into public.agents (slug, name, description, status, priority, frequency, agent_type, category) values
  (
    'crawler',
    'Краулер базы',
    'Собирает клиники из выдачи карт и дозаполняет им телефон, сайт и почту: лечит проспекты, которые Hunter отбросил без контакта.',
    'idle',
    'on-demand',
    'As needed',
    'worker',
    'internal'
  )
on conflict (slug) do nothing;

-- Если строку уже создали вручную (например, при отладке), служебные поля всё
-- равно приводим к заявленным.
update public.agents
set category = 'internal',
    priority = 'on-demand',
    frequency = 'As needed',
    agent_type = 'worker'
where slug = 'crawler';

commit;

-- ── 2. Самозапись в журнал (соглашение из 042) ──────────────────────────────

insert into public.applied_migrations (version, name)
values ('074', '074_crawler_agent')
on conflict (version) do nothing;

-- Проверка после выполнения:
--   select slug, name, priority, frequency, agent_type, category
--   from public.agents where slug = 'crawler';
--   -- ожидаем: on-demand / As needed / worker / internal
--
--   select count(*) from public.tasks t
--   join public.agents a on a.id = t.agent_id
--   where a.slug = 'crawler';
--   -- ожидаем: 0 — у роли нет задачи, вход задаёт бриф карточки
--
--   select version, name from public.applied_migrations where version = '074';
