-- 018: жизненный цикл аккаунта — срок подписки и блокировка.
--
-- Зачем (MVP Admin, P0-1 и P0-5):
--   1. До этой миграции `accounts.plan` был единственным носителем статуса
--      оплаты. Клиент, заплативший один раз, навсегда оставался «Активен»:
--      «оплачен до» в системе не существовало, поэтому вопрос «кто не оплатил
--      в этом месяце» не имел ответа, а MRR только рос.
--   2. Блокировка. `widget_enabled` — выключатель самого клиента в кабинете, а
--      не административная мера. Отключить неплательщика или нарушителя было
--      нечем: оставалось перевести его на `free`, что ломало отчётность.
--
-- Модель срока скопирована с legacy-таблицы `clients` (`subscription_ends_at` +
-- `hasActiveSubscription` в lib/widget-guard.ts): пустая дата = бессрочный
-- доступ, корректная в прошлом = истёк. Это уже проверенное поведение, а не
-- новая сущность — вторая модель подписки в проекте была бы лишней.
--
-- Где считается: lib/accounts/lifecycle.ts (чистые функции, без сети).
-- plan_expires_at поддерживается при каждой активации тарифа (админка и
-- крипто-вебхук). У старых строк поле пустое — админка выводит срок из книги
-- платежей как fallback и честно помечает такие записи.

alter table public.accounts
  add column if not exists plan_started_at timestamptz;

alter table public.accounts
  add column if not exists plan_expires_at timestamptz;

comment on column public.accounts.plan_started_at is
  'Когда начался текущий оплаченный период. Пусто — период не активировался (free или запись до миграции 018).';

comment on column public.accounts.plan_expires_at is
  'Оплачено до. Пусто — бессрочно (free/старая запись): админка вычисляет срок из payments как fallback.';

-- Выборка «кто истекает/просрочен» — основной запрос админского блока внимания.
create index if not exists accounts_plan_expires_idx
  on public.accounts (plan_expires_at);

alter table public.accounts
  add column if not exists blocked boolean not null default false;

alter table public.accounts
  add column if not exists blocked_reason text;

alter table public.accounts
  add column if not exists blocked_at timestamptz;

comment on column public.accounts.blocked is
  'Административная блокировка: виджет отвечает 403, кабинет доступен — клиент должен видеть причину и оплатить.';

-- Частичный индекс: заблокированных единицы, полный индекс по boolean бесполезен.
create index if not exists accounts_blocked_idx
  on public.accounts (blocked)
  where blocked = true;

-- Проверка после применения:
--   select blocked, plan_expires_at, count(*) from public.accounts group by 1, 2;
--   select column_name from information_schema.columns
--     where table_schema = 'public' and table_name = 'accounts'
--       and column_name in ('blocked','blocked_reason','blocked_at','plan_started_at','plan_expires_at');
