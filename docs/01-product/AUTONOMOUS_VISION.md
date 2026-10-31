# Self-Evolving Agentic Enterprise (Vision 2027)

> **Phase: Icebox / Future Roadmap.** This is a direction document, not a build
> ticket and not a client commitment. Nothing described here exists in the
> repository today: there is no Kafka, no LangGraph, no vector store, and no
> autonomous write path to production. The current priority is **sales and the
> shipped Agent OS**, and this page exists so the idea is written down once,
> with its boundaries, instead of being re-argued in every planning call.
>
> Product thesis behind it: [ENTERPRISE_VISION.md](ENTERPRISE_VISION.md).
> Today's HITL mechanics: [AI_AGENT_SPEC.md](AI_AGENT_SPEC.md).
> What we actually ship next: [ROADMAP.md](ROADMAP.md).

## Commercial Offer (Icebox / Future Upsell)

> **Status: not built, not sold, not promised.** This section productizes the
> vision for future enterprise conversations. It must never be quoted to a
> prospect as available capability. The unfreeze criteria at the end of this
> document still gate the build, and the price is only named to a client who
> already runs Agent OS Enterprise.

| Field | Value |
|---|---|
| **Product Name** | Self-Healing Operations |
| **Target Audience** | Existing Enterprise Agent OS clients |
| **Price** | $15,000 – $25,000 (Fixed-scope engagement) |
| **Timeline** | 6 weeks |
| **Type** | Add-on to an existing Agent OS Enterprise deployment |

**What it includes**

- **Event-driven triggers** — GitHub and database events (`deploy.failed`,
  `lead.created`, schema and config changes) start work without a human
  clicking "run".
- **Stateful orchestration** — a run pauses at the approval gate, survives a
  restart or a deploy, and resumes mid-plan instead of living inside one HTTP
  request.
- **1-click HITL approvals for fixes** — the proposed fix arrives in Telegram
  with evidence, blast radius, and a rollback path; the founder approves or
  rejects with one tap, and the decision lands in the audit trail.

**Pitch**

> "Stop manually checking logs. Your AI will monitor itself, find bugs, and send
> a fix to your phone for a 1-click approval."

**What the fixed scope honestly covers**

- Three signal sources — GitHub, database, and scheduled checks — not "everything".
- Detection, diagnosis, and a proposed fix card; execution only through the
  existing HITL gate.
- No autonomous writes to production. A code change ships as a pull request,
  never as a direct commit to the production branch.

**Not included**

- New agent roles outside the existing Agent OS catalogue.
- Guarantees of unattended operation or a specific MTTR number.
- Direct database mutation, deploys, deletions, or customer-facing messages
  without an approval step.
- 24/7 on-call. This is a monitoring and proposal capability, not an SRE
  contract.

**Internal note on margin.** The full four-layer build is estimated at 32–47
engineer-days. A 6-week fixed engagement is ~30 working days, so this price
holds only while the scope stays at the first three signal sources and the
action surface stays read-only or pull-request. A request to "fix it directly in
production" re-opens the estimate and the price.

## Why This Document Exists

Three reasons, and none of them is "start building".

1. **Capture the end state once.** The target is a system that notices its own
   operational problems and proposes its own fixes. Writing it down keeps
   architecture, sales, and security conversations aligned on the same picture.
2. **Name the prerequisites.** Most of the distance to this vision is
   reliability work — audit trails, rollback, idempotency, evaluation — not
   model capability. The prerequisites are listed below so they are not
   discovered late.
3. **Define the unfreeze trigger.** "Icebox" without an exit condition becomes
   either a forgotten idea or a scope leak. The criteria to unfreeze are
   explicit in the last section.

## The Concept

A **Self-Evolving Agentic Enterprise** is an agent network that watches the
company's own nervous system — product changes, database events, and logs — and
turns what it observes into proposals: optimizations, fixes, and preventive
actions. It executes only what governance allows, and it learns from every
approval and rejection.

Today's Agent OS is **human-triggered**: a person sets a goal or a schedule,
the Meta-Orchestrator plans, forecasts, waits at an HITL gate, then executes.
The vision keeps that governance architecture and changes the **trigger**: the
system starts the work itself when the environment signals that something is
wrong or worth improving.

The difference is not autonomy for its own sake. It is the removal of the
"someone has to notice" step that currently sits in front of every operational
improvement.

### Signal Sources

| Source | Transport | Example signal | What the agent does with it |
|---|---|---|---|
| **Product changes** | GitHub webhooks (`push`, `pull_request`, `check_run`, `deployment_status`) | A release ships, a migration lands, a config flag flips | Correlate the deploy with error and latency deltas; propose a targeted fix or a rollback |
| **Database events** | Postgres logical replication / triggers surfaced on the event bus | Churn-risk score jumps, invoices fail, usage drops, a lead goes cold | Open a task with context; propose an outreach, a retry, or a plan change |
| **Logs and metrics** | Log/error pipeline (Sentry-style events, structured app logs) | 5xx spike, webhook failures, LLM timeouts, queue backlog | Diagnose, deduplicate against known incidents, propose a remediation |
| **Time** | Autonomous cron | Nightly/weekly review windows | Re-scan for drift, stale tasks, unclosed loops from earlier proposals |

Two constraints on ingestion from day one: **untrusted content stays data**
(GitHub payloads, log lines, and user text are prompt-injection surfaces and
must be wrapped, never executed as instructions), and **every signal is
deduplicated** by an idempotency key so a retried webhook does not create a
second postmortem.

### The Loop

| Stage | What happens | Closest thing that exists today |
|---|---|---|
| **Observe** | Event bus delivers a signal; the router decides which agent domain owns it | Webhook routes, `lib/agents/schedule.ts` |
| **Understand** | Retrieve similar past incidents from vector memory; build a compact, evidence-backed context | `docs/` knowledge base + agent catalog |
| **Propose** | A plan with a forecast: expected impact, cost, blast radius, rollback path | `lib/agents/orchestrator.ts` PLAN + FORECAST |
| **Approve** | Policy engine assigns a tier; low-risk auto-executes, risky actions request a 1-click approval | `awaiting_approval` gate |
| **Execute** | Deterministic tool calls; verification window; automatic rollback on regression | `runAgentReport`, `agent_runs` |
| **Learn** | Outcome and human verdict are stored with the reasoning trace; rejected patterns become evaluation cases | Not built — currently manual feedback only |

The loop is only "self-evolving" in the last two rows, and only within
reviewed policy. The system does not edit its own guardrails.

## Technical Requirements (Future)

These are candidates, not decisions. Each is listed with the reason it would be
needed and the question that must be answered before adoption.

| Capability | Candidates | Why the current stack is not enough | Open question |
|---|---|---|---|
| **Event bus** | Kafka (or Confluent Cloud); Supabase Realtime | Today triggers are request-scoped and cron-limited; there is no durable fan-in, replay, or ordering across many producers | Do we need replay and multi-consumer fan-out at our volume, or is a managed queue sufficient? |
| **Stateful orchestration** | LangGraph | `orchestrator.ts` is a stateless request-scoped pipeline: plan, forecast, gate, execute inside one request. A vision run may suspend for hours waiting on a human, then resume | Who owns checkpoint storage, and how do runs survive deploys and restarts? |
| **Vector memory** | Pinecone; pgvector | Incidents, fixes, and decisions are not retrievable by similarity; every diagnosis starts from zero | Is per-tenant namespace isolation plus a retention policy enough for enterprise review? |
| **Autonomous cron + HITL gates** | Scheduler + server-side policy engine | Cron exists only as three presets (`manual`, `nightly`, `weekly`); approval is plan-level, not policy-tiered by action class | What is the smallest approval surface that still feels like control? |
| **Rule-aware pre-flight** | Hash-pinned copy of `ENGINEERING_RULES.md` + advisory LLM checker | No agent reads the engineering rules before acting; the button-label script exists but CI does not run it, and the rest of the rules rely on review | Does the checker pay for itself per action inside the 90-second run budget, and how do we keep the rules file from being edited to widen its own guardrails? |

What must be true regardless of vendor choice:

- **Idempotency** for every event and every action; retries are normal, not
  exceptional.
- **Audit trail** — actor, evidence shown, proposal, policy applied, approver,
  outcome — exportable.
- **Rollback** for every write path, tested, not just documented.
- **Cost and rate caps** per agent, per tenant, per day, with a global kill
  switch.
- **Tenant isolation** in storage, retrieval, and execution.
- **Evaluation coverage** that grows with autonomy: an action class is not
  allowed to auto-execute until it has a regression suite and a measured
  approval history.

### Event Bus

A durable log is what makes the vision possible at all: multiple consumers
(diagnostics, forecasting, postmortem writer) read the same fact without
coordinating, and a consumer restart does not lose signals. The early
implementation would be small — one topic per signal class, a router service,
and a dead-letter path — but the topology is the expensive part to change
later, so it should be designed once.

### Stateful Orchestration

LangGraph is the leading candidate because the vision needs long-lived runs
with checkpoints, interrupts at approval gates, and resume after a deploy. The
non-negotiable requirement is that the graph remains **data-driven**: the model
proposes a plan, the orchestrator validates it against a tool catalog and
policy, and execution stays deterministic. Nothing in the graph may let a model
call a tool that is not on the approved list.

### Vector Memory

Retrieval is what turns repeated incidents into institutional memory: "we saw
this error class in March, the fix was a cache header, the revert was safe."
The risk is equally clear — stale or poisoned memory producing confident wrong
diagnoses. Requirement: every retrieved item carries provenance, age, and an
outcome label, and retrieval never overrides current telemetry.

### Autonomous Cron + HITL Gates

The scheduler is the easy half. The hard half is the policy engine that decides,
per action class, whether to auto-execute, notify after the fact, or request a
1-click approval. That engine is the product's trust boundary and should be
built before, not after, autonomy expands.

## Human-in-the-Loop Governance

HITL is the governance architecture, not a fallback for uncertain answers. The
vision keeps the same rules that apply today and extends them to self-triggered
work.

| Action class | Example | Gate | Human involvement |
|---|---|---|---|
| **Reversible, low risk** | Restart a stale worker, retry a failed webhook, open an incident note, warm a cache | Auto-execute inside policy limits, full log | Notified afterwards; can undo |
| **Reversible, medium risk** | Deploy a config change, throttle a noisy agent, adjust a retry policy | Auto-propose; **1-click approval** | Approves the card, not the code |
| **Irreversible or external** | Payment, contract, customer-facing message, data deletion, production migration | Explicit approval with rollback plan | Reviews evidence, diff, and blast radius |
| **Policy or guardrail change** | New auto-execute class, new tool permission, new spend limit | Never autonomous | Founder/owner decision, recorded |

Guarantees that do not expire:

- Every autonomous action is attributable to a policy, an approver, and a
  reasoning trace.
- A rejected proposal is a first-class artifact: it becomes an evaluation case
  and a memory entry, not a discarded log line.
- Autonomy expands only as fast as evidence justifies it. The default answer to
  "can this run without a human?" is no until the approval history says
  otherwise.

## Business Value: Zero-Touch Operations

The promise in one sentence: **the system detects a problem, generates the fix,
and asks the founder for a 1-click approval — or simply fixes it, because policy
already said it may.**

### The Scenario

It is 22:40. A release ships, and error rate on one endpoint triples.

1. The GitHub `deployment_status` webhook and the log spike converge into one
   incident on the event bus.
2. The diagnostics agent correlates the deploy window with the error class,
   retrieves two similar past incidents from memory, and identifies the likely
   cause.
3. It produces two plans with forecasts: revert the release (safe, known cost)
   or ship a one-line fix (faster, slightly higher risk). Each card states
   blast radius, expected impact, and rollback path.
4. The founder gets one notification with a **1-click approval** button and
   thirty seconds of reading. No context switching, no log archaeology.
5. On approval, the agent executes deterministically, watches error rate for the
   verification window, and rolls back automatically if the fix does not hold.
6. A postmortem is written with the trace, the verdict, and the measured delta.
   The next incident of this class is cheaper to solve.

The founder spent two minutes. Nobody was paged at night, and nothing irreversible
happened without a human decision.

### What We Sell

| Value | Today | With the vision |
|---|---|---|
| Detection | Someone notices, or the client complains | Agents watch product, DB, and logs continuously |
| Diagnosis | Manual log archaeology | Correlated evidence plus retrieved similar incidents |
| Fix generation | Human writes the change | Agent drafts a plan with impact forecast and rollback |
| Approval | Meetings, chat, unclear ownership | One card, one click, audit record |
| Overnight coverage | Nobody | Policy-bounded agents, human gate for anything risky |
| Learning | Lost in chat history | Outcome-labeled memory and evaluation cases |

This is what "zero-touch operations" means commercially: not the absence of
humans, but the absence of **routine human work** in the detect → diagnose →
fix loop. The founder keeps the decisions that matter and loses the pager.

Three commercial consequences worth stating in a sales conversation:

- **Retainer justification.** A system that finds and fixes issues on its own is
  an operating expense with a measurable delta, not a seat license.
- **Defensibility.** The operating history — incidents, approvals, outcomes —
  compounds and cannot be copied by a competitor with a better prompt.
- **Expansion path.** The same loop that fixes incidents can propose growth
  actions (pricing, funnel, content), which is where the enterprise tier's
  upside lives.

The constraint is trust, not intelligence. Value is delivered only where
evidence, rollback, and audit are real.

## What We Are Not Doing Now

Explicitly out of scope until the unfreeze criteria are met:

- Adding Kafka, LangGraph, Pinecone, or any vector database to the stack.
- Any autonomous write path to production, staging, or client data.
- New infrastructure spend for always-on agents.
- Promising this capability to prospects or writing it into contracts.
- Reframing the roadmap away from sales and the shipped Agent OS.

If a prospect asks about it, the honest answer is: this is our direction, it is
governed by HITL by design, and it is not available today.

## Unfreeze Criteria

Draft thresholds to be ratified in planning. All must hold, not most.

1. **Revenue base** — the current Agent OS has paying retainers that cover the
   run-rate of always-on infrastructure.
2. **Approval evidence** — a meaningful volume of orchestrator runs through the
   approval gate, with a measured approval rate and a documented failure
   taxonomy (not anecdotes).
3. **Reversibility proof** — one-click rollback has been exercised in production
   for every write path the vision would automate.
4. **Observability baseline** — incident detection and verification windows are
   measurable today, before agents are allowed to act on them.
5. **Cost model** — cost per autonomous action and per incident is known well
   enough to price a retainer.

## Risks and Open Questions

- **False causality.** A release correlates with an error spike without causing
  it. Mitigation: evidence thresholds, verification windows, and a bias toward
  reversible actions.
- **Prompt injection through signals.** Log lines and commit messages are
  attacker-controlled text. Mitigation: wrap and label untrusted input; never
  let signal content select tools or permissions.
- **Blast radius of autonomous writes.** Mitigation: tiered approval, caps,
  kill switch, tenant isolation.
- **Always-on cost.** Continuous watching is a fixed cost against variable
  revenue. Mitigation: sampling, event budgets, and per-tenant caps.
- **Overselling "self-evolving".** The phrase invites expectations of
  unsupervised self-modification. Mitigation: keep public language at
  "self-healing operations under human governance".
- **Memory poisoning and drift.** Mitigation: provenance, age, and outcome
  labels on every retrieved memory; retrieval cannot override live telemetry.

Open questions, in priority order:

1. Which single signal source delivers the first credible demo — logs, GitHub,
   or DB events — and what is the smallest honest version?
2. Does the first version need a vector store at all, or does keyword search
   over incidents suffice until volume justifies it?
3. Who approves when the founder is unavailable — and is a delegated approver
   acceptable under enterprise audit?
4. How do we demonstrate value without access to a client's production data
   during a sales cycle?

## Related Documents

- [ENTERPRISE_VISION.md](ENTERPRISE_VISION.md) — the 2027 Agentic OS thesis this
  extends.
- [AI_AGENT_SPEC.md](AI_AGENT_SPEC.md) — pipeline, tool calling, and HITL
  mechanics as they exist today.
- [ROADMAP.md](ROADMAP.md) — what is actually in flight.
- [OVERVIEW.md](OVERVIEW.md) — current product boundaries.
- [AGENTIC_POSITIONING.md](../AGENTIC_POSITIONING.md) — positioning and moat.
- [SYSTEM_MAP.md](../02-architecture/SYSTEM_MAP.md) — current architecture.
