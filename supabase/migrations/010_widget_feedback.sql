-- ─────────────────────────────────────────────────────────────────────────────
-- Миграция 010: оценки ответов AI-консьержа (👍/👎).
--
-- Зачем отдельная таблица, а не widget_events: у widget_events CHECK разрешает
-- только open/message/booking, а оценка — это не воронка, а качество ответа.
-- Одна строка = один голос за конкретную реплику; message_id приходит из
-- виджета и уникален, поэтому повторный клик не создаёт дубль.
--
-- client_id nullable: у пилотных клиентов нет строки в accounts. Оценки всё
-- равно полезны для общей картины, а разрез по клиенту — там, где id известен.
--
-- Скрипт идемпотентный: повторный запуск ничего не удаляет.
-- ─────────────────────────────────────────────────────────────────────────────

begin;

create table if not exists public.widget_feedback (
  id uuid primary key default gen_random_uuid(),
  client_id uuid references public.accounts (id) on delete set null,
  session_id text,
  message_id text not null,
  rating text not null check (rating in ('up', 'down')),
  created_at timestamptz not null default now()
);

-- Один голос на реплику. Клиентский id генерируется один раз и сохраняется в
-- localStorage, поэтому после перезагрузки страницы повторная оценка не нужна.
create unique index if not exists widget_feedback_message_id_idx
  on public.widget_feedback (message_id);

-- Разрез «доля 👎 по клиенту» и «последние оценки».
create index if not exists widget_feedback_client_created_idx
  on public.widget_feedback (client_id, created_at desc);
create index if not exists widget_feedback_rating_created_idx
  on public.widget_feedback (rating, created_at desc);

alter table public.widget_feedback enable row level security;

-- Браузер в Supabase не ходит: оценки пишет только сервер с service_role.
revoke all on public.widget_feedback from anon, authenticated;
grant all on public.widget_feedback to service_role;

commit;

-- Проверка после выполнения:
--   select rating, count(*) from public.widget_feedback group by rating;
