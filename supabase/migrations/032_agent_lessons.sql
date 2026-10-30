-- ─────────────────────────────────────────────────────────────────────────────
-- 032: self-improvement — уроки из отклонённых отчётов и обратная связь.
--
-- Человек ставит thumbs up/down на отчёт в карточке агента. Отрицательная
-- оценка запускает рефлексию: модель формулирует одно строгое правило, оно
-- сохраняется здесь и подмешивается в системный промпт следующих запусков.
-- Модель при этом не дообучается — меняется только контекст.
--
-- `agent_id` — text, а не uuid: урок принадлежит роли агента (slug/id), и
-- строка не должна исчезнуть при пересоздании каталога агентов. Ссылочной
-- целостности здесь намеренно нет.
--
-- Скрипт идемпотентный: повторный запуск безопасен.
-- ─────────────────────────────────────────────────────────────────────────────

create table if not exists public.agent_lessons (
  id uuid primary key default gen_random_uuid(),
  agent_id text not null,
  lesson text not null,
  created_at timestamptz not null default now()
);

create index if not exists agent_lessons_agent_created_idx
  on public.agent_lessons (agent_id, created_at desc);

-- Обратная связь живёт в той же строке, что и отчёт: отдельная таблица
-- «оценок» не нужна, а `agent_runs` уже читается в модалке отчёта.
alter table public.agent_runs
  add column if not exists feedback_rating integer,
  add column if not exists feedback_text text;

-- 1 — thumbs up, -1 — thumbs down, null — оценки ещё нет. Других значений нет.
alter table public.agent_runs
  drop constraint if exists agent_runs_feedback_rating_check;
alter table public.agent_runs
  add constraint agent_runs_feedback_rating_check
  check (feedback_rating is null or feedback_rating in (-1, 1));

-- Политика доступа та же, что у agent_runs: RLS включён, политик нет, браузер
-- в Supabase не ходит. Сервер использует service_role.
alter table public.agent_lessons enable row level security;

revoke all on public.agent_lessons from anon, authenticated;
grant all on public.agent_lessons to service_role;

-- Проверка после выполнения:
--   select a.slug, l.lesson, l.created_at
--   from public.agent_lessons l
--   left join public.agents a on a.id::text = l.agent_id
--   order by l.created_at desc limit 20;
--   select feedback_rating, count(*) from public.agent_runs
--   group by feedback_rating;
