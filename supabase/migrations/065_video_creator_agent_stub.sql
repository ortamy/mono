-- ─────────────────────────────────────────────────────────────────────────────
-- 065: «Видео-Агент (Reels)» — заглушка Phase 1, без генерации видео.
--
-- Зачем миграция, а не только сид в lib/agents/store.ts: `SEED_AGENTS` работает
-- лишь в файловом fallback. На проде агент лежит в `public.agents`, и новая
-- строка туда сама не попадёт — карточки не было бы в списке админки.
--
-- Почему без задачи по умолчанию: у роли пока нет ни промпта, ни скрипта, ни
-- рендера. Кнопка «Запустить» заблокирована в UI (список `STUB_AGENT_SLUGS` в
-- `lib/agents/types.ts`), а `POST /api/admin/agents/run` отвечает 409. Пустая
-- `manual`-задача создала бы видимость рабочей роли и подставила бы в промпт
-- текст, которого у роли нет. Задача появится вместе с промптом — отдельной
-- миграцией, когда Phase 4 начнётся.
--
-- Идемпотентность: повторный запуск не дублирует агента. Если строку уже
-- создали вручную (например, при отладке), миграция приводит её поля к
-- заявленным значениям, чтобы карточка не разошлась с сидом.
--
-- Почему `routine`, а не `on-demand`: роль ещё не запускают по требованию —
-- её показывают в совете как анонс. Частота «As needed» — рекомендация, а не
-- расписание; cron эту роль не зовёт.
-- ─────────────────────────────────────────────────────────────────────────────

begin;

insert into public.agents (slug, name, description, status, priority, frequency, agent_type, category) values
  (
    'video-creator',
    'Видео-Агент (Reels)',
    'Генерирует 15-секундные ролики для Reels на основе скриншотов сайта. В разработке (Phase 4).',
    'idle',
    'routine',
    'As needed',
    'worker',
    'internal'
  )
on conflict (slug) do nothing;

-- Если агент уже создан вручную, миграция всё равно приводит его приоритет,
-- частоту, тип и категорию к заявленным значениям.
update public.agents
set category = 'internal',
    priority = 'routine',
    frequency = 'As needed',
    agent_type = 'worker'
where slug = 'video-creator';

commit;

-- ── 2. Самозапись в журнал (соглашение из 042) ──────────────────────────────

insert into public.applied_migrations (version, name)
values ('065', '065_video_creator_agent_stub')
on conflict (version) do nothing;

-- Проверка после выполнения:
--   select slug, name, priority, frequency, agent_type, category
--   from public.agents where slug = 'video-creator';
--   -- ожидаем: routine / As needed / worker / internal
--
--   select count(*) from public.tasks t
--   join public.agents a on a.id = t.agent_id
--   where a.slug = 'video-creator';
--   -- ожидаем: 0 — у заглушки нет задачи, пока нет промпта
--
--   select version, name from public.applied_migrations where version = '065';
