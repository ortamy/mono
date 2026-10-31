-- ─────────────────────────────────────────────────────────────────────────────
-- 038: Meta-Orchestrator — асинхронное исполнение плана.
--
-- Зачем: одобрение плана больше не держит HTTP-запрос открытым на минуты.
-- `POST /orchestrate/approve` только переводит сессию в `executing` и сразу
-- отвечает; шаги исполняются в фоне, а UI опрашивает
-- `GET /orchestrate/status?sessionId=...`.
--
-- Для такого UI нужны две вещи, которых не было в 031:
--   current_step — сколько шагов уже завершено (0 = ещё ни одного). По нему
--                  строится прогресс-бар «шаг N из M»;
--   results      — JSONB-массив отчётов, который дописывается после КАЖДОГО
--                  агента, а не только в конце. Если процесс упадёт посреди
--                  плана, уже готовые отчёты останутся в базе.
--
-- `status` уже есть с 031; здесь он повторно гарантируется идемпотентно, чтобы
-- миграцию можно было применить к базе, где таблица создана вручную.
--
-- Скрипт идемпотентный: повторный запуск безопасен.
-- ─────────────────────────────────────────────────────────────────────────────

alter table public.orchestrator_sessions
  add column if not exists status text not null default 'planning';

alter table public.orchestrator_sessions
  add column if not exists current_step integer not null default 0;

alter table public.orchestrator_sessions
  add column if not exists results jsonb not null default '[]'::jsonb;

-- Тот же набор статусов, что в 031: `approved` и `rejected` — исторические
-- состояния HITL-гейта, остальные пять используются асинхронным исполнением.
alter table public.orchestrator_sessions
  drop constraint if exists orchestrator_sessions_status_check;

alter table public.orchestrator_sessions
  add constraint orchestrator_sessions_status_check
  check (status in ('planning', 'awaiting_approval', 'approved', 'executing', 'completed', 'rejected', 'failed'));

-- Диагностика зависших исполнений: видно, когда сессию обновляли в последний раз.
alter table public.orchestrator_sessions
  add column if not exists updated_at timestamptz not null default now();

-- Проверка после выполнения:
--   select column_name, data_type, column_default
--   from information_schema.columns
--   where table_schema = 'public' and table_name = 'orchestrator_sessions'
--   order by ordinal_position;
--
--   select id, status, current_step, jsonb_array_length(results) as reports
--   from public.orchestrator_sessions
--   order by created_at desc limit 5;
