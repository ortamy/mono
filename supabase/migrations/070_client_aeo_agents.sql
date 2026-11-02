-- ─────────────────────────────────────────────────────────────────────────────
-- 070: две клиентские роли HR-демо — AEO-аудитор и Консьерж.
--
-- Зачем миграция, а не только сид в `lib/agents/store.ts`: `SEED_AGENTS`
-- работает лишь в файловом fallback. На проде ростер лежит в `public.agents`, и
-- новые строки туда сами не попадут — кабинет Дианы показал бы одну роль из
-- трёх, хотя демо про три роли.
--
-- Почему `category = 'client'`: роли работают на бизнес клиента (HR-агентство),
-- а не на студию. Именно этот фильтр (миграция 041) кладёт агентов в кабинет
-- клиента; внутренние роли туда не попадают. Видимость внутри кабинета сужает
-- `CLIENT_AGENT_SLUGS.hr` в `lib/dashboard-scope.ts`: клиника эти две роли не
-- увидит никогда.
--
-- Почему без задачи по умолчанию: у ролей нет ни промпта, ни инструкции. Кнопка
-- «Запустить» заблокирована списком `STUB_AGENT_SLUGS` в `lib/agents/types.ts`,
-- а `POST /api/admin/agents/run` ответит 409. Пустая `manual`-задача создала бы
-- видимость рабочей роли и подставила бы в промпт текст, которого у ролей нет.
--
-- Идемпотентность: повторный запуск не дублирует агентов. Если строки уже
-- создали вручную (или прошлой версией сида), второй блок приводит их поля к
-- заявленным значениям, чтобы карточка не разошлась с сидом. Дрейф текста между
-- SQL и сидом ловят тесты агентов (`tests/hr-demo.test.mts`).
-- ─────────────────────────────────────────────────────────────────────────────

begin;

insert into public.agents (slug, name, description, status, priority, frequency, agent_type, category) values
  (
    'client-aeo-auditor',
    'AEO-аудитор',
    'Проверяет, находят ли клинику AI-поисковики (ChatGPT, Perplexity, Gemini): аудит видимости, пробелы в данных и отчёт о потерянных запросах.',
    'idle',
    'routine',
    'Weekly',
    'worker',
    'client'
  ),
  (
    'client-concierge',
    'Консьерж',
    'Отвечает посетителям, которых привёл AI-поиск: уточняет запрос, записывает на приём и передаёт заявку администратору.',
    'idle',
    'critical',
    'Daily',
    'worker',
    'client'
  )
on conflict (slug) do update
  set name = excluded.name,
      description = excluded.description,
      status = excluded.status,
      priority = excluded.priority,
      frequency = excluded.frequency,
      agent_type = excluded.agent_type,
      category = excluded.category;

commit;

-- ── 2. Самозапись в журнал (соглашение из 042) ──────────────────────────────

insert into public.applied_migrations (version, name)
values ('070', '070_client_aeo_agents')
on conflict (version) do nothing;

-- Проверка после выполнения:
--   select slug, name, priority, frequency, agent_type, category
--   from public.agents
--   where slug in ('client-aeo-auditor', 'client-concierge');
--   -- ожидаем две строки: routine / Weekly и critical / Daily, обе worker / client
--
--   select count(*) from public.tasks t
--   join public.agents a on a.id = t.agent_id
--   where a.slug in ('client-aeo-auditor', 'client-concierge');
--   -- ожидаем: 0 — у ролей нет задач, пока нет промпта
--
--   select version, name from public.applied_migrations where version = '070';
