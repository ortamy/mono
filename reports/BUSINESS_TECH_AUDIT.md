# Business & Technical Audit — mono. platform

**Perspective:** B2B CRO + Product Manager
**Question this report answers:** *What stops a qualified buyer from saying "yes", and what did we build that does not help them say it?*
**Date:** 2026-11-04
**Mode:** read-only audit of the working tree (`main` @ `bc7591f`). No application code was changed.
**Companion document:** [`reports/SYSTEM_READINESS.md`](./SYSTEM_READINESS.md) — that report asks *"does the machinery run?"*; this one asks *"would a client pay for it, and would they stay?"* §6 cross-references the contradictions.

---

## 0. Executive summary

The platform is technically far more complete than its commercial surface admits, and commercially far more fragile than its pages claim. Three sentences capture the whole audit:

1. **We cannot honestly sell what the pages promise.** The production Supabase `service_role` key is committed in CI; the enterprise dashboard presents invented numbers badged "live"; the "Trusted by" bar lists clients that do not exist; a 99.99% SLA is published on a single Render Starter instance with ephemeral disk.
2. **A paying client would churn inside the first month, on delivery.** A self-serve client's leads are delivered to *our* Telegram, not theirs; there is no recurring billing, so a missed manual renewal silently throttles them to the free tier; human handoff (HITL) dies on the next redeploy because its only state is a local JSON file.
3. **The site cannot say what we sell, at what price.** There are 19 published price points across 8 overlapping catalogs. The same "$1,000 setup" buys two different products, at two different monthly prices. A buyer comparing `/pricing`, `/agent-os`, `/lead-gen` and `/ai-audience` sees four different companies.

None of this is a marketing-copy problem. All of it is fixable in days, not months, and none of it requires new product work — it requires **subtraction and truth**.

**The good news:** `/mid-market/growth-ai-team` and `/mid-market/customer-ai-team` are already the template. They are the only pages that read like a CRO wrote them: pain in money, a labelled illustration, a $5,000 fixed-scope pilot, a next step. If the rest of the site were rewritten to that standard, the offer would be credible.

**Severity legend:** 🔴 blocks a deal or creates legal/security exposure · 🟠 loses deals at the comparison stage · 🟡 wastes engineering time or creates churn risk.

**Scope measured:** 809 TS/TSX files · 155,209 lines · 107 pages · 96 API routes · 31 registered agents · 96 test files (87 steps in the `npm test` chain) · 77 SQL migrations/scripts · 9 GitHub Actions workflows.

---

## 1. 🚨 Critical Business Blockers

Why a qualified buyer says "no" — ranked by how fast the deal dies.

### 1.1 🔴 The production Supabase `service_role` key is committed to the repository

**Evidence:** [`ci.yml:23`](../../.github/workflows/ci.yml#L23) embeds a `service_role` JWT whose `ref` claim is `dqdzvuirdujbquhhrgys`. That ref is byte-identical to the project in the production `SUPABASE_URL` in `.env.local`. The same job prints the whole local secret file to the CI log at [`ci.yml:52`](../../.github/workflows/ci.yml#L52) (`cat .env.local`).

**Why it blocks revenue:** this key bypasses every RLS policy — it reads and writes all leads (names, phones, Telegram handles), all accounts, all payments, for every client, with no tenant scoping. In a B2B sale this surfaces in the first security questionnaire, and it terminates the deal instantly. It is also a GDPR notification event waiting to happen: §33 requires 72 hours, and the breached data is exactly the personal data of *our clients'* customers.

**Client words:** *"You're asking us to put our patient/guest data into a system where the master key is in a public Git repo?"*

**Also note:** `ADMIN_PASSWORD: changeme` and mock LLM keys sit in the same block ([`ci.yml:35`](../../.github/workflows/ci.yml#L35)) — harmless as mocks, corrosive as a first impression in a repo a CTO may be shown during diligence.

**Fix:** rotate the key **today** (before any commit), purge history, delete both CI lines, add a secret scanner to CI. Half a day. Requires no product decision.

---

### 1.2 🔴 A paying client's leads are delivered to mono., not to the client

**Evidence:** `Account` has no per-account Telegram destination ([`types.ts:84`](../../lib/accounts/types.ts#L84-L150)), so the self-serve branch calls `sendTelegram(...)` with no override ([`route.ts:289`](../../app/api/widget/lead/route.ts#L289)) — every self-serve lead lands in mono's own `TELEGRAM_CHAT_ID`. Only code-defined pilots get their own chat ([`pilot-clients.ts:40`](../../lib/pilot-clients.ts#L40)). Delivery failure produces a single `console.warn` ([`chat/route.ts:598`](../../app/api/widget/chat/route.ts#L598)) and a JSONL append; there is no retry, no queue, no dead-letter.

**Second failure:** the generic outbound webhook is real but is **not fired** on the path a client actually uses. `deliverLeadWebhook` is called only for bookings confirmed inside the chat ([`chat/route.ts:588`](../../app/api/widget/chat/route.ts#L588)) and from the cabinet's test button — never from `/api/widget/lead` or `/api/lead`.

**Why it blocks revenue:** the paid promise on `/concierge` and every SMB tier is "заявки в Telegram" / *"leads to Telegram"*. The delivery target is us, manually forwarded. A client who discovers this in week one does not renew, and rightly tells others. This is the single highest-churn fact in the codebase.

**Fix:** add `telegramChatId` to the account, wire it into both lead routes, add a retry queue, and fire the webhook on the form path. One to two days.

---

### 1.3 🔴 There is no recurring revenue mechanism, and payment is crypto-only

**Evidence:** BlockBee TRC20 USDT/USDC one-time invoices only ([`blockbee.ts:255`](../../lib/payments/blockbee.ts#L255)); no subscription object, no stored payment method, no auto-charge job anywhere. Each payment extends `plan_expires_at` by 30 days ([`lifecycle.ts:116`](../../lib/accounts/lifecycle.ts#L116-L131)). Renewal is a manual admin POST ([`plan/route.ts:9`](../../app/api/admin/accounts/plan/route.ts#L9-L21)). Dunning only *messages the admin* ([`payments-dunning/route.ts:9`](../../app/api/cron/payments-dunning/route.ts#L9-L28)). On expiry the account silently drops to `free` ([`lifecycle.ts:97`](../../lib/accounts/lifecycle.ts#L97-L104)).

**Why it blocks revenue:**
- **A clinic or hotel in Tbilisi cannot pay by USDT.** Their accountant books invoices, not TRC20 transfers. This is not friction; it is a closed door for the entire named ICP on `/lead-gen` ("клиники, отели, B2B").
- Even the clients who *can* pay have no self-serve path: every paid CTA leads to `/register` or `/contact`, never to a checkout.
- The business model silently depends on the founder remembering to invoice. Miss once → the client is downgraded to 200 dialogs and experiences a broken product.

**Fix:** card/bank invoice via a PSP that settles in GEL/EUR, plus real invoice generation; add a `subscription` record and an auto-charge/reminder path. Three to five days. Until then, crypto can stay as an *option*, never as the only door.

---

### 1.4 🔴 We publish a 99.99% SLA on infrastructure that cannot honour it

**Evidence:** the enterprise landing states "SLA 99,99%", "окно реакции 15 мин" ([`copy.ts:189`](../../components/enterprise-os/copy.ts#L189), [:290](../../components/enterprise-os/copy.ts#L290), [:346](../../components/enterprise-os/copy.ts#L346)). The runtime is one Render **Starter** web service ([`render.yaml:14`](../../render.yaml#L14)) with no redundancy. The keep-alive workflow is written for Render **Free** — *"Render Free засыпает после ~15 минут без запросов… клиент ждёт ~30 секунд"* ([`keep-alive.yml:5`](../../.github/workflows/keep-alive.yml#L5)) — and pings a hardcoded legacy host, not the canonical domain ([`keep-alive.yml:36`](../../.github/workflows/keep-alive.yml#L36)). `/api/health` returns `ok: true` without touching the database or the network, so a dead Supabase still reports healthy ([`health/route.ts:15`](../../app/api/health/route.ts#L15-L33)).

**Why it blocks revenue:** 99.99% is 4m19s of downtime per month. A single restart, redeploy or cold start exceeds it. Publishing it converts a marketing sentence into a contractual liability, and it is the first thing a procurement team converts into an SLA credit schedule. It also contradicts the cold-start warning the team already wrote for itself.

**Fix:** either stop publishing a number and sell "business-hours support, best-effort availability" — or move to a redundant setup and measure it. Do not publish an SLA before there is uptime data. Hours.

---

### 1.5 🔴 Fabricated trust signals on the enterprise page

**Evidence:**
- The hero dashboard is badged **"live"** and shows `142 активных` agents, `$124 500 / мес` savings, `100% комплаенс`, `0 блокеров`, `312 подтверждения` ([`copy.ts:194-231`](../../components/enterprise-os/copy.ts#L194-L231)). None of it is telemetry; it is a hand-written dictionary.
- The "Нам доверяют" bar lists five anonymous 1,200–4,000-employee organisations ([`copy.ts:236-245`](../../components/enterprise-os/copy.ts#L236-L245)). The code comment admits it: *"Плейсхолдер до первого согласованного кейса"* ([`copy.ts:235`](../../components/enterprise-os/copy.ts#L235)).
- There are **zero** testimonials in the repo, and the case library is generic illustration: "Агент поддержки для интернет-магазина мебели", "Sales-агент для B2B SaaS" ([`agent-cases.ts:187`](../../data/agent-cases.ts#L187)) — no client, no named outcome, no date.

**Why it blocks revenue:** enterprise buyers do not read a trust bar; they check it. Five unnameable logos read as invented, and once the buyer catches one invented number, every other number on the page — including the honest, footnoted `$100k` model — becomes suspect. This is worse than having no proof at all.

**Fix:** delete the fake live numbers and the placeholder bar. Two real, named pilots with permission beat five anonymous parades. In the meantime, show the honest thing: *"pilot clients in progress, first case study Q1"* — which is credible, and which also creates urgency.

---

### 1.6 🔴 CRM integration is sold but does not exist

**Evidence:** Bitrix24 / Altegio / amoCRM appear only in marketing copy, data files, dashboard stub tiles and prompt guardrails. There is **no** outbound CRM client, **no** webhook receiver, **no** field mapping anywhere in `lib/` or `app/api/`. The repo states it: *"Интеграции-заглушки («по запросу»): Bitrix24, amoCRM, WhatsApp, 1С"* ([`ARCHITECTURE.md:363`](../../ARCHITECTURE.md#L363)); the cabinet labels the same four as stubs ([`integrations-panel.tsx:40-45`](../../components/dashboard/integrations-panel.tsx#L40-L45)). Meanwhile the $5,000 Mid-Market card sells "Интеграция с CRM (Bitrix, Altegio)" as a headline feature ([`offers.ts:97`](../../data/offers.ts#L97), [:139](../../data/offers.ts#L139)).

**Why it blocks revenue:** the $5,000 pilot is bought *for* the CRM integration in most mid-market deals. Altegio is the booking system for clinics in this region; Bitrix/Altegio is where the client's pipeline lives. A pilot that ends with "we can push a JSON to a URL you host" is a refund conversation. Note the codebase's own honesty elsewhere — [`app/agents/page.tsx:256`](../../app/agents/page.tsx#L256) answers the FAQ correctly: *"В самом виджете консьержа сейчас работают сайт и Telegram, WhatsApp — в разработке."* The landing pages should say that too.

**Fix:** pick **one** CRM (Altegio — it is the wedge for the named clinic/hotel ICP), ship a real connector with field mapping and retry, and remove Bitrix/amoCRM from copy until they exist. Or scope the pilot without CRM and remove the claim. Days to two weeks, and it is the highest-leverage engineering work on the list.

---

### 1.7 🔴 Two "products" with no implementation are published and indexable

**AI Audience.** `/ai-audience` sells Free / $500 one-time / on-request segmentation with quotas — "1 проект, 3 сегмента, 500 профилей в месяц" ([`ai-audience.ts:198-248`](../../data/ai-audience.ts#L198-L248)). There is no segment engine, no persona model, no project record, no quota enforcement anywhere in `lib/` or `app/api/`. "Начать бесплатно" routes to `/register`, which creates a **concierge widget account** — a different product entirely. The page is indexed and carries FAQ schema, so the mismatch is public.

**WhatsApp.** Sold inside the Omnichannel implementation scope at "от $15,000" ([`omnichannel-copy.ts:310-317`](../../components/mid-market/omnichannel-copy.ts#L310-L317)) while the code marks it in development ([`omnichannel-copy.ts:27-30`](../../components/mid-market/omnichannel-copy.ts#L27-L30)).

**Why it blocks revenue:** a $500 Pro buyer discovers in ten minutes that the product does not exist. The refund is cheap; the review and the reputation are not. Indexed false product claims also create consumer-protection exposure in the EU/GE markets we target.

**Fix:** `noindex` + "waitlist" both pages until there is a backend, or delete the paid tiers and keep what is real. One hour of edits, zero engineering.

---

### 1.8 🟠 There is no legal entity, no booking link, and no cookie consent

**Evidence:** no `ИП`/`LLC`/`ООО`, no registration number, no address, no imprint anywhere in the repo. The only conversion endpoints are a Telegram DM to `t.me/mono_supporty` ([`header-nav.ts:77`](../../lib/header-nav.ts#L77)) and `monoai_support@proton.me` ([`header-nav.ts:78`](../../lib/header-nav.ts#L78)). No Calendly/Cal.com/booking link exists; the enterprise CTA "Book an Enterprise Demo →" goes to Telegram. There is no cookie-consent banner, and Yandex.Metrika is loaded on every page.

**Why it blocks revenue:** a €30k–€100k purchase requires someone to sign a contract; there is no counterparty, no address, no VAT number, and no professional email domain. A Western procurement team stops at the first of these. Anthropic-grade trust signals (entity, DPA, subprocessors, security page) are missing entirely, while we *claim* SOC 2 progress.

**Fix:** publish the entity, address and registration number; buy the domain email; add a booking link; add a consent gate before Metrika. One afternoon, and it materially raises reply rates on everything else.

---

## 2. 💸 Value Translation Failures

Where the copy explains a feature instead of a business outcome. Ranked by traffic and deal value.

### 2.1 The jargon inventory

These are strings a buyer would never use, counted across the landing components:

| Term | Where | Count | What the buyer hears |
|---|---|---|---|
| Meta-Orchestrator | [`agent-os/copy.ts`](../../components/agent-os/copy.ts#L219) | 6 | "I need to hire an engineer to understand this" |
| HITL | [`agent-os/copy.ts:235`](../../components/agent-os/copy.ts#L235), enterprise | 11 | "Internal acronym — they're showing me their architecture, not my P&L" |
| Control Plane | [`agent-os/copy.ts:211`](../../components/agent-os/copy.ts#L211) | 7 | "A dashboard? Why not say dashboard?" |
| kernel.plan() / audit.append() | [`agent-os/copy.ts:242-250`](../../components/agent-os/copy.ts#L242-L250) | 6 lines | "This is a developer demo, not a vendor" |
| Deterministic / typed tool call | [`agent-os/copy.ts:322-332`](../../components/agent-os/copy.ts#L322-L332) | 8 | Nothing. It is unverifiable to a non-engineer |
| RLS / SOC 2 / zero-retention | [`offers.ts:109`](../../data/offers.ts#L109), enterprise | 5 | "Compliance theatre" — until it is a document they can read |
| RAG, agent mesh, LLM routing | [`architecture.tsx`](../../components/agent-os/architecture.tsx) | 5 | "They're proud of the stack, not of my outcome" |

The repository already knows this. [`executive.ts:372`](../../lib/agents/executive.ts#L372) instructs the model to *"Ban technical jargon (API, LLM, HITL, deterministic, RAG)"* — and then the landing pages ship exactly those words to buyers. The internal guideline and the public page disagree; the page wins.

### 2.2 `/agent-os` — the flagship page sells an architecture, not an outcome

The hero promises *"Replace 10 SaaS tools with one AI system"* — a strong, quantified claim. Everything that follows fails to prove it:

- The visual's own metrics are vanity: `Agents 15+`, `Approvals 1-click`, `Audit full` ([`copy.ts:251-255`](../../components/agent-os/copy.ts#L251-L255)).
- The single money number on the page, `Savings: $1,500/mo` ([`copy.ts:215`](../../components/agent-os/copy.ts#L215)), has no source, no model and no footnote — while `/enterprise-os` does model its number honestly.
- "Before/after" is four rows all labelled `deterministic` ([`copy.ts:358-363`](../../components/agent-os/copy.ts#L358-L363)) — the same word four times where a business delta belongs.
- The founder quote is the only human voice, and it is about the founder's headcount, not the client's risk ([`copy.ts:402-404`](../../components/agent-os/copy.ts#L402-L404)).

**Rewrite rule:** every section must answer one of — *what does it cost me now / what changes in 30 days / what happens if it goes wrong / who else did this.* If a line cannot answer one, it is decoration.

### 2.3 `/enterprise-os` — one honest ROI table, drowned in absolutes

The economics section is the best-argued block on the site: a modelled `$100k` with an explicit footnote ("Иллюстративная модель… а не гарантия результата", [`copy.ts:264-265`](../../components/enterprise-os/copy.ts#L264-L265)). It is immediately undermined by unprovable absolutes elsewhere: "нулевой риск" ([`copy.ts:189`](../../components/enterprise-os/copy.ts#L189)), "0 найма", "100% комплаенс", "Никаких неожиданных сбоев" ([`copy.ts:288-290`](../../components/enterprise-os/copy.ts#L288-L290)).

A CRO reads "zero risk" as *"this vendor has not sold to procurement yet."* The honest register — *modelled, footnoted, scoped after discovery* — is already written in this file; it just needs to be applied to every claim.

### 2.4 The SMB tier promises one product and delivers another

`/pricing` and `/solutions` render `OFFER_LADDER` ([`app/pricing/page.tsx:8`](../../app/pricing/page.tsx#L8)). The SMB card is titled **"Клиентский поток"** and lists "Сайт под ключ / AI-консьерж 24/7 / Заявки в Telegram" ([`offers.ts:84-88`](../../data/offers.ts#L84-L88)) at **$1,000 + $300/mo** — but its link target, `/lead-gen`, sells **AEO ("AI-поиск")** at **$1,000 + $500/mo** ([`lead-gen.ts:16-19`](../../data/lead-gen.ts#L16-L19)).

The divergence is documented as intentional. Commercially it is a contradiction: the buyer clicks a $300/mo card and lands on a $500/mo page for a different service, with no explanation of the difference. Both prices are defensible; showing both without a bridge is not.

### 2.5 Missing outcome assets — the pattern behind every page

Across all landing routes, these are absent:

- **Cost of inaction in currency.** Only `/lead-gen` approximates it ("вы теряете выручку каждый месяц", [`lead-gen.ts:150`](../../data/lead-gen.ts#L150)) — still unquantified.
- **Time-to-first-value.** Revenue Engine states "1 месяц, 1 воронка" — good. Agent OS states "1 month, 1 process" — good. The rest do not.
- **Risk reversal.** No pilot-to-refund, no performance floor, no "pay after the audit". The one place a buyer could de-risk — the $5,000 pilot — is framed as a price, not as a guarantee.
- **Proof.** Zero named clients, zero testimonials, zero dated outcomes (see §1.5).
- **Comparison.** No "vs hiring", "vs agency", "vs building in-house" — the three alternatives every buyer is actually weighing.

### 2.6 The AEO page sells a discipline the site itself fails

`/lead-gen` sells `llms.txt`, Schema.org and citable pages as the core of AEO ([`lead-gen.ts:173-175`](../../data/lead-gen.ts#L173-L175)). `public/llms.txt` **does not exist** in this repository. A prospective client who audits us with the very method we sell finds the gap immediately — and this audience is, by definition, the one that checks.

The page's other claims are strong and honest: it refuses to guarantee ranking ([`lead-gen.ts:239-241`](../../data/lead-gen.ts#L239-L241)), gives a 5-day first-audit commitment, and explains why the $500/mo is a subscription. That FAQ is the best-written objection handling in the product. It belongs on every page, not one.

### 2.7 The prompt layer is aligned with internal operations, not with sales objections

The agents are the "product" on `/agent-os`, so their prompts *are* the sales asset. They are not built for objection handling:

- Exactly **one** "one objection and its answer" slot exists in the entire system ([`executive.ts:558`](../../lib/agents/executive.ts#L558)) — and the objection is invented by the model, not supplied from a real sales call.
- **Zero** occurrences of "CRM" anywhere in `lib/agents` — the #1 mid-market objection is not represented in the system that is supposed to answer it.
- No scripted answers for: price pushback, "who checks the AI's work", GDPR/DPA/subprocessors, "our staff will resist", "does it actually work".
- All nine client-facing role prompts force Russian output ([`prompts/types.ts:89`](../../lib/agents/prompts/types.ts#L89)) — including the HR hunter aimed at Georgian businesses, where outbound in Georgian is the whole point. Client messages say only "write in the client's language" ([`executive.ts:896`](../../lib/agents/executive.ts#L896)), with no native-speaker QA gate.
- The model ladder is OpenRouter → DeepSeek → Vibecode, one attempt each, no retry ([`llm.ts:329-350`](../../lib/agents/llm.ts#L329-L350)), no truncation detection ([`llm.ts:157`](../../lib/agents/llm.ts#L157)), and the fallback returns a provider but not a model id ([`llm.ts:344`](../../lib/agents/llm.ts#L344)) — so a report delivered to a client cannot be attributed to a model after the fact.

### 2.8 What good looks like — already in the repo

`/mid-market/growth-ai-team` and `/mid-market/customer-ai-team` do it right, and they are the standard the rest of the site should be rewritten to:

1. Pain stated in money: *"Холодные звонки съедают маржу"*, *"Клиент уходит туда, где ответили первым"*.
2. A visual labelled as an illustration — *"Не телеметрия клиента"* ([`revenue-copy.ts:183-184`](../../components/mid-market/revenue-copy.ts#L183-L184)) — instead of a fake "live" badge.
3. One fixed-scope pilot at $5,000, then implementation from $15,000 — a purchase a buyer can approve without a board meeting.
4. A next step that is a purchase, not a conversation.

---

## 3. 🛠️ Over-engineered Tech

What we built that does not help sell or deliver right now. This is not a code-quality complaint — the code reviewed is careful and well-commented. It is an allocation complaint.

### 3.1 Pricing: 19 published numbers, 8 catalogs, no canon

| Price | Source | What it buys |
|---|---|---|
| $49 / $99 / $199 | [`agent-packages.ts`](../../data/agent-packages.ts) `WIDGET_PLANS` | Concierge widget, monthly |
| $500 | [`ai-audience.ts:222`](../../data/ai-audience.ts#L222) | "AI Audience Pro" (no backend) |
| $600 / $1,800 / $4,000 | [`agent-packages.ts`](../../data/agent-packages.ts) `AGENT_PRICE_RANGE` | Agent build packages |
| $1,000 + $300/mo | [`offers.ts:85`](../../data/offers.ts#L85) | "Клиентский поток" (SMB) |
| $1,000 + $500/mo | [`lead-gen.ts:196-209`](../../data/lead-gen.ts#L196-L209) | AEO / AI Search |
| $5,000 | [`offers.ts:94`](../../data/offers.ts#L94), agent-os, both mid-market pages | Pilot |
| $5,000 → $15,000 → $3,000/mo | [`agent-os/copy.ts:376-395`](../../components/agent-os/copy.ts#L376-L395) | Agent OS engagement ladder |
| $100,000 | [`offers.ts:108`](../../data/offers.ts#L108) | "Enterprise AI" |
| $100k / $312k / $212k | enterprise OS | modelled ROI (honest, footnoted) |

**The commercial problem is not the count — it is the collisions.** `$1,000` buys two different products. `$5,000` is a pilot for three different products. `Enterprise` is both "from $100,000" (ladder) and "from $15,000" (Agent OS page) and "on request" (AI Audience) — three answers to the same question.

**Why this costs deals:** a buyer who cannot tell what $5,000 buys does not ask — they leave. And when a sales call does happen, the first fifteen minutes are spent reconciling our own pages.

**Fix:** one canonical price document (`data/offers.ts`), one pilot definition, and every page renders from it. Delete the rest. The engineering is already structured for this — the files even document *where* each price must live; they simply disagree with each other.

### 3.2 Route and product sprawl: 7 products, 5 betas, 1 waitlist, one founder

107 pages, and the navigation alone lists 14 product entries — Agent OS, Omnichannel AI, Revenue Engine, Enterprise OS, Custom Architecture, A.R.G.U.S., AI Audience, AI Concierge, AI Search, Voice AI, Agent Development, Marketplace, plus 3 duplicates. **"ИИ-аудит" appears three times in the same menu.** Five entries carry a `Бета` badge; Marketplace says `Waitlist` ([`header-nav.ts`](../../lib/header-nav.ts)).

That is not a product portfolio; it is a backlog rendered as navigation. A first-time buyer cannot answer "what does mono. do?" in one sentence, which means they cannot repeat it to a colleague — the single most common reason B2B deals stall.

**Fix:** ship one storefront — *"We deploy AI agents that answer customers, qualify leads and book meetings. Three products: SMB site + concierge ($1,000 + $300/mo), Mid-Market AI sales engine (pilot $5,000), Enterprise OS (from $100,000)."* Everything else moves to `/labs` behind `noindex` until it can be sold.

### 3.3 Internal operations machinery that generates no invoice

31 registered agents, 75 migrations, a CS officer, a CRO agent, a night-shift cron, a watchdog, promptbooks, a marketplace waitlist, a partner commission system, an education LMS, `wbgen`, an outreach crawler with Playwright, and 96 test files — for a company with no signed recurring clients (there is no recurring billing at all, §1.3).

Concretely, these consume attention without touching the sale:

- **`lib/cs/*` (customer-success officer)** — optimises retention for a client base that does not yet exist.
- **`lib/agents/revenue-scout.ts`, `marketing-strategist.ts`, `promptbooks/*`** — internal content generation for channels that are not yet the constraint. The constraint is a signed pilot.
- **`app/api/admin/*` (13 admin pages)** — a back office for a back office.
- **`wbgen/`, `scripts/crawler.ts`, `lib/outreach/*`** — a whole prospecting pipeline whose output is not connected to any booked call.
- **An 87-step `&&` chain** as the only test entry point ([`package.json`](../../package.json)) — one failure hides the remaining steps, and nobody can run "the test for what I touched".

**The honest test:** would a client pay more, or churn less, if any of these existed in a more polished form? If the answer is no, they are not product.

### 3.4 Complexity that actively hurts

- **Playwright/Chromium is installed into the production image** ([`render.yaml:buildCommand`](../../render.yaml)) for a visual-audit feature that is **disabled by default** because it does not fit the container (`OUTREACH_VISUAL: '0'`, [`render.yaml:98-103`](../../render.yaml#L98-L103)). We pay build time and image size for a capability we cannot turn on.
- **State on ephemeral disk.** Accounts/sessions ([`accounts/server.ts:57`](../../lib/accounts/server.ts#L57)), leads ([`leads/server.ts:20`](../../lib/leads/server.ts#L20)), HITL sessions ([`widget-sessions.ts:13-19`](../../lib/widget-sessions.ts#L13-L19)), widget metrics ([`widget-metrics.ts:31`](../../lib/widget-metrics.ts#L31)), undelivered leads (`tmp-lead-fallback/`, `tmp-demo-leads/`) — all lost on redeploy or on a second instance. The HITL module says it out loud: *"одна инстанция, запись не атомарна между процессами… на реальной нагрузке сессии переезжают в БД/Redis."*
- **HITL has no deployed worker.** Replies are consumed by `scripts/telegram-manager.mjs` polling `getUpdates`, but `render.yaml` starts only `npm start` — no process, cron or worker runs that script in production. The "human-in-the-loop" promise therefore depends on a local dev process.
- **RLS is enabled with zero policies**, deliberately, because the server uses `service_role` and bypasses it ([`004_security_rls.sql:15-19`](../../supabase/migrations/004_security_rls.sql#L15-L19)). So "HITL & Безопасность (RLS)" in the Enterprise tier ([`offers.ts:109`](../../data/offers.ts#L109)) describes a control that does not constrain anything at the database level; isolation is application-only, and the tenant resolver silently falls back to the studio site when `account_id` is missing ([`tenant.ts:88-93`](../../lib/agents/tenant.ts#L88-L93)).
- **No usage metering.** Paid plans have `effectiveLimit = Infinity`, free is 200 dialogs ([`types.ts:359-376`](../../lib/accounts/types.ts#L359-L376)). A client cannot see what they consume, and we cannot price on usage — the most natural expansion lever in this business is unavailable.
- **No queue anywhere.** Webhooks, leads, LLM calls and outreach all run inline with timeouts and `console.warn` on failure. On a 512MB single instance this is also the mechanism by which one slow client degrades all others.

### 3.5 What to cut, in order

1. `/ai-audience` paid tiers (no product) — `noindex` + waitlist.
2. WhatsApp from the Omnichannel implementation scope.
3. Bitrix24 / amoCRM from all copy until a connector exists.
4. The "live" enterprise dashboard numbers and the anonymous trust bar.
5. `AGENT_PRICE_RANGE` ($600/$1,800/$4,000) as a public price — it competes with the $5,000 pilot.
6. Public `/stack`, `/developer`, `/marketplace`, `/voice`, `/education`, `/design` → move behind `/labs` + `noindex`.
7. Playwright from the production build until `OUTREACH_VISUAL=1` is actually viable.

---

## 4. 🎯 Top 5 Actionable Fixes

Ordered by *deals unlocked per day of work*. Every item is small enough to finish this week.

### Fix 1 — Tell the truth, and stop the bleeding (½ day) 🔴

1. **Rotate** the Supabase `service_role` key; purge it from history; delete [`ci.yml:23`](../../.github/workflows/ci.yml#L23) and the `cat .env.local` step at [`ci.yml:52`](../../.github/workflows/ci.yml#L52); add `gitleaks`/`trufflehog` to CI.
2. Remove the fake "live" telemetry and the placeholder trust bar from `/enterprise-os`; replace with *"pilot clients in progress — first case study Q1 2027"*. Delete the `99.99%` SLA claim until there is measured uptime.
3. `noindex` `/ai-audience`, `/marketplace`, `/voice` and mark the paid tiers "waitlist".

**Why it closes clients:** every one of these is a *deal-killer discovered in diligence*. Removing them costs nothing and unblocks the enterprise conversation. **Acceptance:** `grep` for the key returns nothing; no page claims an unmeasured SLA or an unnameable client.

### Fix 2 — One price canon, one pilot, three products (2 days) 🟠

1. Make [`data/offers.ts`](../../data/offers.ts) the only price source. Every page reads from it; delete local price literals in `lead-gen.ts`, `agent-os/copy.ts`, `omnichannel-copy.ts`, `revenue-copy.ts`.
2. Publish a single **"What you get in 30 days for $5,000"** block: named deliverables, the metric that will be measured, who does the work, and what happens if the metric is not hit.
3. Collapse the menu to three products; move the rest to `/labs`.
4. Delete `AGENT_PRICE_RANGE` as public pricing.

**Why it closes clients:** price confusion is the number-one silent killer in this funnel. **Acceptance:** one command (`grep -rn '\$[0-9]' components app | grep -v offers`) finds no price literal outside the canon; the three tiers are consistent on `/`, `/pricing`, `/solutions`, `/agent-os`, `/lead-gen`.

### Fix 3 — Make the money collectable and the leads land (3–5 days) 🔴

1. Add per-account `telegramChatId`; deliver leads to the **client's** chat in both lead routes; add a retry queue and a visible failure state in the dashboard.
2. Fire `deliverLeadWebhook` from `/api/widget/lead` and `/api/lead`, with idempotency and retry.
3. Add card/bank-invoice payment (GEL/EUR) behind the existing plan activation; keep crypto as an option.
4. Add a real subscription record + renewal reminder; stop silently downgrading on expiry — notify, grace period, then downgrade.
5. Replace the false-green `/api/health` with a check that verifies Supabase and returns 503 when it is down.

**Why it closes clients:** this is the difference between a demo and a business. **Acceptance:** a test account receives its own lead in its own chat; a failed delivery appears as a red row in the dashboard and is retried; an expired subscription shows a banner instead of silently hitting a cap.

### Fix 4 — Buy trust with artefacts, not adjectives (3 days, mostly founder time) 🟠

1. Two real, named (or contractually anonymised-with-permission) case studies with before/after numbers and dates. Replace the generic case library's marketing role with these.
2. Publish the legal entity, address and registration number; a security/compliance page stating *what exists* (app-level isolation, service-role architecture, subprocessors, where data is processed); a DPA template.
3. Domain email, a booking link (Cal.com/Calendly), and a founder page with a face and a track record.
4. Cookie consent before Yandex.Metrika; move analytics to a processor a Western buyer will accept.
5. Add a `public/llms.txt` and the Schema.org the AEO page sells — practice what `/lead-gen` preaches.

**Why it closes clients:** B2B buyers do not buy claims; they buy artefacts they can check. **Acceptance:** a buyer can find who they are contracting with, read one outcome, book a call, and audit our own AEO posture in under five minutes.

### Fix 5 — Ship one CRM connector, or stop selling it (1–2 weeks) 🔴

Pick **Altegio** (the wedge for clinics/hotels — the ICP `/lead-gen` names). Build a real connector: auth, field mapping, create-deal + note, retry, and a "connected" state in the dashboard. Remove Bitrix24/amoCRM from all copy until they exist.

If it cannot ship in two weeks: change the $5,000 pilot to *"webhook + Telegram + ICS, CRM on roadmap"* — and price it accordingly.

**Why it closes clients:** the $5,000 pilot is bought for the CRM connection. Delivering a webhook to a client who expected Altegio is a refund. **Acceptance:** a test lead creates a real deal in an Altegio sandbox, and the dashboard shows it as connected.

### Do not build yet

- More agents, promptbooks, CS automation, admin screens.
- The marketplace, the LMS, voice, `wbgen`.
- Anything from `/ai-audience`'s paid tiers.
- Multi-region or "enterprise-grade" infrastructure before there is one paying enterprise client to fund it.

**The one-line strategy:** *stop adding surface, start proving one outcome.* Three products, one price canon, one CRM connector, two real case studies, and a payment method an accountant can approve.

---

## 5. Evidence map

| Finding | Primary evidence |
|---|---|
| Leaked prod key | [`ci.yml:23`](../../.github/workflows/ci.yml#L23), [`ci.yml:52`](../../.github/workflows/ci.yml#L52) |
| Leads routed to mono | [`widget/lead/route.ts:289`](../../app/api/widget/lead/route.ts#L289), [`accounts/types.ts:84`](../../lib/accounts/types.ts#L84) |
| No recurring billing | [`blockbee.ts:255`](../../lib/payments/blockbee.ts#L255), [`lifecycle.ts:97`](../../lib/accounts/lifecycle.ts#L97) |
| SLA vs hosting | [`enterprise-os/copy.ts:189`](../../components/enterprise-os/copy.ts#L189), [`render.yaml:14`](../../render.yaml#L14), [`keep-alive.yml:5`](../../.github/workflows/keep-alive.yml#L5) |
| Fake telemetry / trust bar | [`enterprise-os/copy.ts:194-245`](../../components/enterprise-os/copy.ts#L194-L245) |
| CRM claimed, absent | [`offers.ts:97`](../../data/offers.ts#L97), [`ARCHITECTURE.md:363`](../../ARCHITECTURE.md#L363), [`integrations-panel.tsx:40`](../../components/dashboard/integrations-panel.tsx#L40) |
| AI Audience has no backend | [`ai-audience.ts:198-248`](../../data/ai-audience.ts#L198-L248) (no matching implementation in `lib/`, `app/api/`) |
| Pricing collisions | [`offers.ts`](../../data/offers.ts), [`lead-gen.ts:16`](../../data/lead-gen.ts#L16), [`agent-os/copy.ts:376`](../../components/agent-os/copy.ts#L376), [`agent-packages.ts`](../../data/agent-packages.ts) |
| Ephemeral state | [`widget-sessions.ts:13`](../../lib/widget-sessions.ts#L13), [`accounts/server.ts:57`](../../lib/accounts/server.ts#L57) |
| False-green health | [`api/health/route.ts:15`](../../app/api/health/route.ts#L15) |
| RLS without policies | [`004_security_rls.sql:15`](../../supabase/migrations/004_security_rls.sql#L15) |
| Prompt/objection gap | [`executive.ts:558`](../../lib/agents/executive.ts#L558), [`prompts/types.ts:89`](../../lib/agents/prompts/types.ts#L89) |

**Method and limits:** static read-only review of the working tree; no runtime testing of the deployed Render instance, no client interviews, no access to production analytics. Claims about the deployed behaviour are inferred from configuration (`render.yaml`, workflows) and from the code's own comments, and are marked as such. Numbers attributed to pages are current string values, not billing records.

---

## 6. Cross-reference: contradictions with `reports/SYSTEM_READINESS.md`

[`SYSTEM_READINESS.md`](./SYSTEM_READINESS.md) concluded *"✅ READY — all critical paths verified and operational."* That report audited **mechanism presence**; this one audits **delivery and commercial truth**. Where they disagree, the underlying evidence is cited above.

| `SYSTEM_READINESS.md` says | What this audit found |
|---|---|
| §1.1 "Leads table properly indexed — FULLY OPERATIONAL" | The table is fine; the **delivery** target is mono's own chat for every self-serve client, with no retry (§1.2). |
| §1.3 "HITL flow complete — FULLY OPERATIONAL" | Session state is a single local JSON file, non-atomic, lost on redeploy; the Telegram reply consumer is a separate script that **no deployed process runs** (§1.4, §3.4). |
| §1.4 "Billing flow functional if configured" | There is **no recurring billing** at all; renewal is manual, and expiry silently downgrades to free (§1.3). |
| §3.1–3.2 "Cron jobs properly configured, fail-closed, idempotent" | Correct about the CI workflows; but there is **no cron service in `render.yaml`**, so all automation depends on GitHub Actions being alive (§1.4). |
| §5 "No broken links or dead ends detected" | `/ai-audience`'s free tier and paid tiers lead to a **different product's** account (§1.7). |
| §6 "READY" | A production `service_role` key is committed in CI (§1.1). This alone makes the readiness verdict untenable until rotated. |
| RLS "enabled" | Enabled **with zero policies**, and bypassed by `service_role` — isolation is application-level only (§3.4). |

**Recommendation:** keep `SYSTEM_READINESS.md` as the infrastructure inventory it is, and link this document as the commercial gate. Neither replaces the other; a release should require both.

---

*Report generated during Phase 2 of the 2026-11-04 audit. No application code was modified. The next actions are the five fixes above; the critical blockers (leaked key, lead routing, fake metrics) are scheduled for the following session.*
