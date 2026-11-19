-- ─────────────────────────────────────────────────────────────────────────────
-- 131: AgentOps — проект `mono-main` и бэкфилл истории x402 (90 дней).
--
-- Зачем. Миграция 130 создала пустую схему. Чтобы дашборд Phase 1 открывался
-- не с нуля, а с историей, наш собственный платный x402-эндпоинт становится
-- первым проектом (`first_party`, `account_id is null`) и в него переносится
-- то, что уже лежит в `x402_payments` (126/127) и `x402_challenges` (128).
--
-- Что переносим и что НЕ переносим:
--   • платёж → событие: маршрут, статус, latency, деньги, причина отказа;
--   • 402-челлендж (kind='paid') → событие со статусом 402, ТОЛЬКО если по нему
--     нет платежа: иначе «увидел цену» и «заплатил» посчитались бы дважды;
--   • GET-discovery НЕ переносим: индексаторы — не покупатели;
--   • акторов НЕ создаём: в истории identity нет. Выдуманный «агент» из
--     кошелька или User-Agent сделал бы identity coverage фальшивой.
--
-- Идемпотентность: `event_id` детерминирован (`x402p:<id>` / `x402c:<id>`),
-- поэтому повторный прогон и пересечение с живым ingest не создают дублей.
--
-- Совместимость: файл читает поля 128 через `to_jsonb`, поэтому применяется и
-- на схеме 126 (без `http_status`/`latency_ms`/`error_class`) — недостающие
-- колонки дадут NULL, а не ошибку. `x402_challenges` проверяется по
-- `to_regclass`: без 128 бэкфилл челленджей просто пропускается.
--
-- Применять после 130.
-- ─────────────────────────────────────────────────────────────────────────────

begin;

/* ------------------------- 1. Наш собственный проект ----------------------- */

-- retention 90: на «Обзоре» и в статусе показываем квартал, этого же ждём от
-- истории. Сэмплирование 1.0 — своих событий немного, экономить нечего.
insert into public.agentops_projects
  (slug, name, kind, environment, status, retention_days, sampling_rate)
values
  ('mono-main', 'mono. API', 'first_party', 'production', 'active', 90, 1)
on conflict (slug) do update set
  name = excluded.name,
  retention_days = excluded.retention_days,
  updated_at = now();

/* ----------------------------- 2. Платежи → события ----------------------- */

do $$
declare
  v_project uuid;
begin
  select id into v_project
    from public.agentops_projects
   where slug = 'mono-main';

  if v_project is null then
    raise exception '131: проект mono-main не создан';
  end if;

  if to_regclass('public.x402_payments') is null then
    -- Журнала денег нет (126 не применена): переносить нечего.
    return;
  end if;

  insert into public.agentops_events (
    project_id, event_id, occurred_at, received_at,
    route, method, status_code, status_class, latency_ms,
    identity_tier, identity_source, request_id,
    payment_rail, payment_status, amount_usd, asset, network, tx_hash, payer,
    decline_code, error_detail
  )
  select
    v_project,
    'x402p:' || p.id::text,
    p.created_at,
    p.created_at,
    '/api/ai-search/audit/paid/',
    'POST',
    coalesce(
      (to_jsonb(p) ->> 'http_status')::int,
      case when p.status = 'success' then 200 else 402 end
    ),
    case
      when coalesce((to_jsonb(p) ->> 'http_status')::int,
                    case when p.status = 'success' then 200 else 402 end) between 100 and 199 then '1xx'
      when coalesce((to_jsonb(p) ->> 'http_status')::int,
                    case when p.status = 'success' then 200 else 402 end) between 200 and 299 then '2xx'
      when coalesce((to_jsonb(p) ->> 'http_status')::int,
                    case when p.status = 'success' then 200 else 402 end) between 300 and 399 then '3xx'
      when coalesce((to_jsonb(p) ->> 'http_status')::int,
                    case when p.status = 'success' then 200 else 402 end) between 400 and 499 then '4xx'
      else '5xx'
    end,
    (to_jsonb(p) ->> 'latency_ms')::int,
    0,
    'none',
    to_jsonb(p) ->> 'request_id',
    'x402',
    case when p.status = 'success' then 'settled' else 'failed' end,
    case when p.status = 'success' then p.amount end,
    p.asset,
    to_jsonb(p) ->> 'network',
    p.tx_hash,
    p.payer,
    case
      when p.status = 'success' then null
      when to_jsonb(p) ->> 'error_class' = 'verify' then 'invalid_signature'
      when to_jsonb(p) ->> 'error_class' = 'settlement' then 'payment_required'
      when to_jsonb(p) ->> 'error_class' = 'handler' then 'upstream_5xx'
      when to_jsonb(p) ->> 'error_class' = 'facilitator' then 'upstream_5xx'
      when to_jsonb(p) ->> 'error_class' = 'client' then 'validation'
      else 'unknown'
    end,
    left(p.error_reason, 500)
  from public.x402_payments p
  where p.created_at >= now() - interval '90 days'
  on conflict (project_id, event_id) do nothing;
end $$;

/* ------------------------- 3. Челленджи → события ------------------------- */

-- Только paid-челленджи с request_id и без платежа: верх воронки, который иначе
-- потерялся бы. Discovery исключён — это индексаторы, а не покупатели.
do $$
declare
  v_project uuid;
begin
  select id into v_project
    from public.agentops_projects
   where slug = 'mono-main';

  if v_project is null then
    raise exception '131: проект mono-main не создан';
  end if;

  if to_regclass('public.x402_challenges') is null
     or to_regclass('public.x402_payments') is null then
    return;
  end if;

  insert into public.agentops_events (
    project_id, event_id, occurred_at, received_at,
    route, method, status_code, status_class, latency_ms,
    identity_tier, identity_source, request_id,
    user_agent, ip_hash, payment_rail, payment_status
  )
  select
    v_project,
    'x402c:' || c.id::text,
    c.created_at,
    c.created_at,
    c.resource,
    c.method,
    c.http_status,
    case
      when c.http_status between 100 and 199 then '1xx'
      when c.http_status between 200 and 299 then '2xx'
      when c.http_status between 300 and 399 then '3xx'
      when c.http_status between 400 and 499 then '4xx'
      else '5xx'
    end,
    null,
    0,
    'none',
    c.request_id,
    c.user_agent,
    c.ip_hash,
    'x402',
    'required'
  from public.x402_challenges c
  where c.kind = 'paid'
    and c.request_id is not null
    and c.created_at >= now() - interval '90 days'
    and not exists (
      select 1 from public.x402_payments p where p.request_id = c.request_id
    )
  on conflict (project_id, event_id) do nothing;
end $$;

commit;

-- Самозапись в журнал (соглашение 042/105+).
insert into public.applied_migrations (version, name)
values ('131', '131_agentops_mono_project')
on conflict (version) do nothing;

-- Проверка после выполнения:
--
--   select slug, kind, account_id, retention_days
--     from public.agentops_projects where slug = 'mono-main';
--   -- ожидаем mono-main | first_party | NULL | 90
--
--   select count(*) as events, min(occurred_at), max(occurred_at)
--     from public.agentops_events e
--     join public.agentops_projects p on p.id = e.project_id
--    where p.slug = 'mono-main';
--   -- число событий ≥ числа успешных платежей за 90 дней
--
--   select payment_status, count(*) from public.agentops_events
--    group by payment_status order by 2 desc;
--   -- settled / failed / required, без 'none' для истории x402
--
--   select count(*) from public.agentops_events where event_id like 'x402p:%';
--   -- ровно столько, сколько строк x402_payments за 90 дней (без дублей)
--
--   select version, name from public.applied_migrations where version = '131';
--   -- ожидаем 131 | 131_agentops_mono_project
--
--   -- Повторный прогон файла: без ошибок, число событий не меняется.
