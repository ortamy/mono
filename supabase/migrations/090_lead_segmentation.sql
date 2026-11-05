-- ─────────────────────────────────────────────────────────────────────────────
-- 090: сегментация заявок — сегмент клиента, провенанс, интерес к агенту.
--
-- Зачем. До этой миграции `landing_leads` знала воронку (`source`), но не знала
-- размера бизнеса и не была связана с каталогом агентов. В админке «Лиды» все
-- заявки лежали одним списком: SMB с оборотом до $10k и enterprise-запрос на
-- внедрение нельзя было отфильтровать, а «какой агент интересен» приходилось
-- читать глазами из свободного текста `product`.
--
-- Что вводится:
--   • segment — 'smb' | 'mid' | 'enterprise' | 'unknown'. NOT NULL DEFAULT
--     'unknown': старые строки получают честное «не знаем», а не выдуманный
--     сегмент. Канон совпадает с `accounts.dashboard_tier` (054), поэтому ось
--     одна на кабинет и лид: 'mid', а не 'mid-market'.
--   • segment_source — откуда сегмент: form | page | turnover | manual | import.
--     NULL — строка до 090 или код не проставил. Без провенанса `unknown` нельзя
--     отличить «не спросили» от «сбой разметки», а для рассылки это разные вещи.
--   • agent_interest — slug агента/направления (ax-designer, aeo-auditor, …).
--     Канон значений живёт в `marketplace_products.slug` (079/085/086), а не в
--     CHECK: каталог меняется миграциями, дублировать список нельзя. CHECK ниже
--     проверяет только формат, чтобы не плодились «AX-дизайнер» и «AX Designer».
--   • product_id — FK на каталог. NULL означает «продукта ещё нет / лид не с
--     витрины»; связь появится бэкфиллом, когда товар создадут. ON DELETE SET
--     NULL, а не CASCADE: удаление товара не должно стирать заявку.
--   • page_path — pathname страницы, с которой ушла форма. Только path: query и
--     UTM остаются в `payload`. По нему сервер выводит сегмент и продукт.
--
-- Зависимость: 079 (`marketplace_products`). Применять после 089.
-- RLS не меняется: `landing_leads` уже закрыта, доступ только service_role.
-- Скрипт идемпотентный: повторный запуск не падает и не дублирует индексы.
-- ─────────────────────────────────────────────────────────────────────────────

begin;

-- ── 1. Колонки ──────────────────────────────────────────────────────────────

alter table public.landing_leads
  add column if not exists segment text not null default 'unknown';
alter table public.landing_leads
  add column if not exists segment_source text;
alter table public.landing_leads
  add column if not exists agent_interest text;
alter table public.landing_leads
  add column if not exists product_id uuid
    references public.marketplace_products (id) on delete set null;
alter table public.landing_leads
  add column if not exists page_path text;

comment on column public.landing_leads.segment is
  'Сегмент бизнеса: smb | mid | enterprise | unknown. unknown — не спросили/не определили, а не «мелкий».';
comment on column public.landing_leads.segment_source is
  'Откуда сегмент: form | page | turnover | manual | import. NULL — строка до 090 или код не проставил.';
comment on column public.landing_leads.agent_interest is
  'Slug агента/направления, которое интересовало заявителя. При наличии товара совпадает с marketplace_products.slug.';
comment on column public.landing_leads.product_id is
  'FK на marketplace_products. NULL — продукт ещё не создан или лид пришёл не с витрины.';
comment on column public.landing_leads.page_path is
  'Pathname страницы, с которой ушла форма. Query/UTM живут в payload.';

-- ── 2. Инварианты ───────────────────────────────────────────────────────────

-- CHECK пересоздаём по имени: повторный прогон не падает, значения — в одном месте.
alter table public.landing_leads
  drop constraint if exists landing_leads_segment_check;
alter table public.landing_leads
  add constraint landing_leads_segment_check
  check (segment in ('smb', 'mid', 'enterprise', 'unknown'));

alter table public.landing_leads
  drop constraint if exists landing_leads_segment_source_check;
alter table public.landing_leads
  add constraint landing_leads_segment_source_check
  check (
    segment_source is null
    or segment_source in ('form', 'page', 'turnover', 'manual', 'import')
  );

-- Формат slug, а не свободный текст: по колонке группируют и фильтруют.
-- Строже регулярки 079 (та допускает ведущий дефис), все живые slug'и проходят.
alter table public.landing_leads
  drop constraint if exists landing_leads_agent_interest_check;
alter table public.landing_leads
  add constraint landing_leads_agent_interest_check
  check (
    agent_interest is null
    or agent_interest ~ '^[a-z0-9][a-z0-9-]{1,62}$'
  );

-- Только pathname: без схемы, хоста, query и хеша. Потолок — чтобы строка
-- оставалась меткой, а не вторым payload.
alter table public.landing_leads
  drop constraint if exists landing_leads_page_path_check;
alter table public.landing_leads
  add constraint landing_leads_page_path_check
  check (
    page_path is null
    or (
      page_path like '/%'
      and page_path not like '//%'
      and char_length(page_path) <= 200
    )
  );

-- ── 3. Индексы под фильтры админки и выгрузку рассылки ──────────────────────

-- «Покажи enterprise за период» — самый частый запрос админки.
create index if not exists landing_leads_segment_created_idx
  on public.landing_leads (segment, created_at desc);

-- «Все лиды на ax-designer» — продуктовая аналитика; NULL-строки не нужны.
create index if not exists landing_leads_product_created_idx
  on public.landing_leads (product_id, created_at desc)
  where product_id is not null;

-- Точный фильтр по slug, когда товар ещё не заведён в каталоге.
create index if not exists landing_leads_agent_interest_idx
  on public.landing_leads (agent_interest)
  where agent_interest is not null;

commit;

-- Самозапись в журнал (соглашение 042).
insert into public.applied_migrations (version, name)
values ('090', '090_lead_segmentation')
on conflict (version) do nothing;

-- Проверка после выполнения:
--   select column_name, is_nullable, column_default
--     from information_schema.columns
--    where table_schema = 'public' and table_name = 'landing_leads'
--      and column_name in ('segment','segment_source','agent_interest','product_id','page_path');
--   -- ожидаем 5 строк: segment NO / 'unknown'::text, остальные YES / null
--
--   select conname, pg_get_constraintdef(oid)
--     from pg_constraint
--    where conrelid = 'public.landing_leads'::regclass
--      and conname in (
--        'landing_leads_segment_check',
--        'landing_leads_segment_source_check',
--        'landing_leads_agent_interest_check',
--        'landing_leads_page_path_check',
--        'landing_leads_product_id_fkey'
--      );
--   -- ожидаем 5 строк, product_id_fkey — REFERENCES marketplace_products(id)
--
--   select indexname from pg_indexes
--    where schemaname = 'public' and tablename = 'landing_leads'
--      and indexname in (
--        'landing_leads_segment_created_idx',
--        'landing_leads_product_created_idx',
--        'landing_leads_agent_interest_idx'
--      );
--
--   select segment, count(*) from public.landing_leads group by 1 order by 1;
--   -- старые строки — unknown (default при добавлении NOT NULL)
--
--   select version, name from public.applied_migrations where version = '090';
