-- ─────────────────────────────────────────────────────────────────────────────
-- 068: клиентский агент HR Lead Hunter — автор черновиков HR-вертикали.
--
-- Зачем миграция, а не только сид в `lib/agents/store.ts`: `SEED_AGENTS`
-- работает лишь в файловом fallback. На проде ростер лежит в `public.agents`, и
-- новая строка туда сама не попадет — у демо-черновиков не было бы автора, а
-- вкладка «Агенты» не показала бы роль.
--
-- Почему `category = 'client'`: роль работает на бизнес клиента (HR-агентство),
-- а не на студию. Именно этот фильтр (миграция 041) кладёт агента в кабинет
-- клиента; внутренние роли туда не попадают.
--
-- Почему без задачи по умолчанию: у роли нет ни промпта, ни инструкции. Кнопка
-- «Запустить» заблокирована списком `STUB_AGENT_SLUGS` в `lib/agents/types.ts`,
-- а `POST /api/admin/agents/run` ответит 409. Пустая `manual`-задача создала бы
-- видимость рабочей роли и подставила бы в промпт текст, которого у роли нет.
--
-- Идемпотентность: повторный запуск не дублирует агента. Если строку уже
-- создали вручную, второй блок приводит её поля к заявленным значениям, чтобы
-- карточка не разошлась с сидом. Дрейф текста между SQL и сидом ловят тесты
-- агентов (`tests/agents-tasks.test.mts`).
-- ─────────────────────────────────────────────────────────────────────────────

begin;

insert into public.agents (slug, name, description, status, priority, frequency, agent_type, category) values
  (
    'client-hr-hunter',
    'HR Lead Hunter',
    'Ищет HR-агентства и нанимающих менеджеров, готовит первые сообщения по боли на карьерной странице и передаёт черновик на одобрение.',
    'idle',
    'on-demand',
    'As needed',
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
values ('068', '068_client_hr_hunter')
on conflict (version) do nothing;

-- Проверка после выполнения:
--   select slug, name, priority, frequency, agent_type, category
--   from public.agents
--   where slug = 'client-hr-hunter';
--   -- ожидаем одну строку: on-demand / As needed / worker / client
--
--   select count(*) from public.tasks t
--   join public.agents a on a.id = t.agent_id
--   where a.slug = 'client-hr-hunter';
--   -- ожидаем: 0 — у роли нет задачи, пока нет промпта
--
--   select version, name from public.applied_migrations where version = '068';
