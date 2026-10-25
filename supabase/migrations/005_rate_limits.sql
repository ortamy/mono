-- ─────────────────────────────────────────────────────────────────────────────
-- Миграция 005: общий rate-limit в Supabase.
--
-- Повод: аудит 2026-10-25 (docs/SECURITY_AUDIT.md, M-5). `lib/rate-limit.ts`
-- считал окно в Map процесса: на нескольких инстансах Render лимит умножался
-- на их число, а рестарт обнулял счётчики. Внешний Redis не обязателен —
-- у проекта уже есть Supabase, и одной атомарной RPC достаточно.
--
-- Модель — fixed window: ключ (route:api_key:ip) + начало окна + счётчик.
-- Функция атомарно инкрементирует счётчик и возвращает решение. Вызывается
-- только service_role; anon/authenticated execute отозван.
--
-- Если функция ещё не создана, приложение падает в память процесса
-- (fail-safe, а не fail-open): чат продолжает работать.
-- ─────────────────────────────────────────────────────────────────────────────

create table if not exists public.rate_limits (
  bucket text primary key,
  window_start timestamptz not null default now(),
  count integer not null default 0
);

alter table public.rate_limits enable row level security;

-- Политик нет: доступ только через security definer-функцию.
create or replace function public.consume_rate_limit(
  p_bucket text,
  p_window_seconds integer,
  p_max integer
)
returns table (
  limited boolean,
  remaining integer,
  retry_after integer,
  reset_at timestamptz
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_now timestamptz := clock_timestamp();
  v_start timestamptz;
  v_count integer;
begin
  if p_bucket is null or length(p_bucket) = 0 then
    raise exception 'rate-limit bucket is empty';
  end if;
  if p_window_seconds < 1 or p_max < 1 then
    raise exception 'invalid rate-limit window';
  end if;

  insert into public.rate_limits as rl (bucket, window_start, count)
  values (p_bucket, v_now, 1)
  on conflict (bucket) do update
    set count = case
          when rl.window_start <= v_now - make_interval(secs => p_window_seconds) then 1
          else rl.count + 1
        end,
        window_start = case
          when rl.window_start <= v_now - make_interval(secs => p_window_seconds) then v_now
          else rl.window_start
        end
  returning rl.window_start, rl.count into v_start, v_count;

  -- Редкая уборка: таблица не должна расти от каждого нового IP навсегда.
  if random() < 0.01 then
    delete from public.rate_limits
    where window_start < v_now - interval '1 day';
  end if;

  return query
  select
    v_count > p_max,
    greatest(p_max - v_count, 0),
    greatest(
      1,
      ceil(extract(epoch from (v_start + make_interval(secs => p_window_seconds) - v_now)))
    )::integer,
    v_start + make_interval(secs => p_window_seconds);
end;
$$;

revoke all on function public.consume_rate_limit(text, integer, integer)
  from public, anon, authenticated;
grant execute on function public.consume_rate_limit(text, integer, integer)
  to service_role;

-- Проверка (выполнять три раза подряд): 3-й вызов при max=2 — limited.
-- select * from public.consume_rate_limit('selftest-bucket', 60, 2);
-- delete from public.rate_limits where bucket = 'selftest-bucket';
