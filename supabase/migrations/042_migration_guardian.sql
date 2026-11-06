-- ────────────────────────────────────────────────────────────────────────────
-- 042: «Сторож миграций» — журнал применённых миграций, RPC и агент.
--
-- Зачем: миграции этого проекта применяются вручную в SQL Editor. Пропущенная
-- миграция проявляется не на ревью, а 500-й ошибкой на проде: код уже читает
-- колонку, которой в базе нет. Нужен честный ответ «что из
-- supabase/migrations/ реально применено», и он нужен в двух местах:
-- баннер в админке и агент migration-guardian.
--
-- Почему свой журнал, а не `supabase_migrations.schema_migrations`:
-- Supabase пишет туда строки только для `supabase db push` / `migration up`.
-- Файлы, выполненные руками в SQL Editor, туда не попадают, поэтому сравнение
-- «файл против пустой таблицы» объявило бы отсутствующими все 42 миграции и
-- обесценило бы предупреждение. Собственный журнал `public.applied_migrations`
-- заполняется строкой в конце каждой миграции (см. п. 6) и первым делом
-- бэкфиллится уже применёнными 000–041.
--
-- RPC читает оба источника: журнал и, если схема существует, таблицу Supabase
-- CLI. Так база, которую позже начнут вести через `supabase db push`, не
-- потеряет ни старые, ни новые записи.
--
-- Скрипт идемпотентный: повторный запуск не дублирует ни запись журнала, ни
-- агента, ни задачу.
-- ────────────────────────────────────────────────────────────────────────────

-- ── 1. Журнал применённых версий ─────────────────────────────────────────────
--
-- `version` — числовой префикс без ведущих нулей не нужен: сравнивает версии
-- приложение (lib/agents/tools/migration-checker.ts), и оно нормализует
-- '041' / '41' к одному виду. Первичный ключ по version делает повторную
-- запись безопасной: `on conflict (version) do nothing`.

create table if not exists public.applied_migrations (
  version text primary key,
  -- Имя файла без `.sql` — для человека, который откроет таблицу в SQL Editor.
  name text not null,
  applied_at timestamptz not null default now()
);

comment on table public.applied_migrations is
  'Журнал применённых SQL-миграций. Каждая миграция начиная с 042 дописывает сюда свою version.';

alter table public.applied_migrations enable row level security;

revoke all on public.applied_migrations from anon, authenticated;
grant all on public.applied_migrations to service_role;

-- ── 2. RPC для приложения ────────────────────────────────────────────────────
--
-- plpgsql, а не sql: обращение к `supabase_migrations.schema_migrations` идёт
-- динамическим SQL. Статический запрос к несуществующей схеме не дал бы даже
-- создать функцию — а на локальной базе без Supabase CLI такой схемы нет.
--
-- SECURITY DEFINER: PostgREST ходит от service_role, но читать `supabase_
-- migrations` ему не обязательно разрешено грантами; функция выполняется от
-- владельца схемы public. search_path фиксирован (public, pg_temp), поэтому
-- подменить таблицы через search_path нельзя.

create or replace function public.applied_migration_versions()
returns table (version text)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  return query
    select am.version::text from public.applied_migrations am;

  -- Таблица Supabase CLI есть не во всех базах: проверяем существование, а не
  -- полагаемся на то, что запрос «должен работать».
  if to_regclass('supabase_migrations.schema_migrations') is not null then
    return query execute
      'select sm.version::text from supabase_migrations.schema_migrations sm';
  end if;
end;
$$;

comment on function public.applied_migration_versions() is
  'Версии применённых миграций: public.applied_migrations + supabase_migrations.schema_migrations.';

revoke all on function public.applied_migration_versions() from public, anon, authenticated;
grant execute on function public.applied_migration_versions() to service_role;

-- ── 3. Бэкфилл: 000–041 уже применены ────────────────────────────────────────
--
-- Это не догадка: база на проде работает на этих миграциях (в админке живут
-- агенты, задачи, платежи и контент-календарь, созданные 000–041). Запись
-- идемпотентна — повторный прогон ничего не меняет, а ручная правка строки не
-- откатывается.
--
-- 043–047 дописаны в конец списка: это правило «сторож сравнивает файлы с
-- журналом» (см. tests/migration-checker.test.mts). Сами миграции на проде
-- допишут себя в журнал; здесь строки нужны, чтобы сторож не объявлял уже
-- существующие файлы отсутствующими. 044 (outreach) и 045 (growth-advisor)
-- добавлены из параллельной работы в общем рабочем дереве. 048–051 дописаны
-- тем же правилом; строка 051 обязательна, пока тест требует бэкфилл каждого
-- файла из supabase/migrations/ (см. tests/migration-checker.test.mts).
--
-- 059_site_analytics: файл изначально назывался 058_site_analytics.sql, но
-- префикс 058 уже занят 058_marketing_matrix_promptbook.sql. Два файла с одним
-- номером «Сторож миграций» не различает — он сверяет числовой префикс, — так
-- что файл сдвинут на 059.
--
-- 060_promptbook_files дописан тем же правилом: новый файл миграции обязан
-- попасть в бэкфилл, иначе баннер объявит его отсутствующим на проде.
--
-- 061_marketplace_waitlist — лист ожидания Agent Marketplace (smoke test):
-- бэкфилл обязателен, иначе «Сторож миграций» объявит таблицу отсутствующей на
-- проде сразу после деплоя.
--
-- 062_revenue_scout — агент «Разведчик выручки»: новый файл миграции, значит
-- строка в бэкфилле обязательна. Иначе баннер объявит миграцию отсутствующей
-- на проде сразу после деплоя, хотя таблицы она не создаёт.
--
-- 063_lead_developer — агент «Ведущий разработчик» и карточка контекста
-- репозитория (промптбук с привязкой к роли): новый файл миграции, значит
-- строка в бэкфилле обязательна по тому же правилу. Таблиц миграция не
-- создаёт, поэтому без записи «Сторож миграций» считал бы её неприменённой и
-- показывал бы ложное предупреждение на проде.
--
-- 064_partner_commission_products — продукт, ставка, валюта и payment_id в
-- `commissions` (идемпотентность начислений). Новый файл миграции, значит строка
-- в бэкфилле обязательна по тому же правилу, что выше: без неё «Сторож
-- миграций» объявит начисление отсутствующим на проде.
--
-- 067_more_agent_stubs — шесть будущих агентов-анонсов (Phase 2–5). Новый файл
-- миграции, значит строка в бэкфилле обязательна по тому же правилу. Номер
-- сдвинут с 066: префикс 066 занят `066_outreach_visual_shots.sql`, а два файла
-- с одним номером сторож не различает (он сверяет числовой префикс). Таблицы
-- миграция не создаёт, поэтому без записи баннер объявил бы её неприменённой на
-- проде.
--
-- 073_update_pricing_canon — обновление цен SMB в уже применённых промптах и
-- задачах (данные, а не схема). Новый файл миграции, значит строка в бэкфилле
-- обязательна по тому же правилу; без неё «Сторож миграций» объявит миграцию
-- неприменённой на проде.
--
-- Пропуск 036 намеренный: файла с таким номером в репозитории нет.

insert into public.applied_migrations (version, name) values
  ('000', '000_legacy_tables'),
  ('001', '001_add_source'),
  ('002', '002_system_client'),
  ('003', '003_admin_core'),
  ('004', '004_security_rls'),
  ('005', '005_rate_limits'),
  ('006', '006_affiliate'),
  ('007', '007_analytics'),
  ('008', '008_tasks_agents'),
  ('009', '009_blog_posts'),
  ('010', '010_widget_feedback'),
  ('011', '011_blog_lang'),
  ('012', '012_newsletter'),
  ('013', '013_blog_review_columns'),
  ('014', '014_account_integrations'),
  ('015', '015_education_sync'),
  ('016', '016_education_feedback'),
  ('017', '017_payment_intents'),
  ('018', '018_account_lifecycle'),
  ('019', '019_rls_grants_hardening'),
  ('020', '020_landing_leads_sync'),
  ('021', '021_landing_leads_admin_fields'),
  ('022', '022_account_role'),
  ('023', '023_widget_booking_reference'),
  ('024', '024_bookings'),
  ('025', '025_csuite_agents'),
  ('026', '026_agent_runs'),
  ('027', '027_cro_agent'),
  ('028', '028_agent_priority'),
  ('029', '029_linkedin_agent'),
  ('030', '030_executive_metrics'),
  ('031', '031_orchestrator'),
  ('032', '032_agent_lessons'),
  ('033', '033_visual_agents'),
  ('034', '034_projects_retainers'),
  ('035', '035_sales_closer_sighted'),
  ('037', '037_legal_agent'),
  ('038', '038_orchestrator_async'),
  ('039', '039_content_scheduler_agent'),
  ('040', '040_content_scheduler_weekly'),
  ('041', '041_agent_categories'),
  ('043', '043_action_queue'),
  ('044', '044_outreach_mvp'),
  ('045', '045_growth_advisor'),
  ('046', '046_outreach_admin_run'),
  ('047', '047_visual_prompt_smith_agent'),
  ('048', '048_linkedin_3tier_content_strategy'),
  ('049', '049_business_value_translator'),
  ('050', '050_promptbooks'),
  ('051', '051_system_doctor'),
  ('052', '052_social_strategy_promptbook'),
  ('053', '053_marketing_strategist'),
  ('054', '054_dashboard_tier'),
  ('055', '055_customer_success_officer'),
  ('056', '056_cro_agent'),
  ('057', '057_update_social_strategy_promptbook'),
  ('058', '058_marketing_matrix_promptbook'),
  ('059', '059_site_analytics'),
  ('060', '060_promptbook_files'),
  ('061', '061_marketplace_waitlist'),
  ('062', '062_revenue_scout'),
  ('063', '063_lead_developer'),
  ('064', '064_partner_commission_products'),
  ('065', '065_video_creator_agent_stub'),
  ('066', '066_outreach_visual_shots'),
  ('067', '067_more_agent_stubs'),
  ('068', '068_client_hr_hunter'),
  ('069', '069_agent_intelligence'),
  ('070', '070_client_aeo_agents'),
  ('071', '071_intelligence_addon_lifecycle'),
  ('072', '072_intelligence_billing'),
  ('073', '073_update_pricing_canon'),
  ('074', '074_crawler_agent'),
  ('075', '075_core_agent_roles'),
  ('076', '076_prompt_architect'),
  ('077', '077_account_telegram_chat_id'),
  ('078', '078_ax_designer'),
  ('079', '079_marketplace_catalog'),
  ('080', '080_marketplace_entitlements'),
  ('081', '081_agent_run_attribution'),
  ('082', '082_marketplace_billing'),
  ('083', '083_marketplace_seed_ax'),
  ('084', '084_artifact_publish_action'),
  ('085', '085_marketplace_seed_agents'),
  ('086', '086_marketplace_prices'),
  ('087', '087_marketplace_promo'),
  ('088', '088_usage_credits'),
  ('089', '089_action_queue_v2'),
  ('090', '090_lead_segmentation'),
  ('091', '091_marketplace_prices_mindful'),
  ('092', '092_agent_trace_events'),
  ('093', '093_eval_runs'),
  ('094', '094_token_cost_optimizer'),
  ('095', '095_aeo_checkout'),
  ('096', '096_email_delivery'),
  ('097', '097_fulfillment'),
  ('098', '098_ai_financial_analyst'),
  ('099', '099_aeo_competitor_reports'),
  ('100', '100_outreach_copywriter'),
  ('101', '101_aeo_reports'),
  ('102', '102_partner_marketplace_commissions'),
  ('103', '103_marketplace_bundles'),
  ('104', '104_marketplace_bundles_seed')
on conflict (version) do nothing;

-- ── 4. Агент ─────────────────────────────────────────────────────────────────
--
-- `category` появилась в 041; агент внутренний: он проверяет базу студии, а не
-- данные клиента, поэтому в кабинете клиента ему делать нечего.

insert into public.agents (slug, name, description, status, priority, frequency, agent_type, category) values
  (
    'migration-guardian',
    'Сторож миграций',
    'Проверяет, все ли SQL-миграции применены в Supabase.',
    'idle',
    'critical',
    'After commit',
    'worker',
    'internal'
  )
on conflict (slug) do nothing;

-- Если агент уже создан вручную (отладка, локальная база), миграция всё равно
-- приводит служебные поля к заявленным значениям.
update public.agents
set category = 'internal',
    priority = 'critical',
    frequency = 'After commit',
    agent_type = 'worker'
where slug = 'migration-guardian';

-- ── 5. Задача по умолчанию ───────────────────────────────────────────────────
--
-- Тип `manual`, как у остальных ролей совета: запуск возвращает инструкцию и
-- чек-лист, а живой список применённых миграций агент видит в executive-отчёте
-- (lib/agents/executive.ts подмешивает отчёт checkMigrations()).

insert into public.tasks (name, agent_id, type, schedule, enabled, config, created_by)
select
  seed.name,
  agents.id,
  'manual',
  'manual',
  true,
  jsonb_build_object('instruction', seed.instruction),
  'seed'
from (
  values
    (
      'migration-guardian',
      'Сверь локальные миграции с журналом применённых в Supabase',
      'Сверь файлы supabase/migrations/ с журналом применённых версий в базе. Если есть непримененные миграции — перечисли их по номерам и объясни, что сломается, если не применить их до деплоя. Если всё применено — подтверди синхронизацию одной строкой.'
    )
) as seed (slug, name, instruction)
join public.agents on agents.slug = seed.slug
where not exists (
  select 1
  from public.tasks existing
  where existing.agent_id = agents.id
    and existing.name = seed.name
);

-- ── 6. Соглашение и самозапись ───────────────────────────────────────────────
--
-- Правило на будущее: последний блок каждой миграции дописывает себя в журнал.
-- Формат ниже одинаков для всех — `on conflict do nothing` делает повторный
-- прогон безопасным, а `name` остаётся именем файла без `.sql`.
--
--   insert into public.applied_migrations (version, name)
--   values ('043', '043_название') on conflict (version) do nothing;

insert into public.applied_migrations (version, name)
values ('042', '042_migration_guardian')
on conflict (version) do nothing;

-- Проверка после выполнения:
--   select count(*) from public.applied_migrations;
--   -- ожидаем: 48 (000–041 без 036 + 042 + 043–047 + 101)
--
--   select * from public.applied_migration_versions() order by version desc limit 5;
--
--   select slug, name, category, priority, frequency from public.agents
--   where slug = 'migration-guardian';
--
--   select a.slug, t.name, t.type, t.schedule
--   from public.tasks t join public.agents a on a.id = t.agent_id
--   where a.slug = 'migration-guardian';