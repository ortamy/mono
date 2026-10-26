-- ─────────────────────────────────────────────────────────────────────────────
-- Миграция 007: события виджета для внутренней аналитики.
--
-- Зачем отдельная таблица: `account_chat_logs` отвечает на вопрос «о чём
-- говорили», но не на вопрос «сколько раз открыли виджет и сколько из этих
-- открытий дошли до заявки». Для конверсии нужен журнал событий, а не текст
-- сообщений.
--
-- event_type намеренно короткий:
--   open    — виджет открыли;
--   message — сообщение дошло до модели (считается на сервере);
--   booking — воронка записи, этап в metadata.stage:
--             started   — показали форму записи/заявки;
--             completed — заявка успешно сохранена.
--
-- client_id nullable: пилотные клиенты живут в lib/pilot-clients.ts и не имеют
-- строки в accounts. Их события всё равно полезны для общей конверсии, поэтому
-- агрегаты считаются по всей таблице, а разрез по клиенту — только там, где id
-- известен.
--
-- Скрипт идемпотентный: повторный запуск ничего не удаляет.
-- ─────────────────────────────────────────────────────────────────────────────

begin;

create table if not exists public.widget_events (
  id uuid primary key default gen_random_uuid(),
  client_id uuid references public.accounts (id) on delete set null,
  event_type text not null check (event_type in ('open', 'message', 'booking')),
  session_id text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- Основной запрос дашборда: события за последние 30 дней.
create index if not exists widget_events_created_at_idx
  on public.widget_events (created_at desc);

-- Разрез по клиенту: «сколько открытий у этой клиники».
create index if not exists widget_events_client_created_idx
  on public.widget_events (client_id, created_at desc);

-- Воронка по типу: open → booking.
create index if not exists widget_events_type_created_idx
  on public.widget_events (event_type, created_at desc);

alter table public.widget_events enable row level security;

-- Браузер в Supabase не ходит: события пишет только сервер с service_role.
-- RLS + явный revoke закрывают случайный anon-доступ даже при ошибке политики.
revoke all on public.widget_events from anon, authenticated;
grant all on public.widget_events to service_role;

commit;

-- Проверка после выполнения:
--   select event_type, count(*) from public.widget_events group by event_type;
