-- ─────────────────────────────────────────────────────────────────────────────
-- 105: Большой взрыв. Снос легаси-биллинга и клиентского слоя.
--
-- Контекст решения (2026-11-07): платящих клиентов нет. Все данные в старых
-- книгах заказов — тесты и демо. Поэтому обратная совместимость не нужна:
-- старые таблицы просто удаляются, данные не переносятся.
--
-- Что удаляется и почему:
--   • payments / payment_intents — две книги денег старой модели. Новая модель
--     хранит деньги в orders (amount_usd, provider, provider_ref).
--   • marketplace_orders — заменяется на orders (миграция 106).
--   • intelligence_purchases — легаси-аддон «уровень ума»; в новой модели это
--     tier внутри entitlement.
--   • aeo_checkout_sessions + aeo_competitor_reports — гостевой платный AEO;
--     остаётся только бесплатный лид-магнит /ai-search.
--   • account_intelligence — состояние аддона, дублирует entitlement.
--   • account_installed_agents — старый доступ; заменяется на entitlements.
--   • clients / knowledge_base / chat_logs — старый клиентский слой виджета;
--     аккаунт теперь один (accounts), история — account_chat_logs.
--   • leads / marketplace_waitlist — мёртвые таблицы (0 обращений).
--
-- Что НЕ удаляется:
--   • accounts — идентичность и авторизация, не биллинг. Из неё уходят только
--     легаси-колонки тарифа (plan, plan_*, intelligence_*, dashboard_tier).
--   • marketplace_products / marketplace_tiers / marketplace_bundle_items —
--     каталог SKU, он остаётся источником товаров.
--   • usage_counters / usage_ledger — инфраструктура квоты; данные чистим,
--     схему оставляем (RPC consume_credits уже работает).
--
-- Необратимо. Перед применением: дамп базы `pre-bigbang-2026-11-07`.
-- Применять после 104. Скрипт идемпотентный: повторный запуск ничего не ломает.
-- ─────────────────────────────────────────────────────────────────────────────

begin;

-- ── 1. Удаление легаси-таблиц ────────────────────────────────────────────────
-- Порядок — от зависимых к базовым. CASCADE снимает внешние ключи, но не
-- трогает чужие таблицы: удаляются только перечисленные ниже.

drop table if exists public.aeo_competitor_reports cascade;
drop table if exists public.aeo_checkout_sessions   cascade;

drop table if exists public.intelligence_purchases cascade;
drop table if exists public.account_intelligence   cascade;

drop table if exists public.marketplace_orders        cascade;
drop table if exists public.account_installed_agents  cascade;

drop table if exists public.payment_intents cascade;
drop table if exists public.payments        cascade;

drop table if exists public.chat_logs      cascade;
drop table if exists public.knowledge_base cascade;
drop table if exists public.clients        cascade;

drop table if exists public.leads                cascade;
drop table if exists public.marketplace_waitlist cascade;

-- ── 2. Легаси-колонки тарифа в accounts ─────────────────────────────────────
-- Срок подписки теперь живёт в subscriptions, уровень агента — в entitlements.
-- accounts остаётся только идентичностью: email, пароль, api_key, домен,
-- знания, интеграции, админ-блокировка, роль.

drop index if exists public.accounts_plan_idx;

alter table if exists public.accounts drop column if exists plan;
alter table if exists public.accounts drop column if exists plan_started_at;
alter table if exists public.accounts drop column if exists plan_expires_at;
alter table if exists public.accounts drop column if exists dashboard_tier;
alter table if exists public.accounts drop column if exists intelligence_level;
alter table if exists public.accounts drop column if exists intelligence_expires_at;

-- ── 3. Чистка квот ──────────────────────────────────────────────────────────
-- Таблицы квоты не легаси, но их данные — тестовые. Схему и RPC сохраняем:
-- consume_credits / settle_credits / refund_credits продолжают работать.

do $$
begin
  if to_regclass('public.usage_counters') is not null
     and to_regclass('public.usage_ledger') is not null then
    truncate table public.usage_counters, public.usage_ledger;
  end if;
end $$;

commit;

-- Самозапись в журнал (соглашение 042).
insert into public.applied_migrations (version, name)
values ('105', '105_drop_legacy')
on conflict (version) do nothing;

-- Проверка после выполнения:
--   -- ни одной легаси-таблицы:
--   select to_regclass('public.payments'), to_regclass('public.payment_intents'),
--          to_regclass('public.marketplace_orders'), to_regclass('public.account_installed_agents'),
--          to_regclass('public.clients'), to_regclass('public.chat_logs'),
--          to_regclass('public.leads'), to_regclass('public.marketplace_waitlist');
--   -- ожидаем NULL во всех колонках
--
--   -- легаси-колонок в accounts нет:
--   select column_name from information_schema.columns
--    where table_schema = 'public' and table_name = 'accounts'
--      and column_name in ('plan','plan_started_at','plan_expires_at',
--                          'dashboard_tier','intelligence_level','intelligence_expires_at');
--   -- ожидаем 0 строк
--
--   -- каталог и квоты на месте:
--   select count(*) from public.marketplace_products;   -- > 0
--   select count(*) from public.usage_ledger;           -- 0
