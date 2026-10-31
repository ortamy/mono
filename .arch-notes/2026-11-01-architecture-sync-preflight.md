# Pre-flight — Automated sync of `ARCHITECTURE.md`

**Date:** 2026-11-01
**Phase:** 1 — feasibility only. **No code was written and no files changed except this report.**
**Method:** read the document and the repo; `git` history; counted what the document claims and compared with what the repository actually contains.

**Read the verdict in §6 before the estimates in §5.** The numbers only mean something in context.

---

## 0. TL;DR

| Question | Answer |
|---|---|
| 1. How big is `ARCHITECTURE.md`? | **66,954 bytes / 681 lines / 5,869 words** (~12–18k tokens — Cyrillic tokenizes badly). It **doubled in the last commit**: 442 → 681 lines. |
| 2. Commits per week? | **~58/week averaged over the repo's life** (445 commits in 7.7 weeks), but the real current rate is **~100/week** (427 commits in 30 days). Last two weeks: **143 and 221**. Median 11/day, peak **81 in one day**. |
| 3. What goes out of sync? | **The counts.** Not the prose, not the paths, not the rationale — the *numbers*. Every traversal-derived count (all six in the TL;DR, all of §5) is wrong, and **was already wrong when the "docs alignment" commit wrote it**. Second area: **§5 schema**, frozen at migration `023` while the repo is at `046` (9 tables missing). |
| 4. Script or LLM agent? | **Deterministic `tsx` script.** Not TypeScript-AST (wrong tool — see §5.2) and not an LLM writer *now* (§5.3). The LLM version **still needs the deterministic census as its grounding layer**, so the script is a prerequisite, not an alternative. |
| 5. Worth building now? | **The checker: yes — ~1 engineer-day.** The auto-writer: **no — 4–6 days**, and it would reproduce the exact bug it is meant to fix. |

**Root cause, in one sentence:** the document was written by a model that can *read* code (its paths, constants and reasoning are accurate — even the pilot-registry count it could see in one file is right) but cannot *aggregate* code (every single number requiring a directory traversal is wrong). Automation should own what the model cannot do, not compete with what it is already good at.

---

## 1. Current size

| Metric | Value |
|---|---|
| Bytes | 66,954 |
| Lines | 681 (575 non-empty) |
| Words | 5,869 |
| Structure | 8 numbered sections + a migration-protocol appendix + 24 sub-headings |
| Version 1 (2026-10-29) | 429 lines |
| Version 2–4 (2026-10-29) | 442 lines |
| **Version 5 (2026-11-01, `a19d137`)** | **681 lines (+54%)** |
| LLM cost to read it | ~12–18k tokens |
| LLM cost to rewrite it | ~15–20k output tokens; at DeepSeek prices roughly **$0.02–0.04 per run** |

Size is not the problem. A 67 KB document fits in any modern context window. The problem is that 18 of its numbers are load-bearing and wrong.

---

## 2. Commit velocity

445 commits, 2 merge commits, single branch `main`, first commit 2026-09-08. Effectively one actor committing linearly.

| Week | Commits |
|---|---|
| 2026-W37 | 18 |
| 2026-W38, W39 | 0 |
| 2026-W40 | 1 |
| 2026-W41 | 24 |
| 2026-W42 | 38 |
| 2026-W43 | 143 |
| 2026-W44 (partial, to Nov 1) | 221 |

| Window | Commits | Normalised |
|---|---|---|
| Whole life (7.71 weeks) | 445 | **~58/week** |
| Last 30 days | 427 | **~100/week** |
| Last 14 days | 370 | ~185/week |
| Last 7 days | 238 | 238/week |

Distribution over 26 active days: mean **16.4/day**, median **11/day**, max **81/day** (2026-10-31). Weekends are the busiest days (Sat 128, Sun 43 — a human workweek pattern this is not).

**Implication:** at ~100 commits/week, a document that describes *counts* has a half-life measured in hours. A daily or per-push sync is the only cadence that keeps up; a weekly one is already pointless.

---

## 3. Where the document actually drifts (evidence)

I compared every checkable claim against the working tree. The results split cleanly into three bands.

### 3.1 Band A — census numbers: wrong, and wrong at birth

| Claim in `ARCHITECTURE.md` | Actual today | Error |
|---|---|---|
| `58 роутов` (route handlers) | **71** | +22% |
| `96 .ts` in `lib/**` | **139** | +45% |
| `76 page.tsx` | **89** | +17% |
| `26 таблиц` | **35** | +35% |
| `24 миграции (000…023)` | **46 files (000…046, 036 absent)** | +92% |
| `37 .mts` tests | **60** | +62% |
| `widget.js … 2713 строк` | **4118** | +52% |
| `widget-agent.ts … 2038 строк` | **1904** | −7% |
| `25 роутов админки, 23 защищены` | **37 admin routes, 35 guarded** (+`login`, `logout` public) | +48% |
| `51 файл` in `content/` | **71** | +39% |
| `24 файла` in `data/` | **28** | +17% |
| `9 файлов` in `content/demos/` | **12** | +33% |
| `10 записей` in `lib/pilot-clients.ts` | **10** — *correct* | 0% |

**The decisive detail: the document was already wrong when it was committed.** At commit `a19d137` — message *"chore: final cleanup, CSP fix, and **docs alignment**"*, 2026-11-01 02:52 — the repo already contained **71 routes, 139 lib files, 89 pages, 46 migrations, 60 tests**, while the same commit's document claimed 58 / 96 / 76 / 24 / 37.

Its own revision note says *«Редакция 2026-10-30: **сверено с кодом** и миграциями 019–022»*. The reconciliation never happened; the numbers are a blend of several older snapshots. For reference, `58 routes` matches the tree exactly at `d856088` (2026-10-29) — i.e. the figures were copied from a state three days and 22 migrations stale, then stamped "verified".

**One control group saves the diagnosis from being "the model just guesses".** The document says the pilot registry holds **10 entries** — and that is exactly right (`PILOT_CLIENTS` in `lib/pilot-clients.ts`: 6 demos + 4 repo clients). The difference is not intelligence, it is **effort of aggregation**: a single array can be counted by reading it; 71 route handlers across 71 directories cannot be counted by looking. The model is reliable on facts *visible in one file* and unreliable on facts requiring a **traversal**. That is the precise boundary automation should cover.

**Consequence for the design:** "make the agent re-verify the document" is not a fix. Self-reported verification by an LLM is precisely the mechanism that produced this. Verification has to be mechanical and observable.

### 3.2 Band B — schema: frozen at migration 023

The document's §5 knows 26 tables and 24 migrations. The repo has 35 tables and 46 migrations. The gap is exact and enumerated — **9 tables created after `023`**:

| Migration | Table |
|---|---|
| `024_bookings` | `bookings` |
| `026_agent_runs` | `agent_runs` |
| `031_orchestrator` | `orchestrator_sessions` |
| `032_agent_lessons` | `agent_lessons` |
| `034_projects_retainers` | `projects`, `retainers` |
| `042_migration_guardian` | `applied_migrations` |
| `043_action_queue` | `action_queue` |
| `044_outreach_mvp` | `outreach_prospects` |

This is not a cosmetic omission, because the document also carries the *migration protocol* that references `042` and `applied_migrations`. **The same file simultaneously asserts that the schema has 26 tables and that a `042` migration exists which created one of the missing tables.** It is internally inconsistent, ~180 lines apart.

### 3.3 Band B′ — falsified "known risks": the expensive kind of drift

§6 and §7 state, twice, that `bookings` does not exist:

> «Ни `events.insert`, ни Google Calendar API, ни **таблицы `bookings`** в репозитории нет»
> «Своих броней система не помнит: два посетителя в разных диалогах могут выбрать одно время»

Both are false. `supabase/migrations/024_bookings.sql` creates `public.bookings` with `bookings_active_slot_uidx` (unique slot per owner + start time) and `bookings_time_valid`; `lib/bookings.ts` implements conflict detection (`slot_taken`), a Supabase path and a `data/bookings.json` fallback; `tests/bookings.test.mts` exists. The doc's "known risk" is an **already-fixed bug**, and its "missing capability" is an **already-shipped one**.

This is the worst failure mode available to a document: it tells the next agent to build something twice, and tells it a solved problem is open. A stale count is annoying; a false negative on existence is a duplicate migration.

Likely mechanism: `lib/booking.ts:17` still carries the pre-024 comment *«хранение броней (таблица `bookings`, следующая миграция)»*. The document inherited a stale **code comment** rather than the code.

### 3.4 Band C — what is *not* drifting (and should therefore not be automated)

| Claim class | Sample | Verified |
|---|---|---|
| File paths | 66 backticked repo paths | **63/66 resolve**; the 3 "misses" are a brace-glob, a method notation, and `supabase/config.toml` (which the doc explicitly says does *not* exist) |
| Code constants | rate limit 10/min pair, 60/min IP, 60/min key | **all exact** (`chat/route.ts`) |
| | admin session TTL 12 h | **exact** (`lib/admin/auth.ts`) |
| | account session TTL 30 days | **exact** (`lib/accounts/server.ts`) |
| | header session cache 20 s | **exact** (`lib/accounts/header-session.ts`) |
| | ICS cache 60 s | **exact** (`lib/integrations/calendar.ts`) |
| Small in-file counts | pilot registry = 10 entries | **exact** (`lib/pilot-clients.ts`) |
| Design rationale | "deny-all RLS is intentional, not unfinished"; guard-chain ordering by cost; why the widget contract is frozen | **sound, unchanged** |

**This is the finding the whole recommendation rests on.** The LLM-authored document is accurate at exactly the things it can *read* (paths, constants, reasoning) and wrong at exactly the things it must *aggregate* (counts, enumerations, cross-references). Those two classes need different tools — and only the second one is failing.

### 3.5 Drift map, by section

| Section | Drift risk | Evidence |
|---|---|---|
| TL;DR (line 20–34) | **critical** — every number here is a census claim | 6/6 wrong |
| §2 folder structure (66–121) | high — embedded counts and file counts | 4/4 wrong |
| §3.1 widget | high — line counts, pilot registry size | 2 wrong |
| §3.2 admin | high — admin route census, workflow list | 2 wrong |
| §4 external APIs | low — mostly behaviour | OK |
| §5 schema (339–410) | **critical** — frozen at 023 | 9 tables missing |
| §6 data flow | medium — includes the falsified `bookings` claim | 1 false |
| §7 invariants & risks | medium — point-in-time assertions | 2+ false |
| Migration protocol (550–663) | low | OK (one placeholder refers to a non-existent `047`) |
| §8 related docs | low | OK |

Rough split of the document's ~24 census claims: **~20 are in §1–§3 and §5** — i.e. two structural blocks, both of which are pure bookkeeping.

---

## 4. What the automation would have to produce

Three distinct output types, with very different difficulty:

1. **Facts** (routes, pages, lib files, tests, migrations, tables, line counts, path existence, constant values) — *fully mechanical*. This is 100% of what is currently wrong.
2. **Enumerations** (the table list, the workflow list, the admin-section list, the task-type list) — mechanical extraction plus a stable ordering convention.
3. **Narrative** (why deny-all RLS, why the guard order is what it is, what the risks are) — *not* mechanical, and currently in good shape.

The proposal should automate 1 and 2, and explicitly leave 3 alone.

---

## 5. Options

### 5.1 Option A — deterministic `tsx` script *(recommended)*

`scripts/architecture-census.mts`:

- walk `app/**/route.ts`, `app/**/page.tsx`, `lib/**/*.ts`, `tests/*.mts`, `supabase/migrations/*.sql`, `content/**`, `data/**`;
- extract table names from `create table` (regex over SQL is sufficient and exact — verified in this investigation: 35 distinct tables, 9 after `023`);
- extract route metadata cheaply: HTTP methods exported, `runtime = 'nodejs'`, presence of `isAdminRequest`/`adminRequestLogin`/`withAdmin` (again verified here: 37 admin routes, 35 guarded, `login`/`logout` public);
- resolve every backticked path in the document and report unresolved ones;
- emit a JSON manifest, and rewrite only the regions of the document marked with HTML comments.

| Task | Hours |
|---|---|
| Census collector (files, migrations, tables, routes, guards) | 6–8 |
| Path + constant resolver with a small allowlist of checked constants | 3–4 |
| Marker refactor of the document (~18 sites; one-time, careful edit) | 3–4 |
| `npm run check:arch` + CI step + test in house style | 4–5 |
| **Total** | **16–21 h ≈ 3 days** |
| **Checker only, no rewriting** (fails CI on drift, human fixes) | **6–8 h ≈ 1 day** |

The one-time cost that buyers underestimate: the document must be edited to accept machine-written regions. That is ~18 surgical edits to a 67 KB Russian document — cheap in hours, expensive in care.

### 5.2 Is TypeScript-AST parsing the right tool? — No, and this matters

The drift is in **enumeration**, not semantics. Counting files needs `fs`, not a parser. Using the compiler API here would be a solution looking for a problem, and it would add a heavy dependency to a repo that deliberately has almost none (`ts-morph` is not installed; `typescript` 5.5.4 is a devDependency only for `tsc --noEmit`).

AST *would* be justified for one thing, and it is not on this document's failing list: extracting exported route-handler signatures, zod schema names, and cross-module call graphs for a generated API reference. That is a different, larger project — flag it, don't fund it now.

**Recommendation:** plain `fs` + regex, `tsx`-runnable, zero new dependencies, matching the existing `scripts/*.mts` + `tests/*.test.mts` conventions.

### 5.3 Option B — LLM agent in the Agent OS (DeepSeek)

**What already exists** (this is more than the question implies):

- `lib/agents/llm.ts` — provider ladder **OpenRouter → DeepSeek direct → Vibecode**, each tried exactly once;
- `lib/agents/{runner,orchestrator,store,schedule,executive}.ts`; `tasks` / `task_runs` / `agent_runs` tables;
- cron: `.github/workflows/night-shift.yml` → `POST /api/cron/tasks` every 15 min with a shared secret;
- HITL: an **unconditional** approval gate (`shouldRequireApproval()` returns `true` by design), with one execution entry point.

So "an LLM agent in the Agent OS using DeepSeek" is not speculative infrastructure — the runtime, the model ladder, the scheduler and the approval gate are all shipped.

**What is missing, and why it is expensive:**

1. **Agents cannot write.** `lib/agents/tools/*` are five *read-only* fetchers (SEO, links, business metrics, leads, screenshot). This is documented as the system's best property in `.arch-notes/2026-10-31-self-evolving-agents-estimate.md` §6.3. An agent that updates `ARCHITECTURE.md` is the **first repo-write path** in the system — a new and much larger trust boundary than "a document is stale".
2. **It would still be wrong, for the demonstrated reason.** The existing document is proof that a strong model with repo access produces confident, wrong counts. An agent rewriting prose would need the census injected as ground truth — i.e. **it depends on Option A anyway**.
3. **Narrative regression risk.** The document's best content (invariants, the deny-all RLS justification, the cost-ordered guard chain, the "calendar is read-only" honesty) is hand-written judgement. A model asked to "update the architecture doc" will happily rewrite it into generic prose that is *less* useful. Unverifiable degradation is worse than a visible wrong number.
4. **Review cost.** Every run needs a human diff review of a 67 KB Russian document. At ~100 commits/week that is not a reviewable artefact; it is a slow drain on the only engineer.

| Task | Days |
|---|---|
| Add a scoped write path + allowlist + audit + rollback | 2–3 |
| Prompt + repo-context gathering + apply/verify loop | 1–2 |
| Deterministic census grounding (i.e. Option A) | 1 |
| Tests + review gate + runbook | 1–2 |
| **Total** | **5–8 days**, plus a permanent new write surface |

### 5.4 The sequencing that actually follows from the evidence

> Option A is not the cheap alternative to Option B. **Option A is a component of Option B.**

Build the census first; it is the only part that is currently broken, it is verifiable, and it is the ground truth any future LLM step would need. Revisit the LLM half only if *narrative* drift appears — which, on this evidence, it has not.

---

## 6. Verdict

### Is this worth the engineering time now?

**Split answer: the checker is worth ~1 day; the auto-writer is not worth 5–8.**

**Why the checker is worth it:**

- **The document is used as agent onboarding context**, not as decoration. `PROMPT_PROJECT_READER.md`, `HANDOFF.md`, `lib/tool-policy.ts` and the `docs-page-update` skill all point at it; it is the file an agent reads to learn *what exists*. A stale census is not a typo, it is **misinformation delivered to the next agent** — and the `bookings` case shows it will be acted on.
- **The failure is structural, not careless.** The document was written by an agent that cannot count, and committed under a message claiming verification. Manual upkeep has had **5 attempts and a 0% accuracy rate**. There is no discipline available that fixes this.
- **The cost is now measurable and bounded**: ~1 day buys a CI check that makes every one of the 20 wrong numbers visible at the moment they rot, forever.
- **Cost of not doing it compounds** with commit velocity: at ~100 commits/week the drift window is hours, and each misleading claim costs an agent-hour or worse (a duplicate migration cannot be undone — the repo's own rule is "applied migrations are never edited").

**Why the auto-writer is not worth it yet:**

- It is the most expensive option (§5.3), it introduces the system's first repo-write path, and the one thing it is supposed to fix — miscounted facts — it is demonstrably bad at.
- The narrative it would rewrite is currently the *good* part.
- At ~100 commits/week, a document that auto-rewrites itself 3–5 times a day becomes noise nobody reviews. **A document that is 100% correct on facts and touched by a human rarely is more trustworthy than one that is auto-rewritten constantly and reviewed by nobody.**

### The 80/20 slice (~1–1.5 days)

1. **`scripts/architecture-census.mts`** — collect and emit `{routes, pages, lib, tests, migrations, tables, adminRoutes, guarded}` JSON; also list unresolved backticked paths. *(6–8 h)*
2. **`npm run check:arch`** — compare the manifest against the numbers currently in the document; non-zero exit on drift. Wire into `ci.yml` as a **non-blocking** job first, blocking after one clean week. *(3–4 h)*
3. **Split the document's contract.** This is the cheap architectural fix and the most valuable line in this report: **a document that contains numbers will always drift.** Move the ~20 census values into a generated block (`<!-- census:start -->…<!-- census:end -->`, or a separate `ARCHITECTURE-FACTS.md` that §1 links to), and let `ARCHITECTURE.md` keep only invariants, rationale and flows — the parts that have never drifted. The script then owns 100% of the perishable content and the human owns 0% of it.
4. **Fix the two false claims now, by hand** (`bookings` exists; the double-booking risk is closed). These are actively harmful today and do not need a project to correct.

### What I would explicitly not build

| Candidate | Why not |
|---|---|
| LLM auto-rewriter of the whole document | 5–8 days, new write path, reproduces the observed failure, degrades irreplaceable prose |
| TypeScript-AST-based extractor | The drift is enumeration, not semantics; `fs` + regex is exact here and adds no dependency |
| Nightly cron job in the Agent OS | The checker is a 300 ms script; a scheduled agent is infrastructure for a task that fits in CI |
| Auto-rewrite with no review | Turns a wrong document into a wrong document that also churns; review cost lands on the only engineer |
| Rewriting `HANDOFF.md` (58 KB) the same way | Out of scope for Phase 1 — but note it was modified in the *same* "docs alignment" commit and almost certainly carries the same stale numbers |

### What would change the verdict

- **The narrative starts drifting** (rationale going stale, not just counts) — then the LLM half becomes justified, grounded on the census from step 1.
- **A real consumer needs it**: a hosted/published architecture page, or an agent that must reason about the schema without reading the migrations.
- **The document grows past ~1,500 lines**: at that size a human can no longer review a full regeneration, and section-scoped generation becomes worth it.
- **`docs/` consolidation happens** (129 files, ~32 MB): if the architecture narrative is merged into `docs/02-architecture/`, build the sync for the consolidated target instead of doubling down on `ARCHITECTURE.md`.

---

## Appendix — verification log

Everything in §3 was executed in this session; nothing is inferred.

| Check | Command-level evidence | Result |
|---|---|---|
| Doc size | `Get-Item` / line count | 66,954 B, 681 lines, 5,869 words |
| Doc history | `git log -- ARCHITECTURE.md` | 5 commits, all 2026-10-29 → 11-01 |
| Counts at each doc commit | `git ls-tree -r` at `a19d137`, `d856088`, `5b85ad3` | 71/89/139/46/60 vs claimed 58/76/96/24/37 |
| Routes / pages / lib / tests | recursive file enumeration | 71 / 89 / 139 / 60 |
| Migrations | directory listing | 46 files, `000`…`046`, `036` absent (doc's claim about the gap is correct) |
| Tables | regex over all `.sql` | 35 distinct; 9 after `023` |
| Admin guards | scan of `app/api/admin/**/route.ts` | 37 total, 35 guarded, `login`+`logout` public |
| Path references | resolve 66 backticked repo paths | 63 resolve; 3 benign |
| Code constants | grep in owning files | 5/5 exact (10-60-60/min, 12 h, 30 d, 20 s, 60 s) |
| `bookings` claim | `024_bookings.sql`, `lib/bookings.ts`, `tests/bookings.test.mts` | exists, with unique slot index and conflict handling → doc claim false |
| Pilot registry | `PILOT_CLIENTS` in `lib/pilot-clients.ts` | **10 entries — doc correct** (control case) |
| Velocity | `git log --since` windows | 445 total; 58/wk life; 100/wk last 30 d; peak 81/day |
| Existing agent runtime | `lib/agents/*`, `night-shift.yml`, `package.json` | DeepSeek ladder + orchestrator + cron shipped; tools are read-only |
