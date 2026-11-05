-- ─────────────────────────────────────────────────────────────────────────────
-- 088: кредиты, атомарное списание и обязательный возврат за неудачный прогон.
--
-- Зачем. До этой миграции квота считалась как «прочитали count(agent_runs) →
-- проверили → запустили». Между чтением и записью проходит до 300 секунд, поэтому
-- два параллельных запроса оба видели «4 из 5» и оба проходили. Для денег это
-- недопустимо: лимит обходится двойным кликом или параллельным табом.
--
-- Что вводится:
--   • usage_counters — счётчик периода на (аккаунт, товар, месяц). Строка
--     блокируется `for update`, поэтому проверка и списание атомарны.
--   • usage_ledger — неизменяемый журнал: reserve → settle | refund. Одна строка
--     на операцию, ключ идемпотентности уникален на аккаунт: повтор запроса не
--     списывает второй раз, повтор вебхука не возвращает дважды.
--   • consume_credits / settle_credits / refund_credits / release_stale_credits —
--     единственный путь к деньгам. Таблицы закрыты RLS и не имеют грантов у
--     anon/authenticated; функции — security definer, execute только service_role.
--
-- Веса (сколько кредитов стоит прогон) живут в коде — lib/marketplace/credits.ts:
--   1 + (страницы−1) + артефакты + 2 за acceptance, потолок maxCreditsPerRun.
-- В БД хранится только результат (planned/actual), чтобы формулу можно было
-- менять без миграции, а журнал оставался юридически значимым.
--
-- Возврат. Неудачный прогон (ошибка провайдера, таймаут, падение до результата)
-- обязан вернуть кредиты: refund_credits снимает резерв, а если прогон уже был
-- settled — возвращает списанное. Без этого сбой провайдера стоил бы клиенту
-- денег, а повторяющиеся сбои — обходили бы лимит через «неудачные» попытки.
--
-- Жёсткие лимиты. У mindful/super-smart в 086 стояло runsPerMonth = null
-- («безлимит») при price_usd = 0. При ручной выдаче это бесконечный бесплатный
-- ресурс. Миграция ставит конечные creditsPerMonth/runsPerMonth и потолки, не
-- меняя цены: цены — отдельный этап, лимиты — безопасность.
--
-- RLS: политик нет, как у всех таблиц проекта. Скрипт идемпотентный.
-- ─────────────────────────────────────────────────────────────────────────────

begin;

-- ── 1. Счётчик периода ──────────────────────────────────────────────────────

create table if not exists public.usage_counters (
  account_id uuid not null references public.accounts (id) on delete cascade,
  product_id uuid not null references public.marketplace_products (id) on delete cascade,
  -- Начало периода (UTC). Месяц = первое число; годовой контракт будет 1 января.
  period_start date not null,
  -- Сколько уже списано (settle) и сколько зарезервировано под запущенные
  -- прогоны. Резерв защищает от гонки: второй запрос видит его сразу.
  used_credits integer not null default 0 check (used_credits >= 0),
  reserved_credits integer not null default 0 check (reserved_credits >= 0),
  updated_at timestamptz not null default now(),
  primary key (account_id, product_id, period_start)
);

comment on table public.usage_counters is
  'Счётчик кредитов периода. Блокируется for update в consume_credits: проверка и списание атомарны.';
comment on column public.usage_counters.reserved_credits is
  'Резерв под запущенные прогоны. Снимается settle (в used) или refund (обратно в 0).';

-- ── 2. Журнал операций ──────────────────────────────────────────────────────

create table if not exists public.usage_ledger (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts (id) on delete cascade,
  product_id uuid references public.marketplace_products (id) on delete set null,
  run_id uuid references public.agent_runs (id) on delete set null,
  -- reserve — списание резерва; settle — фиксация факта; refund — возврат.
  -- stale — возврат «зависшего» резерва (процесс упал между reserve и settle).
  kind text not null
    check (kind in ('reserve', 'settle', 'refund', 'stale', 'grant', 'topup')),
  -- Для reserve это planned (положительное), для settle — дельта (≤ 0),
  -- для refund — возврат (≤ 0). Сумма по периоду = фактический расход.
  credits integer not null,
  period_start date not null,
  -- Ключ идемпотентности. Уникален на аккаунт: replay возвращает ту же запись.
  idempotency_key text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

comment on table public.usage_ledger is
  'Неизменяемый журнал кредитов: reserve → settle | refund. Сумма credits = расход периода.';
comment on column public.usage_ledger.idempotency_key is
  'Ключ повтора: run:<uuid> для резерва, settle:<ledgerId> / refund:<ledgerId> для операций.';

create unique index if not exists usage_ledger_account_key_uidx
  on public.usage_ledger (account_id, idempotency_key);

create index if not exists usage_ledger_account_period_idx
  on public.usage_ledger (account_id, product_id, period_start, created_at desc);

create index if not exists usage_ledger_run_idx
  on public.usage_ledger (run_id)
  where run_id is not null;

-- Для release_stale_credits: ищем только неразобранные резервы, не весь журнал.
create index if not exists usage_ledger_stale_idx
  on public.usage_ledger (created_at)
  where kind = 'reserve';

-- ── 3. Кредиты прогона в agent_runs ─────────────────────────────────────────

alter table public.agent_runs
  add column if not exists credits integer;

alter table public.agent_runs
  drop constraint if exists agent_runs_credits_check;
alter table public.agent_runs
  add constraint agent_runs_credits_check
  check (credits is null or credits >= 0);

comment on column public.agent_runs.credits is
  'Сколько кредитов списано за прогон (факт после settle). NULL — старые строки и админские прогоны без маркетплейса.';

-- ── 4. Атомарное списание ───────────────────────────────────────────────────

create or replace function public.consume_credits(
  p_account_id uuid,
  p_product_id uuid,
  p_period_start date,
  p_planned integer,
  p_limit integer,
  p_idempotency_key text,
  p_metadata jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_counter public.usage_counters%rowtype;
  v_reservation public.usage_ledger%rowtype;
  v_id uuid;
begin
  if p_account_id is null or p_product_id is null or p_period_start is null then
    return jsonb_build_object('ok', false, 'reason', 'invalid');
  end if;
  if p_planned is null or p_planned < 1 then
    return jsonb_build_object('ok', false, 'reason', 'invalid');
  end if;
  if p_idempotency_key is null or btrim(p_idempotency_key) = '' then
    return jsonb_build_object('ok', false, 'reason', 'invalid');
  end if;

  -- Один процент вызовов подчищает «зависшие» резервы (упавший процесс между
  -- reserve и settle). Уборка атомарна сама по себе: см. release_stale_credits.
  if random() < 0.05 then
    perform public.release_stale_credits();
  end if;

  -- Replay: тот же ключ уже списан — второй раз не списываем.
  select * into v_reservation
    from public.usage_ledger
   where account_id = p_account_id
     and idempotency_key = p_idempotency_key;

  if found then
    if v_reservation.kind <> 'reserve' then
      return jsonb_build_object('ok', false, 'reason', 'conflict');
    end if;

    select * into v_counter
      from public.usage_counters
     where account_id = p_account_id
       and product_id = p_product_id
       and period_start = p_period_start;

    return jsonb_build_object(
      'ok', true,
      'reason', 'replay',
      'ledgerId', v_reservation.id,
      'planned', v_reservation.credits,
      'used', coalesce(v_counter.used_credits, 0),
      'reserved', coalesce(v_counter.reserved_credits, 0),
      'remaining', greatest(
        p_limit - coalesce(v_counter.used_credits, 0) - coalesce(v_counter.reserved_credits, 0),
        0
      )
    );
  end if;

  -- Лимит не настроен (0/null) — это не «безлимит», а закрытый запуск.
  if p_limit is null or p_limit < 1 then
    return jsonb_build_object(
      'ok', false, 'reason', 'quota', 'used', 0, 'reserved', 0, 'remaining', 0
    );
  end if;

  -- Строка счётчика создаётся здесь же; ON CONFLICT защищает от гонки вставки.
  insert into public.usage_counters (account_id, product_id, period_start)
  values (p_account_id, p_product_id, p_period_start)
  on conflict (account_id, product_id, period_start) do nothing;

  -- FOR UPDATE — точка сериализации. Второй параллельный запрос ждёт коммита
  -- первого и видит уже увеличенный reserved_credits.
  select * into v_counter
    from public.usage_counters
   where account_id = p_account_id
     and product_id = p_product_id
     and period_start = p_period_start
     for update;

  if v_counter.used_credits + v_counter.reserved_credits + p_planned > p_limit then
    return jsonb_build_object(
      'ok', false,
      'reason', 'quota',
      'used', v_counter.used_credits,
      'reserved', v_counter.reserved_credits,
      'remaining', greatest(p_limit - v_counter.used_credits - v_counter.reserved_credits, 0)
    );
  end if;

  update public.usage_counters
     set reserved_credits = reserved_credits + p_planned,
         updated_at = now()
   where account_id = p_account_id
     and product_id = p_product_id
     and period_start = p_period_start;

  insert into public.usage_ledger
    (account_id, product_id, kind, credits, period_start, idempotency_key, metadata)
  values
    (p_account_id, p_product_id, 'reserve', p_planned, p_period_start,
     p_idempotency_key, coalesce(p_metadata, '{}'::jsonb))
  returning id into v_id;

  return jsonb_build_object(
    'ok', true,
    'reason', 'ok',
    'ledgerId', v_id,
    'planned', p_planned,
    'used', v_counter.used_credits,
    'reserved', v_counter.reserved_credits + p_planned,
    'remaining', greatest(
      p_limit - v_counter.used_credits - v_counter.reserved_credits - p_planned,
      0
    )
  );
end;
$$;

comment on function public.consume_credits(uuid, uuid, date, integer, integer, text, jsonb) is
  'Атомарно резервирует кредиты под прогон. false/quota — лимит исчерпан; replay — повтор ключа без второго списания.';

-- ── 5. Фиксация фактического расхода ────────────────────────────────────────

create or replace function public.settle_credits(
  p_ledger_id uuid,
  p_actual integer,
  p_run_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_reservation public.usage_ledger%rowtype;
  v_existing public.usage_ledger%rowtype;
  v_actual integer;
  v_delta integer;
  v_id uuid;
begin
  select * into v_reservation
    from public.usage_ledger
   where id = p_ledger_id
     and kind = 'reserve'
     for update;

  if not found then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;

  -- Уже возвращён — settle после refund запрещён, иначе вернули бы дважды.
  select * into v_existing
    from public.usage_ledger
   where account_id = v_reservation.account_id
     and idempotency_key = 'refund:' || p_ledger_id::text;

  if found then
    return jsonb_build_object('ok', false, 'reason', 'already_refunded');
  end if;

  -- Повтор settle с другим `actual` не пересчитывает: действует первый.
  select * into v_existing
    from public.usage_ledger
   where account_id = v_reservation.account_id
     and idempotency_key = 'settle:' || p_ledger_id::text;

  if found then
    -- settle хранит дельту (actual − planned), поэтому charged = planned + delta.
    return jsonb_build_object(
      'ok', true,
      'reason', 'replay',
      'charged', v_reservation.credits + v_existing.credits,
      'refunded', -v_existing.credits
    );
  end if;

  -- Факт не может превысить резерв: иначе счёт вырос бы после запуска.
  v_actual := greatest(0, least(coalesce(p_actual, 0), v_reservation.credits));
  v_delta := v_actual - v_reservation.credits;

  update public.usage_counters
     set reserved_credits = greatest(0, reserved_credits - v_reservation.credits),
         used_credits = used_credits + v_actual,
         updated_at = now()
   where account_id = v_reservation.account_id
     and product_id = v_reservation.product_id
     and period_start = v_reservation.period_start;

  insert into public.usage_ledger
    (account_id, product_id, run_id, kind, credits, period_start, idempotency_key, metadata)
  values
    (v_reservation.account_id, v_reservation.product_id, p_run_id, 'settle', v_delta,
     v_reservation.period_start, 'settle:' || p_ledger_id::text,
     jsonb_build_object('planned', v_reservation.credits, 'actual', v_actual))
  returning id into v_id;

  return jsonb_build_object(
    'ok', true,
    'reason', 'ok',
    'charged', v_actual,
    'refunded', -v_delta,
    'ledgerId', v_id
  );
end;
$$;

comment on function public.settle_credits(uuid, integer, uuid) is
  'Фиксирует фактический расход (не больше резерва) и возвращает разницу. Идемпотентен по ledgerId.';

-- ── 6. Обязательный возврат ─────────────────────────────────────────────────

create or replace function public.refund_credits(
  p_ledger_id uuid,
  p_reason text default 'refund'
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_reservation public.usage_ledger%rowtype;
  v_settle public.usage_ledger%rowtype;
  v_existing public.usage_ledger%rowtype;
  v_charged integer;
  v_id uuid;
begin
  select * into v_reservation
    from public.usage_ledger
   where id = p_ledger_id
     and kind = 'reserve'
     for update;

  if not found then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;

  select * into v_existing
    from public.usage_ledger
   where account_id = v_reservation.account_id
     and idempotency_key = 'refund:' || p_ledger_id::text;

  if found then
    return jsonb_build_object('ok', true, 'reason', 'replay', 'refunded', -v_existing.credits);
  end if;

  select * into v_settle
    from public.usage_ledger
   where account_id = v_reservation.account_id
     and idempotency_key = 'settle:' || p_ledger_id::text;

  -- Если прогон уже был settled, возвращаем фактически списанное; иначе — резерв.
  if found then
    v_charged := v_reservation.credits + v_settle.credits;
    update public.usage_counters
       set used_credits = greatest(0, used_credits - v_charged),
           updated_at = now()
     where account_id = v_reservation.account_id
       and product_id = v_reservation.product_id
       and period_start = v_reservation.period_start;
  else
    v_charged := v_reservation.credits;
    update public.usage_counters
       set reserved_credits = greatest(0, reserved_credits - v_charged),
           updated_at = now()
     where account_id = v_reservation.account_id
       and product_id = v_reservation.product_id
       and period_start = v_reservation.period_start;
  end if;

  insert into public.usage_ledger
    (account_id, product_id, run_id, kind, credits, period_start, idempotency_key, metadata)
  values
    (v_reservation.account_id, v_reservation.product_id, coalesce(v_settle.run_id, null),
     'refund', -v_charged, v_reservation.period_start, 'refund:' || p_ledger_id::text,
     jsonb_build_object('reason', coalesce(nullif(btrim(p_reason), ''), 'refund')))
  returning id into v_id;

  return jsonb_build_object(
    'ok', true,
    'reason', 'ok',
    'refunded', v_charged,
    'ledgerId', v_id
  );
end;
$$;

comment on function public.refund_credits(uuid, text) is
  'Возвращает кредиты за неудачный прогон: снимает резерв или откатывает settled. Идемпотентен.';

-- ── 7. Уборка зависших резервов ─────────────────────────────────────────────

create or replace function public.release_stale_credits(
  p_max_age interval default interval '30 minutes'
)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_row record;
  v_new uuid;
  v_count integer := 0;
begin
  for v_row in
    select l.id, l.account_id, l.product_id, l.period_start, l.credits
      from public.usage_ledger l
     where l.kind = 'reserve'
       and l.product_id is not null
       and l.created_at < now() - p_max_age
       and not exists (
         select 1 from public.usage_ledger x
          where x.account_id = l.account_id
            and x.idempotency_key in (
              'settle:' || l.id::text,
              'refund:' || l.id::text,
              'stale:' || l.id::text
            )
       )
     order by l.created_at
     limit 100
     for update skip locked
  loop
    v_new := null;

    -- Уникальный ключ 'stale:<id>' — второй инстанс не вернёт те же кредиты.
    insert into public.usage_ledger
      (account_id, product_id, kind, credits, period_start, idempotency_key, metadata)
    values
      (v_row.account_id, v_row.product_id, 'refund', -v_row.credits, v_row.period_start,
       'stale:' || v_row.id::text, jsonb_build_object('reason', 'stale_reservation'))
    on conflict (account_id, idempotency_key) do nothing
    returning id into v_new;

    if v_new is not null then
      update public.usage_counters
         set reserved_credits = greatest(0, reserved_credits - v_row.credits),
             updated_at = now()
       where account_id = v_row.account_id
         and product_id = v_row.product_id
         and period_start = v_row.period_start;

      v_count := v_count + 1;
    end if;
  end loop;

  return v_count;
end;
$$;

comment on function public.release_stale_credits(interval) is
  'Возвращает резервы старше p_max_age, по которым не было settle/refund (упавший процесс).';

-- ── 8. Доступ: только service_role ──────────────────────────────────────────

alter table public.usage_counters enable row level security;
alter table public.usage_ledger enable row level security;

revoke all on public.usage_counters from anon, authenticated;
revoke all on public.usage_ledger from anon, authenticated;

grant all on public.usage_counters to service_role;
grant all on public.usage_ledger to service_role;

revoke all on function public.consume_credits(uuid, uuid, date, integer, integer, text, jsonb)
  from public, anon, authenticated;
revoke all on function public.settle_credits(uuid, integer, uuid)
  from public, anon, authenticated;
revoke all on function public.refund_credits(uuid, text)
  from public, anon, authenticated;
revoke all on function public.release_stale_credits(interval)
  from public, anon, authenticated;

grant execute on function public.consume_credits(uuid, uuid, date, integer, integer, text, jsonb)
  to service_role;
grant execute on function public.settle_credits(uuid, integer, uuid)
  to service_role;
grant execute on function public.refund_credits(uuid, text)
  to service_role;
grant execute on function public.release_stale_credits(interval)
  to service_role;

-- ── 9. Жёсткие лимиты вместо null при цене 0 ────────────────────────────────
--
-- creditsPerMonth считается от Standard-цены товара: ~$20 за кредит на входе,
-- ×4 у Mindful и ×10 у Super Smart. Потолки — предохранитель от одного «дорогого»
-- прогона. Уже настроенные значения не перезаписываются (идемпотентность и
-- уважение к ручным правкам).

with std as (
  select product_id, greatest(3, round(price_usd / 20.0))::integer as std_credits
    from public.marketplace_tiers
   where tier = 'standard'
)
update public.marketplace_tiers t
   set limits = t.limits || jsonb_build_object(
         'creditsPerMonth',
           case t.tier
             when 'standard' then s.std_credits
             when 'mindful' then s.std_credits * 4
             else s.std_credits * 10
           end,
         'maxCreditsPerRun',
           case t.tier when 'standard' then 3 when 'mindful' then 6 else 8 end,
         'maxToolCallsPerRun',
           case t.tier when 'standard' then 6 when 'mindful' then 8 else 12 end
       )
  from std s
 where t.product_id = s.product_id
   and not (t.limits ? 'creditsPerMonth');

-- Товар без Standard-строки: безопасные значения, чтобы не открыть безлимит.
update public.marketplace_tiers
   set limits = limits || jsonb_build_object(
         'creditsPerMonth',
           case tier when 'standard' then 5 when 'mindful' then 20 else 50 end,
         'maxCreditsPerRun',
           case tier when 'standard' then 3 when 'mindful' then 6 else 8 end,
         'maxToolCallsPerRun',
           case tier when 'standard' then 6 when 'mindful' then 8 else 12 end
       )
 where not (limits ? 'creditsPerMonth');

-- Mindful/Super: «безлимит» (null) заменяется конечным числом прогонов в день/месяц.
-- Это второй предохранитель: даже если кредиты посчитаны неверно, цикл в UI
-- не сожжёт бюджет.
update public.marketplace_tiers
   set limits = jsonb_set(
         limits,
         '{runsPerMonth}',
         to_jsonb(case tier when 'mindful' then 10 else 30 end),
         true
       )
 where tier in ('mindful', 'super-smart')
   and (limits ->> 'runsPerMonth') is null;

commit;

-- Самозапись в журнал (соглашение 042).
insert into public.applied_migrations (version, name)
values ('088', '088_usage_credits')
on conflict (version) do nothing;

-- Проверка после выполнения:
--   select to_regclass('public.usage_counters'), to_regclass('public.usage_ledger');
--   select column_name from information_schema.columns
--    where table_schema = 'public' and table_name = 'agent_runs' and column_name = 'credits';
--
--   -- Лимиты: у mindful/super больше нет null и есть кредиты
--   select p.slug, t.tier, t.price_usd,
--          t.limits->>'runsPerMonth' as runs,
--          t.limits->>'creditsPerMonth' as credits,
--          t.limits->>'maxCreditsPerRun' as cap
--     from public.marketplace_tiers t
--     join public.marketplace_products p on p.id = t.product_id
--    where p.slug = 'ax-designer' order by t.sort_order;
--
--   -- Атомарность: при лимите 2 третий вызов подряд возвращает ok=false/quota
--   select public.consume_credits(
--     (select id from public.accounts limit 1),
--     (select id from public.marketplace_products limit 1),
--     date_trunc('month', now())::date, 1, 2, 'selftest-1');
--   select public.consume_credits(
--     (select id from public.accounts limit 1),
--     (select id from public.marketplace_products limit 1),
--     date_trunc('month', now())::date, 1, 2, 'selftest-2');
--   select public.consume_credits(
--     (select id from public.accounts limit 1),
--     (select id from public.marketplace_products limit 1),
--     date_trunc('month', now())::date, 1, 2, 'selftest-3');
--   -- ожидаем: ok=true, ok=true, ok=false reason=quota
--   -- уборка: delete from public.usage_ledger where idempotency_key like 'selftest-%';
--   --          delete from public.usage_counters where account_id = ...;
