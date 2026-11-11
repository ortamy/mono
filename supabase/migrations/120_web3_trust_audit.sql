-- ─────────────────────────────────────────────────────────────────────────────
-- 120: товар «Web3 Trust Audit» — второй разовый аудит на том же сканере.
--
-- Что здесь и зачем:
--   1. `marketplace_products` — новый товар `web3-trust-audit`, assisted, live,
--      без беты. Он использует ТОТ ЖЕ детерминированный сканер 24 проверок, что
--      AEO-аудитор: отдельного рантайма у него нет, поэтому `agent_id` указывает
--      на существующую роль `client-aeo-auditor`.
--   2. Страховка для баз, где не применена 115: колонка
--      `marketplace_products.is_beta` создаётся здесь, если её нет. На проде без
--      неё INSERT товара падал с `42703: column "is_beta" ... does not exist`.
--   3. Снятие уникального индекса `marketplace_products_agent_uidx` (079:64-66).
--      Обоснование ниже — почему это осознанное решение, а не ослабление
--      случайно.
--   4. `aeo_reports.profile` — лицо отчёта (`aeo` | `web3-trust`). Сканер и
--      рубрика не меняются: профиль только переставляет топ-3 и план действий
--      по приоритету Organization → sameAs → FAQ → llms.txt.
--   5. Тарифы: Standard $149, Mindful $521.50 (канон ×3.5), Super Smart $0
--      («по запросу»). Правило то же, что 086/091: Mindful и Super Smart не
--      продаются автоматически, ноль не доходит до счёта.
--
-- ── Почему снимаем уникальный индекс «одна роль = один товар» ────────────────
--
-- 079 завёл индекс в MVP, когда ролей было больше, чем товаров, и нужно было
-- защититься от двух карточек на одну роль. Сейчас продуктовая модель другая:
-- AEO-аудитор и Web3 Trust Audit — это два ТОВАРА одного ИСПОЛНИТЕЛЯ. Роль —
-- код, который делает прогон (детерминированный сканер `lib/admin/aeo/run.ts`),
-- товар — упаковка: название, описание, цена, лицо PDF.
--
-- Инвариант, который действительно важен, живёт не здесь:
--   • `entitlements` уникален по `(account_id, sku_id)` (106:231) — у товара
--     свой доступ;
--   • `orders` и `marketplace_tiers` держатся на `product_id` — у товара свои
--     заказы, цены и лимиты;
--   • запуск отчёта идемпотентен по `order_id` (119) — второй отчёт по одному
--     заказу невозможен;
--   • админка выбирает карточку по `AEO_AUDITOR_SLUG` (роль), а не по товару,
--     поэтому вторая карточка агента не появляется.
--
-- Второй путь (новая роль `client-web3-trust-auditor`) отвергнут владельцем:
-- он добавляет промпт, сид, preflight и вторую карточку в админке, но не даёт
-- отчёту ничего — прогон делает тот же сканер.
--
-- Применять после 119. Отсутствие 115 (колонка `is_beta`) — не блокер: шаг 2
-- создаёт её сам. Скрипт идемпотентный: повторный запуск не создаёт дублей и не
-- сбрасывает ручные правки (id товара/тарифов не меняются).
-- ─────────────────────────────────────────────────────────────────────────────

begin;

-- ── 1. Разрешить два товара на одну runtime-роль ────────────────────────────
--
-- DROP INDEX, а не drop constraint: 079 создал именно частичный уникальный
-- индекс. Данные он не проверяет (это не FK), поэтому снятие безопасно и
-- обратимо: `create unique index ...` из 079 можно вернуть, когда товаров на
-- роль снова станет один.

drop index if exists public.marketplace_products_agent_uidx;

-- ── 2. Колонка is_beta: страховка для баз, где 115 не применена ──────────────
--
-- На проде 115 (бета-флаг витрины) может отсутствовать: тогда колонки
-- `is_beta` нет, и INSERT товара ниже падает с
-- `42703: column "is_beta" of relation "marketplace_products" does not exist`.
-- Создаём её здесь тем же контрактом, что 115 (`boolean not null default false`),
-- чтобы 120 применялась и на «недомигрированной» базе.
--
-- `if not exists` — no-op там, где 115 уже прошла, поэтому повторное применение
-- безопасно. Если 115 применится позже, её `add column if not exists` тоже станет
-- no-op, а UPDATE разложит флаги по live-агентам: это правило владельца, не
-- этого файла.
--
-- Дефолт `false` осознан: сам товар из 120 не бета.

alter table public.marketplace_products
  add column if not exists is_beta boolean not null default false;

comment on column public.marketplace_products.is_beta is
  'Ранний доступ: товар продаётся, но UI маркирует его BETA и предупреждает о недочётах.';

-- ── 3. Лицо отчёта ──────────────────────────────────────────────────────────

alter table public.aeo_reports
  add column if not exists profile text not null default 'aeo';

comment on column public.aeo_reports.profile is
  'Лицо отчёта: aeo | web3-trust. Код, а не текст; подписи — lib/admin/aeo/profiles.ts. Сканер и рубрика общие, профиль меняет только акцент (топ-3, план, шапка PDF).';

-- ── 4. Товар ────────────────────────────────────────────────────────────────
--
-- `agent_id` — подзапрос, а не join: если роль ещё не заведена (старая база),
-- строка создастся с NULL, и товар нельзя будет оплатить (payments.ts:82), но
-- миграция не упадёт. Это видно в проверке внизу и лечится применением 070.
--
-- `is_beta = false` явно: колонка гарантирована шагом 2 (или 115), правило 115
-- («все live-агенты, кроме AEO, — бета») — разовый UPDATE и строку из 120 на
-- чистой базе не затронет. Если 115 переиграют вручную, флаг нужно вернуть этим
-- же значением.

insert into public.marketplace_products
  (slug, agent_id, kind, delivery_mode, category, status, featured, is_beta,
   sort_order, icon, copy, version)
values (
  'web3-trust-audit',
  (select agents.id from public.agents where agents.slug = 'client-aeo-auditor'),
  'agent',
  'assisted',
  'audit',
  'live',
  false,
  false,
  25,
  'shield',
  $copy${
    "ru": {
      "name": "Web3 Trust Audit",
      "summary": "Проверяет сигналы доверия крипто-проекта для AI-поиска: Organization, sameAs, FAQ, llms.txt.",
      "description": "Аудит той же технической базы из 24 проверок, но с акцентом на то, что инвестор и AI-поисковик могут проверить: кто стоит за проектом (Organization), где подтверждаемые профили (sameAs), отвечает ли сайт на вопросы инвестора (FAQPage) и что проекту разрешено цитировать (llms.txt). Показывает пробелы и три приоритетные правки с обоснованием. Не обещает позиций в ChatGPT, Perplexity или Gemini: результат — проверяемые сигналы на сайте, а не место в ответе.",
      "features": [
        "Organization и sameAs в JSON-LD",
        "FAQPage и llms.txt для AI-краулеров",
        "Официальные каналы, контакты и отзывы",
        "Три приоритетные правки с обоснованием"
      ]
    },
    "en": {
      "name": "Web3 Trust Audit",
      "summary": "Checks a crypto project trust signals for AI search: Organization, sameAs, FAQ, llms.txt.",
      "description": "An audit of the same 24-check technical base, focused on what an investor and an AI search engine can verify: who is behind the project (Organization), where the verifiable profiles are (sameAs), whether the site answers investor questions (FAQPage) and what the project allows to be cited (llms.txt). Lists the gaps and three priority fixes with reasoning. It does not promise rankings in ChatGPT, Perplexity or Gemini: the deliverable is verifiable signals on the site, not a place in the answer.",
      "features": [
        "Organization and sameAs in JSON-LD",
        "FAQPage and llms.txt for AI crawlers",
        "Official channels, contacts and reviews",
        "Three priority fixes with reasoning"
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
where products.slug = 'web3-trust-audit'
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
values ('120', '120_web3_trust_audit')
on conflict (version) do nothing;

-- Проверка после применения:
--
--   select slug, status, delivery_mode, is_beta, agent_id is not null as has_role
--     from public.marketplace_products where slug = 'web3-trust-audit';
--   -- ожидаем live / assisted / false / true
--
--   select tier, price_usd, term_days, limits
--     from public.marketplace_tiers t
--     join public.marketplace_products p on p.id = t.product_id
--    where p.slug = 'web3-trust-audit'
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
--   select version, name from public.applied_migrations where version = '120';
