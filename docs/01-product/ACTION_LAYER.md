# The Action Layer: From Analysts to Actors

> Status: **architecture proposal**. Nothing in this document is implemented yet:
> there is no action registry, no approval route and no outbound channel beyond
> the studio Telegram bot. The document defines the contract that the next
> implementation has to satisfy.
>
> Scope: how an Agent OS agent stops being a read-only analyst and becomes an
> actor — while every side effect still passes through a human gate.
>
> Related: [AGENT_GAPS.md](AGENT_GAPS.md) (the first concrete instance,
> `account-actions`, with schema sketch `043`), [AI_AGENT_SPEC.md](AI_AGENT_SPEC.md)
> (what HITL looks like inside the widget),
> [../02-architecture/SYSTEM_MAP.md](../02-architecture/SYSTEM_MAP.md),
> [../02-architecture/DATA_MODEL.md](../02-architecture/DATA_MODEL.md),
> [../03-development/AGENTS.md](../03-development/AGENTS.md) (how agents run today).

## 1. The ceiling of a read-only agent

Today's roster is 22 workers plus one orchestrator, and every tool in
`lib/agents/tools/` is a fetcher: it reads a table, formats a string and returns
it to the prompt. No tool writes to a business table and no tool sends anything
to a client. The last mile is still human — somebody sends the email, updates the
CRM and books the slot.

That is a defensible starting point, but it is also the ceiling. An analyst that
can only produce text is a very expensive search engine: it shortens the work,
it does not remove it. An Agent OS that never writes is not an operating system;
it is a reporting layer with a control plane drawn on top.

The Action Layer removes that ceiling without handing the model a credential.
The rule is structural, not behavioural:

**An agent may propose a side effect. It may never perform one.**

The model's output is a typed intent. A deterministic executor performs the
intent only after a human approves it. Everything in this document exists to keep
that sentence true.

## 2. Concept: the `ProposedAction`

An agent does not "send a Telegram message". It returns a `ProposedAction`: a
small, typed, reviewable object that describes what should happen.

```ts
type ActionType =
  | 'send_telegram'
  | 'send_email'
  | 'update_crm'
  | 'book_appointment'
  | 'update_knowledge';

type ActionStatus =
  | 'pending'    // waiting in the human queue
  | 'approved'   // a human signed off, execution not started yet
  | 'executing'  // the executor took it
  | 'executed'   // the provider confirmed
  | 'rejected'   // a human declined
  | 'expired'    // nobody decided before the TTL
  | 'failed';    // the provider refused after the retry

interface ProposedAction {
  /** Server-generated uuid; the agent never chooses it. */
  id: string;
  type: ActionType;
  /** Opaque id — `client_123`, `account_456` — never an email or a phone. */
  target: string;
  /** Typed arguments for the executor; shape depends on `type`. */
  payload: Record<string, unknown>;
  /** One sentence a human reads in the gate. Not generated prose. */
  summary: string;
  /** What the agent checked: row ids, doc paths, hashes. */
  evidence: Record<string, unknown>;
  /** Deterministic, server-derived; see §5.2. */
  idempotencyKey: string;
  agentSlug: string;
  status: ActionStatus;
  createdAt: string;
  expiresAt: string;
}
```

The minimal JSON form is exactly what the brief asks for:

```json
{
  "type": "send_telegram",
  "target": "client_123",
  "payload": {
    "text": "Maria, your Tuesday 15:00 booking is confirmed.",
    "replyToMessageId": 4821
  },
  "summary": "Confirm Maria's appointment for Tuesday 15:00",
  "idempotencyKey": "telegram:client_123:booking:2026-11-03T15:00",
  "evidence": { "bookingId": "bkg_8841", "slotSource": "bookings" },
  "agentSlug": "support-concierge"
}
```

The agent fills `type`, `target`, `payload`, `summary` and `evidence`. The
server fills `id`, `status`, `createdAt`, `expiresAt` and `idempotencyKey` — the
last two are deliberately outside the model's control.

`payload` is JSON, but it is never free-form prose passed through to a provider.
Each action type has a zod schema in the executor (`text` length, allowed
`replyToMessageId`, allowed CRM fields). Unknown keys are rejected, not ignored.
See [AGENT_GAPS.md](AGENT_GAPS.md) §6.3 for the tool-level version of this
contract (`ToolResult`, `ProposalKind`, `Channel`).

## 3. The Gate: the system pauses

The moment an agent finishes with a `ProposedAction`, the run ends. No side
effect is attempted. The proposal is persisted as `pending` and the run reports
`awaiting_approval` instead of `completed`.

The human gate is the same object rendered in three places:

| Surface | What the human sees | How they decide |
|---|---|---|
| `/admin` → Actions tab | agent, target display name, rendered payload, evidence, risk class, remaining quota | Approve / Reject with reason / Hold |
| Telegram | a message from the studio bot with the same summary and an inline `Approve` / `Hold` button | one tap |
| Client dashboard (`in-app`) | the approved notification, not the proposal | read-only |

The dashboard is the primary surface; Telegram is the fast path for the founder
and the on-call person. Telegram is **not** a second source of truth: the button
calls the same approval endpoint, and the decision is written to the same row.

What the gate must display, always:

- the action type and the resolved human name of the target (the resolver runs
  server-side; the model only ever saw `client_123`);
- the exact outbound payload, rendered, not summarized again by a model;
- the evidence the agent used, so approval is a review, not a rubber stamp;
- the risk class (§5.1) and the remaining daily quota (§5.1);
- for `update_knowledge`, a diff against the current value.

Rules for the decision:

1. **Approve** is a conditional transition: `UPDATE ... SET status = 'approved'
   WHERE id = $1 AND status = 'pending'`. A double click, a retried webhook and
   two admins clicking at once all collapse into one transition.
2. **Reject** requires a reason from a closed list plus optional text. The reason
   is stored and fed back into `agent_lessons`, so the role does not repeat a
   rejected phrasing.
3. **Hold** snoozes without deciding; the TTL still applies.
4. **Edit** is not a silent mutation: an edited payload creates a new revision of
   the proposal, and the edit is attributed to the human in the audit trail.
5. **Expiry** is a decision too. An action nobody approved within the TTL (24
   hours for messages, 7 days for knowledge updates) becomes `expired` and can
   never execute. Stale approvals are the classic incident in agent systems.

Approval of a *plan* is not approval of an *action*. The orchestrator already
pauses for a plan (`lib/agents/orchestrator.ts`, HITL gate); that gate answers
"is this a sensible plan?". The Action Layer answers a different question: "may
this exact message leave the building?". Both gates stay.

## 4. The Execution: only after approval

Execution is a deterministic server function, not a model call. There is no
prompt in the execution path, no retry with a rewritten message and no tool for
the agent to invoke directly.

Proposed layout:

```text
lib/tools/actions/
  types.ts            ActionTool, ActionContext, ToolResult
  registry.ts         ActionType → tool; unknown type = denied
  telegram-sender.ts  send_telegram
  email-sender.ts     send_email
  crm-writer.ts       update_crm
  booking-writer.ts   book_appointment
  knowledge-writer.ts update_knowledge
```

Every tool implements the same contract:

```ts
interface ActionTool<P> {
  type: ActionType;
  /** Zod parse of `payload`; returns INVALID_INPUT instead of throwing. */
  validate(action: ProposedAction): ToolResult<P>;
  /** Resolve recipients server-side, then perform exactly one side effect. */
  execute(action: ProposedAction, ctx: ActionContext): Promise<ToolResult<{ externalId?: string }>>;
}
```

The executor is triggered by the approval route
(`POST /api/admin/actions/[id]/approve`, guarded like every admin route). The
route does not call the model and does not accept a payload from the browser: it
reads the stored proposal, re-validates it against the tool schema and executes
it. The sequence is:

1. Load the proposal and assert `status = 'approved'` and `expiresAt > now()`.
2. Flip to `executing` with the same conditional update (idempotent claim).
3. Resolve the target: `client_123` → chat id / email / CRM record. This is the
   only place PII exists in memory.
4. Call the provider with a timeout (10 s) and a single retry on a 5xx/network
   error. A 4xx is a failure, not a retry.
5. Write `executed` with the provider id, or `failed` with a closed error code.
6. Append the audit event in both cases (§5.4).

A tool returns a `ToolResult` (`{ ok: true, data }` or `{ ok: false, code,
message }`) and never throws — the same convention as the read fetchers in
[AGENT_GAPS.md](AGENT_GAPS.md) §6.1. Fail-closed defaults: unknown `type` →
`FORBIDDEN`; no provider configured → `NOT_CONFIGURED`; duplicate key →
`DUPLICATE`; expired → `expired`, never executed.

`telegram-sender.ts` is the first tool because the only working outbound channel
today is `lib/telegram.ts` (the studio chat). Email and CRM writers stay disabled
until a provider and a sending domain exist; the contract is the same either way.

## 5. Security guardrails

The gate is necessary but not sufficient. A human clicking Approve 200 times a
day will eventually approve something wrong, and a compromised prompt will
eventually propose something plausible. Guardrails are the second line.

### 5.1 Rate limits

Per action type and per target, checked twice: when the proposal is created
(cheap rejection, the agent learns immediately) and again at execution time
(race-safe, because the queue can be drained in parallel).

| Action | Limit | Scope |
|---|---|---|
| `send_email` | **50 per day** (hard cap), 1 per type per 72 h | per account, plus a global daily cap |
| `send_telegram` | 20 per hour, 1 per type per 72 h | per account |
| `update_crm` | 1 per record per 10 minutes | per record |
| `book_appointment` | 1 per slot; slot must still be free | per slot |
| `update_knowledge` | 1 pending revision per account | per account |

Counters live next to the proposal store and are incremented in the same
transaction as the `executing` claim, so two approvals cannot both fit through
the last slot. `ACCOUNT_ACTIONS_DAILY_LIMIT` (default 50) and
`ACCOUNT_ACTIONS_ENABLED` (kill switch) are environment flags, not prompt
instructions. When a limit is hit the tool returns `RATE_LIMITED` and the
proposal is `failed`, not silently dropped — the human sees why.

### 5.2 Idempotency keys

Every proposal gets a deterministic key **derived on the server** from
`type + target + dedupeBucket`, for example
`telegram:client_123:booking:2026-11-03T15:00`. The key is stored under a unique
index, so:

- a retried agent run returns `DUPLICATE` instead of creating a second proposal;
- a retried approval cannot send the same email twice;
- a provider webhook replay resolves to the same `executed` row.

The model never supplies the key. If the model could choose it, a retry with a
freshly invented key would defeat the whole mechanism. For messages the dedupe
bucket is the business event (`booking:<slot>`, `renewal:2026-W44`,
`stage:knowledge`), not a timestamp — a timestamp guarantees a unique key and
therefore duplicate emails.

### 5.3 Data masking: no PII in prompts

The model works with opaque ids and aggregates. PII exists only at the execution
layer, after a human approved a specific action.

| Layer | Sees | Never sees |
|---|---|---|
| Prompt / context | `accountId`, `client_123`, plan, counters, doc paths | email, phone, full name, address, API keys |
| Gate UI | resolved display name, masked destination (`m***@example.com`) | credentials |
| Executor | resolved recipient, full payload | — |
| Audit log | masked destination, payload hash, action id | raw PII, message bodies |

The resolver (id → destination) runs inside the executor. A model that never
receives an email address cannot leak it in a prompt, and a compromised prompt
cannot exfiltrate a contact list it has never seen. Logs follow the same rule:
`admin_actions.details` stores counts, ids and hashes — not text.

### 5.4 Audit trail

Every state transition is written to `public.admin_actions` — the existing table
(migration `003`: `actor`, `action`, `entity_type`, `entity_id`, `details`,
`created_at`), append-only by convention and RLS deny-all with a `service_role`
grant. No second journal.

| `action` | `details` |
|---|---|
| `action.proposed` | `actionId`, `type`, `agentSlug`, `idempotencyKey` |
| `action.approved` | `actionId`, `actor`, `surface` (`admin` / `telegram`) |
| `action.rejected` | `actionId`, `actor`, `reason` |
| `action.executed` | `actionId`, `providerId`, `latencyMs`, `payloadHash` |
| `action.failed` | `actionId`, `code`, `attempt` |
| `action.expired` | `actionId`, `ageHours` |

Write the `proposed` event even when the proposal is later rejected: the audit
answers "what did the agent try to do", not only "what happened". A failed
audit write does not roll back a side effect (it is already done), but it does
raise a metric and marks the run degraded; a silent audit gap is worse than a
failed action. `lib/admin/audit.ts` already provides both the Supabase and the
file-backed path.

### 5.5 Additional rails

- **Deny by default.** The registry is an allow-list of five types. A new action
  type ships with a schema, tests and a rate-limit row, or it does not exist.
- **Risk classes.** A — read-only, no gate (unchanged); B — outbound message,
  CRM write, knowledge write: human approval required; C — payments, plan
  changes, blocking, key rotation, account deletion: **no tool at all**. The
  same A/B/C matrix as [AGENT_GAPS.md](AGENT_GAPS.md) §6.2.
- **Dry run.** `dryRun` is the default for every new agent: proposals are
  created, the gate is exercised, nothing is executed. A role graduates to real
  sends only after a measured review period.
- **Kill switch.** `ACCOUNT_ACTIONS_ENABLED=false` stops execution globally while
  leaving proposals readable. Per-account mute stops one account.
- **Least privilege.** The executor holds the provider credentials; the agent
  runtime does not. A prompt injection can at worst create a proposal a human
  will reject.

## 6. Lifecycle and storage

One append-only proposal table per domain (the `account_actions` instance is
sketched as migration `043` in [AGENT_GAPS.md](AGENT_GAPS.md) §6.5; the Action
Layer reuses that shape rather than inventing a second one).

```text
proposed ──▶ pending ──▶ approved ──▶ executing ──▶ executed
                │            │             └──────▶ failed
                ├──▶ rejected
                └──▶ expired
```

Transitions are one-way except `failed → approved` after a manual retry by a
human. `executing` is a claim with a lease (2 minutes); a crashed executor leaves
the row claimable, not stuck forever. Rows are deleted with their account
(cascade), expired decisions are retained 180 days, and `pending` is never
deleted by a retention job.

## 7. How it fits the current codebase

| Piece | Today | After the Action Layer |
|---|---|---|
| `lib/agents/tools/*` | read fetchers | unchanged, still the only tools the model can call |
| `lib/agents/orchestrator.ts` | plan HITL gate | unchanged; action gate is a second, per-action checkpoint |
| `lib/telegram.ts` | one studio chat, one-way alerts | notification surface for the gate; later, bound client chats |
| `lib/admin/audit.ts` | admin actions + system events | action lifecycle events in the same table |
| `/admin` | overview, HITL sessions, tasks | new Actions tab: pending queue, history, reject reasons |
| `/api/admin/*` | guarded admin routes | approve/reject/retry routes, same guard |
| `agent_runs` | report as the end of a run | run ends with `awaiting_approval` when a proposal exists |

Deliberately **not** in scope: an agent that calls a write tool inline; an
auto-approval mode before measured data exists; sending to a client whose
channel is not bound; payment, plan or deletion actions of any kind.

## 8. Rollout

| Phase | What ships | Exit criterion |
|---|---|---|
| 0 | types, store, gate UI, registry, `dryRun` executor | proposals created and rejected in the queue; zero side effects |
| 1 | `telegram-sender` to the studio chat | one real approved send, audit complete, duplicate click sends once |
| 2 | email + CRM writers with the 50/day cap | domain verified, one client receives an approved message |
| 3 | client-facing Telegram and in-app | chat bound, delivery and mute verified |

The first measured metric is not "actions executed" but **rejection rate** and
**rubber-stamp rate** (approvals faster than the human could have read the
payload). If either degrades, the role returns to `dryRun`.

## 9. Definition of done

- `ProposedAction` is persisted with a server-derived idempotency key and TTL.
- The gate exists in `/admin`, in Telegram and in the client dashboard, and all
  three call the same approval transition.
- Every approved action executes through a deterministic tool; there is no model
  call and no browser-supplied payload in the execution path.
- Rate limits, idempotency, masking and audit have tests, including the double
  click, the duplicate run, the expired proposal and the rate-limited send.
- Kill switch and per-account mute are verified.
- `admin_actions` contains the full lifecycle for every proposal, with no raw
  PII.
- `npm run typecheck` and `npm test` are green.

## 10. Open questions

1. Who is on duty for the Actions queue, and what is its SLA?
2. Which email provider and sending domain do we commit to for phase 2?
3. Does the client see `pending` proposals in the dashboard, or only approved
   notifications?
4. After how many approved sends and what rejection rate do we allow
   auto-approval for a narrow class of low-risk actions?
5. Do we bind Telegram chats to client accounts, or is email enough for phase 2?

Those answers change the rollout, not the contract: an agent proposes, a human
approves, a deterministic executor acts, and every step is audited.
