-- ────────────────────────────────────────────────────────────────────────────
-- 040: «Контент-редактор» — недельный автозапуск.
--
-- 039 создала агента и задачу с ручным запуском. Здесь задача переводится на
-- `weekly`: cron (/api/cron/tasks, GitHub Action каждые 15 минут) запускает её
-- по понедельникам 02:00 UTC.
--
-- Почему недостаточно одного `schedule = 'weekly'`: listDueTasks выбирает только
-- задачи с непустым next_run_at (lib/agents/store.ts). Строка из 039 создана без
-- него, поэтому задача висела бы в списке, но не запускалась никогда. Здесь же
-- назначается первое окно; после каждого запуска его пересчитывает runner.
--
-- Идемпотентно: повторный запуск не двигает уже назначенное будущее окно.
-- ────────────────────────────────────────────────────────────────────────────

update public.tasks t
set schedule = 'weekly',
    next_run_at = case
      -- Уже назначенное будущее окно (например, после первого запуска) не трогаем.
      when t.next_run_at is not null and t.next_run_at > now() then t.next_run_at
      -- Этот понедельник 02:00 UTC ещё впереди (ночь на понедельник).
      when (date_trunc('week', (now() at time zone 'utc')) + interval '2 hours')
             at time zone 'utc' > now()
        then (date_trunc('week', (now() at time zone 'utc')) + interval '2 hours')
               at time zone 'utc'
      -- Иначе — следующий понедельник 02:00 UTC, как computeNextRunAt('weekly').
      else (date_trunc('week', (now() at time zone 'utc')) + interval '7 days 2 hours')
             at time zone 'utc'
    end,
    updated_at = now()
where t.agent_id = (select a.id from public.agents a where a.slug = 'content-scheduler')
  and t.name = 'Проверь график публикаций. Какие статьи выходят на этой неделе? Напомни мне подготовить посты для LinkedIn.';

-- Проверка после выполнения:
--   select a.slug, t.schedule, t.next_run_at, t.enabled
--   from public.tasks t
--   join public.agents a on a.id = t.agent_id
--   where a.slug = 'content-scheduler';
--
-- Ожидаемый результат: schedule = 'weekly', next_run_at — понедельник 02:00 UTC
-- в будущем, enabled = true.
