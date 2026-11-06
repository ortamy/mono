-- ─────────────────────────────────────────────────────────────────────────────
-- 101: Отчёты AEO-Агента (автономный прогон из админки).
--
-- Что здесь и зачем:
--   1. `aeo_reports` — один прогон = одна неизменяемая строка. Тренд — это
--      несколько строк по одному `site_origin`; «последний отчёт» читается по
--      `created_at desc`. Поэтому нет колонки `updated_at` и нет «текущего»
--      отчёта: история не перезаписывается.
--   2. Три блока отчёта разделены намеренно:
--      - `client_report` — вкладка Client: оси радара, конкуренты, impact,
--        action plan (десятки килобайт, читается всегда);
--      - `tech_report` — вкладка Tech Ops: сырые ответы LLM и коды ошибок
--        (может быть 100+ КБ, в списках не читается);
--      - `finops` — токены и стоимость по шагам.
--   3. `tokens_total` / `cost_usd` продублированы колонками, а не только в JSONB:
--      агрегаты «сколько сожгли за неделю» должны считаться SQL-ом, а не
--      распаковкой JSONB в приложении.
--   4. Redis/очередей нет. Защита от второго скана того же сайта — уникальный
--      частичный индекс `one_active_per_site`. Идемпотентность для вызывающего:
--      второй POST получает 23505 и дочитывает активную строку (409 + reportId).
--   5. `rubric_version` лежит в строке, а не только в JSON: через полгода тренд
--      не должен смешивать `aeo-readiness-v1` и следующую версию рубрики.
--
-- Применять после 100. Файл идемпотентен: повторный запуск не удаляет данные.
-- ─────────────────────────────────────────────────────────────────────────────

begin;

create table if not exists public.aeo_reports (
  id uuid primary key default gen_random_uuid(),

  -- Адрес прогона: `site_url` как ввели, `site_origin` — ключ тренда и
  -- идемпотентности (нормализованный хост без схемы и `www`).
  site_url text not null,
  site_origin text not null,
  client_label text not null default '',

  status text not null default 'pending'
    constraint aeo_reports_status_check
    check (status in ('pending', 'running', 'completed', 'failed')),

  -- Скалярные копии того, что нужно списку, тренду и сортировке.
  score int constraint aeo_reports_score_check
    check (score is null or (score between 0 and 100)),
  band text constraint aeo_reports_band_check
    check (band is null or band in ('critical', 'watch', 'stable', 'strong')),
  rubric_version text not null default 'aeo-readiness-v1',
  report_version text not null default 'aeo-report-v1',

  competitor_urls text[] not null default '{}',

  -- Блоки отчёта. NULL, пока прогон не завершён.
  client_report jsonb,
  tech_report jsonb,
  finops jsonb not null default '{}'::jsonb,

  -- { "phase": "competitors", "done": 2, "total": 3 } — что показать в карточке.
  -- Код фазы, а не текст: формулировки живут в `lib/admin-i18n.ts`.
  progress jsonb not null default '{}'::jsonb,

  tokens_total int not null default 0 check (tokens_total >= 0),
  cost_usd numeric(10, 4) not null default 0 check (cost_usd >= 0),

  -- `attempts` + `started_at` — та же механика захвата зависших прогонов, что у
  -- `aeo_competitor_reports` (099): GET-поллинг может взять брошенную строку.
  attempts int not null default 0 check (attempts >= 0),
  error_code text,
  error_message text,

  created_by text not null default '',
  created_at timestamptz not null default now(),
  started_at timestamptz,
  completed_at timestamptz
);

comment on table public.aeo_reports is
  'Прогоны AEO-Агента из админки: детерминированный аудит 24 параметров, до 3 конкурентов и (опционально) проба ответов LLM. Один прогон — одна строка.';
comment on column public.aeo_reports.site_origin is
  'Нормализованный хост без схемы и www (например clinic.ge) — ключ тренда и идемпотентности активного прогона.';
comment on column public.aeo_reports.tech_report is
  'Сырые ответы LLM, citations и коды ошибок. Содержит длинные тексты — не читать в списках.';
comment on column public.aeo_reports.report_version is
  'Версия контракта JSON. Нужна, чтобы UI мог отличить старый формат от нового.';

-- Один активный прогон на сайт. Второй клик по кнопке не запускает второй скан
-- и не жжёт токены: insert падает с 23505, вызывающий читает активную строку.
create unique index if not exists aeo_reports_one_active_per_site_idx
  on public.aeo_reports (site_origin)
  where status in ('pending', 'running');

-- Свип зависших прогонов: единственный запрос, который идёт по статусу, а не по id.
-- Второй ключ — `started_at`, потому что свип фильтрует «running старше N минут».
create index if not exists aeo_reports_status_idx
  on public.aeo_reports (status, started_at)
  where status in ('pending', 'running');

-- Тренд и «последний отчёт по сайту».
create index if not exists aeo_reports_site_idx
  on public.aeo_reports (site_origin, created_at desc);

-- Список отчётов без фильтра по сайту: order by created_at desc, limit N.
create index if not exists aeo_reports_created_idx
  on public.aeo_reports (created_at desc);

-- Бенчмарк (перцентиль по нашим прогонам) читает только завершённые баллы.
create index if not exists aeo_reports_completed_score_idx
  on public.aeo_reports (created_at desc)
  where status = 'completed' and score is not null;

-- Политик нет: браузер в Supabase не ходит, сервер работает под service_role.
-- Явные revoke/grant — второй барьер, как в 019_rls_grants_hardening.sql: без
-- него доступ держится только на дефолтных привилегиях 004, а их легко
-- потерять при пересоздании схемы.
alter table public.aeo_reports enable row level security;

revoke all on public.aeo_reports from anon, authenticated;
grant all on public.aeo_reports to service_role;

commit;

-- ── Самозапись в журнал (соглашение 042) ────────────────────────────────────
--
-- После commit: строка журнала — служебный факт «файл применён», она не должна
-- откатываться вместе с DDL. `on conflict` держит повторный запуск безопасным.

insert into public.applied_migrations (version, name)
values ('101', '101_aeo_reports')
on conflict (version) do nothing;

-- Проверка после применения:
--   select column_name, data_type from information_schema.columns
--     where table_name = 'aeo_reports' order by ordinal_position;
--   select indexname, indexdef from pg_indexes where tablename = 'aeo_reports';
--   select relrowsecurity from pg_class where relname = 'aeo_reports';  -- ожидаем true
--   select version, name from public.applied_migrations where version = '101';
