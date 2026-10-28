-- 017: счета на криптооплату (BlockBee) и идемпотентность платежей.
--
-- Что здесь и зачем:
--   1. `payment_intents` — выданные адреса оплаты. Это НЕ выручка: таблица
--      нужна, чтобы сверка (app/api/cron/payments-reconcile) могла найти счёт,
--      по которому не дошёл вебхук. Класть неоплаченные счета в `payments`
--      нельзя — оттуда админка считает MRR.
--   2. `payments.provider*` — откуда пришёл платёж. Без этого ручной перевод и
--      криптоплатёж в отчётах неразличимы.
--   3. `payments.note` становится уникальным. Ключ идемпотентности BlockBee —
--      заметка `BlockBee payment <адрес>`; unique-индекс превращает гонку двух
--      одновременных вебхуков в ошибку записи, а не в двойную активацию.

create table if not exists public.payment_intents (
  id uuid primary key default gen_random_uuid(),
  -- Токен счёта из callback-URL: по нему вебхук находит интент.
  token text not null unique,
  account_id uuid references public.accounts (id) on delete cascade,
  plan text not null check (plan in ('start', 'growth', 'enterprise')),
  -- Тикер провайдера: trc20_usdt | trc20_usdc.
  coin text not null,
  -- Адрес, выданный BlockBee на этот счёт.
  address_in text not null,
  amount_usd numeric(10, 2) not null check (amount_usd >= 0),
  status text not null default 'open' check (status in ('open', 'paid', 'expired', 'underpaid')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  settled_at timestamptz
);

comment on table public.payment_intents is
  'Выданные адреса криптооплаты (BlockBee). Не выручка: источник для cron-сверки потерянных вебхуков.';

-- Сверка выбирает по статусу и возрасту — индекс под этот запрос.
create index if not exists payment_intents_open_idx
  on public.payment_intents (status, created_at);
create index if not exists payment_intents_account_idx
  on public.payment_intents (account_id, created_at desc);

-- Токен счёта — секрет уровня сессии: анонимным ключом читать нечего.
alter table public.payment_intents enable row level security;

-- Провайдер платежа. Пустое значение = запись до этой миграции (Confirmo/ручные).
alter table public.payments add column if not exists provider text;
alter table public.payments add column if not exists provider_payment_id text;
alter table public.payments add column if not exists value_forwarded numeric(18, 8);

comment on column public.payments.provider is 'Шлюз: blockbee | confirmo | null (ручной платёж)';
comment on column public.payments.value_forwarded is 'Сколько реально пришло после комиссии шлюза (крипта)';

-- Схлопываем возможные дубли ДО создания уникального индекса.
-- Безопасно: `note` — идентификатор платежа у провайдера, поэтому две строки с
-- одним `note` описывают один и тот же платёж, а не два разных. Оставляем самую
-- раннюю (она и была первой записью), остальные — следствие гонки вебхуков.
delete from public.payments duplicate
using public.payments original
where duplicate.note is not null
  and duplicate.note = original.note
  and duplicate.created_at > original.created_at;

-- Идемпотентность активации: повтор вебхука упирается в индекс, а не в проверку
-- в приложении (проверка «прочитал-записал» не спасает от двух одновременных
-- запросов).
create unique index if not exists payments_note_unique
  on public.payments (note)
  where note is not null;

-- Проверка после применения:
--   select status, count(*) from public.payment_intents group by status;
--   select count(*) from public.payments where note is not null;  -- без дублей
