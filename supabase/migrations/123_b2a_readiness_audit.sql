-- ─────────────────────────────────────────────────────────────────────────────
-- 123: товар «B2A Readiness Audit» — третий разовый аудит на том же сканере.
--
-- Что здесь и зачем:
--   1. `marketplace_products` — новый товар `b2a-readiness-audit`, assisted,
--      live, без беты. Он использует ТОТ ЖЕ детерминированный сканер 24
--      проверок, что AEO-аудитор и Web3 Trust Audit: отдельного рантайма у него
--      нет, поэтому `agent_id` указывает на существующую роль
--      `client-aeo-auditor`.
--   2. Страховка для баз, где не применены 115/120: колонки
--      `marketplace_products.is_beta` и `aeo_reports.profile` создаются здесь,
--      если их нет. На проде без них INSERT/чтение падали бы с 42703.
--   3. Снятие уникального индекса `marketplace_products_agent_uidx` (079:64-66),
--      если он ещё жив: 120 его уже снял, но guard делает 123 самодостаточной.
--   4. Тарифы: Standard $149, Mindful $521.50 (канон ×3.5), Super Smart $0
--      («по запросу»). Правило то же, что 086/091: Mindful и Super Smart не
--      продаются автоматически, ноль не доходит до счёта.
--
-- ── Почему 123, а не 122 ────────────────────────────────────────────────────
--
-- 122 занят миграцией `122_admin_chat_threads.sql` (комнаты чата, отдельная
-- задача). Нумерация последовательная: B2A идёт следующим свободным номером,
-- чтобы не переписать чужой файл и не сломать журнал `applied_migrations`.
--
-- ── Почему это не второй рантайм ────────────────────────────────────────────
--
-- Роль — код, который делает прогон (детерминированный сканер
-- `lib/admin/aeo/run.ts`), товар — упаковка: название, описание, цена, лицо PDF.
-- Лицо отчёта выбирается по слагу товара (`profileForProductSlug`) и хранится в
-- `aeo_reports.profile`; профиль `b2a-readiness` только переставляет топ-3
-- (Offer → Organization → Contact) и рисует блок «Machine-readable data».
-- Балл, рубрика и 24 проверки не меняются.
--
-- Важно про обещание: проверка `jsonld_offer` подтверждает наличие типа
-- Offer/Service/Product, но НЕ валидирует цену (PriceSpecification) и не
-- проверяет API-эндпоинты. Поэтому копирайт товара говорит «machine-readable
-- offer», а не «pricing»; trustWhy профиля прямо объясняет границу.
--
-- Применять после 122. Скрипт идемпотентный: повторный запуск не создаёт
-- дублей и не сбрасывает ручные правки (id товара/тарифов не меняются).
-- ─────────────────────────────────────────────────────────────────────────────

begin;

-- ── 1. Guard: колонка is_beta ────────────────────────────────────────────────
--
-- 115/120 уже добавили её; `if not exists` — no-op на здоровой базе. Дефолт
-- `false` осознан: сам товар из 123 не бета.

alter table public.marketplace_products
  add column if not exists is_beta boolean not null default false;

comment on column public.marketplace_products.is_beta is
  'Ранний доступ: товар продаётся, но UI маркирует его BETA и предупреждает о недочётах.';

-- ── 2. Guard: лицо отчёта ───────────────────────────────────────────────────

alter table public.aeo_reports
  add column if not exists profile text not null default 'aeo';

comment on column public.aeo_reports.profile is
  'Лицо отчёта: aeo | web3-trust | b2a-readiness. Код, а не текст; подписи — lib/admin/aeo/profiles.ts. Сканер и рубрика общие, профиль меняет только акцент (топ-3, план, шапка PDF).';

-- ── 3. Guard: два товара на одну runtime-роль ───────────────────────────────
--
-- 120 снял индекс, но на недомигрированной базе он помешал бы INSERT ниже.
-- DROP INDEX, а не drop constraint: 079 создал именно частичный уникальный
-- индекс. Данные он не проверяет, поэтому снятие безопасно и обратимо.

drop index if exists public.marketplace_products_agent_uidx;

-- ── 4. Товар ────────────────────────────────────────────────────────────────
--
-- `agent_id` — подзапрос, а не join: если роль ещё не заведена (старая база),
-- строка создастся с NULL, и товар нельзя будет оплатить (payments.ts:82), но
-- миграция не упадёт. Это видно в проверке внизу и лечится применением 070.
--
-- `is_beta = false` явно: колонка гарантирована шагом 1 (или 115).

insert into public.marketplace_products
  (slug, agent_id, kind, delivery_mode, category, status, featured, is_beta,
   sort_order, icon, copy, version)
values (
  'b2a-readiness-audit',
  (select agents.id from public.agents where agents.slug = 'client-aeo-auditor'),
  'agent',
  'assisted',
  'audit',
  'live',
  false,
  false,
  26,
  'cpu',
  $copy${
    "ru": {
      "name": "B2A Readiness Audit",
      "summary": "Проверяет, готов ли сайт к автономным AI-покупателям: машиночитаемый оффер, сигналы доверия и контактные маршруты.",
      "description": "Аудит на той же базе из 24 проверок, но с акцентом на путь автономного покупателя: видит ли агент оффер (Offer/Service), кто продавец (Organization), можно ли сверить его профили (sameAs), отвечает ли сайт на вопросы (FAQPage), что разрешено цитировать (llms.txt) и как связаться с человеком. Показывает пробелы и три приоритетные правки с готовыми Organization/FAQPage и llms.txt. Не проверяет конкретные цены и API-эндпоинты и не обещает, что агенты начнут покупать: результат — проверяемые машиночитаемые сигналы на сайте.",
      "features": [
        "Offer/Service в JSON-LD: объект покупки",
        "Organization и sameAs: продавец и проверяемые профили",
        "FAQPage и llms.txt: ответы и правила цитирования",
        "Контакты и HTML без JS: маршрут к человеку",
        "Три приоритетные правки с готовыми Organization/FAQPage и llms.txt"
      ]
    },
    "en": {
      "name": "B2A Readiness Audit",
      "summary": "Checks if your site is ready for autonomous AI buyers: machine-readable offer, trust signals and agent-friendly contact routes.",
      "description": "An audit on the same 24-check base, focused on the autonomous buyer journey: can an agent see the offer (Offer/Service), who is the seller (Organization), can it verify the seller profiles (sameAs), does the site answer buying questions (FAQPage), what may be cited (llms.txt), and how to reach a human. Lists the gaps and three priority fixes with ready-to-paste Organization/FAQPage and llms.txt. It does not verify actual prices or API endpoints and does not promise that agents will buy: the deliverable is verifiable machine-readable signals on the site.",
      "features": [
        "Offer/Service JSON-LD: the object to buy",
        "Organization and sameAs: seller and verifiable profiles",
        "FAQPage and llms.txt: answers and citation rules",
        "Contact links and HTML without JS: a route to a human",
        "Three priority fixes with ready-to-paste Organization/FAQPage and llms.txt"
      ]
    }
  }$copy$::jsonb,
  '1.0.0'
)
on conflict (slug) do update set
  -- coalesce: отсутствующая роль не должна отвязать уже работающий товар.
  agent_id = coalesce(excluded.agent_id, public.marketplace_products.agent_id),
  kind = excluded.kind,
  delivery_mode = excluded.delivery_mode,
  category = excluded.category,
  status = excluded.status,
  featured = excluded.featured,
  is_beta = excluded.is_beta,
  sort_order = excluded.sort_order,
  icon = excluded.icon,
  copy = excluded.copy,
  version = excluded.version,
  updated_at = now();

-- ── 5. Тарифы ───────────────────────────────────────────────────────────────
--
-- `term_days = 30` обязателен: checkout отклоняет `termDays < 1` (payments.ts).
-- Бессрочность установки разового товара даёт `activate.ts` (isOneTimeProduct),
-- а не эта колонка. Цена Mindful повторяет канон 091: 149 × 3.5 = 521.50.

insert into public.marketplace_tiers
  (product_id, tier, title, price_usd, currency, term_days, limits, features, is_active, sort_order)
select
  products.id,
  seed.tier,
  seed.title,
  seed.price_usd,
  'USD',
  30,
  seed.limits::jsonb,
  '[]'::jsonb,
  true,
  seed.sort_order
from public.marketplace_products products
join (
  values
    ('standard', 'Standard', 149,
      '{"runsPerMonth":4,"safetyRunsPerDay":20,"maxPagesPerRun":1,"artifacts":[],"modes":[],"maxOutputTokens":2000}', 10),
    ('mindful', 'Mindful', 521.50,
      '{"runsPerMonth":null,"safetyRunsPerDay":60,"maxPagesPerRun":2,"artifacts":[],"modes":[],"maxOutputTokens":3200}', 20),
    ('super-smart', 'Super Smart', 0,
      '{"runsPerMonth":null,"safetyRunsPerDay":120,"maxPagesPerRun":3,"artifacts":[],"modes":[],"maxOutputTokens":4800}', 30)
) as seed (tier, title, price_usd, limits, sort_order) on true
where products.slug = 'b2a-readiness-audit'
on conflict (product_id, tier) do update set
  title = excluded.title,
  price_usd = excluded.price_usd,
  term_days = excluded.term_days,
  limits = excluded.limits,
  features = excluded.features,
  is_active = excluded.is_active,
  sort_order = excluded.sort_order;

commit;

-- ── Самозапись в журнал (соглашение 042) ────────────────────────────────────
--
-- После commit: строка журнала — факт «файл применён» и не должна откатываться
-- вместе с DML. Миграции 105+ регистрируются сами, бэкфилл в 042 не нужен.

insert into public.applied_migrations (version, name)
values ('123', '123_b2a_readiness_audit')
on conflict (version) do nothing;

-- Проверка после применения:
--
--   select slug, status, delivery_mode, is_beta, agent_id is not null as has_role
--     from public.marketplace_products where slug = 'b2a-readiness-audit';
--   -- ожидаем live / assisted / false / true
--
--   select tier, price_usd, term_days, limits
--     from public.marketplace_tiers t
--     join public.marketplace_products p on p.id = t.product_id
--    where p.slug = 'b2a-readiness-audit'
--    order by t.sort_order;
--   -- ожидаем 149 / 521.50 / 0 и три JSON-лимита
--
--   select column_name, column_default from information_schema.columns
--    where table_name = 'aeo_reports' and column_name = 'profile';
--   -- ожидаем profile | 'aeo'::text
--
--   select indexname from pg_indexes
--    where tablename = 'marketplace_products'
--      and indexname = 'marketplace_products_agent_uidx';
--   -- ожидаем 0 строк
--
--   select version, name from public.applied_migrations where version = '123';
