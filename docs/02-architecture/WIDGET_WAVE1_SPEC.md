# AI Concierge Wave 1 — Technical Specification

> **Историческое** (сверено 12.11.2026): спецификация волны 1 от 30.10.2026.
> Канон текущей архитектуры — [CURRENT_ARCHITECTURE.md](CURRENT_ARCHITECTURE.md).
> Читать как контракт волны, а не как описание текущего состояния.

**Status:** Steps 1–8 are implemented and QA-passed; production rollout is pending. Wave 3 adds real confirmed bookings (`lib/bookings.ts`, migration 024, server-side ICS export). See [WIDGET_WAVE1_QA.md](WIDGET_WAVE1_QA.md).
**Date:** 30 October 2026.
**Parent proposal:** [widget-premium-2026-10-30.md](../ux-audit/widget-premium-2026-10-30.md).
**Approved scope:** Foundation + F6 Handoff Theater + F2 Appointment Pass v1 + F1 Booking Canvas (F1a).
**Explicitly out of scope:** F3 Niche Kits, F4 Rich Media, F5 Camera Intake, F7 Concierge Memory, hotel/restaurant booking canvas, calendar write, a full `bookings` table.

This document is the implementation contract. It does not contain product code. It defines the response envelope, the three UI blocks, the action flow, the persistence and idempotency rules, the file-level change map, the test plan, and the rollout plan. After the open decisions in section 12 are confirmed, implementation can start without further design work.

---

## 0. Decisions locked by this spec

These are the recommended defaults. Each one is reversible, but changing it after code starts costs a refactor.

| ID | Decision | Recommendation | Why |
|---|---|---|---|
| D1 | Wave 1 contents | Foundation + F6 + F2 v1 + F1a | Highest visible premium impact with the least new data risk |
| D2 | Booking semantics | **Request only**: `status = requested`; no calendar write | The current system has no `bookings` table and no idempotent busy state; a "confirmed" pass would be dishonest |
| D3 | Canvas modes | `booking`, `beauty`, `auto`, `winery` | They share the service + date + time model; hotel needs inventory, restaurant needs capacity |
| D4 | Confirm transport | `POST /api/widget/chat` with an `action` field | Reuses the existing rate limit, domain/subscription checks, client resolution, HITL, and CORS; no second public endpoint |
| D5 | Persistence | Use `saveLead()` for every booking branch; store `reference` and `idempotency_key` in `landing_leads.payload`; add unique expression indexes in migration 023 | Keeps `landing_leads` as the single lead store; adds dedupe without a second table |
| D6 | Widget version | `/widget.js?v=2`; old cached widgets ignore `ui` and use the text `reply` | The script cannot be force-updated; the server must remain backward compatible |
| D7 | QR payload | Reference + date + time + service as plain text, not a URL | There is no public pass page yet; a dead URL on a pass is worse than no QR |
| D8 | Service selection | Pre-filled from the message or optional `services` in pilot config; free-text fallback | A full service catalog is F3; Wave 1 must not depend on it |
| D9 | Human typing | Not in Wave 1 | Telegram Bot API does not expose the manager's typing state; faking it is a trust breach |
| D10 | Pass privacy | Display masked phone; do not persist full name/phone in the new pass localStorage record | Passes are screenshotted and shared; the lead keeps the full contact |

---

## 1. Scope

### 1.1 In scope

- A versioned UI block protocol: `ui_version`, `ui[]`, server-validated blocks, text fallback.
- Three block types: `booking_canvas`, `appointment_pass`, `handoff`.
- A deterministic booking confirm action inside `/api/widget/chat`; no LLM on slot confirmation.
- A visual date/time canvas for clinic/beauty/auto/winery booking modes.
- An appointment pass with reference, `.ics`, QR, directions, and reschedule/call actions.
- A richer human-handoff state with manager identity (when configured), elapsed waiting time, and calm transitions.
- Micro-interaction polish: message entrance, selection states, pass unfold, feedback placement, mobile viewport.
- Event taxonomy for canvas, pass, and handoff.
- Reference and idempotency persistence in `landing_leads.payload`; regex-safe unique indexes.
- Backward compatibility for old `widget.js` clients and the old `booking_card` / `booking_form` responses.

### 1.2 Out of scope

- A full booking engine, calendar write, holds, cancellation windows, and a `bookings` table.
- Hotel/restaurant availability, room inventory, table capacity, party-size rules.
- Niche home screens, service catalog management, media library, camera upload, returning-visitor memory.
- Dashboard redesign. Wave 1 manager/service fields can be edited in client JSON; the self-serve UI comes later.
- Changing the LLM provider or the agent's prompt/tool set beyond adding the UI payload.
- New fonts, colors, gradients, glow, glass, or emoji.

---

## 2. Architecture overview

```text
Visitor
  │  public/widget.js v2 (Shadow DOM)
  │
  ├─ GET /api/widget/config ──► appearance, mode, manager?, services?, uiV2
  │
  └─ POST /api/widget/chat
        │
        ├─ guards: rate limit → input scan → client resolve → domain/subscription/widget
        ├─ context: mode, accountId, manager, availability, icsUrl
        │
        ├─ message path: Jev → LLM/tools → AgentOutcome
        └─ action path: validate → availability → saveLead → pass
        │
        ├─ UI block builder (server)
        ├─ landing_leads (payload: reference, idempotency_key, slot)
        └─ response: { reply, ui_version, ui[], ...legacy }
```

**Source-of-truth rule.** The server owns slots, validation, reference, and status. The widget owns rendering and local interaction state. The model never emits HTML, URLs, or UI blocks. It may only produce text or tool calls; the server converts validated outcomes into blocks.

**Rendering rule.** The new widget renders blocks only if the payload validates locally. If any block is unknown or malformed, it falls back to `reply` and, when present, the legacy `booking_card` or `booking_form`. It never renders both a pass and a legacy card for the same outcome.

**Compatibility rule.** Every response keeps a complete `reply` string. Old cached widgets must continue to work exactly as today. New fields are additive.

---

## 3. UI block protocol v1

### 3.1 Response envelope

```json
{
  "reply": "Свободное время: 5 ноября, 10:00–17:00. Выберите удобный слот.",
  "ui_version": 1,
  "ui": [
    {
      "type": "booking_canvas",
      "version": 1,
      "id": "bc_demo",
      "props": {
        "mode": "booking",
        "lang": "ru",
        "policy": "request",
        "days": [
          { "date": "2026-11-05", "label": "5 ноября", "slots": [{ "time": "14:00" }] }
        ],
        "generatedAt": "2026-10-30T09:00:00.000Z"
      }
    }
  ]
}
```

| Field | Type | Required | Rules |
|---|---|---|---|
| `reply` | string | yes | Complete human-readable fallback; max 2000 chars; always localized |
| `ui_version` | number | no | Currently `1`; absent means "no blocks" |
| `ui` | array | no | Max 4 blocks; total serialized size ≤ 32 KB |
| `type` | string | no | Legacy outcome (`booking_card`, `booking_form`, `human_escalation`, `waiting_manager`); preserved for old widgets |
| `appointment` | object | no | Legacy booking card field; preserved |
| `status` | string | no | Legacy HITL field; preserved |

Precedence for the new widget:

1. If `ui_version === 1` and `ui` is a non-empty array, render blocks.
2. If the array is empty, malformed, or all block types are unknown, render legacy `type` or `reply`.
3. If a block renderer throws, log a client event, remove that block, and render the remaining blocks; if none remain, render `reply`.
4. Never render a legacy `booking_card` when an `appointment_pass` block is present.
5. Never render a legacy `human_escalation` text bubble when a `handoff` block is present, except for the waiting-state machine.

### 3.2 Common block rules

| Rule | Value |
|---|---|
| Block `type` | allowlist only: `booking_canvas`, `appointment_pass`, `handoff` |
| Block `version` | `1`; unknown version → skip block |
| Block `id` | `[a-z0-9_]{6,64}`; used for dedupe and DOM keys; no PII |
| Strings | length limits per block; no HTML; rendered with `textContent` |
| URLs | only `https:` and `tel:`; validated server-side; no `javascript:`, `data:` except QR PNG |
| Images | only QR data URL in Wave 1; no arbitrary image URLs |
| Localization | block carries `props.lang` (`ru`/`ka`/`en`); widget uses its dictionary for static labels and block `copy` for dynamic wording |
| Colors | widget tokens only; no hex from the server |
| Motion | 120–250 ms, `ease-out`; `prefers-reduced-motion` disables transforms/animations |

### 3.3 `booking_canvas` props

| Field | Type | Required | Rules |
|---|---|---|---|
| `mode` | enum | yes | `booking`, `beauty`, `auto`, `winery` |
| `lang` | enum | yes | `ru`, `ka`, `en` |
| `service` | object or null | no | `{ name, durationMin?, priceText? }`; name ≤ 120, price ≤ 40 |
| `services` | array | no | Max 8; same shape; optional in Wave 1 |
| `days` | array | yes | 1–10 items; `{ date: YYYY-MM-DD, label: string, slots: [{ time: HH:MM, disabled?: boolean }] }`; max 24 slots/day |
| `selection` | object | no | `{ date?, time? }`; echoed on conflict refresh |
| `prefill` | object | no | `{ name?, phone? }`; from the conversation; not from storage |
| `policy` | string | yes | `request` in Wave 1 |
| `generatedAt` | string | yes | ISO timestamp; widget can show a stale hint after 2 minutes |
| `error` | object | no | `{ code: 'slot_taken' | 'no_slots' | 'invalid' | 'handoff', message }`; used on 409 refresh |
| `copy` | object | no | Optional overrides: `title`, `subtitle`, `cta`, `serviceLabel`, `dateLabel`, `timeLabel`, `contactLabel`, `submitLabel`; each ≤ 80 |

Validation:

- `days[].date` must be a valid ISO date and in the future (server time, Tbilisi).
- `slots[].time` must be `HH:MM`; the list is already filtered; `disabled` is only a visual guard, never a trust boundary.
- No slot is accepted from the client without re-validation at confirm time.
- `service` is display-only in the canvas; the confirm action sends the service string and the server re-checks length.

### 3.4 `appointment_pass` props

| Field | Type | Required | Rules |
|---|---|---|---|
| `status` | enum | yes | `requested` in Wave 1; `confirmed` reserved |
| `lang` | enum | yes | `ru`, `ka`, `en`; widget falls back to its current language |
| `reference` | string | yes | `[A-Z]{2,4}-[A-HJ-NP-Z2-9]{4,8}`, no ambiguous characters |
| `appointment` | object | yes | `date` (`YYYY-MM-DD`), `time` (`HH:MM`), `service`, `durationMin?`, `priceText?`, `specialist?`, `address?`, `phoneMasked?`, `notes?` |
| `qr` | object | no | `{ dataUrl: string, alt: string, text: string }`; PNG data URL only; text fallback ≤ 160 |
| `actions` | array | yes | Max 5; `{ id: 'ics'|'directions'|'call'|'reschedule'|'qr', label, href? }`; `label` ≤ 40; `href` only `https:`/`tel:` |
| `copy` | object | no | `statusLabel`, `note`, `prep`, `disclaimer`; ≤ 200 each |
| `createdAt` | string | yes | ISO timestamp |

Status rules:

- `requested` copy: "Заявка принята. Администратор подтвердит время."
- `confirmed` is not emitted in Wave 1. If a future admin confirmation exists, the same block carries `confirmed`.
- The pass must never say "Подтверждено" unless a separate confirmation source exists.

### 3.5 `handoff` props

| Field | Type | Required | Rules |
|---|---|---|---|
| `status` | string | yes | `waiting_manager` |
| `lang` | enum | yes | `ru`, `ka`, `en`; widget falls back to its current language |
| `manager` | object | no | `{ name?, role?, responseTimeText? }`; each ≤ 60; from config, not from the model |
| `reasonCategory` | enum | yes | `requested`, `knowledge_gap`, `complaint`, `unknown`; never the raw reason (privacy) |
| `startedAt` | string | yes | ISO timestamp; widget computes elapsed locally |
| `typing` | boolean | no | Always `false` in Wave 1; reserved for a future manager console |
| `copy` | object | no | `systemLine`, `waiting`, `connected`; ≤ 160 each |

The legacy response also carries `type: "human_escalation"`, `status: "waiting_manager"`, and `reply`; old widgets use them unchanged.

### 3.6 Compatibility matrix

| Scenario | Old widget (v1 cached) | New widget (v2) |
|---|---|---|
| Canvas response | Renders `reply` text with slots | Renders `booking_canvas`; `reply` is hidden |
| Pass response | Renders legacy `booking_card` | Renders `appointment_pass`; legacy card suppressed |
| Handoff response | Renders system line + polling | Renders `handoff` block + polling |
| Unknown block | Ignored | Falls back to `reply` / legacy |
| Malformed block | Ignored | Client logs `ui_block_error`, falls back |
| No `ui` | Normal legacy behavior | Legacy behavior |

---

## 4. Foundation

### 4.1 Module map

| Module | Responsibility | Server/client |
|---|---|---|
| `lib/widget-ui.ts` | Block types, zod schemas, builders (`bookingCanvasBlock`, `appointmentPassBlock`, `handoffBlock`), limits, URL validation | Isomorphic types; zod used on the server |
| `lib/widget-booking.ts` | Canvas modes, action validation, reference generation, idempotency key normalization, slot re-validation | Server |
| `lib/widget-pass.ts` | Pass assembly, masked phone, QR data URL via the existing `qrcode` dependency | Server |
| `app/api/widget/chat/route.ts` | Action branch, context reorder, block attachment, delivery | Server |
| `lib/leads/server.ts` | `saveLeadIdempotent`, `findLeadByPayloadKey`, payload persistence | Server |
| `lib/widget-config.ts` | Optional `manager`, `services`, `uiV2` types and normalization | Isomorphic |
| `app/api/widget/config/route.ts` | Expose manager/services/uiV2 for pilots; defaults for self-serve | Server |
| `public/widget.js` | Renderers, local state, events, version, fallback | Client |
| `components/widget/widget-launcher.tsx` | `/widget.js?v=2` | Client |
| `app/api/analytics/track/route.ts` | New event names, mapping to existing `event_type` | Server |
| `lib/widget-events.ts` | Metadata event names, no CHECK change | Server |
| `supabase/migrations/023_widget_booking_reference.sql` | unique expression indexes on `landing_leads.payload` | Database |
| Tests | unit, API, e2e | — |

### 4.2 Versioning and rollout flag

- `WidgetLauncher` loads `${publicPath('/widget.js')}?v=2`.
- `public/widget.js` sets `window.__monoWidgetVersion = 2` and `window.MonoWidget.version = 2`.
- The server includes `ui_version` only when the client is allowed to receive blocks. Recommended: `uiV2: true` in pilot JSON / `accounts.widget.uiV2` for self-serve; default `false`.
- Demo keys (`sk_demo_dental`, `sk_demo_beauty`, `sk_demo_auto`, `sk_demo_winery`) are enabled first.
- If `uiV2` is false, the server omits `ui`; the new widget falls back to legacy rendering. This is the rollback switch.
- The old `widget.js` continues to be served at `/widget.js`; existing embeds do not change until their snippet is updated.

### 4.3 Event taxonomy

`widget_events.event_type` has a database CHECK constraint (`open`, `message`, `booking`). Wave 1 does not alter it. New events are recorded as `metadata.event` under an existing type, so no migration is needed.

| Event | Source | `event_type` | Properties |
|---|---|---|---|
| `ui_block_rendered` | client | `message` | `block`, `version`, `mode` |
| `ui_block_error` | client | `message` | `block`, `reason` |
| `slot_viewed` | client | `message` | `date`, `slots_count`; once per day per canvas |
| `slot_selected` | client | `message` | `date`, `time` |
| `canvas_completed` | server (action) | `booking` | `date`, `time`, `service`, `surface: canvas` |
| `pass_viewed` | client | `booking` | `status`, `reference` |
| `pass_action` | client | `booking` | `action` (`ics`, `qr`, `directions`, `call`, `reschedule`) |
| `handoff_shown` | server | `message` | `reasonCategory`, `managerConfigured` |
| `handoff_first_reply` | server | `message` | `wait_ms` |
| `booking_started` / `booking_completed` | client legacy | `booking` | Existing behavior; do not double-count with `canvas_completed` |

Rules:

- No names, phones, emails, or free-text messages in event metadata.
- The canvas path uses server `canvas_completed`; the client must not send `booking_completed` for the same confirm.
- `slot_viewed` is debounced: once per canvas/day, not on every render.
- `POST /api/analytics/track` schema is extended with the new names; unknown names still return 200 and store nothing.
- The admin metrics can later read `metadata.event`; Wave 1 does not add a dashboard screen.

### 4.4 Reference and idempotency

**Reference.** `PREFIX-XXXX`, for example `DH-7K3M`.

- Prefix: up to 2 uppercase letters from the client name (`Dental House` → `DH`), fallback `BK`.
- Suffix: 4–6 characters from a cryptographically random base32 alphabet without `I`, `O`, `0`, `1`.
- Collision: retry once; the unique index is the final guard.

**Idempotency.** The widget generates `crypto.randomUUID()` (fallback: `Date.now()` + `Math.random()`), max 64 chars, once per confirm. The server stores it in `landing_leads.payload`.

**Migration 023 (no new table):**

- unique expression index on `(payload->>'reference')` where not null;
- unique expression index on `(payload->>'idempotency_key')` where not null;
- index on `(payload->>'dialog_id')` where not null (for support lookup).

**Save path.** `saveLeadIdempotent`:

1. Try `saveLead` with `payload`.
2. On unique violation, call `findLeadByPayloadKey('idempotency_key', key)`.
3. If found, return the existing lead and reference; the widget receives the same pass.
4. If not found, throw the original error.

`saveLead` must preserve the `turnover: 'widget'` marker that widget leads use today (or accept it as an optional field and set it for widget sources). Do not silently drop it while unifying the delivery path.

The file store has no unique index; it uses an in-process map for idempotency during a process lifetime. Document that duplicates are possible after a restart; this is acceptable for demos/pilots, not for paid production. A real `bookings` table is the Wave 3 upgrade.

The file fallback must also retain `reference` and `idempotency_key`: extend the internal file record shape (or write a sidecar) so a pilot without Supabase can still show a stable pass and support lookup. Do not rely on the Supabase-only `payload` column when the store is `data/leads.json`.

**Behavior change.** Today `deliverAppointment` inserts directly into `landing_leads` only for the legacy branch; pilots and self-serve fall back to a file. Wave 1 unifies all branches on `saveLead`, so every booking has a row with `reference` and `payload`. This is a prerequisite for the pass and for support lookup. It must be covered by tests.

---

## 5. F1 Booking Canvas (F1a)

### 5.1 Trigger

The existing shortcut in `runWidgetAgent` handles "booking intent without a named time" before the LLM. Extend it:

- Conditions: `mode` in `booking|beauty|auto|winery`, `availability` has at least one day, `isBookingIntent(message)`, no `explicitTimeIn(message)`.
- Output: `AgentOutcome` of type `reply` with:
  - `reply`: the existing `bookingSlotsReply` text (complete fallback for old widgets);
  - `ui`: one `booking_canvas` block built from `availability`, `serviceGuess(message)`, `contactPrefill(message, history)`, and the current language.
- The block is built without the LLM; the shortcut still works when the provider is down.

If the client says an explicit time, the current tool path remains. F2 then returns a pass.

### 5.2 Service step

Wave 1 supports three service sources, in order:

1. `serviceGuess(message)` — for "хочу на чистку".
2. The first matching name from optional `config.services` (pilot/demo only).
3. A free-text service field in the canvas, if no service is known.

The full service catalog and dashboard editor are F3. The canvas must not block booking when the catalog is absent.

### 5.3 Confirm action

Transport: `POST /api/widget/chat` with `action`. The body may omit `message` when `action` is present. Top-level validation accepts either `message` or `action`; if both are absent, return 400. If both are present, `action` wins and `message` is ignored for this request.

| Field | Required | Rules |
|---|---|---|
| `api_key` | yes | Same as chat |
| `dialog_id` | yes for action | ≤ 120; ties the action to the session |
| `history` | no | Ignored for action |
| `action.type` | yes | `booking_confirm` |
| `action.service` | yes | 2–120 chars |
| `action.date` | yes | `YYYY-MM-DD` |
| `action.time` | yes | `HH:MM` |
| `action.name` | yes | 2–120 chars |
| `action.phone` | yes | 6–60 chars, ≥ 6 digits |
| `action.idempotency_key` | yes | 8–64 chars, `[A-Za-z0-9_-]` |

The action is rate-limited by the existing `chat:` buckets. It does not call Jev or the LLM. The input scan is skipped for the action payload; every field is length/format validated and rendered with `textContent`/`escapeHtml`.

### 5.4 Context reorder and branch insertion

To use the existing guards and modes, each branch of `POST` must create `contextFor(...)` before the Jev/LLM step. This is a behavior-preserving reorder: `contextFor` is pure and has no side effects.

| Branch | Action insert point |
|---|---|
| Pilot | after demo/domain checks, after context creation, **before the message metric, the OpenRouter key check, and Jev** |
| Self-serve | after account/limit/blocked/domain checks, after context creation, **before the message metric, the OpenRouter key check, and Jev** |
| Legacy | after subscription/domain checks, after context creation, **before the knowledge-base fetch, message metric, OpenRouter key check, and Jev** |

The action is a conversion, not a chat message: it records `canvas_completed` (and the lead), not `message`. A booking confirm must still work when `OPENROUTER_API_KEY` is absent; the action does not need the LLM.

`ChatContext` gains `accountId?`, `manager?`, and `uiV2?`. Self-serve passes `account.id`; legacy passes `null`; pilots pass `null`.

`handleBookingAction(action, context)`:

1. `mode = context.mode ?? 'booking'`; reject modes outside the canvas allowlist.
2. `availability = await availabilityFor(context)`; if empty, return 409 `no_slots` with a refreshed canvas.
3. `appointmentFromArgs({ name, phone, date, time, service }, availability)`; on error, return 409 `slot_taken` or `invalid` with a refreshed canvas and the nearest alternatives.
4. Generate/validate `reference` and `idempotency_key`.
5. Call `deliverAppointment(appointment, context, { reference, idempotencyKey, surface: 'canvas' })`.
6. On success, return the pass response (section 6) and record `canvas_completed`.
7. On delivery failure, return 502 with an actionable error; the widget re-enables the confirm button.
8. If the session is `waiting_manager`, return 409 `handoff`; the widget switches to the handoff state.

If the idempotency key already exists, return the existing pass with 200, not a conflict.

### 5.5 Availability

`availabilityFor` currently returns a grid only for `mode === 'booking'`. Extend the condition to the canvas modes:

- `booking`, `beauty`, `auto`, `winery` → `upcomingSlots({ count: 10, workingHours: DEFAULT_WORKING_HOURS, takenByDate })`.
- `hotel`, `restaurant`, `lead` → `undefined` (unchanged).

ICS busy subtraction applies when `context.icsUrl` exists (self-serve/legacy). Pilots have no ICS; the grid is open.

Known limitation to document: `book_slot` (beauty/auto/winery) still does not validate a typed time against the grid. The canvas path does; the typed path remains a Wave 2 improvement.

### 5.6 Widget state machine

```text
idle
  └─ service (only if no service known)
       └─ date
            └─ time
                 └─ contact (name + phone; prefill may skip)
                      └─ review
                           ├─ submitting → pass / 409 conflict → date/time + error
                           └─ cancel → date/time
```

Rules:

- One decision per screen; the block replaces its content, it does not stack five forms.
- Date strip: horizontal scroll, 7–10 days, arrows for keyboard, `aria-selected` on the active day.
- Time grid: 3 columns on 400 px, 4 on wider; 44 px touch targets; disabled slots are `faint`, never red.
- Contact step: two fields max; name and phone; no date field (the date is already chosen).
- Review step: service, date, time, name, phone; one confirm button.
- Conflict: keep the selected day, mark the chosen time as taken, show the error line, and offer the nearest three slots.
- Submitting: disable the confirm button, show "Отправляю…", keep the selected slot visible.
- Success: replace the canvas with the pass; do not leave a dead canvas above it.
- Reload: do not restore an incomplete canvas with PII; restore only a minimal pass summary (reference, date, time, service).
- Accessibility: `role="group"` per step; `aria-live="polite"` for errors and step changes; focus moves to the first control of the new step; Escape closes the pass/lightbox, not the chat.

### 5.7 Visual rules

- Canvas width: 100% of the message area; 16 px radius; 1 px `--mw-line`; no shadow.
- Selected day and time: ink fill; unselected: hairline outline; no accent color flood.
- Date numerals: tabular figures; 11 px labels, 14 px values.
- No gradients, no colored shadows, no confetti.
- Transition: 180 ms `ease-out` on selection; 220 ms on step change; `prefers-reduced-motion` disables transforms.
- Mobile: full-width block; date strip scroll-snap; composer stays pinned; `100dvh` + `visualViewport` handling.

---

## 6. F2 Appointment Pass v1

### 6.1 Outcome

When `deliverAppointment` succeeds, the response includes:

- legacy `type: "booking_card"`, `reply`, `appointment` (old widget unchanged);
- `ui_version: 1`;
- `ui: [appointment_pass]`.

For the tool path (the visitor typed an explicit time), `onBookAppointment` must return the reference from `deliverAppointment`; `AgentOutcome.booking_card` carries it, and `outcomeResponse` builds the pass. The pass builder splits the legacy combined `date` string (`YYYY-MM-DD, HH:MM`) into `date` and `time`; it must not send the combined string as `appointment.date`.

The legacy `booking_card` and the new pass must show the same booking facts; the pass masks the phone. For hotel/restaurant/lead, Wave 1 keeps the existing card and does not add the pass; the pass is for `booking|beauty|auto|winery` only.

### 6.2 Reference and status

- `reference` is generated before `saveLead`; it is stored in `landing_leads.payload`.
- `status: "requested"`; the copy is "Заявка принята. Администратор подтвердит время."
- The pass displays the reference in 11 px monospace; it is the support key and the QR payload.
- Do not use the word "confirmed" anywhere in the Wave 1 pass.

### 6.3 Calendar file

The `.ics` is generated client-side; no server route.

| Field | Value |
|---|---|
| `UID` | `mono-<reference>@mono-79im.onrender.com` |
| `DTSTAMP` | Current UTC in `YYYYMMDDTHHMMSSZ` |
| `DTSTART` | UTC `YYYYMMDDTHHMMSSZ` (preferred) or `TZID=Asia/Tbilisi:YYYYMMDDTHHMMSS` with a `VTIMEZONE` |
| `DTEND` | Start + duration (default 60 min) |
| `SUMMARY` | `<service> · <client name>` |
| `LOCATION` | Address, if known |
| `DESCRIPTION` | Reference, service, "Заявка принята, ждём подтверждения" |
| `STATUS` | `TENTATIVE` for requested |

Escape commas, semicolons, backslashes, and newlines. Filename: `mono-<reference>.ics`. Use `Blob` + object URL; revoke after download. Test on iOS Safari and Chrome Android. Prefer emitting UTC times with a trailing `Z` (Tbilisi is UTC+4 with no DST) or include a minimal `VTIMEZONE` for `Asia/Tbilisi`; a bare `TZID` without a `VTIMEZONE` is not universally understood.

### 6.4 QR

- Server generates a PNG data URL with the existing `qrcode` dependency; size 72–96 px; error correction M; data URL ≤ 24 KB.
- QR generation is asynchronous. `outcomeResponse` becomes async (call sites may return the promise directly in Next route handlers), or the pass builder is invoked in an async step before the response is assembled. Do not block the route synchronously on a QR library.
- Payload: `REF|YYYY-MM-DD|HH:MM|service`, max 120 chars; no name/phone.
- `alt`: "QR-код записи"; visible fallback: the reference text.
- If QR generation fails, omit `qr`; the pass remains valid.
- Wave 1 QR is for staff verification at the door, not a public URL. A pass page is Wave 2.

### 6.5 Actions

| Action | Behavior |
|---|---|
| `ics` | Generate and download the `.ics`; event `pass_action` |
| `qr` | Toggle the QR panel; no navigation |
| `directions` | Open the validated `https:` map/address link in a new tab |
| `call` | `tel:` link |
| `reschedule` | Close the pass and send a prepared message: "Хочу перенести запись <reference>"; the agent handles it |

Actions are text links with 44 px touch targets, not three filled buttons. Only `ics` may have a subtle surface; the rest are text.

### 6.6 Privacy

- Display `phoneMasked` on the pass, not the full phone. The full phone stays in `landing_leads`.
- Do not store the full pass (name, phone) in `localStorage`; store only `{ reference, date, time, service, status }` for the return view.
- Do not add a legacy `booking_card` message with full contact data to history when the pass is present; the pass is the single history record.
- The QR contains no PII.
- The pass is not indexed and is not a public URL in Wave 1.

---

## 7. F6 Handoff Theater

### 7.1 Manager config

Optional fields in `/api/widget/config`:

| Field | Type | Rules |
|---|---|---|
| `manager.name` | string | ≤ 60; display name; optional |
| `manager.role` | string | ≤ 60; default localized "Администратор" |
| `manager.responseTimeText` | string | ≤ 60; only if the client actually commits to it |

Sources:

- Pilots: `content/clients/*.json` and `content/demos/*.json` via `lib/pilot-clients.ts`.
- Self-serve: `accounts.widget.manager` (jsonb) later; Wave 1 can omit.
- Legacy: no manager; default copy.

No dashboard UI in Wave 1. The fields are optional; the handoff works without them.

### 7.2 Response

`outcomeResponse` for `human_escalation` attaches:

```json
{
  "type": "human_escalation",
  "status": "waiting_manager",
  "reply": "Передаю администратору. Он ответит здесь же.",
  "reason": "…",
  "ui_version": 1,
  "ui": [
    {
      "type": "handoff",
      "version": 1,
      "id": "ho_demo",
      "props": {
        "status": "waiting_manager",
        "manager": { "name": "Нина", "role": "администратор", "responseTimeText": "обычно за 2 минуты" },
        "reasonCategory": "requested",
        "startedAt": "2026-10-30T09:00:00.000Z",
        "typing": false
      }
    }
  ]
}
```

`reasonCategory` is derived server-side from the escalation path; the raw `reason` stays in the legacy field and Telegram, not in the block.

### 7.3 Widget states

```text
online
  └─ handoff (system line, amber dot)
       └─ waiting (manager card, elapsed timer)
            └─ connected (manager replies; tag on each message)
```

- Header dot: amber in `handoff`/`waiting`, green in `online`.
- System line: "Передаю администратору…" with a 1 px rule, centered, not a toast.
- Manager card: avatar initial, name/role, optional ETA, status text. If no name, "Администратор".
- Elapsed timer: local `startedAt`; update once per 10 s; format `мм:сс` up to 1 hour, then `чч:мм`.
- No "manager is typing" in Wave 1. Show "На связи · ждём ответа" and the timer.
- When a manager message arrives, add the existing `manager` tag; highlight the bubble with the success line (already implemented). If the `from` name is available, prefer it over the configured manager name.
- Persist `startedAt` in `sessionStorage` alongside the waiting flag; after a reload, resume the elapsed timer instead of restarting it.
- On reconnect/reload, `sessionStorage` waiting flag restores the state; the timer starts from the persisted `startedAt` if present, otherwise "ждём ответа".

### 7.4 Micro-interactions

| Element | Motion |
|---|---|
| New message | 120 ms stagger, 4 px translate + opacity |
| Canvas step | 180 ms opacity/translate; no height animation if it causes layout thrash |
| Canvas → pass | 220 ms crossfade/scale 0.98→1; reduced motion instant |
| Handoff system line | 200 ms opacity/width; amber dot 200 ms |
| Manager card | 220 ms translate/opacity |
| Feedback row | 150 ms opacity, appears after the second assistant message |

- Easing: `ease-out`; no bounce/spring.
- `prefers-reduced-motion: reduce`: no transforms; state changes instant.
- Do not animate the logo, the robot, or a looping pulse.
- Feedback: move below the second assistant message; small 26 px icon buttons; `aria-label` and `aria-pressed`; keep the existing optimistic persistence.

### 7.5 Mobile viewport

Wave 1 includes the P1 fix:

- Panel height uses `100dvh` with `100vh` fallback.
- `visualViewport` resize/scroll listener adjusts the panel bottom so the composer stays above the keyboard.
- Focus on the input scrolls it into view, not the page.
- Test iOS Safari and Chrome Android at 375×667 and 390×844.

---

## 8. File-level change map

| File | Change | Risk |
|---|---|---|
| `lib/widget-ui.ts` (new) | Types, zod schemas, block builders, limits, URL validation | Low |
| `lib/widget-booking.ts` (new) | Canvas modes, action schema, reference generation, action validation | Low |
| `lib/widget-pass.ts` (new) | Pass assembly, phone masking, QR data URL | Low |
| `app/api/widget/chat/route.ts` | Context reorder; `action` handling; `ui` attachment; pass response; `saveLead` delivery | **High** — central route |
| `lib/widget-agent.ts` | Add `ui?` to `AgentOutcome`; canvas shortcut; return reference from booking; pass metadata | Medium |
| `lib/leads/server.ts` | `saveLeadIdempotent`, `findLeadByPayloadKey`, payload types | Medium |
| `lib/widget-config.ts` | `manager?`, `services?`, `uiV2?` types/normalization | Low |
| `app/api/widget/config/route.ts` | Expose optional manager/services/uiV2; pilot mapping | Low |
| `lib/pilot-clients.ts` | Optional `manager`, `services`, `uiV2` | Low |
| `content/clients/*.json`, `content/demos/*.json` | Optional fields for demo/pilot | Low |
| `public/widget.js` | Renderers, canvas state, pass, handoff, events, version, `dvh`, feedback | **High** — 2713-line vanilla file |
| `components/widget/widget-launcher.tsx` | `/widget.js?v=2` | Low |
| `app/api/analytics/track/route.ts` | New event enum + mapping | Low |
| `lib/widget-events.ts` | Metadata event type (no CHECK change) | Low |
| `supabase/migrations/023_widget_booking_reference.sql` (new) | Unique expression indexes on `landing_leads.payload` | Medium — test on a copy first |
| `docs/02-architecture/API_REFERENCE.md` | New fields and action contract | Documentation |
| `docs/01-product/AI_AGENT_SPEC.md` | Canvas/pass/handoff behavior | Documentation |
| `docs/onboarding-client.md` | Versioned snippet | Documentation |

No changes in Wave 1:

- `next.config.mjs` (camera is F5).
- `components/dashboard/settings-panel.tsx` (self-serve manager/services UI is later; JSON for pilots).
- `lib/booking.ts` except a small exported canvas-mode helper if needed.
- `lib/widget-sessions.ts` (no typing flag in Wave 1).
- Any new runtime dependency. `qrcode` and `zod` already exist.

---

## 9. Test plan

### 9.1 Unit tests

| File | Cases |
|---|---|
| `tests/widget-ui.test.mts` | schema accepts/rejects; limits; unknown block; URL allowlist; QR data URL prefix; localization fallback |
| `tests/widget-canvas.test.mts` | canvas builder for booking/beauty/auto/winery; no slots; 10-day/24-slot caps; service prefill; language |
| `tests/widget-booking-action.test.mts` | valid action; missing fields; invalid phone; invalid date/time; slot not in grid; conflict refresh; idempotency duplicate; mode rejection; waiting_manager rejection |
| `tests/widget-pass.test.mts` | reference format; masked phone; QR text has no PII; ICS escaping; duration fallback; `requested` status copy |
| `tests/widget-booking.test.mts` | reference prefix/format, idempotency key validation, file-store dedupe, payload persistence, migration indexes |
| `tests/widget-pass.test.mts` | pass block shape, masked phone, QR PNG/no PII, actions, invalid date, unsafe URL |
| `tests/widget-lead.test.mts` | update: `saveLead` payload/reference; idempotent duplicate; legacy fallback |
| `tests/widget-booking-slots.test.mts` | canvas response, action confirm, idempotent duplicate, 409 conflict, `uiV2: false` text fallback, no LLM |
| `tests/widget-events.test.mts` | granular event → legacy `event_type`/stage mapping |
| `tests/analytics-track.test.mts` | new event schema, unknown event/nested metadata rejection, unknown key |
| `tests/widget-version.test.mts` | `?v=2`, version markers, renderer registry, `readUiPayload`, legacy fallback, history excludes UI, handoff/pass/canvas renderers, event hooks |
| `tests/widget-qualification.test.mts` | `human_escalation` includes `ui_version` + `handoff`, category, `typing: false` |
| `tests/widget-allowlist.test.mts` | demo config returns the configured manager (name/role/ETA) |

### 9.2 API tests

- `POST /api/widget/chat` with `action` on a pilot key: 200 pass; lead saved with reference; no LLM call.
- Same `idempotency_key` twice: one lead, same reference, 200 both times.
- Slot conflict: 409 with `booking_canvas` and nearest alternatives; no lead.
- Invalid domain/subscription/blocked: 403; no lead.
- Rate limit: 429 with `Retry-After`.
- Old widget compatibility: response still has `reply`; `booking_card` still valid.
- `booking_form`/`lead` paths unchanged.

### 9.3 E2E (Playwright)

1. Open `/demo/dental-house/` with the widget; ask "Хочу записаться"; canvas renders.
2. Select a day and time; contact step; confirm; pass renders with reference and QR.
3. Click "Добавить в календарь"; a `.ics` download starts; the file contains a valid `DTSTART` (either a `TZID` or a UTC `Z` time).
4. Reload; pass summary returns without full phone.
5. Mobile 375×667: canvas fits, composer visible, keyboard does not cover it.
6. Keyboard only: date strip, slots, contact fields, confirm, pass actions.
7. Reduced motion: no transforms; states switch.
8. Handoff: ask for a human; handoff block renders; manager reply polled; timer/status.
9. Old widget: load a v1 fixture (or temporarily disable `uiV2`); text fallback and `booking_card` still render.

### 9.4 Regression and quality gates

- `npm run typecheck`
- `npm test`
- `npm run build`
- `npm run check:buttons` (no new dashboard buttons in Wave 1, but keep green)
- Manual: light/dark, RU/EN/KA, 375/1280, `prefers-reduced-motion`, slow 3G, blocked images (QR fallback).
- Security: no `innerHTML`; no model-supplied URLs; action fields validated; QR data URL only; idempotency unique; rate limit; domain check; no PII in events.
- Performance: response payload ≤ 32 KB; block render ≤ 100 ms on a mid-range phone; widget file size budget set before coding (baseline current file size; target ≤ +35%).

---

## 10. Rollout

| Phase | What | Gate |
|---|---|---|
| 0 | Confirm decisions in section 12; apply migration 023 on a staging copy | SQL review; no production apply yet |
| 1 | Foundation + F6 behind `uiV2` for demo keys only | Unit tests; old widget fixture; manual handoff |
| 2 | F2 pass on demo keys | `requested` copy; `.ics`; QR; no PII in localStorage |
| 3 | F1 canvas on Dental House demo | Slot conflict; idempotency; mobile; keyboard |
| 4 | One pilot clinic (opt-in `uiV2`) | 1 week of funnel/error monitoring |
| 5 | Self-serve opt-in | Only after pilot; manager/services UI still JSON |

Rollback: set `uiV2: false` for the client; the server omits `ui`; the widget falls back to legacy. No redeploy of the widget script required. The new script itself is backward compatible, so `/widget.js?v=2` can stay live while blocks are disabled.

Monitoring during rollout:

- `ui_block_error` rate;
- canvas start → confirm rate;
- slot conflict rate;
- duplicate request rate;
- pass view/action rate;
- handoff first-reply time;
- p95 chat latency and error rate;
- widget JS errors (console/Sentry not present today; use `ui_block_error` + existing logs).

---

## 11. Acceptance criteria

### Foundation

- [ ] A response without `ui` renders exactly like today.
- [ ] A response with an unknown block renders `reply` and logs `ui_block_error`.
- [ ] A malformed block never renders partial HTML; strings are inserted with `textContent`.
- [ ] `reply` is present and complete for every outcome.
- [ ] Response payload ≤ 32 KB; max 4 blocks.
- [ ] Old widget fixture still renders `booking_card`, `booking_form`, and HITL.

### F1 Booking Canvas

- [ ] Renders for booking/beauty/auto/winery when availability exists.
- [ ] Does not render for hotel/restaurant/lead.
- [ ] Date/time grid matches `lib/booking.ts`; no invented slots.
- [ ] Confirm does not call the LLM; the lead is saved with reference.
- [ ] Conflict returns 409 with a refreshed canvas and alternatives; no duplicate lead.
- [ ] Duplicate idempotency key returns the same pass.
- [ ] Keyboard and screen reader can complete the flow.
- [ ] 375 px, light/dark, RU/EN/KA, reduced motion.

### F2 Appointment Pass

- [ ] Pass shows `requested`, reference, date/time, service, masked phone.
- [ ] `.ics` downloads with a correct Tbilisi time (UTC `Z` or `TZID` + `VTIMEZONE`) and a valid UID.
- [ ] QR contains no PII and has a text fallback.
- [ ] Directions/call links are allowlisted; reschedule opens the chat.
- [ ] Old `booking_card` still works when `ui` is absent.
- [ ] Full name/phone are not stored in the new pass localStorage record.

### F6 Handoff Theater

- [ ] Handoff block renders on `human_escalation`; legacy fields preserved.
- [ ] Manager name/role/ETA only when configured; no invented ETA.
- [ ] No fake "manager typing"; elapsed timer is honest.
- [ ] Manager replies still poll and render.
- [ ] Feedback is no longer under the first greeting.
- [ ] Mobile composer stays above the keyboard.
- [ ] Reduced motion and screen reader states.

---

## 12. Open decisions before coding

| # | Decision | Recommended | Alternative |
|---|---|---|---|
| 1 | Confirm transport: `chat` action vs a new `/api/widget/booking` route | `chat` action; reuses guards and avoids a second public surface | New route; cleaner separation, duplicated client resolution |
| 2 | Persistence: migration 023 unique indexes vs no idempotency | Migration 023; one lead store; dedupe | No migration; accept rare duplicates |
| 3 | QR payload: reference text vs a public pass page | Reference text in Wave 1; pass page later | Build `/pass/[reference]` now; adds a public route and lookup |
| 4 | Service source: optional pilot `services` vs free-text only | Optional `services` for demos/pilots; free-text fallback | Free-text only; less setup work, less polish |
| 5 | Manager fields in config | Optional; default "Администратор" | Leave all manager info out; less personal, still works |
| 6 | Phone on pass | Masked; full phone only in the lead | Full phone; more useful for the visitor, more PII in screenshots |
| 7 | `uiV2` scope | Per-client flag, demo keys first | Global `WIDGET_UI_V2` env; faster, riskier |
| 8 | Human typing | Not in Wave 1 | Manager console with typing events; larger scope |
| 9 | Unify booking delivery on `saveLead` | Yes; prerequisite for reference/idempotency | Keep current split; pass reference becomes best-effort |
| 10 | Canvas modes | booking/beauty/auto/winery | Include hotel/restaurant; needs capacity/inventory first |

If these defaults are accepted, no further product decision is needed before implementation. The next step is **Step 1** in section 13.

---

## 13. Implementation sequence

| Step | Work | Output | Depends on |
|---|---|---|---|
| 1 | Protocol types + zod schemas + builders + unit tests | `lib/widget-ui.ts`, passing tests | Decision 1–4 |
| 2 | Versioned script + widget renderer registry + legacy fallback | `?v=2`, renderer skeleton, old-widget fixture test | Step 1 — **done** |
| 3 | F6 handoff block + manager config + micro-interactions + `dvh` | Handoff on demo key | Step 2 — **done** |
| 4 | Migration 023 + `saveLead` unification + reference/idempotency | Booking lead always has reference | Decision 2, 9 — **done** |
| 5 | F2 pass builder + QR + `.ics` + pass renderer | Pass on demo key | Step 3, 4 — **done** |
| 6 | F1 canvas builder + action branch + conflict handling + canvas renderer | Canvas on Dental House | Step 4, 5 — **done** |
| 7 | Event taxonomy + analytics mapping | Funnel events | Step 2–6 — **done** |
| 8 | E2E, accessibility, mobile, i18n, performance; pilot rollout | Release candidate | Step 7 — **QA done, rollout pending** |

Estimate: 12–18 engineer-days for Steps 1–7, plus QA and rollout. The largest risk is the chat route reorder and `deliverAppointment` unification; both need focused tests before the canvas is enabled.

---

## Appendix A. Example response shapes

Canvas:

```json
{
  "reply": "Свободное время: 5 ноября, 10:00–17:00. Выберите удобный слот.",
  "ui_version": 1,
  "ui": [
    {
      "type": "booking_canvas",
      "version": 1,
      "id": "bc_demo",
      "props": {
        "mode": "booking",
        "lang": "ru",
        "service": { "name": "Профессиональная чистка", "durationMin": 45, "priceText": "от 100 GEL" },
        "days": [
          { "date": "2026-11-05", "label": "5 ноября, чт", "slots": [{ "time": "10:00" }, { "time": "14:00" }] }
        ],
        "policy": "request",
        "generatedAt": "2026-10-30T09:00:00.000Z"
      }
    }
  ]
}
```

Pass:

```json
{
  "type": "booking_card",
  "reply": "Заявка принята. Администратор подтвердит время.",
  "appointment": {
    "name": "Анна",
    "phone": "+995…",
    "date": "2026-11-05, 14:00",
    "time": "14:00",
    "service": "Профессиональная чистка"
  },
  "reference": "DH-7K3M",
  "ui_version": 1,
  "ui": [
    {
      "type": "appointment_pass",
      "version": 1,
      "id": "pass_dh7k3m",
      "props": {
        "status": "requested",
        "reference": "DH-7K3M",
        "createdAt": "2026-10-30T09:00:00.000Z",
        "appointment": {
          "date": "2026-11-05",
          "time": "14:00",
          "service": "Профессиональная чистка",
          "durationMin": 45,
          "priceText": "от 100 GEL",
          "specialist": "Нино Беридзе",
          "address": "ул. Чавчавадзе 12",
          "phoneMasked": "+995 *** ** 55"
        },
        "qr": { "dataUrl": "data:image/png;base64,…", "alt": "QR-код записи", "text": "DH-7K3M|2026-11-05|14:00|чистка" },
        "actions": [
          { "id": "ics", "label": "В календарь" },
          { "id": "directions", "label": "Маршрут", "href": "https://maps.google.com/?q=…" },
          { "id": "call", "label": "Позвонить", "href": "tel:+995…" },
          { "id": "reschedule", "label": "Перенести" }
        ]
      }
    }
  ]
}
```

Handoff: section 7.2.

## Appendix B. Copy keys to add to `public/widget.js`

| Key | RU | EN | KA |
|---|---|---|---|
| `canvasTitle` | Выберите время | Choose a time | აირჩიეთ დრო |
| `canvasService` | Услуга | Service | მომსახურება |
| `canvasDate` | Дата | Date | თარიღი |
| `canvasTime` | Время | Time | დრო |
| `canvasContact` | Контакты | Contact | კონტაქტი |
| `canvasContinue` | Продолжить | Continue | გაგრძელება |
| `canvasConfirm` | Подтвердить | Confirm | დადასტურება |
| `canvasSending` | Отправляю… | Sending… | იგზავნება… |
| `canvasConflict` | Это время уже заняли. Выберите другое. | That time was just taken. Choose another. | ეს დრო უკვე დაკავებულია. აირჩიეთ სხვა. |
| `canvasNoSlots` | Свободных окон нет. Оставьте телефон — администратор подберёт время. | No open slots. Leave your phone and the administrator will find a time. | თავისუფალი დრო არ არის. დატოვეთ ტელეფონი. |
| `passRequested` | Заявка принята | Request received | განაცხადი მიღებულია |
| `passNote` | Администратор подтвердит время. | The administrator will confirm the time. | ადმინისტრატორი დაგიდასტურებთ დროს. |
| `passAddCalendar` | В календарь | Add to calendar | კალენდარში |
| `passDirections` | Маршрут | Directions | მარშრუტი |
| `passReschedule` | Перенести | Reschedule | გადატანა |
| `passQrHint` | Покажите QR администратору | Show the QR at the desk | აჩვენეთ QR ადმინისტრატორს |
| `handoffLine` | Передаю администратору… | Passing you to the administrator… | გადავცემ ადმინისტრატორს… |
| `handoffWaiting` | На связи · ждём ответа | Online · waiting for a reply | ონლაინ · ველოდებით პასუხს |
| `handoffDefaultRole` | Администратор | Administrator | ადმინისტრატორი |
| `thinking` | Секунду, проверяю… | One moment, checking… | ერთი წამი, ვამოწმებ… |

The Georgian strings must be reviewed by a native speaker before the pilot; this table is a draft, not a translation approval.

## Appendix C. What this spec deliberately does not solve

- Real-time availability for hotels/restaurants.
- Calendar write and confirmed bookings.
- Cross-device identity and returning-visitor memory.
- Media, PDFs, camera upload.
- Niche home screens and service catalog management.
- Admin dashboard for manager/service/uiV2 fields.

Those are Wave 2/3. Shipping Wave 1 first keeps the chat route stable and gives the sales team a demonstrable premium upgrade within the approved effort.
