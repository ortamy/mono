-- 024_bookings.sql
-- Реальные подтверждённые брони. До этой миграции запись была заявкой:
-- два посетителя могли выбрать один слот, а администратор разруливал вручную.
-- Теперь слот резервируется unique-индексом по владельцу и времени начала.
--
-- owner_key — account:<uuid> для кабинета или pilot:<sha256(api_key)> для
-- пилотов; публичный ключ в БД не хранится. account_id остаётся для FK/отчётов
-- и может быть NULL у пилотов.

begin;

create table if not exists public.bookings (
  id uuid primary key default gen_random_uuid(),
  account_id uuid,
  owner_key text not null,
  client_name text not null default '',
  phone text not null default '',
  service text not null default '',
  start_time timestamptz not null,
  end_time timestamptz not null,
  status text not null default 'confirmed'
    check (status in ('confirmed', 'cancelled')),
  created_at timestamptz not null default now(),
  constraint bookings_time_valid check (end_time > start_time)
);

-- Гонка двух подтверждений одного старта: проигравший получает 23505.
-- Отменённые брони не мешают переиспользовать слот.
create unique index if not exists bookings_active_slot_uidx
  on public.bookings (owner_key, start_time)
  where status = 'confirmed';

create index if not exists bookings_owner_window_idx
  on public.bookings (owner_key, start_time, end_time)
  where status = 'confirmed';

create index if not exists bookings_account_idx
  on public.bookings (account_id, start_time desc)
  where status = 'confirmed';

alter table public.bookings enable row level security;

-- Сервисный ключ ходит в обход RLS; браузер и anon не должны видеть брони.
revoke all on public.bookings from anon, authenticated;
grant all on public.bookings to service_role;

commit;
