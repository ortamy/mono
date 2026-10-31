# Technical Feasibility & Estimate — "Self-Evolving Agentic Enterprise"

**Date:** 2026-10-31
**Scope:** 4 layers (event bus, stateful orchestration, vector memory, autonomous cron + HITL)
**Status of this document:** engineering estimate, **no code written**. Read the verdict in §8 before reading the numbers in §5 — they are only actionable in context.

---

## 1. TL;DR

| Layer | Lean estimate | Realistic (prod-grade) |
|---|---|---|
| 1. Event bus | 4–5 days | **6–8 days** |
| 2. Stateful orchestration (durable step execution + policy tiers) | 4–5 days | **6–9 days** |
| 3. Vector memory (incl. retrieval eval) | 2–3 days | **7–11 days** |
| 4. Autonomous cron + Telegram 1-click HITL | 5–7 days | **8–12 days** |
| Integration, security review, docs, runbook | 3 days | **5–7 days** |
| **Total** | **~18–23 days** | **~32–47 engineer-days** |

- **32–47 focused engineer-days ≈ 7–10 working weeks full-time**, or **2.5–3.5 months** at the realistic availability of this project's only engineer (sales, support, client work interleaved).
- **The build is feasible.** Every layer is a known, boring pattern. Nothing here is research.
- **The expensive part is not the code — it is the safety envelope** (idempotency, caps, kill switch, rollback, observability). It is roughly 40% of the estimate and is exactly the part that is tempting to skip.
- **There is a 8–11 day slice that delivers 60–70% of the perceived value** (§7) without any autonomous write path.
- **Verdict (§8): do not build the vision now.** Build the 1-week slice only if you can name the client or renewal it protects; otherwise put a price tag on the full thing and sell it as a paid engagement first.

---

## 2. Method and assumptions

**What I inspected** (all read, nothing executed beyond `git log` / line counts):

| Area | Evidence |
|---|---|
| Agent runtime | `lib/agents/*` — 10 modules, 3,000+ lines; `orchestrator.ts` = 693 lines |
| Agent persistence | migrations `026_agent_runs`, `031_orchestrator`, `032_agent_lessons`; `lib/agents/store.ts` = 1,212 lines (Supabase + JSON-file fallback) |
| Triggering today | `app/api/cron/tasks/route.ts` + `.github/workflows/night-shift.yml` (`*/15 * * * *`), `lib/agents/schedule.ts` (3 presets) |
| HITL today | `orchestrator_sessions.status` gate + `app/api/admin/agents/orchestrate/{,approve}/route.ts`; widget HITL via `app/api/widget/messages/route.ts` (Telegram webhook, secret header) |
| Notifications | `lib/telegram.ts` — **outbound `sendMessage` only**, no inline keyboards, no `callback_query` |
| Audit | `lib/admin/audit.ts` → `admin_actions` table + `data/admin-actions.json`. **There is no `audit_logs` table** (the brief names one that does not exist) |
| Deploy | `render.yaml` — one web service, `starter`, Frankfurt, `npm start`; no worker, no queue, no Redis |
| Search surface | app: 164 files / 19,791 lines; lib: 119 files / 30,230 lines; components: 239 / 40,381 |
| Tests | 42 `tsx` tests in the `npm test` chain (51 test files on disk); 8 agent-related, ~1,300 lines; **no e2e for the orchestrator** |
| Velocity | 392 commits since 2026-09-08 (~7.4/day); ~96k lines in ~7.5 weeks |

**Calibration assumptions for every number below:**

- **1 engineer-day = 6 focused hours**, by one engineer who already knows this repo (i.e. the founder), AI-assisted the way this repo was actually built.
- Includes: tests in the existing `tests/*.test.mts` style, the migration, the docs page, and self-review. Every existing agent feature in this repo shipped with tests; estimates that don't include them would be fiction.
- Excludes: vendor procurement, legal, sales, design exploration, and the second week of debugging that only appears in production.
- "Lean" = it works on the happy path and demos. "Realistic" = it survives a retry storm, a restart, and a hostile commit message.

**Absolute honesty on error bars:** ±40% on each layer. The single largest source of error is not coding — it is the *policy* decisions (what may auto-execute) that have no technical answer and will be re-litigated mid-build.

---

## 3. What actually exists today (this changes every estimate)

This is not a greenfield "add LangGraph" project, because a surprising amount of the target architecture is already here in a simpler form:

1. **A real HITL gate already exists and is unconditional.** `runOrchestrator()` always persists `awaiting_approval`; `shouldRequireApproval()` returns `true` unconditionally, deliberately, with a comment saying a future "auto-run low impact" idea must hit a hard gate, not a setting. Execution has exactly one entry point: `approveOrchestrator()`, with a compare-and-set claim (`awaiting_approval → executing`) so a double click cannot double-spend.
2. **Plans and forecasts are already persisted** as JSONB in `orchestrator_sessions`. The session survives a page reload. What does *not* survive is progress *inside* execution.
3. **Execution is still one synchronous HTTP request.** `executeOrchestratorSession()` is a `for` loop over `plan.steps` inside the approve route (`maxDuration = 120`). With `MAX_PLAN_STEPS = 8` and up to 90s per agent, the tail latency can exceed the route budget. There is no per-step row, no retry, no resume. **This is the real gap the brief calls "stateful orchestration"** — not "there is no state machine".
4. **Agents cannot write anything.** `lib/agents/tools/*` are five read-only fetchers (SEO, links, business metrics, leads, screenshot). `executive.ts` explicitly documents "the model saves nothing and calls no tools; the route gets text, writes `agent_runs`, returns". There is no shell, no git, no DB mutation from an agent. **This is the system's best property and the brief's "execute fixes" silently deletes it.**
5. **Triggers are scheduled, not evented.** A GitHub Actions cron POSTs `/api/cron/tasks` every 15 minutes; the route runs due tasks sequentially with a 90s timeout each. It is already a miniature batch worker with a shared-secret auth path — not a blank page, but not an event bus either.
6. **Telegram is outbound-only for the admin**, with one inbound webhook (`/api/widget/messages`) that validates `X-Telegram-Bot-Api-Secret-Token` with a timing-safe compare. So the *hard* part of Telegram approvals (verified inbound path, secret handling) has a working precedent to copy; the *new* part is inline keyboards and callback idempotency.
7. **The vision is already written and already frozen.** `docs/01-product/AUTONOMOUS_VISION.md` states: Phase = Icebox, "Nothing described here exists in the repository today", plus five explicit unfreeze criteria (§8 returns to these).
8. **Concurrency guards are explicitly one-admin-grade.** `runner.ts` documents that its `findRunningRun` check is "enough for one administrator; with several workers you need an atomic `UPDATE ... WHERE status <> 'running'`". Autonomy makes that a correctness bug, not a note. There is also a JSON-file fallback store that two processes can corrupt (`read → push → rename`), which is exactly what a second worker would do.

**Consequence:** the estimate is not "build an agent platform". It is "make the existing pipeline durable, event-triggered, and policy-governed; and add a retrieval index". That is smaller than the brief implies — and the parts that make it *safe* are larger than the brief implies.

---

## 4. Layer estimates

### Layer 1 — Event bus (agents react to `lead.created`, `deploy.failed`, `file.updated`)

**Reality check first.** "Supabase Realtime or webhook listeners" is the wrong fork in the road, and the difference costs a week:

- **Realtime** (`postgres_changes`) is a websocket for *browsers*. For a server-side consumer you must keep a long-lived Node process alive. On Render's web service that process is your Next server: it restarts on every deploy, may run multiple instances, and holds a connection the plan tier prices by the hundred. You would be paying a websocket dependency for a capability a 2-second poll gives you for free.
- **Outbox table + polling worker** is the honest 80%: durable by construction, replayable, testable locally on JSON files (the repo's existing mode), and restart-safe. It also fixes a *real current defect*: the 15-minute cron window and the 120-second request ceiling.
- **Webhooks** are still needed — but as *producers* feeding the outbox, not as the bus.

**Recommendation:** `events` outbox table → polling worker → router → agent. Use Realtime later only if you need live push into the admin UI.

**Tasks:**

| # | Task | Hours |
|---|---|---|
| 1.1 | Migration 036 `events`: `id`, `source`, `type`, `payload jsonb`, `idempotency_key unique`, `status` (`pending/claimed/done/failed/dead`), `attempts`, `available_at`, `locked_by`, `locked_at`, `causation_id`, `depth`. RLS deny-all + `service_role` grant, matching the existing convention on every current table | 4–6 |
| 1.2 | SQL RPC `claim_events(limit)` using `FOR UPDATE SKIP LOCKED` — PostgREST cannot express this; it must be a function. Plus `complete_event` / `fail_event` (exponential backoff, `dead` after N) | 4–6 |
| 1.3 | `lib/events/bus.ts` — `emit`, `emitWithin`, `claimBatch`, `complete`, `fail`, dedup hash, `depth` guard. JSON-file fallback for tests | 6–8 |
| 1.4 | Ingest routes: `/api/webhooks/github` (HMAC-SHA256 `X-Hub-Signature-256`, timing-safe, mirroring the existing cron-secret pattern) and `/api/events/ingest` (shared secret + schema) | 6–8 |
| 1.5 | Emit calls in 5–6 existing write paths: `api/lead`, `api/widget/lead`, `api/payments/blockbee/callback`, `api/admin/tasks/[id]/run`, `api/admin/leads/update`, payment reconciliation cron | 6–8 |
| 1.6 | Router: `event.type → agent slug / goal template`, per-type rate limit, dedup window, unmapped-type quiet drop | 6–8 |
| 1.7 | Worker process (`scripts/worker.mts`, poll 2–5s, heartbeat, graceful shutdown) + Render background-worker service + env parity | 4–6 |
| 1.8 | Admin visibility: `/api/admin/events` + list/filter/dead-letter view in the existing admin shell | 4–8 |
| 1.9 | Tests: idempotent double-POST → one row; two workers, one claim; retry/backoff/dead-letter; bad signature; router mapping; worker loop on file-mode store | 8 |
| | **Subtotal** | **48–66 h (8–11 d)** |
| | *After de-scoping 1.8 to API-only and folding 1.5 into 1.4* | **≈6–8 days** |

**What makes it 2× worse:** GitHub webhook replay/ordering assumptions, a second always-on service to babysit, and the JSON-file store becoming a second source of truth that silently diverges from Postgres in local tests.

---

### Layer 2 — Stateful orchestration (pause / wait for HITL / resume)

**Reality check first.** The brief says "our Orchestrator is a one-shot prompt" — that is not accurate, and the correction is worth ~3 days. It is already a 4-stage pipeline (plan → forecast → gate → execute) with a persisted session and an unconditional gate. What is missing is **step-level durable execution**: no `orchestrator_steps` table, no per-step status, no retry, no resume after crash, no timers, no policy tiers.

**Tool choice — the honest answer: neither LangGraph nor XState as the backbone.**

- **LangGraph** brings LangChain, its own message/model abstractions, and a checkpointer. This repo's LLM layer (`lib/agents/llm.ts`: OpenRouter → DeepSeek-direct → Vibecode ladder, each tried exactly once) is bespoke and tested. Adopting LangGraph means either adapting the ladder into LangChain wrappers (losing the tested behaviour) or having two model stacks. It also adds significant server-bundle weight to a Next.js route. **Not recommended at this size.**
- **XState v5** is genuinely good for the *transition logic* — but it does not persist your snapshots to Postgres for you, and its delayed transitions are not durable across a process restart. So you still write the persistence layer; XState buys you testability, which you can also get from a pure function.
- **Recommended:** a pure transition function (`next(state, event) → action`) plus two tables. ~200 lines, 100% unit-testable, zero dependencies, and it encodes the guards (budget, step cap, breaker, expiry) in one place you can read in a review.

**Tasks:**

| # | Task | Hours |
|---|---|---|
| 2.1 | Migration 037: `orchestrator_steps` (`session_id`, `step_index` unique, `status`, `attempt`, `started_at`, `finished_at`, `input jsonb`, `output jsonb`, `error`) + `action_policies` (`agent_id`, `action_class`, `tier` `auto/approve/never`, `daily_cap`, `notes`) | 6–8 |
| 2.2 | Pure transition module: `plan → forecast → gate → step(i) → gate(i+1) → done`, guards = max steps, budget ceiling, consecutive-failure breaker, approval expiry, kill switch. Exhaustive transition tests before any wiring | 8–12 |
| 2.3 | Rewrite `orchestrator.ts` around the step runner: create session → plan → forecast → gate; approve **enqueues step 0** instead of executing inline; worker advances one step at a time and persists after each | 12–16 |
| 2.4 | Resume semantics: stale `running` step (heartbeat older than N) reclaimed with `attempt+1`; `attempt > 3` → `failed` with a human-readable cause; idempotency key per `(session, step)` | 6–8 |
| 2.5 | Policy engine: server-side tier resolution per action class, enforced in code not UI; `never` is not overridable by `impact`; caps checked *before* the LLM call | 10–12 |
| 2.6 | UI: session timeline with per-step state, retry/abort, "waiting on you" queue; keep the existing modal contract | 8–12 |
| 2.7 | Tests: transition table matrix, crash-resume simulation, double-approve (extend existing `agents-orchestrator.test.mts`, 309 lines), per-step failure isolation, cap enforcement, kill switch | 10–12 |
| | **Subtotal** | **60–80 h (10–13 d)** |
| | *Realistic after reuse of existing tests/gate/UI patterns* | **≈6–9 days** |
| | *If LangGraph is mandated anyway* | **+3–5 days**, and a permanent second model stack |

**What makes it 2× worse:** deciding "which actions auto-execute" late. That decision, not the code, is the schedule risk — every tier you cannot classify during the build becomes a meeting.

---

### Layer 3 — Vector memory (pgvector over `app/`, `lib/`, audit history)

**Reality check first — the real cost is retrieval quality, not embeddings.** A `vector(1536)` column and a cosine query is an afternoon. An index that makes an agent *better at fixing code* is a multi-week discipline with an eval set, because pure vector search over source code is bad at exactly the queries developers ask ("where is the rate limiter?", "who writes `admin_actions`?"). Hybrid search (Postgres full-text + vector, fused) is mandatory, and that is a second pipeline.

**Cost is a non-issue, which is worth saying plainly:** ~50k lines of app+lib ≈ 2M characters ≈ 500k tokens ≈ **$0.01 per full re-index** with a small embedding model, and ~30–50 MB of storage for ~5k chunks. If embedding cost is a concern in a planning meeting, the meeting is more expensive than the index.

**Also note:** the brief says embed `audit_logs`. There is no `audit_logs`. The real sources are `admin_actions` (who did what) and `agent_runs` + `agent_lessons` (what the agents produced and what the human rejected). Embedding *summaries of incidents and rejected proposals* is more valuable than embedding raw audit rows, and each summary costs an LLM call — budget it.

**Tasks:**

| # | Task | Hours |
|---|---|---|
| 3.1 | Migration 038: `create extension vector`; `code_chunks` (path, symbol, start/end line, content, `content_hash`, `embedding`, `commit_sha`), `memory_items` (kind, text, `embedding`, `provenance jsonb`, `outcome_label`, `expires_at`); HNSW indexes; RLS deny-all | 4–6 |
| 3.2 | Chunker for TS/TSX: regex over `export function|const|class` + JSDoc block + JSX boundaries, deterministic, golden-file tests. This is where the surprise lives (path aliases, template literals, generated files) | 10–12 |
| 3.3 | Embedding pipeline: hash-diff incremental, batched, concurrency-limited, cost meter, `--dry-run`, idempotent re-runs | 8 |
| 3.4 | Incident/decision ingestion: summarize `agent_runs` + `admin_actions` into memory items (LLM summary, capped, provenance attached) | 8 |
| 3.5 | Retrieval: `search_code()` + `search_memory()` with hybrid BM25/vector + RRF, filters by path/kind, provenance headers | 8 |
| 3.6 | Wire into `orchestrator` and `executive` prompts: top-k, token budget, **every chunk wrapped in `wrapUntrusted`** (the repo already has the primitive and a prompt-injection skill; retrieval is a new injection surface) | 4–8 |
| 3.7 | Reindex trigger: on `push` event from Layer 1, or nightly; full vs incremental | 4 |
| 3.8 | **Eval harness**: 30–50 golden questions with expected paths, measure hit@5 and answer-quality delta vs no-retrieval. Without this number you cannot say the layer worked | 12–20 |
| 3.9 | Tests: chunker determinism, retrieval on fixtures, cost ceiling, no `.env`/secret leakage into chunks | 6–8 |
| | **Subtotal** | **64–80 h (11–13 d)** |
| | *Demo-grade (3.1–3.2 + naive top-k, no eval, no hybrid)* | **2–3 days** |
| | *Recommended realistic scope (code chunks + incident memory + eval)* | **7–11 days** |

**What makes it 2× worse:** skipping the eval. Then every future prompt change is judged by vibes, and the index quietly rots as `app/` and `lib/` change. A stale index is worse than no index — it produces confident, wrong context.

**Honest ordering note:** if you build only one half of this layer, build **memory of outcomes** (incidents, rejected plans, fixes) before **code chunks**. The model can already read code in the dev loop; nobody else remembers what happened last month.

---

### Layer 4 — Autonomous cron + 1-click HITL (Telegram)

**Reality check first.** Two-thirds of this exists: the cron tick, the approval gate, the Telegram sender, and a verified inbound webhook. What is missing is (a) anything that *detects* an anomaly, (b) inline keyboards / callback handling, (c) the safety envelope, and (d) any action executor. The last one is where the project's real risk sits.

**Tasks:**

| # | Task | Hours |
|---|---|---|
| 4.1 | Worker hosts the autonomy loop (reuses Layer 1.7); schedule + jitter + "one run at a time" | 4 |
| 4.2 | Detectors — start with 3 that need no new infrastructure: (a) `task_runs` failures / stale `next_run_at`, (b) `payment_intents` stuck past N minutes, (c) failed webhooks / agent run failure-rate spike; each: threshold, dedup key, evidence snapshot | 12–18 |
| 4.3 | Incident → plan: build an evidence object, call the existing `runOrchestrator()` with a **deterministic goal template** (LLM never invents the trigger), attach evidence to the forecast | 6–8 |
| 4.4 | Telegram approvals: inline keyboard with signed `callback_data`, `answerCallbackQuery`, `editMessageText` after decision, dedupe on repeated callbacks, expiry, chat-id allowlist, fallback to admin UI | 12–16 |
| 4.5 | **Safety envelope**: global `AGENTS_AUTONOMY_ENABLED`, daily USD/token caps per agent and global, max proposals/hour, causation-depth cap, loop breaker on duplicate payload hashes, spend accounting table, kill-switch button | 12–16 |
| 4.6 | Autonomy dashboard: last 24h proposals, approvals, rejects, cost, dead letters, "pause everything" | 8–12 |
| 4.7 | Tests: detector fixtures, callback idempotency, cap enforcement, kill switch, e2e in dry-run mode | 14–16 |
| 4.8 | *Optional* — PR-only "fix" execution via a scoped GitHub App (branch, commit, PR, CI wait, auto-revert on red): **+5–8 days**, and it is the only action path I would approve today | 40–64 |
| 4.9 | *Not estimated* — direct production writes (DB updates, deploys, deletes). See §6.3: I recommend never building this without a staging environment and a tested rollback per write path | — |
| | **Subtotal (4.1–4.7)** | **68–90 h (11–15 d)** |
| | *Realistic* | **8–12 days** |
| | *With PR-only execution* | **+5–8 days** |

**What makes it 2× worse:** the first detector that fires 40 times a day. Threshold tuning is unbounded work; cap it at three detectors and one week of tuning, and treat "too noisy" as a reason to delete the detector, not to tune it.

---

## 5. Consolidated plan

| Phase | Content | Days | Depends on |
|---|---|---|---|
| 0 | Safety envelope first (caps, accounting, kill switch) — do **not** defer this to the end | 2–3 | — |
| 1 | Event outbox + worker + 2 ingress routes + router | 6–8 | 0 |
| 2 | Durable step execution + policy tiers | 6–9 | 1 |
| 3 | Telegram 1-click approvals | 2–3 | 2 |
| 4 | 3 detectors + incident→plan + dashboard | 5–7 | 1,3 |
| 5 | Vector memory (code + incidents) + eval | 7–11 | 1 |
| 6 | Hardening: crash tests, load, security review, runbook, docs | 4–6 | all |
| | **Total** | **32–47** | |

**Critical path:** safety envelope → outbox/worker → durable steps → policy tiers → Telegram approve. Vector memory is parallelizable and **lowest priority** (§4.3).

**Calendar translation:** at ~60% of a normal workweek on this project (client work and sales take the rest), 32–47 focused days is **2.5–3.5 months**. During that time nothing else ships except maintenance.

---

## 6. Risk register

Ranked by (probability × damage). Every one of these is a *known* failure mode of event-driven agent systems; none is exotic.

### 6.1 Infinite loop / event cascade — **probability high, damage high**

An agent action emits an event that triggers an agent that emits another. Classic shape: `deploy.failed` → diagnostics agent runs → its report write emits `agent_run.completed` → a "quality" agent reacts → proposes a fix → fix emits `deploy.requested` → fails again.

*Mitigations (all required, none optional):* `causation_id` + `depth` on every event with a hard cap (3); idempotency key = hash(type, entity, minute-window); per-type token-bucket; loop breaker that disables an edge after N cycles in an hour; and **the LLM never chooses whether to emit** — emission is a deterministic side effect of a named action. Detection: duplicate payload hash within window, and a daily "top event edges" report.

### 6.2 API cost explosion — **probability high, damage severe**

Current LLM ladder has **no budget accounting at all**. An orchestrator run costs roughly plan (~900 out) + forecast (~700 out) + N steps × (~1.4k out + several thousand in) ≈ **$0.01–0.03** on a cheap model. A storm at 1 event/second × 3 calls each is millions of calls/day — **thousands of dollars overnight**, on keys that are also used by the client-facing widget. The widget shares the same provider ladder, so an agent storm can take the *revenue-facing product* down by exhausting the key's balance.

*Mitigations:* a `llm_spend` table written before every call with a pre-flight cap check; global daily USD cap; per-agent cap; vendor-side spend limit as the last line of defence; concurrency 1 per agent; and a hard rule that autonomy traffic and widget traffic use **different API keys**.

### 6.3 Breaking production — **probability medium today, severe; near-certain if "execute fixes" is built naively**

Today agents physically cannot write: five read-only fetchers, no shell, no DB mutation. Every "execute a fix" feature deletes that property. Specific hazards already visible in the code:

- `service_role` is the only DB identity in the app — it bypasses RLS on every table, i.e. an autonomous writer gets **DDL-adjacent blast radius** with no least-privilege boundary.
- `lib/agents/store.ts` writes JSON files transactionally by `read → push → rename`; two processes (web + worker) on the same file will lose writes.
- `runner.ts`'s running-run guard is documented as one-admin-grade; two worker replicas double-execute.
- Render's `autoDeploy: true` means every merge restarts the worker, mid-step.

*Mitigations:* PR-only execution for code (never direct file writes); a dedicated least-privilege DB role for agents (no DELETE/DDL); staging Supabase project for the first month; a tested rollback for every write path *before* that path becomes automatable; and a hard "no auto-execute on payment, customer messaging, deletion, migration" rule.

### 6.4 Prompt injection through events — **probability medium, damage high**

Commit messages, log lines, error strings, lead-form text and email bodies are attacker-controlled and now flow directly into planning prompts. The repo has the right primitives (`wrapUntrusted`, `oneLine`, a prompt-injection skill) but retrieval (§4.3) and event payloads are **new** injection surfaces: a retrieved document can carry instructions, and a payload can imitate the goal block.

*Mitigations:* wrap and label every payload and every retrieved chunk; never let payload text select a tool or a tier; keep the server-side tool allowlist (already the design); treat "can write to the repo" as a trust boundary equal to "can write to the DB".

### 6.5 Silent failure / observability gap — **probability high, damage medium-high**

There is no error pipeline, no 5xx spike detection, no alerting baseline, and `logSystemEvent` silently no-ops if Supabase is not ready. An autonomous loop that fails quietly 200 times looks exactly like one that is idle. Today's failure mode is "nobody clicked run"; tomorrow's is "the worker has been crash-looping since Tuesday".

*Mitigations:* heartbeat with a "0 proposals in 24h" alert; dead-letter alert to Telegram; worker start/stop events; a "last successful autonomous action" widget. Part of Phase 0.

### 6.6 False causality → trust collapse — **probability medium, damage medium**

A deploy correlates with an error spike without causing it; the agent confidently proposes a revert. One wrong confident fix at the wrong moment costs more trust than ten correct ones earn. *Mitigation:* evidence thresholds, verification windows, a bias toward reversible actions, and language discipline in the approval card ("correlated", not "caused").

### 6.7 One-click approval as a new auth surface — **probability medium, damage high**

A Telegram approval button is authorized by possession of a chat. Forwarded messages, a shared team chat, a lost phone, or a replayed `callback_query` all become production authority. *Mitigations:* signed `callback_data` (HMAC, short TTL, single-use), chat-id allowlist, `answerCallbackQuery` + idempotent state transition, a second confirm step for the `never`-tier actions, and audit of **both** the press and the effect.

### 6.8 Fixed cost vs variable revenue — **probability certain, damage medium**

One more always-on worker, a vector index, and a policy engine are fixed monthly costs plus on-call attention, against revenue that currently fits on one page. *Mitigation:* the lean slice in §7 adds one background worker and nothing else.

### 6.9 Vendor and model drift — **probability medium, damage low-medium**

LangGraph, pgvector versions, Realtime plans, and model names all move. The existing bespoke ladder is provider-agnostic and tested; every new framework is a new upgrade treadmill with one maintainer.

### 6.10 Scope creep into product promises — **probability high, damage high (commercial)**

`AUTONOMOUS_VISION.md` explicitly forbids promising this capability. The cheapest way to lose a client is a sales deck that describes a system that does not exist yet, followed by a build that lands three months late.

---

## 7. The honest 80/20 slice (8–11 days)

If one thing gets built, build this — it delivers most of the *perceived* capability with none of the autonomous write risk:

1. **Safety envelope** (2–3 d): spend accounting, caps, kill switch, heartbeat alert.
2. **Event outbox + one worker** (4–5 d): replaces the 15-minute GitHub Actions polling with a durable, retryable, restart-safe loop — and independently **fixes a real current defect** (120s request ceiling, no retry, no dead letter, no replay).
3. **Telegram 1-click approval for the existing orchestrator gate** (2–3 d): turns an admin-panel-only approval into a phone action. Zero autonomy added; the gate stays unconditional.

What you get: "our system notices X, drafts a plan with a forecast and a cost, and pings my phone where I approve or reject with one tap — and every action is capped, logged, and can be paused." That is a *true* sentence, demoable in a sales call, and it is the believable version of the vision.

What you deliberately do **not** get: event-driven autonomy, vector memory, self-execution. Which is fine, because those are the parts nobody can verify in a demo anyway.

---

## 8. Brutal honesty verdict

### Is it worth building now? **No.**

**The argument, in the order that matters:**

1. **You are pre-revenue-at-scale, and this builds capacity you have no queue for.** The bottleneck is ten paying clients, not "agents that notice things". Every one of the 32–47 days is a day not spent on outbound, onboarding, and the two products that actually convert (`/voice`, the concierge widget). At typical retainers for this market, one closed client is worth more in year one than the entire autonomy program's demo value.
2. **This has no customer, by construction.** Autonomy cannot be demoed without production access, and it cannot be sold to an SMB that is still deciding whether an AI concierge is worth $500/month. The demand signal that would justify it — "our ops break at night and we'd pay to not be paged" — comes from clients you do not have yet. Building before that signal is speculative infrastructure.
3. **Your own documentation already reached this conclusion**, in writing, with thresholds: `docs/01-product/AUTONOMOUS_VISION.md` freezes this at "Icebox", states nothing described exists, and lists five unfreeze criteria — revenue covering always-on run-rate, measured approval volume, tested rollback per write path, an observability baseline, and a known cost per autonomous action. **Not one of the five holds today.** I independently reproduced those criteria from the code before reading them; the fact that they match is the strongest evidence in this document.
4. **The risk profile is inverted from your current business.** Today a bug in the admin panel costs an evening; an autonomous writer with `service_role` can cost a client relationship and a database. You are one person with no on-call rotation, no staging environment, and a single Render service. Autonomy converts "the founder is the bottleneck" into "the founder is the pager".
5. **The engineering is genuinely not the hard part** — and that is the trap. Every layer here is a known pattern with a known shape; a competent AI-assisted build gets through it. The hard part is the ~40% that is policy, rollback, and evaluation, and that work is invisible in a sprint demo and endless in review.

**What is actually worth doing, ranked:**

1. **Sell the thesis, build later.** The document exists and is good. Turn §1 of this estimate into a price: *"self-healing operations — governed, audited, 6-week engagement, $15–25k"*. If a client buys it, they fund the R&D and you build it against a real workload. If nobody buys it, you just learned that in a week instead of a quarter. This reverses the funding direction, which is the single highest-leverage decision available here.
2. **Build the 8–11 day slice (§7) — but only if you can name the account or renewal it protects.** It is defensible on its own merits because it fixes real defects in the existing cron path and removes a real friction (approving from a desk).
3. **Build the safety envelope regardless**, even before the slice. Cost accounting and a kill switch protect the *existing* widget LLM traffic; they are cheap and they are never easier than they are now.
4. **Everything else: defer.** Vector memory last (lowest value per day, §4.3). LangGraph: do not adopt. Kafka: no volume, no need. Pinecone: pgvector is enough at this size.

**What would make me reverse the verdict** (all of these, in order — do not shortcut):

- **10 paying accounts** and MRR covering at least 10× the added always-on infrastructure.
- **A measured baseline**: 30+ days of orchestrator sessions with an approval rate, a rejection taxonomy, and the actual cost per run — currently there is history infrastructure but no measured numbers to plan against.
- **At least 3 incidents per month that a human actually handled manually**, so the first autonomous action targets a real, recurring pain instead of an imagined one.
- **A tested rollback** for the first action class you intend to automate, exercised in production at least once by a human.
- **A staging environment** with a least-privilege DB role. Building autonomous writes against the production `service_role` is the one decision I would call engineering malpractice at this size.

**The one-sentence version:** the vision is sound, the estimate is 32–47 days plus a permanent operational burden, the codebase needs roughly a week of real work to get the *credible* version — and right now the same week is worth more spent on finding the next paying client than on teaching the system to find its own work.

---

## Appendix A — file-level touch list (for whoever does the estimate review)

**Layer 1**
- new: `supabase/migrations/036_events.sql`, `lib/events/{bus,router,types}.ts`, `app/api/webhooks/github/route.ts`, `app/api/events/ingest/route.ts`, `scripts/worker.mts`
- modified: `app/api/lead/route.ts`, `app/api/widget/lead/route.ts`, `app/api/payments/blockbee/callback/route.ts`, `app/api/admin/tasks/[id]/run/route.ts`, `render.yaml`, `.env.example`, `package.json`

**Layer 2**
- new: `supabase/migrations/037_orchestrator_steps.sql`, `lib/agents/state-machine.ts`, `lib/agents/policy.ts`, `lib/agents/step-runner.ts`
- modified: `lib/agents/orchestrator.ts` (693 lines — the bulk of the rewrite), `lib/agents/store.ts` (1,212 lines), `lib/agents/types.ts`, `app/api/admin/agents/orchestrate/approve/route.ts`, `components/agents-panel.tsx`, `tests/agents-orchestrator.test.mts`

**Layer 3**
- new: `supabase/migrations/038_vector_memory.sql`, `lib/memory/{chunker,embed,index,search}.ts`, `scripts/reindex.mts`, `tests/memory.test.mts`, `tests/retrieval-eval.test.mts`
- modified: `lib/agents/executive.ts`, `lib/agents/orchestrator.ts`, `.env.example`

**Layer 4**
- new: `lib/autonomy/{detectors,incident,approvals,budget}.ts`, `app/api/telegram/callback/route.ts`, `app/api/admin/autonomy/route.ts`
- modified: `lib/telegram.ts` (55 lines — add inline keyboard), `lib/admin/audit.ts`, `app/admin/(panel)/agents/page.tsx`, `.github/workflows/night-shift.yml` (retire or repurpose)

## Appendix B — what I would explicitly not build

| Candidate | Why not |
|---|---|
| **LangGraph** | Duplicates the existing tested provider ladder; adds a second source of truth for execution order; bundle weight in a Next.js route. The persistence you need is two tables, not a framework. |
| **Kafka / Confluent** | The event volume here is dozens per day. A Postgres table with `SKIP LOCKED` is the same capability at zero new vendors. |
| **Pinecone** | pgvector is already available in the database you pay for; the corpus is ~50k lines, not 50M documents. |
| **Supabase Realtime as the bus** | It is a browser push mechanism. A server consumer needs a long-lived process on a plan tier that prices connections, and it still needs a worker. Same worker, more dependency. |
| **Supabase Edge Functions as the worker** | Wrong shape for a long-running poller (wall-clock limits, cold starts, Deno runtime divergence from the repo's Node code). Fine for a webhook ack; not for the loop. |
| **Direct autonomous DB/deploy writes** | No staging, no rollback, one `service_role`, no on-call. PR-only, or nothing. |
| **Auto-executing "low impact" plans** | The existing code already refuses this on purpose (`shouldRequireApproval()` returns `true` unconditionally, with a comment explaining that a future "safe" path must hit a hard gate). Do not regress that. |
