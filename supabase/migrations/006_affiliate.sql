-- ─────────────────────────────────────────────────────────────────────────────
-- Партнёрская программа (MVP).
--
-- Выполнить один раз в Supabase SQL Editor для проекта из SUPABASE_URL.
-- Скрипт идемпотентный: повторный запуск не удаляет данные.
--
-- Модель:
--   partners        — партнёр: код ссылки, баланс к выплате, scrypt-хеш пароля;
--   partner_sessions— серверные сессии кабинета партнёра (HttpOnly-кука);
--   partner_clicks  — переходы по ссылке (?ref=CODE), клики опциональны;
--   referrals       — связка «партнёр → клиент», commission_rate = 20%;
--   commissions     — начисления 20% с каждого платежа клиента.
--
-- Деньги: numeric(10,2), валюта — GEL, как в payments. Один клиент может быть
-- привязан только к одному партнёру (unique(account_id)): первый код, с которым
-- клиент зарегистрировался, и есть источник. Last-click в пределах cookie
-- решает, какой код попадёт в регистрацию, но повторно привязать аккаунт нельзя.
--
-- RLS включаем без политик: сервер ходит с service_role (он обходит RLS), а
-- anon-доступ к партнёрским данным и, главное, к password_hash закрыт.
-- ─────────────────────────────────────────────────────────────────────────────

create table if not exists public.partners (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  email text not null unique,
  -- scrypt-хеш в формате "<salt>:<hash>". Открытый пароль не хранится никогда.
  password_hash text not null,
  referral_code text not null unique,
  -- Кэш суммы к выплате. Источник правды — commissions со статусом unpaid;
  -- balance нужен, чтобы админка и кабинет показывали сумму одним чтением.
  balance numeric(10, 2) not null default 0 check (balance >= 0),
  created_at timestamptz not null default now()
);

create index if not exists partners_created_at_idx
  on public.partners (created_at desc);

create table if not exists public.partner_sessions (
  token text primary key,
  partner_id uuid not null references public.partners (id) on delete cascade,
  created_at timestamptz not null default now()
);

create index if not exists partner_sessions_partner_idx
  on public.partner_sessions (partner_id);

create table if not exists public.partner_clicks (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null references public.partners (id) on delete cascade,
  referral_code text not null,
  -- Путь, на который пришёл переход. Хранится для аналитики, не для логики.
  path text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists partner_clicks_partner_created_idx
  on public.partner_clicks (partner_id, created_at desc);

create table if not exists public.referrals (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null references public.partners (id) on delete cascade,
  account_id uuid not null references public.accounts (id) on delete cascade,
  -- active — обычное состояние: клиент зарегистрировался по ссылке партнёра.
  -- pending оставлен на будущее (например, ручное подтверждение выплаты).
  status text not null default 'active'
    check (status in ('pending', 'active')),
  -- Процент с платежа. 20.00 — условие MVP, но храним на строку: у отдельного
  -- партнёра условие можно изменить, не трогая остальных.
  commission_rate numeric(5, 2) not null default 20
    check (commission_rate > 0 and commission_rate <= 100),
  created_at timestamptz not null default now(),
  unique (account_id)
);

create index if not exists referrals_partner_created_idx
  on public.referrals (partner_id, created_at desc);

create table if not exists public.commissions (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null references public.partners (id) on delete cascade,
  referral_id uuid not null references public.referrals (id) on delete cascade,
  amount numeric(10, 2) not null check (amount >= 0),
  status text not null default 'unpaid'
    check (status in ('unpaid', 'paid')),
  created_at timestamptz not null default now()
);

create index if not exists commissions_partner_status_idx
  on public.commissions (partner_id, status);
create index if not exists commissions_created_at_idx
  on public.commissions (created_at desc);

alter table public.partners        enable row level security;
alter table public.partner_sessions enable row level security;
alter table public.partner_clicks   enable row level security;
alter table public.referrals        enable row level security;
alter table public.commissions      enable row level security;

-- Второй барьер поверх RLS: anon/authenticated не получают грантов на новые
-- таблицы (проверка R5 из nextjs-supabase-stripe-security-checker).
revoke all on public.partners         from anon, authenticated;
revoke all on public.partner_sessions from anon, authenticated;
revoke all on public.partner_clicks   from anon, authenticated;
revoke all on public.referrals        from anon, authenticated;
revoke all on public.commissions      from anon, authenticated;

grant all on public.partners         to service_role;
grant all on public.partner_sessions to service_role;
grant all on public.partner_clicks   to service_role;
grant all on public.referrals        to service_role;
grant all on public.commissions      to service_role;

-- Проверка после выполнения:
--   select table_name from information_schema.tables
--   where table_schema = 'public'
--     and table_name in ('partners','partner_sessions','partner_clicks','referrals','commissions');
--
--   -- связка партнёр → клиент → начисления:
--   select p.referral_code, p.name, r.status, r.commission_rate,
--          count(c.id) as commissions, coalesce(sum(c.amount), 0) as earned
--   from public.partners p
--   left join public.referrals r on r.partner_id = p.id
--   left join public.commissions c on c.referral_id = r.id
--   group by p.id, r.id
--   order by p.created_at desc;
