-- ─────────────────────────────────────────────────────────────────────────────
-- 061: лист ожидания Agent Marketplace (smoke test).
--
-- Зачем отдельная таблица, а не landing_leads: форма собирает только email, а
-- в landing_leads `name` и `phone` обязательны (DDL supabase/landing_leads.sql),
-- и заявка на продукт не должна смешиваться с воронкой продаж. Newsletter
-- (012) — тоже другая воронка: здесь человек ждёт доступ к каталогу, а не
-- подписку на письма.
--
-- Доступ: только с сервера через service_role (app/api/marketplace/waitlist).
-- RLS включён без политик — anon/authenticated не читают и не пишут таблицу.
-- Скрипт идемпотентный, повторный запуск безопасен.
-- ─────────────────────────────────────────────────────────────────────────────

create table if not exists public.marketplace_waitlist (
  id uuid primary key default gen_random_uuid(),
  -- Email — единственный ключ дедупликации: повторный запрос не создаёт строку.
  email text not null unique check (char_length(email) <= 254),
  -- Локаль страницы: ru — /marketplace, en — /en/marketplace.
  locale text not null default 'ru' check (locale in ('ru', 'en')),
  -- Откуда пришла заявка; задел под будущие точки входа.
  source text not null default 'marketplace_landing',
  created_at timestamptz not null default now()
);

alter table public.marketplace_waitlist enable row level security;

create index if not exists marketplace_waitlist_created_at_idx
  on public.marketplace_waitlist (created_at desc);

-- Самозапись в журнал миграций (правило из 042_migration_guardian.sql).
insert into public.applied_migrations (version, name)
values ('061', '061_marketplace_waitlist')
on conflict (version) do nothing;

-- Проверка после выполнения:
--   select count(*) from public.marketplace_waitlist;
--   select * from public.applied_migration_versions() where version = '61';
