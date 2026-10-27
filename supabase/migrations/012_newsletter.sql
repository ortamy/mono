-- ─────────────────────────────────────────────────────────────────────────────
-- Миграция 012: подписчики на письма mono.
--
-- Повод: в подвале появилась форма подписки (components/footer-newsletter.tsx).
-- Адреса нельзя писать в landing_leads: это отдельная воронка, и заявка на
-- услугу не должна смешиваться с рассылкой.
--
-- Доступ: только с сервера через service_role (app/api/newsletter/route.ts).
-- RLS включён без политик — anon/authenticated не читают и не пишут таблицу.
-- Скрипт идемпотентный, повторный запуск безопасен.
-- ─────────────────────────────────────────────────────────────────────────────

create table if not exists public.newsletter_subscribers (
  id uuid primary key default gen_random_uuid(),
  email text not null unique check (char_length(email) <= 254),
  -- Откуда пришла подписка: footer, отдельная страница, импорт и т. п.
  source text not null default 'footer',
  created_at timestamptz not null default now(),
  -- Проставляется вручную или будущим обработчиком отписки; пока NULL.
  unsubscribed_at timestamptz
);

alter table public.newsletter_subscribers enable row level security;

create index if not exists newsletter_subscribers_created_at_idx
  on public.newsletter_subscribers (created_at desc);

-- Частичный индекс под будущую отправку: активные подписчики по времени.
create index if not exists newsletter_subscribers_active_idx
  on public.newsletter_subscribers (created_at desc)
  where unsubscribed_at is null;
