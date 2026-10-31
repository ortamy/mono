# mono. Agentic Enterprise (Vision 2027)

> Internal whitepaper. This document describes where `mono.` is going and how we
> intend to serve enterprise customers. It is not a public landing page.
>
> Positioning foundation: [AGENTIC_POSITIONING.md](../AGENTIC_POSITIONING.md).
> Current market focus: [TARGET_AUDIENCE.md](TARGET_AUDIENCE.md).
> Commercial packaging: [PRICING.md](PRICING.md).

## Executive Summary

`mono.` started as a way to give small clinics and boutique hotels a reliable
AI employee: one agent, one website, one booking calendar, a measurable result.
That model proved the economics of autonomous work at SMB scale.

Vision 2027 moves the product one tier up. The unit of sale is no longer a
single agent but an **Agentic Operating System**: a multi-agent network in which
specialized agents execute business functions, a Meta-Orchestrator plans across
them, and the human organization collaborates with the network through a
**Human-in-the-Loop** governance model. Humans stop being prompters and become
approvers, reviewers, and policy setters. The system improves itself by
learning from every approval and rejection.

The strategic bet is simple: enterprises do not need one more AI tool. They
need an operating layer that connects the tools they already own and takes
accountable action inside them.

## The Problem

Enterprise companies are drowning in legacy systems and operational overhead.

- **Systems do not talk.** ERP, CRM, ticketing, HRIS, finance, and internal
  knowledge live in separate silos. Every cross-functional request becomes a
  manual relay between five humans and four dashboards.
- **Operational overhead compounds.** Coordination work — status collection,
  handoffs, approvals, reporting — consumes senior capacity without producing
  customer value.
- **Current SaaS is just dumb tools.** A CRM stores what a human decided. It
  does not decide, prioritize, or execute. Value still depends entirely on
  human throughput.
- **Current AI is just chatbots.** It drafts text and answers questions, but it
  cannot own a task end to end, cannot prove its work, and cannot be trusted
  with a system of record.

The result: enterprises carry the cost of both the legacy stack and a growing
AI line item, while the operational bottleneck stays exactly where it was.

## The Solution: Agentic OS

### A web of specialized agents

Business functions are decomposed into agents with narrow mandates, explicit
tools, and clear success metrics: **Sales**, **QA**, **Finance**, **HR**.

Each agent owns a function boundary instead of a chat window. It reads from
defined systems of record, executes deterministic operations through approved
tools, and reports outcomes. Narrow scope is what makes autonomy auditable:
a QA agent that validates releases is a different risk class from a Finance
agent that prepares invoices, and each gets its own permissions, guardrails,
and evaluation suite.

### A Meta-Orchestrator

Above the agents sits a Meta-Orchestrator that manages work, not conversation:

- **Task routing and decomposition.** It breaks a business goal into tasks,
  assigns them to the right agent, and tracks dependencies across functions.
- **Impact forecasting.** It estimates the expected business impact of a task
  or initiative before execution — cost, cycle time, revenue or risk delta —
  and reports actual versus forecast.
- **Conflict resolution.** When two agents disagree (for example Sales wants an
  exception that Finance policy forbids), the orchestrator escalates with a
  recommendation instead of silently choosing.

### Human-in-the-Loop as the core governance model

HITL is not a fallback for uncertain answers. It is the governance architecture.

- Humans act as **Approvers, not prompters.** They do not write instructions for
  a model; they accept, reject, or modify proposed actions inside a reviewed
  workflow.
- Irreversible actions — payments, contracts, external communication, data
  deletion, production changes — require explicit human approval.
- Every approval is an audit event: who approved, what evidence was shown, what
  the agent proposed, and what policy applied.
- Reversible, low-risk actions can run autonomously inside pre-approved policy
  limits, with full logging and rollback.

### Self-improvement loops

The system improves from human feedback, not from unsupervised self-editing.

1. An agent proposes an action and presents its reasoning trace.
2. A human approves, rejects, or edits it.
3. The feedback is captured as a labeled example, including the reason.
4. Rejected patterns become evaluation cases; recurring corrections become
   proposed policy or tool updates.
5. Updates are reviewed before rollout, and regression suites run against the
   new behavior.

This is the difference between a system that drifts and a system that
accumulates operational knowledge owned by the customer.

## Business Model (High-Ticket)

Enterprise delivery is sold as a program, not a subscription widget. Pricing is
structured around outcome ownership and integration depth.

| Stage | Scope | Price |
|---|---|---|
| Discovery & Audit | Process mapping, system inventory, data-access review, opportunity sizing, risk assessment | $10,000 |
| Implementation & Integration | Agent deployment, orchestrator configuration, system integrations, guardrails, HITL workflows, pilot rollout | $100,000 - $500,000 |
| Retainer & Support | Ongoing operation, evaluation, agent tuning, new agent onboarding, SLA-backed support | $10,000 - $50,000 / month |
| **Phase 3 Upsell** — Self-Healing Operations | Event-driven triggers (GitHub, DB), stateful orchestration, 1-click HITL fix approvals. Add-on only, for a client already live on Agent OS | $15,000 - $25,000 |

Notes for the sales conversation:

- Discovery is a paid engagement with a deliverable (audit report and an impact
  forecast). It qualifies the implementation phase and is not a free pilot.
- Implementation range is driven by integration count and legacy system
  complexity, not by seat count.
- The retainer covers operation and continuous improvement; it is the recurring
  line that reflects the system being live in production.

**Phase 3 Upsell — Self-Healing Operations.** The monetization path does not end
at the retainer. Once an enterprise owns a live Agent OS, the next sale is the
removal of the "someone has to notice" step: agents watch product, database, and
scheduled signals, diagnose the cause, and send a fix to a human's phone for
one-tap approval. It is a 6-week fixed-scope engagement at $15,000 – $25,000,
sold **only as an add-on to an existing deployment** — never as a first
purchase, and never bundled into Discovery or Implementation.

It remains in the icebox: the unfreeze criteria in
[AUTONOMOUS_VISION.md](AUTONOMOUS_VISION.md) gate the build, and the capability
must not be described as available in a sales call before those criteria are
met. What is sold today is the *direction*, priced and scoped, waiting for the
first client whose operations are painful enough to fund it.

## Target Audience

We sell to enterprises with **100+ employees** where coordination cost is
visible and the budget owner can act.

| Role | Primary concern | What the conversation must prove |
|---|---|---|
| **CTO** | Architecture, security, data access, auditability | Deterministic execution, scoped permissions, HITL approvals, logs and rollback |
| **COO** | Operational throughput, cycle time, headcount leverage | Which processes stop being manual, and what the measured delta is |
| **Enterprise Founder** | Strategic differentiation and defensible advantage | That the Agentic OS becomes an owned operating asset, not a vendor dependency |

We do not sell to price-only buyers, to companies without defined processes, or
to anyone who asks for a "fully human-free" organization. Those conversations
are an exit, not a discount.

## What Must Be True by 2027

- **Deterministic execution.** Agents translate intent into validated tool
  calls; critical writes are executed by code, not generated freehand by a model.
- **Proof over promises.** Every autonomous action is traceable, reversible
  where possible, and attributable to a policy and an approver.
- **Integration surface as the moat.** The value compounds with each connected
  system of record; a competitor can copy a prompt, not an operating history.
- **Governance before autonomy.** Autonomy expands only as fast as approval
  evidence and evaluation coverage justify it.
- **Enterprise-grade trust.** Security reviews, data residency, access control,
  and audit exports are product requirements, not enterprise add-ons.

## Related Documents

- [AGENTIC_POSITIONING.md](../AGENTIC_POSITIONING.md) — positioning, moat, and
  messaging.
- [TARGET_AUDIENCE.md](TARGET_AUDIENCE.md) — current ICP for the SMB segment.
- [OVERVIEW.md](OVERVIEW.md) — what `mono.` is today and where its boundaries
  are.
- [PRICING.md](PRICING.md) — existing plans and implementation packages.
- [AI_AGENT_SPEC.md](AI_AGENT_SPEC.md) — pipeline, tool calling, and HITL
  mechanics for technical evaluation.
- [ROADMAP.md](ROADMAP.md) — delivery sequencing.
