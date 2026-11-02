-- ────────────────────────────────────────────────────────────────────────────
-- 071: жизненный цикл аддона интеллекта и клиентские артефакты.
--
-- Phase A выдавала уровень вручную и бессрочно и честно писала, что срока нет:
-- без SKU, продления и письма об истечении колонка `intelligence_expires_at`
-- была бы обещанием биллинга, которого нет. Phase B вводит срок как
-- административный инструмент, а не как self-serve подписку:
--   • админ ставит дату в карточке клиента;
--   • после даты действует уровень сегмента (`intelligenceLevelOf`), а колонка
--     `intelligence_level` не стирается — история выдачи остаётся;
--   • пустая дата — бессрочно, поэтому выданные в Phase A уровни не ломаются.
--
-- Почему срок отдельной колонкой, а не `plan_expires_at`: тариф — это подписка
-- на кабинет, аддон живёт своей жизнью. SMB с оплаченным тарифом может купить
-- Mindful на месяц; `plan_expires_at` тут не при чём.
--
-- Почему таблица артефактов, а не поля в `accounts`: визуальный аудит — это
-- JSON-отчёт (наблюдения, сигналы, дата), а конкурентные заметки — список.
-- Складывать их в широкую `accounts` значит грузить отчёт в каждый запрос
-- аккаунта, включая виджет. Отдельная таблица читается только кабинетом и
-- админкой и удаляется вместе с аккаунтом.
--
-- Tenant-scoping: `account_id` — первичный ключ со ссылкой на `accounts`.
-- Клиентский роут фильтрует по id своей сессии, админский — по выбранному
-- аккаунту; общего «списка артефактов» нет.
--
-- Скрипт идемпотентный: повторный запуск не меняет данные и не падает.
-- ────────────────────────────────────────────────────────────────────────────

-- ── 1. Срок действия аддона ─────────────────────────────────────────────────

alter table public.accounts
  add column if not exists intelligence_expires_at timestamptz;

comment on column public.accounts.intelligence_expires_at is
  'Срок действия аддона интеллекта. NULL — бессрочно. После срока действует уровень из dashboard_tier, а intelligence_level остаётся как история выдачи.';

-- Выборка «у кого скоро истекает» появится в админке; частичный индекс по
-- непустым срокам дешёвый и не трогает старые строки.
create index if not exists accounts_intelligence_expires_at_idx
  on public.accounts (intelligence_expires_at)
  where intelligence_expires_at is not null;

-- Follow-up читает историю одобренных черновиков по prospect_id. Без индекса
-- это seq scan по всей очереди на каждый пакет.
create index if not exists action_queue_prospect_idx
  on public.action_queue (prospect_id)
  where prospect_id is not null;

-- ── 2. Клиентские артефакты уровня ──────────────────────────────────────────

create table if not exists public.account_intelligence (
  account_id uuid primary key references public.accounts(id) on delete cascade,
  -- Отчёт визуального аудита:
  --   { capturedAt, sourceUrl, findings: string[], signals: string[],
  --     error: string | null }
  -- NULL — аудит ещё не запускали.
  visual_audit jsonb,
  -- Конкурентные заметки: [{ name, website, finding }], до 6 записей.
  -- Пустой массив — заметок нет, а не «не загружено».
  competitors jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now(),
  constraint account_intelligence_visual_object
    check (visual_audit is null or jsonb_typeof(visual_audit) = 'object'),
  constraint account_intelligence_competitors_array
    check (jsonb_typeof(competitors) = 'array')
);

alter table public.account_intelligence enable row level security;

comment on table public.account_intelligence is
  'Клиентские артефакты уровня интеллекта: отчёт визуального аудита и конкурентные заметки. Одна строка на аккаунт, читается только своей сессией и админкой.';

-- ── 3. Самозапись в журнал миграций (соглашение 042) ────────────────────────

insert into public.applied_migrations (version, name)
values ('071', '071_intelligence_addon_lifecycle')
on conflict (version) do nothing;

-- Проверка после выполнения:
--   select column_name, data_type from information_schema.columns
--   where table_schema = 'public' and table_name = 'accounts'
--     and column_name = 'intelligence_expires_at';
--   -- ожидаем: intelligence_expires_at | timestamp with time zone
--
--   select to_regclass('public.account_intelligence');
--   select version, name from public.applied_migrations where version = '071';
