# Wave 1 QA and Rollout

> **Историческое** (сверено 12.11.2026): приёмка волны 1. Канон текущей
> архитектуры — [CURRENT_ARCHITECTURE.md](CURRENT_ARCHITECTURE.md).

**Status:** QA complete; production rollout pending.
**Date:** 30 October 2026.
**Scope:** Foundation + F6 Handoff Theater + F2 Appointment Pass + F1 Booking Canvas + event taxonomy.
**Technical spec:** [WIDGET_WAVE1_SPEC.md](WIDGET_WAVE1_SPEC.md).

This document records what was actually verified, what remains manual, how to apply migrations 023/024, and how to roll out or roll back the widget.

---

## 1. Automated gates

| Gate | Command | Result |
|---|---|---|
| Types | `npm run typecheck` | Passed |
| Full test suite | `npm test` | Exit 0; all suites passed |
| Production build | `npm run build` | Passed; `Compiled successfully in 21.4s` |
| Widget syntax | `node --check public/widget.js` | Passed |
| Browser E2E | `npm run test:e2e:widget` | Passed, 4 scenarios |
| v1 cached widget fallback | ad hoc headless Chrome with `HEAD:public/widget.js` | Passed; legacy `booking_card` rendered, `pass` ignored |
| Docs links | local markdown link check | Passed |
| Diff hygiene | `git diff --check` | Passed |

The browser E2E is self-contained: it starts a static server for `public/`, mocks `/api/widget/*` and `/api/analytics/track/`, and launches system Chrome. It does not need Next dev, OpenRouter, Telegram, or Supabase.

---

## 2. E2E coverage

`tests/e2e/widget-v2.e2e.mjs` verifies:

1. **Canvas + keyboard + pass**
   - launcher opened with keyboard;
   - date and time selected with keyboard;
   - contact prefilled from the server block;
   - submit with keyboard sends exactly one `booking_confirm` action;
   - action request has no `message`;
   - idempotency key matches the allowed format;
   - canvas is removed and the pass appears;
   - events include `ui_block_rendered`, `slot_selected`, `pass_viewed`;
   - no page errors.
2. **Handoff**
   - handoff card shows manager/ETA and a timer;
   - a polled manager reply switches the card to connected and removes the timer.
3. **Fallback**
   - an unknown `ui` block plus a legacy `booking_card` renders the legacy card;
   - chat does not break.
4. **Mobile + English**
   - panel fits a 375 px viewport;
   - canvas → pass works;
   - English pass shows `Request received` and `Add to calendar`.

The actual committed v1 `widget.js` was also tested separately against a response containing `ui` + `booking_card`: it ignored the new field and rendered the legacy card. That is the contract for cached widgets.

---

## 3. Accessibility, mobile, i18n

Verified:

- launcher, calendar days, time slots, confirm, and pass actions are native buttons/links and keyboard reachable;
- `aria-pressed` on date/time selection, `role="status"` on pass/handoff, `role="alert"` on canvas errors;
- `prefers-reduced-motion` disables panel/card/pass/canvas animation;
- mobile width 375 px fits; panel height follows `visualViewport` with `dvh` fallback;
- RU and EN flows exercised in tests.

Still manual before a paid pilot:

- iOS Safari on-screen keyboard (the code handles `visualViewport`; a real device check is still required);
- Georgian copy in the new blocks: the strings are drafted, not natively reviewed;
- screen-reader pass over the full flow (VoiceOver/TalkBack).

---

## 4. Performance

Measured on 30 October 2026:

| Artifact | Size |
|---|---|
| `public/widget.js` (v2) | 190,239 bytes raw |
| `public/widget.js` gzip | 46,265 bytes |
| committed v1 `public/widget.js` | 217,776 bytes raw |

The v2 widget is smaller than the committed v1 despite the three new blocks. The response contract caps `ui` at 4 blocks and 32 KB; QR data URLs are capped at 24 KB. Media blocks are not part of Wave 1.

The production build completed successfully. No first-load regression was measured against a baseline; this remains a monitoring item during rollout.

---

## 5. Migrations 023 and 024

**Not applied to hosted Supabase in this environment.**

Files:

- `supabase/migrations/023_widget_booking_reference.sql` — unique indexes on
  `landing_leads.payload->>'reference'` and `payload->>'idempotency_key'`.
- `supabase/migrations/024_bookings.sql` — `bookings` table, active-slot unique
  index, RLS/grant. Without 024, Supabase has no cross-process slot guarantee;
  the local file store still rejects overlapping confirmed bookings.

Local file-store is initialized at `data/bookings.json` (gitignored).

### Preflight (staging)

Run before creating the unique indexes:

```sql
select payload->>'reference' as reference, count(*)
from public.landing_leads
where payload->>'reference' is not null
group by 1 having count(*) > 1;

select payload->>'idempotency_key' as idempotency_key, count(*)
from public.landing_leads
where payload->>'idempotency_key' is not null
group by 1 having count(*) > 1;
```

Both must return zero rows. If they do not, resolve duplicates before applying the migration; do not delete rows blindly.

### Apply

1. Apply 023, then 024, on staging.
2. Run `npm run test:e2e:widget` and the booking/duplicate/conflict checks against staging.
3. Apply 023, then 024, on production.
4. Deploy the code that writes `reference`/`idempotency_key` and `bookings` **after**
   the indexes/table exist.

Until the migration is applied, the file store still deduplicates sequential requests, but Supabase has no race guarantee.

---

## 6. Rollout plan

### Phase 0 — staging

- Apply migrations 023 and 024.
- Run `npm run typecheck`, `npm test`, `npm run build`, `npm run test:e2e:widget`.
- Manually test the Dental House demo with a real config.

### Phase 1 — demo keys

Enable `uiV2` for demo clients (default is on unless explicitly `false`):

- `sk_demo_dental`
- `sk_demo_beauty`
- `sk_demo_auto`
- `sk_demo_winery`

Watch for 24 hours:

- `ui_block_error` rate;
- canvas start → confirm rate;
- slot conflict rate;
- pass view/action rate;
- JS errors and p95 chat latency.

### Phase 2 — one pilot clinic

- Enable for one pilot (Dental House).
- Run for one week.
- Compare booking completion, turns to booking, handoff abandonment, and duplicate/conflict rate with the prior week.
- Ask the administrator whether the pass/manager card reduced calls.

### Phase 3 — self-serve opt-in

- Enable `uiV2` per account (jsonb), not globally.
- Keep the legacy path available.
- Pass is now `confirmed`; watch slot conflicts and cancellation requests.

### Rollback

1. Set `uiV2: false` for the affected client/account. The server omits `ui`; new and old widgets fall back to text/legacy cards.
2. No widget redeploy is required; `/widget.js?v=2` stays backward compatible.
3. The migration indexes are additive and can remain. Do not drop them unless they cause a measured write problem.

---

## 7. Known limitations at release

- **Wave 3 adds real bookings.** Migration 024 and `lib/bookings.ts` reserve a
  slot before the lead is saved; the pass is `confirmed`. Until 024 is applied,
  the local file store is the fallback and Supabase has no unique-slot guarantee.
- **No real-time busy state from the clinic calendar.** Confirmed mono bookings
  are subtracted; ICS busy is also read, but this is not a transactional
  two-way calendar sync.
- **No native Georgian review yet.** New RU/EN copy is tested; KA strings need a native speaker.
- **iOS Safari keyboard** is implemented but not device-verified.
- **File store idempotency and slot lock** are sequential; Supabase migrations 023/024 are required for the cross-process guarantees.
- **No admin dashboard for new events yet.** Events are in `widget_events.metadata`; dashboards can be extended after the pilot.
- **Media/camera/memory** are Wave 2/3, not part of this release.

---

## 8. Release checklist

- [ ] Migration 023 preflight returned zero duplicates.
- [ ] Migration 023 applied on staging, then production.
- [ ] Migration 024 applied; `bookings` table and active-slot index exist.
- [ ] Two concurrent confirms of one slot: one 200, one 409.
- [ ] `npm run typecheck` green.
- [ ] `npm test` green.
- [ ] `npm run build` green.
- [ ] `npm run test:e2e:widget` green.
- [ ] Actual cached v1 widget still renders legacy cards.
- [ ] Demo keys show canvas → pass and handoff.
- [ ] `ui_block_error` rate near zero for 24 hours.
- [ ] Rollback flag `uiV2: false` verified on staging.
- [ ] Desktop/mobile manual pass on RU and EN.
- [ ] Georgian copy reviewed by a native speaker.
