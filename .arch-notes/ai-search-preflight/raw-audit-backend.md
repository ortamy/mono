# Free AEO mini-audit for `/ai-search` — backend preflight (read-only research)

**Scope:** feasibility inventory for a free on-page audit on `/ai-search` (URL → server-side deterministic checks → 0–100 score + top-3 issues, GeoReady style). Read-only: no code changed, no migrations created, no DB writes. Every claim below points at a real file and line in this repo.

**Method:** read all named files plus the code they delegate to (`external-fetch`, `url-policy`, `url`, `chat-widgets*`, `admin/health`, migrations, tests). Where a thing does not exist it is marked **absent** rather than assumed.

---

## TL;DR

- The deterministic "eyes" already exist twice: `lib/agents/tools/aeo-fetcher.ts` (LLM-oriented **string** snapshot, 4 sequential GETs) and `lib/agents/tools/ax-site-fetcher.ts` (typed **`AxSiteFacts`** object, 4 **parallel** GETs, JSON-LD invalid-block counting, JS-render flag). The typed one is the right input for a scorer; the string one is the right input for the existing LLM role.
- **No website/AEO score exists anywhere.** The only 0–100 rubrics are for the knowledge base (`lib/knowledge-health.ts:430`) and product health (`lib/admin/health.ts:74`). Both are pure, weighted, capped/banded and LLM-free — copy the *pattern*, not the data model.
- **No public URL-fetch endpoint exists today.** `/api/parser` fetches arbitrary sites but is admin-gated (`app/api/parser/route.ts:49`) and has its own DNS-checking fetcher. The mini-audit would be the first anonymous URL-fetch route.
- **SSRF guard has a known hole for a public endpoint:** the shared guard used by AEO (`lib/agents/tools/external-fetch.ts:58`) validates the *hostname* only — no DNS resolution. `assertFetchableUrl` (`lib/integrations/url.ts:31`) and `chat-widgets-server.assertPublicUrl` (`lib/chat-widgets-server.ts:111`) do resolve. Use the resolving variant.
- **No bot check exists:** `app/api/verify/route.ts` is **absent** (only `app/api/verify/blockbee/route.ts`, a Payment-provider domain-proof token). Turnstile/hCaptcha/recaptcha: **absent** repo-wide. Public endpoints protect themselves with per-IP rate limits only.
- **No audit-results table exists.** Closest existing holders: `landing_leads.payload JSONB` (`supabase/migrations/021_landing_leads_admin_fields.sql:17`) and `leads.payload JSONB` (`003_admin_core.sql:76`). `agent_runs.output_text` is `text`, not JSON (`026_agent_runs.sql:23`).
- **LLM is not needed for v1.** Deterministic scoring is 0 tokens / ~1 round-trip; an optional AI summary would ride the OpenRouter→DeepSeek→Vibecode ladder (`lib/agents/llm.ts:286`) at up to 60 s per provider per attempt and needs its own abuse budget.
- The landing is copy-locked by tests: hero/CTA wording and $1,000 + $500/mo prices (`tests/lead-gen.test.mts:34-60`, `:190-192`, `data/lead-gen.ts:16-29`). A new section must not touch those.

---

## (a) Existing assets

| # | Asset | Path:line | What it gives | Verdict |
|---|---|---|---|---|
| 1 | AEO snapshot (string) | `lib/agents/tools/aeo-fetcher.ts:167` | `fetchAeoAudit(url)` → formatted RU Markdown: status, title, description, H1, canonical, JSON-LD types, FAQPage, sameAs, FAQ questions, socials, llms/robots/sitemap status | **reuse** for the optional LLM summary; **not** for scoring (string, not facts) |
| 2 | AEO snapshot (typed) | `lib/agents/tools/ax-site-fetcher.ts:508` | `fetchAxSiteFacts(url)` → `AxSiteFacts` (`:104-131`): title/description/h1/canonical/lang, headings, forms, buttons, links, aria, `jsonLd{blocks,types,hasFaqPage,hasSameAs,invalidBlocks}`, `llmsTxt/robotsTxt/sitemap` presence, `jsRendered`, `truncated` | **reuse** as the scorer's input (best fit) |
| 3 | SSRF-lite guard | `lib/agents/tools/external-fetch.ts:58` | `safeExternalUrl`: http/https only, no userinfo, ports 80/443 only, private/localhost hostnames rejected; `fetchExternalText` = manual redirects (≤4), `cache:'no-store'`, 8 s per hop, 400 000-char cap | **extend** (add DNS resolve) / **reuse** |
| 4 | SSRF with DNS | `lib/integrations/url.ts:31` | `assertFetchableUrl`: normalize + `dns.lookup(all)` + reject if any address is private (DNS-rebinding), localhost only in dev via `INTEGRATIONS_ALLOW_LOCAL` | **reuse** for a public endpoint |
| 5 | SSRF with DNS (2nd copy) | `lib/chat-widgets-server.ts:111` | `assertPublicUrl` + streaming body cap 5 MB + 10 s + 3 redirects + content-type check; used by admin parser | **reuse** logic / note duplication |
| 6 | URL policy (isomorphic) | `lib/integrations/url-policy.ts:90` | `isPrivateHostname` / `isPrivateIPv4` / `isPrivateIPv6`; `normalizeIntegrationUrl` (https-only, length 500) | **reuse** |
| 7 | Deterministic weighted score | `lib/knowledge-health.ts:430` | `analyzeKnowledge`: statuses filled/detected/missing, weights sum 100, per-section points, cap 69, `rawScore` + `capped`, pure & isomorphic, tested | **reuse pattern** (model the new scorer on this) |
| 8 | Deterministic weighted score v2 | `lib/admin/health.ts:74` + `lib/admin/health-config.ts:37` | components with weights sum 100, `band` thresholds 40/60/80, `version`, `insufficientData` (never 0 on unknown) | **reuse pattern** (`band`, `version`, "unknown ≠ 0") |
| 9 | Rate limiter | `lib/rate-limit.ts:153` | `checkRateLimit(key,{windowMs,max})`; shared Supabase RPC + in-process fallback; returns `remaining/retryAfter/resetAt` | **reuse** as-is |
| 10 | Shared limiter DB | `supabase/migrations/005_rate_limits.sql:26` | `consume_rate_limit` security-definer RPC, execute granted to `service_role` only | **reuse** (already live) |
| 11 | Public POST idiom | `app/api/newsletter/route.ts:31` | unauthenticated POST: zod → 400, 429+`Retry-After`, 503 when DB config missing, upsert dedupe | **copy idiom** |
| 12 | Lead intake idiom | `app/api/lead/route.ts:182` | rate limit → safeParse → Telegram + Supabase + file fallback; contract `ok/persisted/delivered/fallback`; UTM from Referer | **reuse** for capture, **copy idiom** |
| 13 | Second lead route | `app/api/design-lead/route.ts:147` | same idioms, own schema/source enum, writes `landing_leads` directly | **copy idiom** |
| 14 | Admin fetch route idiom | `app/api/parser/route.ts:46` | admin gate, 30/10 min/IP, URL array schema, normalize+reject, dedupe, `{ok,checkedAt,rows,saved,savedCount}` | **copy idiom** (drop the admin gate) |
| 15 | Client-side zod | `lib/validation.ts:4` | `auditFormSchema` etc.; URL field validated by regex refine (`:10-15`) | **extend** with an audit-URL schema |
| 16 | Form component pattern | `components/audit/audit-form.tsx:38` | zod validate on submit, field errors, Telegram fallback link, `trackGoal` | **reuse pattern** for the mini-audit form UI |
| 17 | Supabase service client | `lib/store/supabase.ts:28` | cached `serviceClient()`, `isSupabaseReady()` probe (`:70`), `storageMode()` (`:84`) | **reuse** |
| 18 | Result store pattern | `lib/parser-findings.ts:113` | Supabase-first + JSON-file fallback, dedupe key `url\0widget`, returns count of new rows | **reuse pattern** if results are ever persisted |
| 19 | `landing_leads` table | `supabase/landing_leads.sql:8` + `020…:14-23` + `021…:12-17` | lead row incl. `payload JSONB`, `source TEXT DEFAULT 'landing'` (no CHECK), RLS on | **reuse** (lead capture only) |
| 20 | LLM ladder | `lib/agents/llm.ts:286` | `callAgentText`/`callAgentJson`/`callAgentVision`; OpenRouter→DeepSeek→Vibecode; 60 s/attempt; deadlines | **extend** (later, optional) |
| 21 | AEO LLM role | `lib/agents/prompts/client-aeo-auditor.ts:15-22` | prompt + 1800 max tokens + temp 0.3 (`prompts/index.ts:163`), wired at `executive.ts:1399` / `tech-stack.ts:196` | **reuse** if an AI summary is added |
| 22 | Landing copy/UI | `app/ai-search/page.tsx:30`, `components/lead-gen/landing.tsx:94-125`, `data/lead-gen.ts:48-114` | RU/EN copy object, CTA links (`/contact`), FAQ JSON-LD | **extend** (new section + copy), copy-lock tests apply |
| 23 | Prompt-injection guard | `lib/ai-guard.ts:204`, `:345` | `scanUserInput`, `wrapUntrusted`, `filterModelOutput` | **reuse** if any model output/page text goes to an LLM |
| 24 | Security headers / CSP | `next.config.mjs:1-73` | CSP, nosniff, frame options, HSTS; no per-API rules | **reuse** (nothing to add for a same-origin POST) |

---

## 1. `lib/agents/tools/aeo-fetcher.ts` — exact behaviour

### 1.1 What it is

An LLM-facing *string* snapshot, not a data model. Header states the contract: it does **not** call ChatGPT/Perplexity/Gemini; it reads the machine-readable layer over plain GET (`aeo-fetcher.ts:1-16`). It returns one multi-line Markdown string; it never throws (`:163-166`).

### 1.2 Checks performed

| Check | Mechanism | Line | Output in snapshot | Bound |
|---|---|---|---|---|
| URL → origin | `new URL(websiteUrl).origin`; invalid → honest string | `167-173` | `Сайт: origin` | no scheme normalization (bare `company.ge` fails → "не похож на URL") |
| Homepage GET | `${origin}/` | `175` | status / error | 8 s, ≤4 redirects, 400 k chars |
| `<title>` | regex + tag strip | `205` | 200 chars | — |
| meta description | `name=description`, fallback `og:description`, min 3 chars | `67-79`, `206` | 300 chars | — |
| H1 | first `<h1>` | `207` | 200 chars | — |
| canonical | raw `<link rel="canonical">` tag | `208-211` | 300 chars (tag, not URL) | — |
| JSON-LD | every `<script type="application/ld+json">`, recursive walk depth ≤6 | `87-126` | `types` (≤12), `FAQPage` exact `@type` match (`:106`), `sameAs` presence (`:109`) | invalid JSON silently skipped (`:117-123`) |
| FAQ in headings | `<h2>/<h3>` containing `?`, ≥8 chars, deduped | `128-139` | `N: q1 / q2 …` | ≤8 (`:21`) |
| social links | hrefs matching instagram/facebook/linkedin/t.me/youtube/tiktok | `141-157` | hostnames | ≤8 |
| `llms.txt` | GET `${origin}/llms.txt` | `177` | HTTP status + char count (`:219`) | **no content/format validation** |
| `robots.txt` | GET; `sitemap:` line | `176`, `196` | status, sitemap line present | — |
| robots vs AI bots | substring test for 5 names | `193-195` | names found | **mention ≠ allow**; `Disallow` not parsed; list lacks CCBot |
| `sitemap.xml` | GET; count `<loc>` | `178`, `197` | status + URL count | no URL sampling/reachability |
| final disclaimer | hard-coded | `229` | "only GET was checked; engines not called" | — |

### 1.3 Snapshot shape (what a scorer would have to parse)

Sections in fixed order (`:199-230`): `Сайт:`, `Дата снимка:`, `## Главная страница` (status/title/description/H1/canonical/JSON-LD types/FAQPage/sameAs/FAQ questions/socials), `## llms.txt`, `## robots.txt` (status, sitemap line, AI crawlers mentioned), `## sitemap.xml`, then the limitation line. Values are `—` when empty.

**Implication:** parsing this string to score is brittle. `AxSiteFacts` already exposes the same facts as typed fields; use it instead, and keep `fetchAeoAudit` for the LLM role it was designed for.

### 1.4 Guard / SSRF / limits / failure modes

- Guard is **delegated**: `fetchText` (`:39-47`) → `fetchExternalText` with `AEO_USER_AGENT = 'mono-aeo-auditor/1.0 (+https://getmono.site)'` (`:23`).
- `safeExternalUrl` (`external-fetch.ts:58-67`): http(s) only, no `username`/`password`, ports must be `80`/`443`, `isPrivateHostname` (`url-policy.ts:90-100`). **No DNS resolution** → a public-looking name resolving to `10.x/127.x` passes the check at this layer (`external-fetch.ts` doc itself lists browser/cookies/auth/POST as out of scope, `:11-14`).
- Redirects: `redirect:'manual'`, each hop re-validated, self-redirect and missing `Location` rejected, ≤4 hops (`external-fetch.ts:82-107`).
- Timeouts: `AbortSignal.timeout(8000)` per request (`:25`, `:93`). AEO does **4 sequential** requests (`aeo-fetcher.ts:175-178`), so worst case ≈ **32 s** for one audit.
- Size: `response.text()` is read whole, then `slice(0, 400_000)` (`external-fetch.ts:113-114`) — the cap truncates output, it does not stop the download. No `content-type`/charset check.
- Failure modes: invalid URL → one-line string; all four endpoints down → 3-line honest "site not read, repeat later" (`:180-186`); partial failure → per-section `ошибка: …`; never throws.
- Errors are sanitized to 160 chars (`external-fetch.ts:116`) and never echo credentials.

### 1.5 Checks it does NOT perform (absent — relevant for GeoReady parity)

NAP/address/phone/opening-hours extraction · price detection · `hreflang` · OG/Twitter cards · page text quality/E-E-A-T/author · FAQ *schema validity* (only `@type` presence) · llms.txt body validity · sitemap sample reachability · robots allow/deny semantics · JS-rendered pages (returns empty facts) · real engine answers/citations (explicitly out of scope, `:1-16`) · any score/verdict.

---

## 2. Scoring: deterministic vs LLM (what exists)

### 2.1 Deterministic and reusable as a pattern

- **`lib/knowledge-health.ts`** — one pure model for the knowledge base:
  - sections enum + aliases (`:28-130`), min-chars thresholds (`:140-145`), weights **30/30/20/20** sum 100 (`:152-157`), `KNOWLEDGE_CONTACTS_CAP = 69` stop-factor (`:163`), `DETECTED_FACTOR = 0.5` for facts found without headings (`:166`).
  - `analyzeKnowledge` (`:430-465`): per-section `filled | detected | missing`, `points = weight × factor`, `rawScore = round(Σ)`, cap logic, `capped`, counts; input is a draft, not a saved row.
  - Free-text detectors (`:410-418`): price regex, weekday+time, phone/email, "always open". Narrow on purpose.
  - Second rubric for admin docs (`:475-640`): weights 35/35/30, `UNBOUND_DOC_FACTOR = 0.6`, `known:false` soft-degrade so "unknown" never renders as 0.
  - Isomorphic (no `fs`/`node:`/zod), tested in `tests/knowledge-health.test.mts`.
- **`lib/admin/health.ts`** — product health:
  - `computeHealthScore` (`:74-160`), weights sum 100 in `health-config.ts:37-43`, `HEALTH_SCORE_VERSION = 1` (`health-config.ts:18`), `band` 40/60/80 (`health.ts:67-72`), `clamp` and neutral-50 + `insufficientData` for missing data (`:59-64`, `:158-161`).
- **`lib/parser-findings.ts`** holds results but computes nothing (`:113-145`).
- **`components/audit/audit-form.tsx`** is a lead form only: zod → `POST /api/lead/` with `source:'audit'` (`:44-63`); no audit logic.
- **`app/api/parser/route.ts`** has no score, but its response contract is the closest precedent for "list of per-site results" (`chat-widgets.ts:46-68`).

### 2.2 LLM-based (not deterministic)

- `client-aeo-auditor` role: prompt at `lib/agents/prompts/client-aeo-auditor.ts:24-55`, **1800 max tokens**, **temperature 0.3** (`lib/agents/prompts/index.ts:163`), invoked from `lib/agents/executive.ts:1399-1402` with the deterministic snapshot as data; role registered at `lib/agents/tech-stack.ts:196` and seeded by migration `070_client_aeo_agents.sql:28-40` (`lib/agents/store.ts:615`).
- The prompt forbids claiming engine results and invented markup (`client-aeo-auditor.ts:32-38`, `dataUnavailable` at `:52-53`). Output is Markdown, not structured fields — unusable as a score source.

**Verdict:** scoring must be a **new pure module** modelled on `knowledge-health` / `admin/health`; the snapshot layer already exists; the LLM path is an optional *explanation*, never the score.

---

## 3. Public API route patterns & guardrails (exact idioms to copy)

| Idiom | Where to copy |
|---|---|
| `export const runtime = 'nodejs'` | `app/api/lead/route.ts:17`, `app/api/parser/route.ts:25`, `app/api/newsletter/route.ts:18` |
| `export const dynamic = 'force-dynamic'` on stateful routes | `app/api/widget/config/route.ts` (most `app/api/**` routes; health also `cache-control: no-store`, `app/api/health/route.ts:31`) |
| Fail shape `NextResponse.json({ok:false,error},{status})` | `app/api/parser/route.ts:42-44`, `app/api/lead/route.ts:196` |
| zod schema + `safeParse` + first issue message (never `parse`) | `app/api/lead/route.ts:199-208`, `app/api/parser/route.ts:66-70`, `app/api/newsletter/route.ts:48-54` |
| zod v4 API in use (`z.email`, `z.record`) | `app/api/newsletter/route.ts:21`, `app/api/lead/route.ts:32`, `:53`; `zod ^4.6.5` in `package.json` |
| `ipOf` from `x-forwarded-for` → `x-real-ip` → `'unknown'` | `app/api/lead/route.ts:106-109`, `app/api/parser/route.ts:37-40` |
| 429 + `Retry-After` header | `app/api/lead/route.ts:184-190`, `app/api/design-lead/route.ts:148-154` |
| Rate-limit keys `route:ip` (and `route:key:ip` for widget) | `lead:` `app/api/lead/route.ts:184`; `parser:` `route.ts:54`; `newsletter:` `newsletter/route.ts:33` |
| URL normalization (add `https://`, return `null` on junk) | `lib/chat-widgets.ts:81-97`; parser rejects invalid batch `app/api/parser/route.ts:72-76` |
| Dedupe before doing work | `app/api/parser/route.ts:80-83` |
| Response with `checkedAt` + per-item rows + `saved/savedCount/saveError` | `app/api/parser/route.ts:115-124`; types `lib/chat-widgets.ts:46-68` |
| Honest contract `ok/persisted/delivered/fallback`; 502 only when nothing persisted | `app/api/lead/route.ts:336-363`, `design-lead/route.ts:215-236` |
| 503 when server config missing (no silent success) | `app/api/newsletter/route.ts:56-63` |
| Admin gate for internal fetchers | `adminRequestLogin` → 401, `app/api/parser/route.ts:49-52` |
| Audit logging of a public action (`logSystemEvent`) | `app/api/parser/route.ts:102-113` (`lib/admin/audit.ts`) |
| UTM/ref extraction from Referer | `app/api/lead/route.ts:167-180` |
| Public cache header idiom | `app/api/marketplace/catalog/route.ts:64` → `public, s-maxage=60, stale-while-revalidate=300` |
| CORS (only where cross-origin is required) | local `corsJsonHeaders` const per route: `app/api/widget/config/route.ts:18-21`, `app/api/widget/chat/route.ts:99-102`; preflight `OPTIONS` at `config/route.ts:54-64` |

**Absent (verified):**

- **No shared CORS helper.** Every route redefines `corsJsonHeaders`. `/api/lead`, `/api/design-lead`, `/api/parser`, `/api/newsletter` send **no** CORS headers (same-origin forms).
- **No bot check.** `app/api/verify/route.ts` **absent**. The only `verify` route is `app/api/verify/blockbee/route.ts` — a domain-verification text token, `GET` only (`:25-42`). Repo-wide grep for `turnstile|hcaptcha|recaptcha|captcha` finds only CAPTCHA *detection* while crawling (`lib/outreach/crawl.ts:201-205`).
- **No CSRF token / Origin check** on lead routes; they rely on rate limit + same-site form posting.
- **No global API rate limit** in `proxy.ts` (it handles locales, `/admin`, `/docs`, referral cookie, page views; `proxy.ts:227-291`, matcher `:293-296`).
- **No request-size cap** in these routes; JSON body size is bounded only by payload content.

---

## 4. Supabase: what exists (facts only)

### 4.1 Server access

- `lib/store/supabase.ts:28-36` — cached `serviceClient()` from `SUPABASE_URL` + `SUPABASE_SERVICE_KEY`; `supabaseConfigured()` `:24-26`; `isSupabaseReady()` probes `accounts` table and soft-fails (`:38-81`); `storageMode()` `:84-86`.
- `utils/supabase/client.ts:65-76` — second factory `createServiceClient()` that **throws** on missing env (used by widget routes). Two factories coexist; `/api/lead` and `/api/design-lead` build their own client inline (`app/api/lead/route.ts:134`, `design-lead/route.ts:91`).
- RLS model everywhere: **enabled, deny-all (no policies), `service_role` only**. See `003_admin_core.sql:130-136`, `004_security_rls.sql:26-33`, `019_rls_grants_hardening.sql:28-54` (explicit `revoke all … from anon, authenticated; grant … to service_role`). `landing_leads` RLS enabled at `supabase/landing_leads.sql:37` and re-asserted at `020_landing_leads_sync.sql:80`.

### 4.2 Tables and columns

- **`landing_leads`** — base: `id, name, phone, email, telegram, turnover, marketplaces, product, calculated_savings, source, status, lead_sphere, lead_daily_chats, lead_knowledge_base, created_at` (`supabase/landing_leads.sql:8-29`); `020` re-asserts (ADD COLUMN IF NOT EXISTS) the columns the code writes — `phone, email, telegram, marketplaces, product, calculated_savings, status, lead_*` (`020…:14-23`) — plus indexes `(source, created_at)`, `(status, created_at)` (`:74-77`); `021` adds `account_id, client_name, service, visit_date, notes, payload JSONB` (`021…:12-17`) + `(account_id, created_at)` index.
  - `source` is plain `TEXT DEFAULT 'landing'`, **no CHECK constraint** (`001_add_source.sql:12`, `landing_leads.sql:22`). The **code-side** allow-list is a zod enum in `app/api/lead/route.ts:62-77` — extending it is a code edit, not a DB migration.
- **`leads`** (widget leads): `003_admin_core.sql:63-78`, incl. `source TEXT NOT NULL DEFAULT 'widget'`, `status` CHECK `new/contacted/booked/won/lost`, `payload JSONB` (`:76`); RLS `:133`. Server store `lib/leads/server.ts:1-45`.
- **`rate_limits`**: `005_rate_limits.sql:17-21` + RPC `consume_rate_limit` (`:26-82`), `security definer`, execute granted to `service_role` only (`:84-87`).
- **`parser_findings`**: `003_admin_core.sql:87-94`, `unique(url, widget)` (`:93`); dedupe + fallback logic `lib/parser-findings.ts:113-145`.
- **Audit-result table: absent.** Nothing in the migration list holds a URL→score snapshot. Closest existing JSON holders, if persistence is ever wanted (listed as facts, **not** as migration proposals):
  - `leads.payload JSONB` (`003:76`) and `landing_leads.payload JSONB` (`021:17`);
  - `agent_runs.output_text TEXT` (`026:23`) — plain text, no JSON type;
  - `agent_artifacts` (`078_ax_designer.sql:136-163`) — versioned files, `kind` restricted to `jsonld | llms_txt | capability_manifest` (`:151-153`), status machine `draft/approved/published/rejected`.

---

## 5. LLM provider & cost (for the optional AI summary)

- **Ladder + timeouts:** OpenRouter → DeepSeek → Vibecode, each tried once (`lib/agents/llm.ts:286-358`); 60 s per attempt (`:61`), vision 90 s (`:66`); `DEFAULT_MAX_TOKENS 1400`, temp 0.6, JSON calls temp 0.2 (`:67-68`, `:500-505`); deadline support (`:73-86`).
- **Env:** `OPENROUTER_API_KEY`, `AGENTS_EXEC_MODEL` (default `deepseek/deepseek-chat`), `DEEPSEEK_API_KEY`, `DEEPSEEK_BASE_URL`, `DEEPSEEK_MODEL`, `VIBECODE_API_KEY`, `VIBECODE_BASE_URL`, `VIBECODE_MODEL`, `VIBECODE_VISION_MODEL`, `AGENTS_VISION_MODEL` — documented in `.env.example` and read at `llm.ts:20-58`, `:294-319`.
- **Cost accounting:** no per-run cost ledger for agent routes; only CRO prices tokens via `LLM_COST_PER_1K_TOKENS_USD` (`lib/cro/fetcher.ts:44`). Widget has its own ladder and token usage capture (`lib/widget-agent.ts:1773-1775`).
- **AEO role cost:** one call, ≤1800 output tokens (`client-aeo-auditor.ts:22`), temp 0.3. The 4-endpoint snapshot is small, so the prompt stays in the low thousands of tokens; money per audit is negligible at typical provider prices (the repo has no agent cost ledger to quote — only CRO prices tokens via `LLM_COST_PER_1K_TOKENS_USD`). The real costs are **latency** (single provider ≤60 s; all three failing ≈180 s) and **abuse surface** (any anonymous visitor can spend the key).
- **Safety if added:** page content is untrusted → wrap with `wrapUntrusted` (`lib/ai-guard.ts:345`), scan output with `filterModelOutput` (`:310`), keep the deterministic score authoritative, and gate the summary behind its own rate-limit bucket + provider deadline.
- **Verdict:** deterministic scoring is sufficient for v1; an AI summary is a later, flag-gated enhancement — it must never change the number.

---

## 6. Abuse / cost / risk: today vs a URL-fetch endpoint

### 6.1 How public endpoints protect themselves today

- **Per-IP rate limits only**, using the shared limiter: leads 5 / 10 min (`app/api/lead/route.ts:103-104`), design-lead 5 / 10 min (`design-lead/route.ts:47-48`), newsletter 3 / 10 min (`newsletter/route.ts:24`), parser 30 / 10 min but admin-only (`parser/route.ts:35`, `:54`), widget chat 10/min per `key+ip` plus 60/min per IP and 60/min per key (`app/api/widget/chat/route.ts:110-119`), plus a demo/pilot daily bucket at `:1459`.
- **Turnstile / captcha / honeypot: absent.** Repo grep finds no `turnstile|hcaptcha|recaptcha`; no honeypot field in any form.
- **Admin gate** is the protection for expensive internal fetch routes: `adminRequestLogin` (`parser/route.ts:49-52`), admin crawler (`app/api/admin/agents/crawler/route.ts:102`).
- **Origin allow-list** exists only for the widget (`isAllowedOrigin`, `lib/widget-guard.ts:38-51`) — not for lead routes.
- **Dedupe/idempotency:** parser dedupes URLs in one request (`parser/route.ts:80-83`); `parser_findings` unique `(url, widget)`; newsletter `upsert … ignoreDuplicates` (`newsletter/route.ts:67-69`); leads have **no** idempotency key/dedupe.
- `x-forwarded-for` is trusted blindly in every `ipOf` — limits are bypassable behind a non-normalizing proxy.

### 6.2 What a public URL-fetch endpoint adds

- **Outbound traffic budget:** 4 GETs per request; with the AEO pattern (sequential, `aeo-fetcher.ts:175-178`) a worst-case call holds a server slot ≈32 s; the AX pattern parallelises (`ax-site-fetcher.ts:519-523`) and is strictly better for a public route.
- **Amplification/reflection:** the server becomes a semi-open fetcher — usable to probe arbitrary public hosts from the studio's IP (reputation, blocks, legal complaints) and to make third parties see traffic from us.
- **SSRF residue:** the shared guard does no DNS lookup (`external-fetch.ts:58-67`) → DNS-rebinding/hostname-to-private-IP bypass. Redirects are re-validated per hop (good). Ports limited to 80/443, no userinfo, no cookies/auth (good).
- **Memory/CPU:** whole-body `text()` before truncation (`external-fetch.ts:113-114`); no `content-type` check (a 400 k-char binary/HTML blob is parsed by regexes).
- **Repeat cost:** no response/snapshot cache anywhere → the same URL can be re-fetched endlessly; no per-host bucket.
- **DoS by slow targets:** 8 s × endpoints; 429 protects peers but not the holder of the slot.
- **No storage → no audit trail** of what was scanned (privacy upside, anti-abuse downside).

**Verification is possible without network:** `tests/ax-designer.test.mts:303-315` already asserts that `safeExternalUrl('http://localhost:3000')` throws and that a private host yields `ok:false`; `tests/rate-limit.test.mts` asserts memory fallback + 429 semantics.

---

## (b) Gaps

1. No deterministic website/AEO scoring module anywhere (grep: only `knowledge-health.ts:430` and `admin/health.ts:74`).
2. `aeo-fetcher` output is a RU Markdown string (`aeo-fetcher.ts:199-230`) — not suitable as a scorer input; `AxSiteFacts` (`ax-site-fetcher.ts:104-131`) is, but it was built for the AX role and carries AX-only fields (forms/buttons/links/aria).
3. `external-fetch` has no DNS resolution (`:58-67`) — insufficient alone for an anonymous endpoint; the resolving guards (`integrations/url.ts:31`, `chat-widgets-server.ts:111`) live in unrelated modules and are not shared.
4. Three SSRF implementations + three fetchers exist (`external-fetch`, `chat-widgets-server`, `outreach/enrich.ts`, plus `seo-fetcher.ts`) — policy drift risk, explicitly acknowledged in comments (`external-fetch.ts:5-9`).
5. No audit-results table; `payload JSONB` exists only on lead tables (`003:76`, `021:17`).
6. `agent_runs.output_text` is `text` (`026:23`) — cannot hold a structured score without serialising.
7. `app/api/verify/route.ts` (bot check) is **absent**; no Turnstile/hCaptcha integration anywhere.
8. No shared CORS helper (`corsJsonHeaders` duplicated per widget route).
9. No global rate limit / bot filter in `proxy.ts` (`:227-291`).
10. No request dedupe/cache for external fetches; no per-host limits; no idempotency on leads.
11. robots check only sees *mentions* of 5 bots and does not parse allow/disallow (`aeo-fetcher.ts:193-196`); CCBot missing vs `ax-site-fetcher.ts:136`.
12. No NAP/address/hours/price extraction — the "local business" half of a GeoReady-style audit does not exist.
13. `/ai-search` has no form at all: all CTAs link to `/contact` (`data/lead-gen.ts:127`, `:204`, `:217`, `:256`); the only lead form page is `/audit` (`app/audit/page.tsx:1-40`, `components/audit/audit-form.tsx`).
14. The landing's copy/CTA/prices are pinned by `tests/lead-gen.test.mts:34-60`, `:190-192`, `:363`; adding a section means editing `data/lead-gen.ts` + `components/lead-gen/landing.tsx` and the test expectations.
15. `landing_leads.source` allow-list is zod-only (`app/api/lead/route.ts:62-77`); a new funnel tag is a code change and must also pass `tests/api-lead.test.mts` (it asserts the current enum behaviour).
16. i18n: API error strings are Russian-only across routes; `/ai-search` and `/en/ai-search` are separate copies (`data/lead-gen.ts:116`, `:260`), so result copy would need both languages.
17. No cost budget/limit for LLM per public user — only chat has per-key buckets (`widget/chat/route.ts:110-119`).

---

## (c) Recommended API contract & constraints (proposal, grounded in existing idioms)

**Route:** `POST /api/ai-search/audit` (directory-style like `app/api/widget/*`, `app/api/payments/*`). Do **not** use `/api/audit` — `/audit` already exists as the paid/UX-audit lead page (`app/audit/page.tsx`) and `source:'audit'` is its funnel tag (`app/api/lead/route.ts:62-77`).

**Request**
```jsonc
{ "url": "example.com" }   // string, trimmed, max 500 (same bound as integrations)
```
- Normalize like `normalizeWidgetUrl` (`lib/chat-widgets.ts:81-97`) — add `https://` when missing; then validate with a strict zod schema (idiom: `app/api/parser/route.ts:27-32`).
- Reject IP literals, `localhost`, private hosts, ports ≠ 80/443, userinfo — `safeExternalUrl` + `assertFetchableUrl` (`external-fetch.ts:58`, `integrations/url.ts:31`).

**Success (200)** — deterministic, no LLM, modelled on `ParserResponse` + `HealthScore`:
```jsonc
{
  "ok": true,
  "version": "aeo-audit-v1",          // rubric version, cf. HEALTH_SCORE_VERSION
  "checkedAt": "2026-11-05T…Z",        // parser idiom
  "url": { "requested": "…", "final": "…" },   // final = origin after redirects (external-fetch.finalUrl)
  "score": 0,                          // integer 0–100
  "rawScore": 0,
  "band": "critical|watch|stable|strong",       // 40/60/80, cf. health.ts:67-72
  "readable": true,                    // false → score omitted/null, not 0
  "checks": [
    { "id": "jsonld", "label": "…", "status": "pass|partial|fail|unavailable",
      "weight": 0, "points": 0, "evidence": "≤140 chars" }
  ],
  "topIssues": [
    { "id": "llms_txt", "title": "…", "why": "…", "fix": "…", "severity": "high|medium|low" }
  ],
  "meta": { "httpStatus": 200, "truncated": false, "jsRendered": false, "fetchedAt": "…" }
}
```
- `status: 'unavailable'` when the site is unreadable → 200 with `readable:false`, **not** a fake 0. This mirrors `aeo-fetcher.ts:180-186` ("repeat the audit later") and `analysis … known:false` (`knowledge-health.ts:543-549`).
- Errors: `400 {ok:false,error}` for a bad URL / bad JSON (idiom `app/api/parser/route.ts:42-44`, `:59-70`); `429 {ok:false,error}` + `Retry-After` (`app/api/lead/route.ts:184-190`); `503` only if the feature is disabled by config.
- `topIssues` = deterministic selection: sort failing/partial checks by `weight × severity`, take 3, stable tiebreak by fixed check order (so the same snapshot always returns the same three).

**Constraints**
- Total server budget ≤ 10 s: fetch the four endpoints **in parallel**, like `ax-site-fetcher.ts:519-523`, not sequentially like `aeo-fetcher.ts:175-178`; 8 s per request (`external-fetch.ts:25`), ≤4 redirects, 400 000 chars body.
- Parse from `AxSiteFacts` (`fetchAxSiteFacts`), not from the AEO string. If the AX module should not be coupled to a marketing feature, extract the parsing/fetch part into a shared module — but do not create a fourth fetcher.
- Score depends only on the facts object + rubric constants; no `Date.now()` in the formula (date belongs in `meta`). Same facts ⇒ same score. Add `version` and a unit test for the formula (pattern: `tests/knowledge-health.test.mts`).
- Weights sum 100, one cap (e.g. "no llms.txt" cannot be offset to a high total) — free of any claim about engine rankings; include the same honest disclaimer the role prompt uses (`client-aeo-auditor.ts:34-45`).
- Do not persist by default. If the funnel needs it, the existing `landing_leads.payload JSONB` receives the score **only on an explicit lead submit**; the audit endpoint itself stays stateless.
- Lead capture stays on `/api/lead` (existing contract, file fallback, Telegram), not in the audit route.
- UI: no cross-origin call ⇒ no CORS headers needed; the route is same-origin. Add `cache-control: no-store`.

---

## (d) Security + cost checklist

| # | Control | Status in repo | For the new route |
|---|---|---|---|
| 1 | Scheme http/https, no userinfo, ports 80/443 | exists `external-fetch.ts:58-67` | reuse, prefer https |
| 2 | Reject localhost/private/**all DNS answers** | resolving guards exist but not in `external-fetch` | **use `assertFetchableUrl`** (`integrations/url.ts:31`); re-check every redirect hop |
| 3 | Redirect cap + per-hop validation | exists `external-fetch.ts:82-107` (≤4) | reuse |
| 4 | Per-request timeout | exists 8 s (`external-fetch.ts:25`) | reuse; enforce total budget |
| 5 | Body cap | output cap only (`:113-114`) | add `content-length` check / streaming cap (`chat-widgets-server.ts:156-194` shows how) |
| 6 | Content-type check | absent in `external-fetch` | add (html/xml/plain only) |
| 7 | Honest UA with contact URL | exists `aeo-fetcher.ts:23` | reuse `mono-aeo-audit/1.0 (+https://getmono.site)` |
| 8 | Per-IP rate limit + `Retry-After` | `lib/rate-limit.ts:153`, idiom `lead/route.ts:184` | e.g. `aeo-audit:${ip}`; consider per-host bucket too |
| 9 | Bot check | **absent** (no Turnstile anywhere) | if needed, new integration; MVP: same-origin + rate limit + optional honeypot |
| 10 | Dedupe/caching | absent for external fetches | in-memory per-origin TTL (no table exists) or none in v1 |
| 11 | Concurrency cap | absent | cap parallel audits per IP / globally; drop to 503-fast rather than queue |
| 12 | No page text in logs | n/a | log origin + status only; never the HTML |
| 13 | Untrusted content → LLM | `wrapUntrusted` `ai-guard.ts:345` | required only if the optional summary ships |
| 14 | Input length/format | zod idiom | 500 chars, reject credentials/IP literals |
| 15 | XSS from evidence strings | React escapes | keep evidence short + plain text |
| 16 | Cost = 0 LLM in v1 | — | 4 GETs per audit; optional summary: ≤1800 out tokens, 60 s/attempt, own rate-limit bucket |
| 17 | Storage cost | no table | zero by default; one JSONB payload per converted lead |
| 18 | IP trust | `x-forwarded-for` blind (`lead/route.ts:106-109`) | same limitation; don't advertise the limit as security |

---

## (e) MVP scope: reuse vs build

**Reuse as-is**
- `fetchAxSiteFacts` (`ax-site-fetcher.ts:508`) as the snapshot layer (typed, parallel, JS-render + truncated flags, invalid JSON-LD counter).
- `safeExternalUrl` + `assertFetchableUrl` (`external-fetch.ts:58`, `integrations/url.ts:31`) for the guard.
- `checkRateLimit` (`lib/rate-limit.ts:153`), `ipOf` idiom, zod safeParse idiom.
- `normalizeWidgetUrl` (`chat-widgets.ts:81-97`) for input normalization.
- `/api/lead` + `landing_leads` (`app/api/lead/route.ts:182`, migrations 020/021) for optional lead capture.
- Scoring/UX patterns: `knowledge-health.ts:430` (weights/statuses/cap), `health.ts:67-72` (bands), `health-config.ts:18` (version), `audit-form.tsx:38` (form behaviour).

**Build (new, small)**
- `lib/aeo-audit.ts` — pure rubric: checks list, weights, statuses, cap, band, `topIssues` selection, `version`; unit tests. No fs/node/fetch (isomorphic like `knowledge-health`).
- `app/api/ai-search/audit/route.ts` — thin route: validate → guard → fetch facts (parallel) → score → response; rate limit; no persistence.
- `components/lead-gen/` audit block + copy in `data/lead-gen.ts` (RU and EN), wired into `components/lead-gen/landing.tsx`; respect ≤2-word button rule (`data/lead-gen.ts:27-29`) and do not touch pinned hero/CTA/prices (`tests/lead-gen.test.mts:34-60`, `:190-192`).
- Contract tests in the repo's style (`tsx tests/*.test.mts`, mocked `globalThis.fetch` — see `tests/api-lead.test.mts:1-35`, `tests/ax-designer.test.mts:295-315`).

**Explicitly not needed for v1** — new DB table/migration, Turnstile, Playwright/browser, LLM call, new npm deps, CORS, admin gate.

---

## (f) Open questions

1. **Rubric ownership:** weights, cap and pass/fail thresholds for a GeoReady-style score are not in the repo; they are a product decision that must be written down with a `version` (pattern `health-config.ts:17-18`) before UI copy promises a number.
2. **JS-rendered sites:** `AxSiteFacts.jsRendered` (`ax-site-fetcher.ts:447-453`) detects SPAs; a score of 10 on a React site that renders fine for users is honest technically but bad marketing. Show "couldn't read" instead of a score, or allowlist?
3. **Persistence:** no audit table exists. Is a stateless audit enough for v1, or do we want to store `{url, score, checks}` (only `payload JSONB` exists today)?
4. **Abuse budget:** what is the accepted cost per 1 000 audits (outbound requests, server time, potential LLM summary)? Today's precedent is only per-IP limits; no per-day quota for anonymous routes.
5. **Capture source:** new `source` value in the zod enum (`app/api/lead/route.ts:62-77`) vs reusing `audit` (would blur `/audit` analytics). DB-wise `source` is unconstrained TEXT (`001_add_source.sql:12`).
6. **Dedupe/TTL:** per-origin snapshot caching (e.g. 10 min) — acceptable freshness trade-off versus server load, and where to keep it (in-process only, since no table exists).
7. **i18n:** one API, two landings. Are result strings/check labels returned from the server (RU hard-coded like other routes) or localised in the client from stable check `id`s? The codebase precedent is Russian-only API errors.
8. **Relationship to the paid offer:** the landing sells "$1,000 setup + $500/mo" (`data/lead-gen.ts:16-20`) and the first audit in 5 business days; the free mini-audit must not read as a replacement, and CTA copy for it will collide with the pinned "Получить AEO-аудит" / "Get AEO Audit" tests (`tests/lead-gen.test.mts:190-192`).
9. **Whether to reuse the AX fetcher or split it:** importing `ax-site-fetcher` into a marketing route couples AX to `/ai-search`; extracting a shared `site-facts` module avoids a fourth fetcher but touches the AX role's tested surface (`tests/ax-designer.test.mts`).

---

## Appendix — files read for this note

**Fetchers/guards:** `lib/agents/tools/aeo-fetcher.ts`, `lib/agents/tools/ax-site-fetcher.ts`, `lib/agents/tools/external-fetch.ts`, `lib/integrations/url.ts`, `lib/integrations/url-policy.ts`, `lib/chat-widgets-server.ts`, `lib/chat-widgets.ts`, `lib/outreach/enrich.ts` (header), `lib/agents/tools/seo-fetcher.ts` (header).

**Scoring/health:** `lib/knowledge-health.ts`, `lib/admin/health.ts`, `lib/admin/health-config.ts`, `lib/parser-findings.ts`, `lib/rate-limit.ts`.

**Routes/UI:** `app/api/lead/route.ts`, `app/api/design-lead/route.ts`, `app/api/parser/route.ts`, `app/api/newsletter/route.ts`, `app/api/health/route.ts`, `app/api/verify/blockbee/route.ts`, `app/api/widget/config/route.ts` (CORS/OPTIONS), `app/api/widget/chat/route.ts` (CORS + limits), `components/audit/audit-form.tsx`, `components/lead-gen/landing.tsx` (CTA grep), `app/ai-search/page.tsx`, `app/audit/page.tsx`, `data/lead-gen.ts`, `lib/validation.ts`.

**LLM:** `lib/agents/llm.ts`, `lib/agents/prompts/client-aeo-auditor.ts`, `lib/agents/prompts/index.ts` (temperature map), `lib/agents/executive.ts:1389-1425`, `lib/agents/tech-stack.ts`, `lib/agents/store.ts` (AEO seed), `lib/ai-guard.ts`, `.env.example`.

**DB:** `supabase/landing_leads.sql`, `supabase/migrations/001_add_source.sql`, `003_admin_core.sql`, `004_security_rls.sql`, `005_rate_limits.sql`, `019_rls_grants_hardening.sql`, `020_landing_leads_sync.sql`, `021_landing_leads_admin_fields.sql`, `026_agent_runs.sql`, `070_client_aeo_agents.sql`, `078_ax_designer.sql`; `lib/store/supabase.ts`, `utils/supabase/client.ts`.

**Infra/tests:** `next.config.mjs`, `proxy.ts`, `package.json`, `tests/lead-gen.test.mts`, `tests/api-lead.test.mts`, `tests/ax-designer.test.mts`, `tests/rate-limit.test.mts`, `docs/SECURITY_AUDIT.md` (SSRF contour §"Интеграции кабинета").

**Verified absent:** `app/api/verify/route.ts`; any Turnstile/hCaptcha/recaptcha integration; any shared CORS helper; any AEO/audit-result table; any website scoring module.
