-- ─────────────────────────────────────────────────────────────────────────────
-- 108: Гейт доступа. Индексы и функции (fail-closed).
--
-- Единственный контракт «можно ли» живёт здесь, а не в роутах:
--   • account_os_state(uuid)        → trial | active | past_due | expired | revoked | none
--   • account_has_os_access(uuid)   → можно ли открыть кабинет и покупать
--   • account_can_open_dashboard()  → кабинет (включая past_due в grace)
--   • account_can_buy_agents()      → покупка агента (нужна ОС и не blocked)
--   • account_can_run_agent(uuid,text) → запуск конкретного SKU
--   • account_access_snapshot(uuid) → один JSON для API/UI
--   • grant_os_trial(uuid)          → 7-дневный trial + os-entitlement
--
-- Правила (2026-11-07):
--   • подписка обязательна: без живого периода и os-entitlement гейт закрыт;
--   • trial — 7 дней, без grace;
--   • grace — 3 дня после period_end для active/past_due; после — expired;
--   • истёкший доступ не удаляется, но usable=false;
--   • любая неизвестность = false (fail closed): нет строки, нет счёта, нет
--     product-entitlement — отказ.
--
-- Функции security definer с фиксированным search_path: их вызывает сервер с
-- service_role, но даже случайный вызов anon не должен читать чужие строки.
-- EXECUTE у anon/authenticated отозван.
--
-- Применять после 107. Скрипт идемпотентный (create or replace).
-- ─────────────────────────────────────────────────────────────────────────────

begin;

-- ── 1. Индексы под гейт и фоновые задачи ────────────────────────────────────
-- Основные уникальные индексы созданы в 106. Здесь — выборки, которые делает
-- гейт и cron продления/истечения.

create index if not exists subscriptions_status_period_idx
  on public.subscriptions (status, period_end);

create index if not exists orders_status_grant_idx
  on public.orders (status, grant_expires_at)
  where grant_expires_at is not null;

-- ── 2. Базовая проверка entitlement ─────────────────────────────────────────

create or replace function public.entitlement_is_usable(
  p_status text,
  p_expires_at timestamptz
) returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select p_status = 'active'
     and (p_expires_at is null or p_expires_at > now());
$$;

comment on function public.entitlement_is_usable(text, timestamptz) is
  'Единое правило: доступ активен и срок не истёк. NULL expires_at — бессрочно.';

-- ── 3. Состояние подписки ───────────────────────────────────────────────────

create or replace function public.account_os_state(p_account_id uuid)
returns text
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_sub public.subscriptions%rowtype;
begin
  if p_account_id is null then
    return 'none';
  end if;

  -- Берём самый поздний период: история хранится, но состояние — по последнему.
  select * into v_sub
    from public.subscriptions
   where account_id = p_account_id
   order by period_end desc, created_at desc
   limit 1;

  if v_sub.id is null then
    return 'none';
  end if;

  -- Явные терминальные статусы не пересчитываются.
  if v_sub.status in ('revoked', 'expired') then
    return v_sub.status;
  end if;

  -- Trial — ровно 7 дней, без grace.
  if v_sub.status = 'trial' then
    if now() < v_sub.period_end then
      return 'trial';
    end if;
    return 'expired';
  end if;

  -- active / past_due: до конца периода — как есть, затем 3 дня grace.
  if now() < v_sub.period_end then
    return v_sub.status;
  elsif now() < v_sub.period_end + interval '3 days' then
    return 'past_due';
  end if;

  return 'expired';
end;
$$;

comment on function public.account_os_state(uuid) is
  'Эффективное состояние ОС по последнему периоду: trial/active/past_due/expired/revoked/none. Grace 3 дня считается здесь, а не хранится.';

-- ── 4. Проверки доступа ─────────────────────────────────────────────────────

create or replace function public.account_has_os_access(p_account_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select public.account_os_state(p_account_id) in ('trial', 'active', 'past_due')
     and exists (
       select 1
         from public.entitlements e
        where e.account_id = p_account_id
          and e.kind = 'os'
          and e.sku_id = 'os-base'
          and public.entitlement_is_usable(e.status, e.expires_at)
     );
$$;

create or replace function public.account_can_open_dashboard(p_account_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  -- Кабинет открыт и в grace: клиент должен видеть причину и кнопку оплаты.
  select public.account_has_os_access(p_account_id);
$$;

create or replace function public.account_can_buy_agents(p_account_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select public.account_has_os_access(p_account_id)
     and not coalesce(
       (select a.blocked from public.accounts a where a.id = p_account_id),
       true
     );
$$;

create or replace function public.account_can_run_agent(
  p_account_id uuid,
  p_sku_id text
) returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select public.account_has_os_access(p_account_id)
     and not coalesce(
       (select a.blocked from public.accounts a where a.id = p_account_id),
       true
     )
     and exists (
       select 1
         from public.entitlements e
        where e.account_id = p_account_id
          and e.sku_id = p_sku_id
          -- Связка — это SKU витрины, а не runtime. Запускаются только
          -- product-entitlements компонентов, которые она выдала.
          and e.kind = 'product'
          and public.entitlement_is_usable(e.status, e.expires_at)
     );
$$;

comment on function public.account_can_run_agent(uuid, text) is
  'ОС + product-entitlement + не blocked. Кредиты проверяет consume_credits отдельно: это деньги, не доступ.';

-- ── 5. Один JSON для API/UI ─────────────────────────────────────────────────

create or replace function public.account_access_snapshot(p_account_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_state text;
  v_period_end timestamptz;
  v_blocked boolean;
begin
  v_state := public.account_os_state(p_account_id);

  select s.period_end into v_period_end
    from public.subscriptions s
   where s.account_id = p_account_id
   order by s.period_end desc, s.created_at desc
   limit 1;

  select a.blocked into v_blocked
    from public.accounts a
   where a.id = p_account_id;

  return jsonb_build_object(
    'state', v_state,
    'os', public.account_has_os_access(p_account_id),
    'canOpenDashboard', public.account_can_open_dashboard(p_account_id),
    'canBuyAgents', public.account_can_buy_agents(p_account_id),
    'periodEnd', v_period_end,
    'graceEndsAt',
      case
        when v_period_end is null then null
        when v_state = 'trial' then null
        else v_period_end + interval '3 days'
      end,
    'blocked', coalesce(v_blocked, false)
  );
end;
$$;

comment on function public.account_access_snapshot(uuid) is
  'Один источник для кабинета: состояние ОС, флаги, конец периода и grace.';

-- ── 6. Bootstrap trial ──────────────────────────────────────────────────────
-- Вызывается после регистрации (Шаг 2). Идемпотентна: если уже есть живой
-- период, возвращает его id и ничего не меняет.

create or replace function public.grant_os_trial(p_account_id uuid)
returns uuid
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_product_id uuid;
  v_sub_id uuid;
  v_period_end timestamptz;
begin
  if p_account_id is null
     or not exists (select 1 from public.accounts where id = p_account_id) then
    raise exception 'grant_os_trial: account % not found', p_account_id;
  end if;

  select id into v_product_id
    from public.marketplace_products
   where slug = 'os-base';

  if v_product_id is null then
    raise exception 'grant_os_trial: SKU os-base not found — apply 107_pricing';
  end if;

  -- Уже есть живой период — trial не перезапускаем.
  select id into v_sub_id
    from public.subscriptions
   where account_id = p_account_id
     and status in ('trial', 'active', 'past_due')
   limit 1;

  if v_sub_id is not null then
    return v_sub_id;
  end if;

  v_period_end := now() + interval '7 days';

  insert into public.subscriptions
    (account_id, plan_id, status, period_start, period_end, trial_ends_at,
     seats, cancel_at_period_end, provider)
  values
    (p_account_id, 'os-base', 'trial', now(), v_period_end, v_period_end,
     null, false, 'manual')
  returning id into v_sub_id;

  insert into public.entitlements
    (account_id, kind, sku_id, product_id, tier, status, source, starts_at, expires_at)
  values
    (p_account_id, 'os', 'os-base', v_product_id, 'standard', 'active', 'trial',
     now(), v_period_end)
  on conflict (account_id, sku_id) do update set
    kind = 'os',
    product_id = excluded.product_id,
    tier = excluded.tier,
    status = 'active',
    source = 'trial',
    starts_at = now(),
    expires_at = excluded.expires_at,
    updated_at = now();

  return v_sub_id;
end;
$$;

comment on function public.grant_os_trial(uuid) is
  'Создаёт 7-дневный trial и os-entitlement. Повторный вызов не продлевает период.';

-- ── 7. Доступ: только service_role ──────────────────────────────────────────

revoke all on function public.entitlement_is_usable(text, timestamptz) from public, anon, authenticated;
revoke all on function public.account_os_state(uuid) from public, anon, authenticated;
revoke all on function public.account_has_os_access(uuid) from public, anon, authenticated;
revoke all on function public.account_can_open_dashboard(uuid) from public, anon, authenticated;
revoke all on function public.account_can_buy_agents(uuid) from public, anon, authenticated;
revoke all on function public.account_can_run_agent(uuid, text) from public, anon, authenticated;
revoke all on function public.account_access_snapshot(uuid) from public, anon, authenticated;
revoke all on function public.grant_os_trial(uuid) from public, anon, authenticated;

grant execute on function public.entitlement_is_usable(text, timestamptz) to service_role;
grant execute on function public.account_os_state(uuid) to service_role;
grant execute on function public.account_has_os_access(uuid) to service_role;
grant execute on function public.account_can_open_dashboard(uuid) to service_role;
grant execute on function public.account_can_buy_agents(uuid) to service_role;
grant execute on function public.account_can_run_agent(uuid, text) to service_role;
grant execute on function public.account_access_snapshot(uuid) to service_role;
grant execute on function public.grant_os_trial(uuid) to service_role;

commit;

-- Самозапись в журнал (соглашение 042).
insert into public.applied_migrations (version, name)
values ('108', '108_gate_logic')
on conflict (version) do nothing;

-- Проверка после выполнения:
--   select proname from pg_proc
--    where pronamespace = 'public'::regnamespace
--      and proname in ('account_os_state','account_has_os_access',
--                      'account_can_open_dashboard','account_can_buy_agents',
--                      'account_can_run_agent','account_access_snapshot',
--                      'grant_os_trial','entitlement_is_usable');
--   -- ожидаем 8 функций
--
--   -- smoke (на тестовом аккаунте; замените uuid):
--   -- select public.grant_os_trial('<account-uuid>');
--   -- select public.account_access_snapshot('<account-uuid>');
--   -- ожидаем state=trial, os=true, canOpenDashboard=true, canBuyAgents=true
--
--   -- fail-closed: чужой/несуществующий аккаунт:
--   select public.account_has_os_access('00000000-0000-0000-0000-000000000000');
--   -- ожидаем false
