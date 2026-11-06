# /ai-search preflight — pricing canon & verifiable proof (raw research)

Read-only research. No code, data, prices or migrations touched. Only write: this file.
Method: read the code paths in the brief plus every grep hit for price strings; ran the
price-locking tests to confirm they are green on this checkout:
`tests/lead-gen.test.mts` 48/48, `tests/blockbee.test.mts` 150/150,
`tests/marketing-freemium.test.mts` 58/58, `tests/partners.test.mts` 100/100,
`tests/solutions.test.mts` 99/99.

**TL;DR**
1. `/ai-search` prices live in exactly one file (`data/lead-gen.ts`) and are deliberately
   not the SMB price. That is the *only* reason they don't collide today — there is no
   shared "AI Search" catalog, no plan id, no entitlement.
2. The site has **no self-serve checkout for any service offer**. Self-serve exists only
   for the widget subscription (crypto, logged-in), the intelligence add-on (crypto,
   logged-in) and marketplace agents (crypto/manual, logged-in). `/ai-search` is
   form → Telegram → manual invoice (see §e).
3. A 4-tier ladder is cheap on the landing (**S**) but expensive the moment it must be
   *purchasable, metered or partner-sellable* (**L**: DB plan CHECKs, admin activation,
   partner payouts, a real credit meter).
4. Nothing in the codebase measures AI-search outcomes: the AEO agent explicitly cannot
   query ChatGPT/Perplexity/Gemini, there is no score, no baseline store, and no AI
   referrer category. So "50+ audited sites / 34 out of 100 / X% visibility lift / N
   leads from AI" are **invented** today; only own-site artefacts and a single real
   sample audit are provable.
5. `data/site.json:230` states the studio has no paying clients yet. Any client-result
   claim on `/ai-search` is false by the repo's own admission.

---

## (a) Price inventory

Class: **CANON-SHARED** = read by several pages/agents; **LANDING-LOCAL** = one page only;
**PRODUCT-LOCAL** = separate product, same numbers may collide; **DB-SEED** = lives in
Postgres after migration; **INFRA** = payment/plan plumbing.

| Path:line | Amount | Scope / product | Class | Enforced by |
|---|---|---|---|---|
| `data/lead-gen.ts:196` + `:207` | `$1,000` setup + `$500`/mo | **/ai-search AEO** (RU) | LANDING-LOCAL | `tests/lead-gen.test.mts:143-149` (exact), `:150-154` (must NOT contain `$300/mo`), `tests/site-header.test.mts:533-538` (source contains `$1,000` + `$500`) |
| `data/lead-gen.ts:342` + `:353` | same, EN | /en/ai-search | LANDING-LOCAL | `tests/lead-gen.test.mts:143-149` |
| `data/lead-gen.ts:120`, `:266` | `$1,000 … + $500/mo` inside meta description | SERP/OG for both landings | LANDING-LOCAL | not asserted (only the `pricing.*` fields are) |
| `data/lead-gen.ts:235-237`, `:381-383` | `$500` in FAQ answer | landing FAQ | LANDING-LOCAL | not asserted |
| `data/lead-gen.ts:219-220`, `:365-366` | footnote: prices valid for this landing only | landing pricing | LANDING-LOCAL | `tests/lead-gen.test.mts:170-173` (regex "только для этого лендинга" / "this landing only") |
| `data/offers.ts:85`, `:129` | `$1,000 setup + $300/mo` | SMB "Клиентский поток" ladder card | CANON-SHARED | `tests/solutions.test.mts:131-137`, `tests/site-header.test.mts:1042-1050` |
| `data/offers.ts:94`, `:138` | `от $5,000 (Пилот)` | Agent OS card | CANON-SHARED | `tests/solutions.test.mts:145-150` |
| `data/offers.ts:108`, `:148` | `от $100,000` | Enterprise card | CANON-SHARED | `tests/solutions.test.mts:157-163`, footnote `:178-181` |
| `data/site.json:198-202` | `setup_price_usd: 1000`, `monthly_price_usd: 300` | "Система лидов" block on `/for-small-business` | CANON-SHARED (second copy!) | not value-asserted; rendered by `components/solutions/solutions-landing.tsx:156,171,181` |
| `app/pricing/page.tsx:31`, `:153-157` | `$1,000`, `$300`, `$5,000`, `$100,000` in copy | /pricing meta + payment box | CANON-SHARED | `tests/site-header.test.mts:1042-1050` (literal `$` values in page source), `:1005-1027` (must render `OFFER_LADDER`, must not contain `$49/$99/$199`) |
| `app/en/pricing/page.tsx:32`, `:153` | same, EN | /en/pricing | CANON-SHARED | same test, `:1042-1050` |
| `app/page.tsx:167`, `data/site-en.json:116` | `$1,000 setup + $300/mo`, `$5,000`, `$100,000` | home FAQ answer | CANON-SHARED | no test found |
| `components/seo/json-ld.tsx:72` | `priceRange: '$49-$4000'` | site-wide Organization/ProfessionalService JSON-LD | INFRA | no test; already stale (ignores $100,000) |
| `data/agent-packages.ts:52-95` | `$49` / `$99` / `$199` per month | AI-concierge widget subscription (WIDGET_PLANS) | CANON-SHARED (billing) | `tests/marketing-freemium.test.mts:30-32`, `tests/blockbee.test.mts:70-85`, `tests/agent-packages.test.mts:27-33` |
| `data/agent-packages.ts:103` | `FREE_TRIAL_MESSAGES = 200` | freemium dialog limit | CANON-SHARED | `tests/marketing-freemium.test.mts:21-24`, `:37` |
| `data/agent-packages.ts:178-291` | `от $600 / $1,800 / $4,000` + `$400/мес` | agent implementation packages | PRODUCT-LOCAL | `tests/agent-packages.test.mts:27-33,48-57`, `tests/funnel-seo.test.mts:60-61` |
| `lib/payments/plans.ts:17,33,40-43,59-65` | crypto catalog = WIDGET_PLANS, ids `start/growth/enterprise`, alias `starter→start`, `premium→enterprise` | what BlockBee can bill | INFRA | `tests/blockbee.test.mts:70-85,79-80,483` |
| `lib/admin/types.ts:158-162` | `49/99/199` hardcoded labels (`ADMIN_PAID_PLANS`) | admin invoice/label amounts | INFRA | no test (duplicate of WIDGET_PLANS, can drift) |
| `supabase/migrations/072_intelligence_billing.sql:45,64` | `payments.plan` / `payment_intents.plan` CHECK = `start,growth,enterprise,mindful,super-smart` | DB plan vocabulary | DB-SEED | migration text; widened by 082 |
| `supabase/migrations/082_marketplace_billing.sql:40,45,68,73` | CHECK = `start,growth,enterprise,mindful,super-smart,agent`; `tier in (standard,mindful,super-smart)` | DB plan + agent tier | DB-SEED | `tests/marketplace-billing.test.mts:380` |
| `supabase/migrations/086_marketplace_prices.sql:139-147` | 99/49/99/149/199/99/79/149/149 | 9 marketplace agents, Standard | DB-SEED | mirrored in `data/marketplace.ts:188…`; not value-asserted by tests |
| `supabase/migrations/085_marketplace_seed_agents.sql:375-376` + `data/marketplace.ts:191-198` | AEO-auditor Standard `$49`, `runsPerMonth: 4` | agent quota (1 paid run = 1 of 4 per month) | DB-SEED | `lib/marketplace/run-gate.ts:105-111`; `tests/marketplace-billing.test.mts:380` (amount 99 for another product) |
| `data/ai-audience.ts:222` (+ `:13`) | `Pro — $500` one-time | AI Audience product | PRODUCT-LOCAL | `tests/ai-audience.test.mts:84-86` |
| `lib/partner-tiers.ts:75-85` | Client Flow `1000` setup, `300/mo`, rate `20%` | partner payouts | CANON-SHARED | `tests/partners.test.mts:99-100,179`, `tests/partner-commission.test.mts:122-123` |
| `lib/partner-tiers.ts:96`, `:108` | `5000` @15%, `100000` @10% | partner payouts | CANON-SHARED | `tests/partners.test.mts:103-104`, `partner-commission.test.mts:124-125` |
| `docs/01-product/PRICING.md:8-13` | 49/99/199 widget table | docs | DOC (stale) | none |
| `docs/01-product/PRICING.md:132-145` | from `$800` + from `$49/mo` | high-ticket `/concierge` | PRODUCT-LOCAL | `tests/high-ticket.test.mts:86-97` (copy, not docs) |
| `components/agents/marketplace-analyst-sections.tsx:22`, `competitive-research-sections.tsx:32`, `sales-agent-b2b-sections.tsx:51-53` | `от $780`, `$1,100 + $330/мес`, `$2,200/$900/$1,700` | vertical landing price tables | PRODUCT-LOCAL | no test |
| `components/voice/voice-form.tsx:60-62`, `:92-94` | `150 GEL / $50`, from `$1,500`, from `$200/mo` | voice product form options | PRODUCT-LOCAL | no test |
| `content/web/web_pricing.json` (packages) | `от $300 / $900 / $1,700` | /web service packages | PRODUCT-LOCAL | `tests/web-offer.test.mts:43-52` |
| `lib/agents/revenue-scout.ts:49,97`, `marketing-strategist.ts:38`, `promptbooks/social-strategy.ts:94`, `marketing-matrix.ts:72` + migrations `052:94 053:76 057:87 058:78 062:80` | `$1,000 setup + $300/mo` | **what agents tell prospects in Telegram/DMs** | DB-SEED | `tests/revenue-scout.test.mts:74`, `tests/marketing-strategist.test.mts:78,98`, `tests/promptbooks.test.mts:242-244` |
| `public/llms.txt:9`, `:27` | marketplace 49–199, SMB `$1,000 + $300/мес`, Agent OS `$5,000`, Enterprise `$100,000` | machine-readable canon served to LLM crawlers | INFRA | no test |
| `content/education/product-pricing.mdx:136,139`, `product-overview.mdx:35,69` | SMB 1000+300; AEO 1000+500 | internal education | DOC | none |

**Canon vs landing-local (short answer).**
* Canon-shared today: SMB `$1,000 + $300/mo`, Agent OS `$5,000` pilot, Enterprise `$100,000`,
  widget `$49/$99/$199`, partner rates `20/15/10`, agent package starting prices.
* Landing-local: **the whole `/ai-search` ladder** (`$1,000 + $500/mo`) — single source, single
  component, two tests. It shares nothing with `data/offers.ts` except the word "AI".
* Product-local but easily confused with the new ladder: `$199` (widget Premium), `$199`
  (marketplace Legal Standard), `$500` (AI Audience Pro one-time), `$49` (marketplace AEO
  auditor), `$300` (/web "Быстрый старт" and SMB monthly).

---

## (b) Canon conflicts (current, before any ladder change)

| # | Conflict | Evidence |
|---|---|---|
| C1 | Two "AEO" products an order of magnitude apart, both public | `/ai-search` $1,000 + $500/mo (`data/lead-gen.ts:196,207`) vs marketplace `AEO-аудитор` $49/mo, 4 runs (`data/marketplace.ts:139-198`, `086:139-147`, `public/llms.txt:11`). Buyer sees both; nobody explains the difference. |
| C2 | Docs describe a site that no longer exists | `docs/01-product/PRICING.md:22-25` says crypto self-serve checkout on `/pricing`; `app/pricing/page.tsx:24-26` says the opposite ("Самостоятельного checkout у новых офферов нет"). `docs:66-69` says there is no webhook activation; `072` + `app/api/payments/blockbee/callback` + `lib/payments/activate.ts` implement it. `docs:196-204` names `data/agent-packages.ts` as the single price source; it holds only widget + agent packages. |
| C3 | SMB setup price duplicated in two files, no test between them | `data/offers.ts:85` (string, `/pricing`, home, hub) vs `data/site.json:198-202` (numbers, `/for-small-business` via `components/solutions/solutions-landing.tsx:156`). Change one, the other lies. |
| C4 | Structured data advertises a price range that is not the offer | `components/seo/json-ld.tsx:72` `priceRange: '$49-$4000'` — ignores SMB $1,000+$300, AEO $1,000+$500 and Enterprise $100,000. No test. |
| C5 | Admin invoice amounts are a third copy of widget prices | `lib/admin/types.ts:158-162` hardcodes `49/99/199`; `WIDGET_PLANS` is the declared source (`lib/payments/plans.ts:1-14`). If widget prices move, invoice labels/amounts silently disagree. |
| C6 | Agent OS implementation price has two values in canon | ladder/copy: Enterprise `от $100,000` (`data/offers.ts:108`); Agent OS landings: full implementation `от $15,000` (`components/mid-market/revenue-copy.ts:244,259`, `omnichannel-copy.ts:297,312`, `agent-os/copy.ts:645`). Both are test-locked (`tests/revenue-engine.test.mts:92-93`, `tests/omnichannel-ai.test.mts:115-116`, `tests/solutions.test.mts:157-163`). The ladder even carries a footnote about this (`data/offers.ts:75-76`). |
| C7 | Partner program has no entry below $1,000 and no AEO/AI-Search track | `lib/partner-tiers.ts:67-115`, `lib/partners/products.ts`, `PARTNER_PRODUCTS` enum in `app/api/admin/accounts/plan/route.ts:66`. A $199–$999 ladder is unsellable by partners until a product enum + rates exist. |
| C8 | "Starter" is already a live payment alias that charges $49 | `lib/payments/plans.ts:40-43` (`starter → start`), locked by `tests/blockbee.test.mts:79`. A "Starter $199" tier in the same vocabulary would bill $49 through the existing checkout. |
| C9 | Price names collide across products | "Pro" = AI Audience one-time `$500` (`data/ai-audience.ts:222`); "$199" = widget "Премиум" (`data/agent-packages.ts:84`) and marketplace Legal Standard (`086:143`); "$500/mo" = AI Search. "Agency" appears nowhere in code (grep: only LLM06 copy and partner icons). |
| C10 | DB promptbook/task canon is a fourth copy of SMB price | `supabase/migrations/052:94, 053:76, 057:87, 058:78, 062:80`; the only refresh mechanism is `073_update_pricing_canon.sql` + `scripts/apply-pricing-canon.mts` (pairs parsed from the `-- replacements:` line, `scripts/apply-pricing-canon.mts:51-62`). Any SMB change without a 088-style migration leaves agents quoting the old price. |
| C11 | Marketplace DB prices and `data/marketplace.ts` are two mirrors | `086:139-147` (DB) vs `data/marketplace.ts:188,307,422,…` (in-repo catalog used by UI/tests). Cheaper to keep in sync than offers/SMB, but still two places. |
| C12 | Docs claim 200 free "dialogues" while the site sells `free_messages` | `docs/01-product/PRICING.md:43-50` vs field name `free_messages` (`data/agent-packages.ts:44`) — cosmetic, but copy already had one "messages vs dialogues" incident (test guards it: `tests/marketing-freemium.test.mts:37`). |

---

## (c) Impact list for the proposed ladder (Free → Starter $199 → Pro $499 (+$99/mo) → Agency $999 (+$299/mo))

Legend: **S** ≤ 3 days, **M** 1–3 weeks, **L** 4+ weeks / several migrations. Write scopes are
disjoint if the two tracks below are kept separate (landing vs billing).

### S — landing only (what "move /ai-search to a ladder" literally costs)

| ID | Change | Files | Why / test |
|---|---|---|---|
| S1 | Replace `pricing.setup` + `pricing.monthly` with `pricing.tiers[]` (id, title, price, priceNote, features, cta, badge?) — type change in `LeadGenCopy`, both locales | `data/lead-gen.ts:34-46` (interface), `:93-100`, `:194-220`, `:340-366`; also meta `:120/:266` and FAQ `:235-237/:381-383` if numbers appear there | `tests/lead-gen.test.mts:143-154` must be rewritten; `site-header.test.mts:533-538` greps `data/lead-gen.ts` for `$1,000` + `$500` and fails if they disappear |
| S2 | Render a 4-card grid instead of 2 | `components/lead-gen/landing.tsx:63-101` (`PriceCard`), `:257-269` (`md:grid-cols-2`, `setup`/`monthly`) | `tests/lead-gen.test.mts:247-273` (anchors, tokens, `whitespace-nowrap`, ≥4 CTA markers) |
| S3 | Footnote/scope wording: "this landing only" may become "entry ladder for AI search" | `data/lead-gen.ts:219-220,365-366` | `tests/lead-gen.test.mts:170-173` asserts the phrase |
| S4 | Publish the ladder where LLMs read it | `public/llms.txt:24` (currently names /ai-search with no price; `:27` has /pricing prices) | no test — silent canon drift |
| S5 | Update docs row | `ARCHITECTURE.md:228`, `content/education/product-pricing.mdx:139`, `docs/ui/COMPONENTS.md:824-837` | none |

### M — price canon, /pricing, agents, partners

| ID | Change | Files / coupling | Tests that break |
|---|---|---|---|
| M1 | Decide: is the ladder *the* SMB offer (replace Client Flow) or a second AEO product? If replace → multi-file price sweep | `data/offers.ts:69-155`, `data/site.json:198-202`, `app/pricing/page.tsx:31,153`, `app/en/pricing/page.tsx:32,153`, `app/page.tsx:167`, `data/site-en.json:116`, `public/llms.txt:27`, `docs/01-product/PRICING.md`, `content/education/*`, `ARCHITECTURE.md` | `tests/solutions.test.mts:131-181`, `tests/site-header.test.mts:1005-1056` (hardcoded `$1,000/$300/$5,000/$100,000` in page source; `$49/$99/$199` forbidden in `/pricing`) |
| M2 | Refresh DB canon for agents (promptbooks + tasks already applied in prod) | new `088_*` migration in the style of `073`, plus `scripts/apply-pricing-canon.mts:51-62` replacement pairs; seed copies `lib/agents/revenue-scout.ts:49,97`, `lib/agents/marketing-strategist.ts:38`, `lib/promptbooks/*.ts` | `tests/marketing-strategist.test.mts:78,98`, `tests/revenue-scout.test.mts:74`, `tests/promptbooks.test.mts:242-244` |
| M3 | Partner economics: add product(s) + rates, or explicitly declare the ladder non-partner-sellable | `lib/partner-tiers.ts:67-115`, `lib/partners/products.ts`, `PARTNER_PRODUCTS` in `app/api/admin/accounts/plan/route.ts:66`, partner copy `components/partners/partner-copy.ts` | `tests/partners.test.mts:99-104,124,132,155-163,179`, `tests/partner-commission.test.mts:122-125` |
| M4 | Resolve naming before copy is written: `starter`, `pro`, `agency`, `$199`, `$499`, `$999` | `lib/payments/plans.ts:40-43` (alias), `data/ai-audience.ts:222` ("Pro $500"), `data/agent-packages.ts:84` ($199), `086:143` ($199) | `tests/blockbee.test.mts:79` (alias), `tests/ai-audience.test.mts:84-86` |
| M5 | Fix site-wide structured data + `llms.txt` to match the new floor/ceiling | `components/seo/json-ld.tsx:72`; optionally add an `OfferCatalog` | no test |
| M6 | Contact form budget bands: `/contact` offers `до $300 / $300–$700 / $700–$1,700 / $1,700+`; `/en/contact` `Under $1,000 …` (`components/shop/contact-form.tsx:23`, `components/en/en-contact-form.tsx:27`) | If entry becomes $199, the RU bands still work, the EN "Under $1,000" collapses three tiers into one | no test |

### L — making the ladder purchasable / metered / reportable

| ID | Change | Why it is L |
|---|---|---|
| L1 | New plan ids end-to-end (`starter/pro/agency` or new names): `data/agent-packages.ts` WIDGET_PLANS, `CryptoPlanId` (`lib/payments/plans.ts:17`), `AccountPlan` (`lib/accounts/types.ts:28`), `ADMIN_PAID_PLANS` (`lib/admin/types.ts:158-162`), admin activation `z.enum` (`app/api/admin/accounts/plan/route.ts:41`), dashboard tier mapping (`054`, `tests/dashboard-tiers.test.mts:30-35`), MRR/`PlanMetric` (`lib/admin/metrics-types.ts:43-47`), checkout UI (`components/dashboard/crypto-checkout.tsx`), labels/i18n; **new migration** widening `payments_plan_check` / `payment_intents_plan_check` / `payments_tier_check` (`072:45,64`, `082:40,45,68,73`) | 3+ migrations, admin, dashboard, i18n, finance reporting; tests `blockbee:70-85,483`, `marketing-freemium:30-32`, `dashboard-tiers` |
| L2 | Card acquiring (Visa/Mastercard, Georgia) or hosted checkout | No Stripe SDK in `package.json`; marketplace enum allows `'stripe'` (`080_marketplace_entitlements.sql:70`, `lib/marketplace/orders.ts:84`) but nothing implements it; BlockBee is crypto-only and requires a logged-in account (`app/api/payments/blockbee/create/route.ts:77-124`) |
| L3 | A real credit meter for AEO work (audit run / prompt check / domain) | Nothing counts AEO units today; needs a table/columns + server-side spend + UI + refund rules; see §d |
| L4 | Entitlements/lifecycle for a *service* subscription (not widget): expiry, dunning, renewal reminders already exist for `accounts.plan` (`lib/accounts/lifecycle.ts`, `app/api/cron/payments-dunning`), but an AI-search retainer has no account, no plan, no invoice object except `payments` rows created manually by an admin (`app/api/admin/accounts/plan/route.ts`) | Product/ops design + data model |

**Minimum honest path if speed matters:** S1–S4 + keep the ladder explicitly *landing-local*
and *invoice-only*, and do not reuse the words `starter/pro/agency` in any URL/checkout
parameter until M4. Anything beyond that is M/L.

---

## (d) Credit-model options with honest definitions

What already exists (verified), and what it can honestly mean:

| Option | Existing mechanism | Honest unit definition | Enforced today? | Gap to use for /ai-search |
|---|---|---|---|---|
| A. **Dialog** (widget/concierge) | `countDialogs` counts unique `dialogId` sessions (`lib/accounts/types.ts:353-364`); free cap = `FREE_TRIAL_MESSAGES = 200` (`data/agent-packages.ts:103`); `usageOf` (`:366-384`); `limit_exhausted` in `GET /api/widget/config`, `POST /api/widget/chat` refuses to call the LLM when exhausted (`docs/01-product/PRICING.md:59-65`) | "1 dialog = one visitor session, however many messages" — already documented and true | **Yes for free tier**; paid plans are `Infinity` (`usageOf` line 374) | AEO has no chat; would need to re-purpose the name or run an AEO *concierge* as the metered surface |
| B. **Agent run** (marketplace) | Quota `runsPerMonth` enforced by `gateMarketplaceRun` (`lib/marketplace/run-gate.ts:65-114`, `quotaExhausted` in `lib/marketplace/capabilities.ts:150-155`), `maxPagesPerRun` guard (`run-gate.ts:87-94`), limits in `data/marketplace.ts:191-198` / migrations `079…086`; run attribution `081` | "1 credit = one completed agent run (one brief → one report)"; pages/artifacts are *cost guards*, not credits | Partially: runs are counted, but **failures are counted too**, `safetyRunsPerDay` is stored and shown but **not enforced anywhere** (`reports/PREFLIGHT_MARKETPLACE_2026-11-05.md:29-32`), and Mindful/Super have `runsPerMonth: null` at price 0 | This is the only credible base for an AEO credit: "1 audit of 1 domain = 1 run". Needs a refund-on-failure rule to be honest |
| C. **Site audit** (AEO-specific) | None. `aeo-fetcher` fetches a site and returns findings text (`lib/agents/tools/aeo-fetcher.ts:1-15,120-231`); the agent writes a report (`lib/agents/prompts/client-aeo-auditor.ts:15-22,41`) | "1 credit = 1 audited domain per month" — countable and inspectable | No counter on `/ai-search`; the closest is the marketplace AEO-auditor at 4 runs/mo for $49 (`data/marketplace.ts:191-198`) | Would need: a run log keyed by domain, a paid-run gate, and a "what one audit covers" definition in copy |
| D. **Outcome** (lead/booking) | `dialog_id` in the widget journal; `bookings` table exists (`data/bookings.json` is `{}`); lead rows carry `source` (`data/leads.json`) | "1 credit = 1 qualified lead/booking" | No attribution of lead → AI/search; `SITE_SOURCES` has no AI referrers (`lib/admin/metrics-types.ts:79-89`) | Highest-value but needs new attribution before any number can be shown |

**Recommendation.** If the ladder must ship with a defensible "what you get", the only
honest unit the codebase can meter *today* is **B/C: one audited domain per period**
(reusing the marketplace run gate), not "messages", not "visibility checks" and not
"leads". The preflight report already drafted weighted credits
(`1 + pages + artifacts`, `credits = max(3, round(price/20))`) — that is a **proposal, not
code** (`reports/PREFLIGHT_MARKETPLACE_2026-11-05.md:296-343`), and the cost of one run is
still an unmeasured hypothesis ($0.02–0.20, `:433-437`). Do not publish a credit number
that is not enforced server-side.

---

## (e) Checkout / fulfilment reality

**There is no self-serve checkout for `/ai-search` or any service offer.**

Path today:
1. Every `/ai-search` CTA points to `/contact` (RU) / `/en/contact` (EN) — `data/lead-gen.ts:127,204,217,256` and `:273,350,363,402`.
2. `/contact` renders `ContactForm` (`app/contact/page.tsx:6,88`), which POSTs to **`/api/design-lead`**, not `/api/lead` (`components/shop/contact-form.tsx:77`).
3. `/api/design-lead` (schema `name/contact/task/budget`, `source ∈ home|contact|design|solutions|en_*`, `app/api/design-lead/route.ts:28-45`) sends a Telegram message (`:55-71`) and inserts into `landing_leads` (`:73-90`), with a file fallback when both fail.
4. A human replies in Telegram (`https://t.me/mono_supporty`), agrees scope, and issues an invoice manually. `/pricing` states this explicitly (`app/pricing/page.tsx:24-26,36-37,139-158`); docs agree on the manual part (`docs/01-product/PRICING.md:66-69`).
5. Payments are recorded only when an admin activates a plan (`app/api/admin/accounts/plan/route.ts:39-60`, `payments` + `accounts.plan`), or via the BlockBee webhook for widget/add-on/agent SKUs.

What *is* self-serve (all require a logged-in account, all crypto via BlockBee):
* Widget subscription `$49/$99/$199/mo` — `components/dashboard/crypto-checkout.tsx:117-127` → `POST /api/payments/blockbee/create`; session first (`route.ts:77-94`), SKU from `WIDGET_PLANS` (`:111-124`), intent in `payment_intents` (`017`), activation via webhook.
* Intelligence add-on (Mindful / Super Smart) — priced **only** from env (`lib/payments/addons.ts:47-84`); if unset, the level is not purchasable and the API returns 503 (`route.ts:118-124`).
* Marketplace agents ($49–$199/mo) — `components/marketplace/checkout-modal.tsx`, login required (`:562-576`, link `/login?next=/marketplace/`), price read from DB (`lib/marketplace/checkout.ts:91-97`), provider `manual | blockbee` (`lib/marketplace/orders.ts:84`; `stripe` value exists in DB check `080:70` but is unimplemented).

Implication: a `$199` Starter that actually charges money requires either (i) pretending it
is a widget plan and reusing the crypto checkout (needs L1 + honest product naming), or
(ii) keeping the invoice flow and being explicit in copy that it is a quote, not a
purchase. Do not ship "buy for $199" buttons that lead to a Telegram chat without saying so.

---

## (f) Proof inventory

Sources checked: `data/agent-cases.ts`, `lib/pilot-clients.ts` (the brief's
`data/pilot-clients.ts` does not exist — the registry is in `lib/`), `app/cases/**`,
`content/*.json`, `reports/*`, `docs/ux-audit`, `public/`, `lib/analytics.ts`,
`lib/site-analytics.ts`, `lib/widget-metrics.ts`, `lib/agents/tools/aeo-fetcher.ts`.

| Claim candidate | Source | Actually measured / stored? | What would make it honest | Verdict |
|---|---|---|---|---|
| "50+ audited sites" | none. Would be `agent_runs` of `client-aeo-auditor` (DB only, attribution since migration `081`). Repo contains only `data/urls-to-check.json` (3 URLs), `data/found-chats.json` (2 parser findings), `data/outreach-prospects.json` (30 prospects, none audited) | **No.** No aggregate count anywhere; no AEO audit artefacts for prospects in repo | Query distinct domains in `agent_runs`, publish "N distinct domains audited between D1 and D2, method: our own checklist" with the run ids/screenshots behind it | **INVENTED today** |
| "average 34/100" | none | **No score exists.** `aeo-fetcher` returns structured findings (JSON-LD types, llms.txt presence, robots rules, sitemap count, FAQ count) and the agent writes prose (`lib/agents/prompts/client-aeo-auditor.ts:41`); nothing computes /100 | Add a deterministic rubric (weights per check), store per-run score + rubric version, then publish "our score (v1), N sites" | **INVENTED** |
| "X% visibility lift" | none | **Not measurable in code.** The AEO role explicitly does not call ChatGPT/Perplexity/Gemini (`lib/agents/tools/aeo-fetcher.ts:4-11`); no baseline table; `/ai-search` FAQ itself says nobody controls model answers (`data/lead-gen.ts:239-241`, `:385-387`) | Manual, dated prompt logs: 20–30 prompts × 4 engines × before/after, stored per client, published as screenshots + date + model version | **INVENTED** |
| "N leads from AI" | none | **No attribution.** `SITE_SOURCES` = direct/google/yandex/telegram/linkedin/facebook/instagram/email/other (`lib/admin/metrics-types.ts:79-89`); AI referrals would land in `other`; `landing_leads`/`leads.json` carry only `source` like `widget-pilot` | Map `chatgpt.com`, `perplexity.ai`, `gemini.google.com`, `copilot.microsoft.com` referrers + UTMs into `site_views` and lead payloads, then count over a stated window | **INVENTED now, fixable (S)** |
| "First audit in 5 business days" | `data/lead-gen.ts:130,276` | Promise, not measured (no SLA timer, no queue) | Keep as a process commitment; say "we deliver the audit in 5 business days", never "results in 5 days" | OK as process claim |
| "20–30 customer prompts" | `data/lead-gen.ts:161-165`, `:308-312` | Manual method; no prompt runner exists | Deliver the actual prompt list per client and keep it in the report | OK if actually delivered |
| "We apply AEO to our own site" | `public/llms.txt` (live), `app/ai-search/page.tsx:36` (`FaqJsonLd`), `app/sitemap.ts` (pair asserted by `tests/lead-gen.test.mts:320-324`), `components/seo/json-ld.tsx` | **Verifiable by fetching the site** | Say exactly that and link to `https://getmono.site/llms.txt`; show the audit report of our own domain | **VERIFIABLE** |
| "Sample audit report" | marketplace `AEO-аудитор` product (`data/marketplace.ts:139-181`) produces a real report from a real GET; its own description refuses to promise citations (`data/marketplace.ts:160,173`) | Stored per run in `agent_runs` (+ `agent_artifacts`) | Publish one real run with the domain's consent, run date, model/temperature, and the raw findings | **VERIFIABLE per run** |
| Demo scenario metrics ("−68% manual replies", "×3 demos") | `data/agent-cases.ts:207-215,301-309,415-423,504-512,641-649` | **Mock** — and already labelled as such | Keep the label: "Демо-сценарий, не результат клиента" (`components/agents/agent-case-card.tsx:15`, `agent-case-view.tsx:80`, `app/ai-agents/page.tsx:455,498-502`) | HONEST ONLY WITH LABEL |
| "10 concepts in portfolio" | `data/design-cases.ts` (10 slugs), `data/site.json:229-244` ("48 ч до первой концепции", "10 концептов", "1 специалист", "24/7 — цель") | Real count of demo concepts; the file's own `metrics.source` says "факты о студии, а не результаты клиентов: **платящих клиентов пока нет**" (`data/site.json:230`) | Say "10 demo concepts", never "10 clients"; keep the source line wherever the numbers appear | VERIFIABLE as studio facts |
| Client cases / logos / testimonials | `app/cases/**` renders 4 demo cards (`lib/cases.ts:20-97`) with copy "Без выдуманных клиентов" (`app/cases/page.tsx:10`); no testimonial data exists anywhere | **No client proof exists.** `lib/pilot-clients.ts:13-25,312-323` = 8 demo configs + the studio's own RU/EN widgets; `data/leads.json` rows are demo/test (`source: widget-pilot`, names like `P0 Lead Test`) | Don't imply clients. When the first retainer signs, publish the audit pair with permission | **WOULD BE FALSE** |
| "N messages / N leads served" | `lib/widget-metrics.ts` file counters; on this checkout `tmp-metrics/state.json` = own widget `{open:0, message:14, lead:12}`, demo `{open:0, message:16, lead:7}` | Counted, but **file-based, per-instance, no period, demo+own site only** (`:12-21`); Supabase `widget_events` path exists when configured (`lib/admin/metrics-types.ts:56-67`) | Use Supabase `widget_events` with a stated window and key; never aggregate across resets | FRAGILE / internal only |
| Site traffic | `lib/site-analytics.ts` (page views → `site_views`, bots filtered, 180-day retention `:38`, 50k row cap `:35`) | Stored when Supabase is configured, admin-only | Report "N visits, D1–D2, bots excluded" — still says nothing about AI visibility | INTERNAL ONLY |
| Before/after visuals | `docs/ux-audit/headers-before-after.png`, `tmp-shots/admin/before-*` vs `after2/final-*`, `tmp-shots/glass/compare-*` | **Internal UI redesign pairs only** — headers, admin, theme. No AI-answer/SERP before-after pair exists | Use only as "how we audit the first screen" with a caption "our own site, not a client result"; for client AEO, capture dated AI-answer screenshots per prompt | **MISLEADING IF REUSED** |
| Competitor "benchmark" / first place | `reports/PREFLIGHT_MARKETPLACE_2026-11-05.md:255-261` explicitly lists self-scored benchmarks and invented social proof as anti-patterns | — | Don't | **WOULD BE FALSE** |

**What can honestly go on the page today (without new measurement):**
1. The method (audit → schema/llms.txt → publish → monthly re-audit), phrased as work, not outcome.
2. "We run this on our own site" + links to `llms.txt`, the AEO landing, and its JSON-LD.
3. One real, consented sample audit with a date and the raw findings.
4. The 5-business-day delivery promise.
Nothing numeric about clients, visibility, or AI-sourced leads until §(d) instrumentation exists.

---

## (g) Five open questions for the Lead

1. **Replace or add?** Does the 4-tier ladder replace the SMB "Client Flow" `$1,000 + $300/mo`
   (and therefore `data/offers.ts`, `data/site.json`, `/pricing`, partner payouts, DB
   promptbook canon), or is it a second AEO product next to it? The answer decides whether
   the work is S or M, and whether a buyer will see `$199` and `$1,000 + $300` on the same
   site as the same thing.
2. **What is "Free"?** Today "Free" only exists as (a) 200 widget dialogs, (b) the free
   15-minute UX audit at `/audit` (`app/audit/page.tsx:11,23-25`). Is /ai-search Free a
   real one-domain audit (deliverable, gated, fulfilled by a form) or a marketing label?
3. **What is one credit?** Unless we define it as "one audited domain per period" and
   enforce it server-side (run gate), the tiers are labels with no delivery boundary.
   Do we accept that, or fund the meter (L3)?
4. **Can we charge at $199 without self-serve?** With no Stripe and crypto requiring a
   logged-in account, "Starter $199" is a Telegram quote. Is "buy" language allowed, or do
   we write "request a quote" until a payment path exists (L2)?
5. **What proof will we actually ship?** The only defensible assets are own-site artefacts
   + a consented sample audit. Who owns producing/refreshing them per month, where are they
   stored (repo vs DB), and do we accept "no numeric social proof" at launch?

---

### Appendix — price surfaces with **no test** (drift risk, worth a guard later)

`data/site.json:198-202` (SMB numbers), `components/seo/json-ld.tsx:72` (`priceRange`),
`lib/admin/types.ts:158-162` (admin amounts), `public/llms.txt:9,27`,
`docs/01-product/PRICING.md:8-13`, `content/education/product-pricing.mdx:136,139`,
`content/education/product-overview.mdx:35,69`, `app/page.tsx:167` / `data/site-en.json:116`,
`components/concierge/high-ticket-copy.ts:100,110,190,203` (`$800` + `$49/mo` hardcoded copy),
`components/voice/voice-form.tsx:60-62,92-94`, `components/agents/*-sections.tsx` price tables,
`supabase/migrations/073_update_pricing_canon.sql:30` (the replacement pair list — the only
supported way to move DB canon).
