# Premium AI Concierge

## UX/UI Audit and "Killer Feature" Roadmap

**Status:** Phase 1 complete. Wave 1 implementation Steps 1–8 are QA-passed; production rollout is pending. See [Wave 1 QA](../02-architecture/WIDGET_WAVE1_QA.md).
**Wave 1 technical spec:** [WIDGET_WAVE1_SPEC.md](../02-architecture/WIDGET_WAVE1_SPEC.md) (approved scope: Foundation + F6 + F2 v1 + F1a).
**Date:** 30 October 2026.
**Scope:** `public/widget.js`, `components/widget/widget-launcher.tsx`, `/api/widget/*`, `lib/widget-agent.ts`, `lib/widget-config.ts`, `lib/booking.ts`, dashboard widget settings, demo content, analytics.
**Goal:** turn the AI concierge from a good chat widget into a premium, visual product that supports the $800+ high-ticket setup and the $49/$99/$199 subscription.

---

## 0. Executive summary

The brief calls the current product "a standard chat interface". The code is already more than that: the widget renders a greeting, quick replies, a booking card, a booking form, a lead form, feedback, voice input, a consent line, a teaser, and a human-handoff state. It is white-label, works in Shadow DOM, supports RU/KA/EN, and has better accessibility than most competitors.

The premium gap is not the number of features. It is the **rendering model**:

1. The server returns four outcomes: text, `booking_card`, `booking_form`, `human_escalation`. The widget renders text bubbles and three fixed card types. There is no general way to say "show a calendar", "show a room gallery", "show a PDF", or "show a service menu".
2. Booking is split across three different experiences: a text list of slots, an interactive card after a tool call, and a legacy form that still collects a date without a time.
3. Niche adaptation is a label, not a product: `mode` changes the tool and six card labels; the visual language, first screen, and content blocks are identical for a dental clinic, a hotel, and a restaurant.
4. The current first screen is mostly empty. On a 400×620 panel, one greeting and a few quick replies leave roughly two thirds of the panel blank, while the demo content that could fill it (services, rooms, menu, prices) already exists in `content/demos/*.json` and is never sent to the widget.
5. The strongest "wow" moments (booking, handoff) are the least designed. Booking ends as a receipt-like card. Handoff is a green pill and a three-second poll.

**Recommendation:** do not rebuild the widget. Add a small, strict **UI block protocol** on top of the existing chat contract, then ship seven features in three waves. The three that carry the premium story are:

- **Booking Canvas** — visual service/date/time selection inside the chat.
- **Appointment Pass** — a boarding-pass-style outcome with QR, calendar file, and next steps.
- **Niche Kits** — clinic, hotel, and restaurant home screens built from content the client already has.

Handoff Theater and Concierge Memory are cheap, high-perceived-value additions. Rich Media is the bridge to visual proof. Camera Intake is the high-risk, high-differentiation pilot for one clinic, after privacy review.

**Guardrails:** the widget script is cached in browsers and cannot be force-updated. Every new server response must keep a text `reply` fallback. All new UI must be constructed from server-validated data, never from model-produced HTML. The brand rules forbid gradients, glow, glass, emoji, and new fonts; premium must come from typography, spacing, line, motion, and content density.

---

## 1. What exists today

### 1.1 Component inventory

| Layer | File | What it does today | Premium gap |
|---|---|---|---|
| Launcher | `components/widget/widget-launcher.tsx` | Server-rendered 60 px button, robot mark, preloads `widget.js`, avoids flash, handles click before script load | Good baseline; the robot is not the mono. brand mark |
| Widget shell | `public/widget.js:537-816` | Shadow DOM, `:host{all:initial}`, 400×620 panel, 24 px radius, dark header, mobile sheet at 420 px | Solid; no viewport/keyboard handling beyond `100vh` |
| Theme | `public/widget.js:88-224`; `lib/widget-config.ts:52-72` | Three hex colors (`primaryColor`, `bgColor`, `textColor`), logo, greeting, quick replies, language | No preset, typography, density, radius, content blocks, or niche identity |
| Messages | `public/widget.js:1506-1554` | Text bubbles, limited markdown (bold, lists), manager label, system pill | No media, cards, carousels, galleries, or attachments |
| Quick replies | `public/widget.js:689-699`, `1066-1087` | Up to 6 full-width rows with chevrons, shown only when `messages.length <= 1` | First screen is a list, not a menu; no icons, prices, or images |
| Composer | `public/widget.js:1100-1335` | Pill input, send, mic (Web Speech API), consent line, optional lead CTA | No attach, no camera, no file preview, no drag-and-drop |
| Booking card | `public/widget.js:1563-1643` | Receipt-like card: name, phone, date, service, note | No reference, QR, calendar file, directions, reschedule, or status |
| Booking form | `public/widget.js:1653-1783` | Legacy form: name, phone, date (no time), service; posts to `/api/widget/lead` | Contradicts Level 1 booking; creates date-only leads |
| Lead form | `public/widget.js:1793-1922` | Name, phone, goal; posts to `/api/widget/lead` | Fine, but visually identical to booking |
| Feedback | `public/widget.js:1417-1498` | Thumbs-up/down under every assistant message, persisted to `/api/widget/feedback` | Clutters the first screen; not contextual |
| Teaser | `public/widget.js:956-977`, `2113-2150` | Bubble after 15 s, once per session, does not auto-open | Good; copy is generic |
| HITL | `public/widget.js:1989-2104` | Amber status dot, "Ожидает менеджера", system pill, 3 s polling | No manager identity, ETA, or transition; no human typing signal (Telegram does not expose it) |
| Agent | `lib/widget-agent.ts:1726-2038` | Intent detection, tools `book_appointment`, `request_lead`, `book_room`, `book_table`, `book_slot`, `request_quote`, `transfer_to_human` | Text-first; tool result becomes a fixed card |
| API | `app/api/widget/chat/route.ts:505-557` | Four response shapes; `reply` always present for text | No generic UI payload; old widget can only ignore unknown fields |
| Availability | `lib/booking.ts:46-51`, `234-264`; `route.ts:586-601` | 10 days, 10:00–18:00, 60 min, Mon–Sat, Tbilisi; ICS busy subtraction | Only for `mode=booking`; hardcoded hours; no capacity/inventory |
| Config | `app/api/widget/config/route.ts:105-117`, `163-172` | Pilots get `mode` and `leadButton`; self-serve gets appearance and limits, **no mode** | Self-serve clients cannot choose a niche flow |
| Dashboard | `components/dashboard/settings-panel.tsx` | Three colors, logo URL, welcome, language, up to 6 quick replies | No niche, service catalog, media, hours, or booking rules |
| Content | `content/demos/*.json` | Services with prices/durations, room cards, menu cards, FAQ | Never reaches the widget; only used by demo pages |
| Events | `lib/widget-events.ts:19`; `app/api/analytics/track/route.ts:30` | `open`, `message`, `booking`; client events `widget_opened`, `booking_started`, `booking_completed` | Cannot measure slot selection, media, handoff, or pass actions |

### 1.2 What is already strong and must be preserved

- **Isolation:** Shadow DOM with `:host{all:initial}` and `box-sizing` inside the shadow root (`public/widget.js:537-551`). The widget will not inherit a client's Tailwind reset or break their layout.
- **Safe rendering:** text is inserted with `textContent`; the mini-markdown parser builds DOM nodes manually and never uses `innerHTML` (`public/widget.js:1362-1411`). This is the right foundation for a generative UI protocol.
- **Accessibility:** `aria-label` on launcher, close, send, mic; `focus-visible` rings; `role="log"` and `aria-live`; `prefers-reduced-motion` (`public/widget.js:590-592`, `802-813`).
- **White-label:** three colors and a logo from config, with contrast-aware text (`public/widget.js:177-224`, `2514-2524`). No "Powered by" branding.
- **Languages:** complete RU/KA/EN dictionaries (`public/widget.js:226-452`), language follows the client config and the question.
- **Human-in-the-loop:** real session state, Telegram delivery, polling, and manager replies (`public/widget.js:1989-2104`).
- **Operational honesty:** when the domain is not allowed, the widget says so instead of showing a fake greeting (`public/widget.js:2597-2606`).
- **Backward compatibility:** `quick_replies` is duplicated in snake_case; `booking_form` is kept for old clients (`app/api/widget/chat/route.ts:531-545`). This instinct should continue.
- **Performance:** no framework inside the widget, no iframe, no external UI dependency; 60 px launcher and preload.
- **The panel is now competitive:** 400×620, 24 px radius, mobile 16 px inset (`public/widget.js:594-602`, `806-810`). The competitor analysis from 27.10 describes 380×450 and a 48 px launcher; the code has moved on. That document needs a refresh.

### 1.3 Where the premium gap is

| ID | Finding | Evidence | Severity | Why it matters |
|---|---|---|---|---|
| A-01 | **Text-first outcome architecture.** The server can only return text, booking card, booking form, or handoff. There is no generic UI payload. | `app/api/widget/chat/route.ts:505-557`; `lib/widget-agent.ts:1805-2038` | P0 | Without this, every visual feature is a one-off hack |
| A-02 | **Three booking experiences.** Text slot list, tool-driven card, legacy form. The user cannot tell which one is the product. | `lib/widget-agent.ts:1761-1771`; `public/widget.js:1563-1783` | P0 | Conversion leak and inconsistent brand experience |
| A-03 | **Legacy form still collects a date without a time** and posts to `/api/widget/lead`. This is exactly the "administrator will call to agree on time" lead the Level 1 booking work was meant to remove. | `public/widget.js:1702-1705`, `1740-1746`; `docs/01-product/AI_AGENT_SPEC.md:157-163` | P0 | Produces low-value leads and contradicts the booking story |
| A-04 | **No `bookings` table, no idempotency, no own busy state.** Two visitors can choose the same slot; a reload can create a duplicate. | `ARCHITECTURE.md:413-415`; `docs/01-product/AI_AGENT_SPEC.md:157-159` | P0 for visual booking | A "confirmed" pass would be a lie; double-booking damages trust |
| A-05 | **Availability exists only for `mode=booking`.** Hotel, restaurant, beauty, auto, winery get no server slot grid; hours are hardcoded 10–18, Mon–Sat. | `app/api/widget/chat/route.ts:586-601`; `lib/booking.ts:46-51` | P1 | Visual booking for hotels/restaurants has no source of truth yet |
| A-06 | **Niche adaptation is shallow.** `mode` changes the tool and six labels; the visual language and first screen are identical across verticals. | `lib/widget-config.ts:22-40`; `public/widget.js:1574-1600` | P0 | "Built for my business" is not visible in the product |
| A-07 | **Self-serve clients cannot select a niche.** `/api/widget/config` sends `mode` only for pilots; the dashboard has no mode/niche/service content. | `app/api/widget/config/route.ts:105-117`, `163-172`; `components/dashboard/settings-panel.tsx` | P0 | The paid self-serve product is stuck in generic chat |
| A-08 | **Demo content is unused.** `services` in `dental-house.json`, `cards` in hotel/restaurant/beauty/auto/winery are rich structured data, but the widget receives none of it. | `content/demos/*.json`; `app/api/widget/config/route.ts:92-115` | P1 | The cheapest path to a niche home screen is already in the repo |
| A-09 | **No rich media.** No image, PDF, or video message type; no storage; no media library. | `public/widget.js:465-469`, `1506-1554`; chat response shapes | P1 | Visual proof is the core of high-ticket selling |
| A-10 | **No camera/upload.** Voice exists (Web Speech API), but there is no attach button, no preview, no upload route. | `public/widget.js:1169-1327` | P1 | Competitors do not have it either; a differentiator is available |
| A-11 | **Micro-interactions are generic.** One static typing row; no tool-specific status; handoff is a pill; feedback appears under the first greeting. | `public/widget.js:1089-1098`, `1417-1498`, `2008-2029` | P1 | Premium is perceived in the 300–800 ms after an action |
| A-12 | **First screen is underfilled.** One greeting, three quick replies, then empty space until the composer. | `screenshots/en-widget.png` | P1 | The first screen is the product demo; empty space reads as unfinished |
| A-13 | **Brand drift.** Default theme is teal `#0d9488` with a robot mascot; mono. brand is monochrome and explicitly "we do not draw AI". | `public/widget.js:88-97`, `872-923`; `docs/BRAND_GUIDELINES.md:89-95`; `docs/ui/RULES.md:86-87` | P1 strategic | The default widget looks like another AI SaaS, not mono. |
| A-14 | **Mobile viewport uses `100vh`.** The on-screen keyboard can cover the composer; no `dvh`, no `visualViewport`. | `public/widget.js:596-598`, `806-810` | P1 | The majority of clinic/hotel traffic is mobile |
| A-15 | **Analytics are too coarse.** Only open/message/booking; no slot, media, handoff, or pass events. | `lib/widget-events.ts:19`; `app/api/analytics/track/route.ts:30` | P1 | Cannot prove that a new UI improved conversion |
| A-16 | **The script is unversioned and cached.** New UI cannot be assumed on old clients; no feature detection or cache-busting contract. | `components/widget/widget-launcher.tsx:52`; `public/widget.js` load | P0 for rollout | A new response type can reach an old widget that ignores it |
| A-17 | **`camera=()` is set on mono. pages.** Voice is allowed via `microphone=(self)`, but camera is denied; on client sites the host's Permissions-Policy applies. | `next.config.mjs:49` | P2 | Camera intake needs a file-input fallback and host documentation |
| A-18 | **Docs drift.** `docs/competitors/ANALYSIS.md` still describes the 450 px panel and 48 px launcher, and says there is no feedback or teaser. | `docs/competitors/ANALYSIS.md:41-75` | P2 | Decisions are being made on stale measurements |

**The uncomfortable conclusion.** The widget has accumulated good features, but they were added as exceptions: a card here, a form there, a state flag there. The next step is not another exception. It is a small rendering system that makes the next ten features cheap and safe.

---

## 2. What "premium" should mean for mono.

The brand rules are explicit: no gradients, no colorful shadows, no glow, no glass, no new fonts, no emoji. That is not a limitation to work around; it is the differentiation. Most AI chat widgets compete on visual noise. A mono. concierge should feel like a well-designed physical object: precise, calm, and finished.

Five principles for this roadmap:

1. **Show, do not tell.** If the answer is a time, show a calendar. If it is a room, show the room. If it is a price list, show the list. Text is the fallback, not the default.
2. **One decision per screen.** A booking canvas asks for service, then date/time, then contact. It does not dump a form with five fields.
3. **A tangible outcome.** The end of a booking is a pass with a reference, a QR, a calendar file, and a next step. "Спасибо, заявка отправлена" is not a product.
4. **Human presence is a visual state.** A manager joining should feel like a person entering the room, not a green toast.
5. **Brand-safe wow.** Depth from hairlines, surfaces, spacing, typography, and 150–250 ms ease-out motion. No glow, no bounce, no mascot cuteness in the default theme.

A useful test for every proposal: **could the client screenshot this and put it in their own Instagram story?** If not, it is not a premium feature.

---

## 3. Seven feature proposals

Effort estimates are rough engineer-days for one full-stack engineer familiar with the repo. They include widget, API, tests, and documentation, but not design exploration. "Complexity" uses the requested Low / Medium / High scale.

One feasibility note applies to all seven: **the widget is vanilla JavaScript in Shadow DOM, not React**, so every new widget component is hand-written HTML/CSS/JS in `public/widget.js`. The dashboard is Next.js + Tailwind, and Supabase is server-only. A proposal is only feasible if it respects that split.

| Feature | Wow | Conversion | Effort | Defensibility | Wave |
|---|---|---|---|---|---|
| F1 Booking Canvas | High | High | 8–12 d | High (booking data + niche rules) | 1 |
| F2 Appointment Pass | High | Medium | 4–6 d | Medium (visual artifact) | 1 |
| F3 Niche Kits | High | High | 10–15 d | High (vertical content + presets) | 2 |
| F4 Rich Media | Medium | High | 8–12 d | Medium (client assets) | 2 |
| F5 Camera Intake | Very high | High | 15–25 d | Very high (vision workflow) | 3 |
| F6 Handoff Theater | Medium | Medium | 3–5 d | Low (easily copied) | 1 |
| F7 Concierge Memory | Medium | Medium | 4–6 d local / 6–10 d server | Medium (retention) | 2 |

### F1. Booking Canvas — visual service, date, and time selection

**The concept.** Replace the text list of slots and the legacy form with an inline, interactive booking canvas inside the conversation. The assistant detects a booking intent, and the server returns a structured block:

- a service selector (from the client's catalog, with price and duration);
- a horizontal 7–10 day date strip;
- a grid of time chips for the selected day;
- a compact contact step (name and phone), pre-filled from the conversation;
- a final review row before confirmation.

The model is used to understand intent and extract the service, but **it never generates or validates the slots**. The server owns the slot grid, exactly as `lib/booking.ts` does today. Tapping a slot does not call the LLM; it calls a deterministic action endpoint that validates the slot and creates the request. This is faster, cheaper, and impossible to hallucinate.

**User flow.**

1. Visitor: "Хочу на чистку в четверг".
2. Assistant: short text + canvas opens with "Профессиональная чистка · 45 мин · от 100 GEL".
3. Date strip highlights Thursday; time chips show free slots.
4. Visitor taps 14:00. The chip becomes ink-filled; a summary row appears.
5. Visitor confirms. Name/phone are pre-filled if already known; otherwise two compact fields.
6. Server validates the slot, creates the booking request, and returns an Appointment Pass (F2).
7. If the slot was taken between render and tap, the canvas updates with a calm error and the nearest three alternatives. No dead end.

**Business value.**

- Removes the highest-friction step: translating "Thursday afternoon" into a typed date and time.
- Reduces the number of turns to a booking, which directly reduces LLM cost and drop-off.
- Makes the product demonstrably different from a text chatbot on the first sales call.
- Justifies the $800 setup because the setup now includes a service catalog, working hours, slot rules, and a branded booking surface — not just a script tag.
- Creates a natural premium tier: real availability and calendar write are paid upgrades; the visual selector is the base experience.

**Technical feasibility: Medium.**

- **Next.js:** add a deterministic action handler. The Wave 1 spec uses an `action` field on `POST /api/widget/chat` so the existing rate limit, client resolution, domain/subscription checks, HITL, and CORS are reused; a dedicated `/api/widget/booking` route is the alternative if separation is preferred. Either way, the handler validates the slot, creates the request, and never calls the LLM.
- **Widget:** a new renderer in `public/widget.js`. No React or Tailwind inside the Shadow DOM; hand-written CSS with the existing token approach. Reuse `lib/booking.ts` output; do not duplicate slot logic. Wave 1 can start with a pre-filled or free-text service; the catalog selector depends on the F3 content model.
- **Supabase:** for Phase 1, reuse `landing_leads` and keep the semantics "request received". For true holds and idempotency, add a `bookings` table with `account_id`, `service`, `starts_at`, `status` (`held`/`requested`/`confirmed`/`cancelled`), `expires_at`, and a unique partial index on active slots. That is a new migration and a larger scope decision.
- **Niche reality:** `availabilityFor` currently returns a grid only for `mode=booking`. Beauty/auto/winery can share the same hour grid. Hotel needs date ranges and room inventory; restaurant needs party size and table capacity. Recommendation: ship the canvas for clinic/beauty/auto first; use a "date range + guests" visual picker with request semantics for hotel/restaurant until capacity data exists.
- **Risk:** a visual selector implies real-time availability. If the system only creates requests, the UI must say "Заявка на это время" and the pass must say "Ждём подтверждения", not "Подтверждено".

**Visual example.**

```
┌──────────────────────────────────────┐
│  Запись · Профессиональная чистка    │
│  45 мин · от 100 GEL                 │
│                                      │
│  Ноябрь 2026                  ‹  ›   │
│  Пн 02   Вт 03   Ср 04   Чт 05 …     │
│  ─────   ─────   ─────   █████       │
│                                      │
│  Четверг, 5 ноября                   │
│  ┌ 10:00 ┐ ┌ 11:00 ┐ ┌ 12:00 ┐      │
│  │       │ │       │ │       │      │
│  └───────┘ └───────┘ └───────┘      │
│  ┌ 13:00 ┐ ┌ 14:00 ┐ ┌ 15:00 ┐      │
│  │       │ │ █████ │ │       │      │
│  └───────┘ └───────┘ └───────┘      │
│                                      │
│  [ Продолжить ]                      │
└──────────────────────────────────────┘
```

Visual rules: selected day and slot are the only ink-filled elements; everything else is a hairline and a surface. Date numerals use tabular figures. Disabled slots are `faint` at 40% opacity, never red. The canvas is 100% width of the message area, 16 px radius, 1 px line. On mobile it becomes a full-width block, not a modal. Transition: 180 ms ease-out on selection; no bounce. The contact step replaces the canvas with a 2-field row, not a separate page.

**Success metrics.** Canvas rendered → slot selected → contact completed → booking request. Median turns to booking. Canvas abandonment by step. Slot conflict rate.

---

### F2. Appointment Pass — the boarding-pass outcome

**The concept.** Replace the receipt-like `booking_card` with a designed outcome: an appointment pass. It is the artifact the visitor keeps, screenshots, and shows at the door. The pass contains:

- status chip: "Заявка принята" or "Подтверждено" (never ambiguous);
- a short reference, for example `DH-7K3M`;
- large date and time, with the weekday;
- service, specialist/resource, duration, price;
- address and a "Маршрут" link;
- "Добавить в календарь" (`.ics` download);
- QR code with the reference (Wave 1; a public pass URL is a later upgrade);
- prep instructions: "Приходите за 10 минут", "Возьмите паспорт", "Не ешьте за 2 часа";
- secondary actions: "Перенести", "Позвонить", "Написать администратору".

For a hotel, the pass becomes a check-in card: check-in/out dates, room type, guests, breakfast time, parking, transfer. For a restaurant: date, time, party size, table location, dress code. For a salon: service, stylist, duration, aftercare.

**Business value.**

- Reduces no-shows and "when is my appointment?" calls. Both are direct operational savings for the client.
- Gives the client a branded artifact they can send to their own customer. That is a visible reason to pay for setup.
- The QR/reference makes the widget feel like a real booking system, not a chat toy.
- A screenshot of the pass is shareable; it becomes organic proof in the client's stories.
- Justifies the $800 setup through pass branding (logo, colors, address, prep copy) and through the calendar integration.

**Technical feasibility: Low–Medium.**

- **Next.js:** the pass is a server-generated payload. `qrcode` is already a dependency (`package.json`), so the QR can be generated server-side as an SVG or a data URL. The `.ics` file can be generated entirely client-side from the appointment data, with no new dependency, using `Blob` and `URL.createObjectURL`. Time zone is `Asia/Tbilisi` (`lib/booking.ts:22`).
- **Supabase:** a reference is easy if the booking is persisted. Without a `bookings` table, the reference can be derived from the `landing_leads` row or the `dialog_id`, but a real reference, reschedule link, and status check require persistence. Start with a short reference from the server response; add `bookings` when F1 moves from requests to confirmed bookings.
- **Widget:** a new pass renderer; it must work in light and dark themes. The QR is an `<img>` with a data URL, alt text "QR-код записи", and a text fallback (the reference) if images are blocked by the host's CSP. Wave 1 limits the pass to `booking|beauty|auto|winery`; hotel/restaurant keep the existing card until their availability model exists.
- **Risk:** do not print "Подтверждено" unless an administrator or calendar confirms it. The pass must have two visual states and honest copy. The QR must point to a live confirmation page or encode the reference only; a dead URL on a printed pass is worse than no QR.

**Visual example.**

```
┌──────────────────────────────────────┐
│ [check] ЗАЯВКА ПРИНЯТА     DH-7K3M   │
│  ────────────────────────────────    │
│                                      │
│  ЧЕТВЕРГ                             │
│  05.11.2026          14:00           │
│                                      │
│  Профессиональная чистка             │
│  45 мин · 100 GEL                    │
│  Врач: Нино Беридзе                  │
│  ────────────────────────────────    │
│  ул. Чавчавадзе 12 · [Маршрут]       │
│  ────────────────────────────────    │
│  [ Добавить в календарь ]            │
│  [ Перенести ]  [ Позвонить ]        │
│                                      │
│  Приходите за 10 минут до приёма.    │
│  Возьмите паспорт и полис.           │
└──────────────────────────────────────┘
```

The perforation is a 1 px dashed line, not a graphic texture. The QR sits in a 72×72 px white square with a hairline; it is the only high-contrast block. The date is 28–32 px Inter 600 with `tabular-nums`; the reference is 11 px DM Mono (or system monospace if the widget cannot load the brand font). Actions are text links with 44 px touch targets, not three filled buttons. On success, the card unfolds from the booking canvas over 220 ms ease-out; with `prefers-reduced-motion`, it appears instantly.

**Success metrics.** Pass viewed, calendar downloaded, directions opened, QR shown, reschedule/cancel clicked, no-show rate reported by the client.

---

### F3. Niche Kits — clinic, hotel, restaurant, salon home screens

**The concept.** A niche preset changes the widget's **first screen and content blocks**, not just a label. When the visitor opens the widget, they see a small, branded "home" that answers the three questions they already have: what do you offer, how much is it, and how do I book?

- **Clinic:** service cards with price and duration, a doctor selector with specialty and next available day, an "Срочно?" chip that routes to the administrator, insurance/payment info.
- **Hotel:** a room gallery (photo, size, guests, price/night, breakfast), date range and guest picker, "Забронировать" per room, parking/transfer chips.
- **Restaurant:** menu categories, 3–5 dish cards per category with price, wine pairing chips, "Забронировать столик" with party size.
- **Salon:** stylist selector with photo/specialty, service menu with duration, "Ближайшее окно" per stylist.

The chat is still there. The home screen is a set of tappable blocks that either send a prepared message or open the booking canvas. The visitor can always type instead.

**Business value.**

- The strongest sales sentence in the category is "this was built for your business". A niche home screen says it in two seconds.
- Tapping a service is faster than typing it and produces a cleaner lead (service is known before the conversation starts).
- It turns each vertical into a productized offer: a dental kit, a hotel kit, a restaurant kit. That supports case studies and vertical outbound.
- It justifies the setup fee because the setup now includes content structuring, imagery, and copy for the home screen.
- It gives the client a reason to choose the $99/$199 tier over the $49 generic widget.

**Technical feasibility: Medium.**

- **Config:** extend `WidgetAppearance` with `preset` and `home` blocks. `accounts.widget` is already `jsonb` (`ARCHITECTURE.md:348`), so no migration is needed for the data; only the type and the normalization function change. Add `mode` and `preset` to the self-serve config response — this is the missing piece today (`app/api/widget/config/route.ts:163-172`).
- **Content:** for vertical demos, extend `content/demos/*.json`; for pilots, extend `content/clients/*.json`. The data already exists in the demo files (`services`, `cards`, `faqs`). For self-serve, add a dashboard section: choose a preset, edit service/room/menu items, upload images (depends on F4), set hours and booking rules.
- **Widget:** one renderer with an allowlist of block types (`service_grid`, `room_gallery`, `menu_list`, `staff_picker`, `hours_card`, `location_card`, `faq_chips`). No per-niche codebases. Images use the media pipeline from F4; until then, CSS placeholders with the client's initial.
- **Visual differentiation:** preset controls density, image aspect ratio, header composition, and default block order. It does **not** invent new colors or fonts. The client's `primaryColor` still drives the accent; the mono. default stays neutral.
- **Scope discipline:** build three presets (clinic, hotel, restaurant) plus universal. Salon can reuse the clinic/staff pattern.

**Visual example.**

```
CLINIC                          HOTEL
┌───────────────────────┐       ┌───────────────────────┐
│ Dental House     ×    │       │ Vera Hotel       ×    │
│ Нино, администратор   │       │ Ресепшен 24/7         │
│                       │       │                       │
│ Услуги                │       │ Номера                │
│ ┌───────────────────┐ │       │ ┌───────────────────┐ │
│ │ Чистка   100 GEL  │ │       │ │ [ photo 16:9 ]    │ │
│ │ 45 мин            │ │       │ │ Deluxe  260 GEL   │ │
│ └───────────────────┘ │       │ │ 26 м² · 2 гостя   │ │
│ ┌───────────────────┐ │       │ └───────────────────┘ │
│ │ Имплант  800 GEL  │ │       │ ┌───────────────────┐ │
│ └───────────────────┘ │       │ │ [ photo 16:9 ]    │ │
│                       │       │ │ Suite   380 GEL   │ │
│ [ Записаться ]        │       │ └───────────────────┘ │
│ Спросить консьержа…   │       │ [ Забронировать ]     │
└───────────────────────┘       └───────────────────────┘

RESTAURANT
┌───────────────────────┐
│ Salobia          ×    │
│ Кухня · Вино          │
│                       │
│ [ Кухня ] [ Вино ]    │
│ ┌───────────────────┐ │
│ │ Хинкали  12 GEL   │ │
│ │ 5 шт · ручная лепка│ │
│ └───────────────────┘ │
│ ┌───────────────────┐ │
│ │ Саперави 18 GEL   │ │
│ └───────────────────┘ │
│ [ Забронировать ]     │
└───────────────────────┘
```

The home screen is calm: 12 px labels, 14 px values, 1 px dividers, no card shadows. Images are the only "loud" element and are tightly cropped. The composer remains pinned at the bottom. On mobile, the home screen scrolls under a fixed header; the first two blocks fit above the fold on a 375×667 screen.

**Success metrics.** Home block tap rate, service preselected rate, first-message rate, booking rate by preset, sales close rate by vertical.

---

### F4. Rich Media — images, PDFs, and video links with a media library

**The concept.** The bot can send media directly in the conversation:

- an image card with a caption (before/after whitening, room photo, dish, salon work);
- a PDF card (price list, menu, insurance instructions, post-op care);
- a video card (room tour, clinic tour, 30-second treatment explainer) as a hosted file or a link.

The bot does not invent URLs. The server exposes a **media catalog** per client (IDs, titles, alt text, tags, intent hints), and the model may choose a `media_id`. The server resolves the ID to a signed/proxied URL and sends a validated media block. The dashboard has a media library: upload, title, alt text, tags, attach to a service or FAQ.

**Business value.**

- Visual proof is the shortest path to a high-ticket sale: a whitening result, a room, a dish, a salon portfolio.
- A price-list PDF is a lead magnet and reduces repetitive price questions.
- Media replaces long text answers, reducing tokens and improving clarity.
- It makes the demo feel alive; a chat that can show the result is a different product from a chat that describes it.
- Justifies setup work: shooting/selecting 10–20 assets and writing alt/caption copy is part of the $800 onboarding.

**Technical feasibility: Medium (images/PDF), High (video upload).**

- **Supabase Storage:** private bucket per client, signed URLs with a short TTL, or a proxy route `GET /api/widget/media/[id]` that checks `api_key`, domain, and subscription, then streams the object. The browser must never talk to Supabase directly (`ARCHITECTURE.md:58-60`). Proxy is safer but adds bandwidth; signed redirect is cheaper but may be blocked by the host site's CSP.
- **Upload:** dashboard-only route with auth, MIME sniffing (not just `Content-Type`), size limits (for example 10 MB image, 20 MB PDF), image dimension limits, EXIF stripping, no SVG, and alt text required. Video: link-only in Phase 1; no upload.
- **Widget:** `img` with `loading="lazy"`, explicit `width`/`height` to avoid layout shift, `alt` mandatory, caption below. Lightbox inside the Shadow DOM with focus trap, close button, Escape, and focus return. PDF card: title, size, page count if known, "Открыть" link. Video card: thumbnail, play icon, duration, opens the link.
- **CSP risk:** the widget runs on the client's domain, so the client's `img-src`/`media-src` applies. Document this in onboarding; prefer same-origin proxy URLs; always render a text/link fallback if the image fails.
- **Security:** media can contain PII (a patient photo). Private by default, retention policy, no indexing, no public bucket listing.

**Visual example.**

```
┌──────────────────────────────┐
│ [ Фото: результат отбеливания│
│   до / после, 16:9 ]         │
│                              │
│ Отбеливание Zoom · 300 GEL   │
│ [ Записаться ]               │
└──────────────────────────────┘

┌──────────────────────────────┐
│ PDF  Прайс-лист 2026         │
│ 2.4 MB · 8 страниц           │
│ [ Открыть ]                  │
└──────────────────────────────┘

┌──────────────────────────────┐
│ [ Фото номера + play 0:32 ]  │
│ Deluxe · 26 м² · балкон      │
│ [ Забронировать ]            │
└──────────────────────────────┘
```

Media cards are edge-to-edge inside the message column, with a 1 px line and no bubble. The image has a 16:9 or 4:3 crop, `object-fit: cover`. Caption is 11–12 px `subtle`, not a headline. The play button is a 40 px circle with an ink fill; no glow. Opening a lightbox dims the chat, not the host page, and locks scroll inside the panel.

**Success metrics.** Media sent, media opened, media→booking, PDF opened, video played (link click), answer length/token reduction.

---

### F5. Camera Intake — photo upload and visual triage

**The concept.** Add an attach/camera button to the composer. A visitor can send a photo of a broken tooth, a stain, a room defect, or a reference hairstyle. The server stores it privately, sends it to a vision-capable model, and returns a structured **intake card**:

- what is visible, in neutral language;
- urgency: low / medium / high, with a clear "this is not a diagnosis" line;
- recommended service;
- "Записаться на осмотр" action;
- the photo is attached to the lead so the administrator sees it in Telegram.

For a hotel: "Проблема в номере" with room number, photo, and a maintenance ticket. For a salon: reference photo attached to the booking notes.

**Business value.**

- Converts a hesitant visitor into a qualified lead: sending a photo is a low-commitment action.
- Radically differentiates from every text-only chatbot.
- Reduces back-and-forth ("send us a photo by email") and gives the administrator context before the call.
- Creates a natural premium/enterprise feature and a strong demo moment.
- Justifies setup through a custom vision workflow and staff training.

**Technical feasibility: High.**

- **Capture:** a hidden file input restricted to images, with a mobile capture hint, works without `getUserMedia`; a separate camera stream is optional. Client-side compression to max 1600 px / ~1.5 MB via canvas keeps uploads fast and strips some metadata; server must still validate magic bytes.
- **Upload:** new `POST /api/widget/upload` with `api_key`, `dialog_id`, rate limit, domain check, 8–10 MB limit, JPEG/PNG/WebP only, dimension checks, EXIF stripping, private storage. No SVG. Optional moderation.
- **Vision:** a vision-capable model via OpenRouter (configured per environment), with a strict prompt that forbids diagnosis. Return a structured object, not free text; the widget renders the intake card from validated fields. Include a safety path: severe pain, bleeding, swelling, or emergency wording → "Позвоните администратору" and a human handoff.
- **Privacy and medical policy:** explicit consent before upload ("Фото увидит администратор клиники"), privacy link, retention period, deletion path, no diagnosis, no storage of sensitive data longer than needed. This is the gating item; do not ship without it.
- **Camera policy:** `next.config.mjs:49` sets `camera=()`; that applies to mono. pages. On client sites the host's Permissions-Policy applies. The file-input fallback must always work.
- **Cost/latency:** vision calls are slower and more expensive than text. Show a skeleton with "Смотрю фото…" (honest), a 20–30 s timeout, and a graceful "Не удалось распознать, опишите словами" fallback.

**Visual example.**

```
Composer:
┌──────────────────────────────────────┐
│  [attach] Сообщение…    [ mic ] [send]│
└──────────────────────────────────────┘

User message:
┌──────────────────────────────┐
│ [ photo thumbnail 180×135 ]  │
│ Скол на переднем зубе        │
└──────────────────────────────┘

Bot intake card:
┌──────────────────────────────┐
│ На фото виден скол на        │
│ переднем зубе.               │
│                              │
│ Срочность: средняя           │
│ Рекомендуем: консультация    │
│ и осмотр — 20 минут, бесплатно│
│                              │
│ Это не диагноз. Точный план  │
│ лечения — после осмотра.     │
│ [ Записаться на осмотр ]     │
└──────────────────────────────┘
```

The intake card uses a neutral surface, not red. Urgency is a small label with a dot; only "high" uses the `down` token, and only for the dot/text, never a full red card. The disclaimer is always visible, not hidden behind a tooltip. The photo can be tapped to expand but cannot be downloaded by default (privacy).

**Success metrics.** Photo upload started/completed, intake card shown, intake→booking, administrator feedback on photo usefulness, safety incidents (target zero).

---

### F6. Handoff Theater — human presence and micro-interactions

**The concept.** Make the transition to a human a designed moment, and make waiting feel alive without lying.

- **Concierge state:** while the server is working, the typing row shows a calm label ("Секунду, проверяю…") and three dots. If the server later supports streaming/status, the label becomes specific ("Смотрю расписание…", "Проверяю свободное время…"). Do not fake specific work before the server confirms it.
- **Handoff:** the header dot turns amber; a system line appears ("Передаю администратору…"); then a manager card appears with name, role, and a real ETA if configured ("Нина, администратор · обычно отвечает за 2 минуты"). The conversation gets a subtle vertical rail marking "человек в диалоге".
- **Human presence:** when the manager is available, show "Нина на связи · ждём ответа 00:42". Human typing is not available from Telegram in Wave 1; show elapsed waiting time, which is honest. A future manager console can add real typing events.
- **Message motion:** new messages enter with a 120 ms stagger, 4 px translate and opacity; the booking canvas morphs from the bubble height to the card; the pass unfolds. All with `ease-out`, 150–250 ms, and `prefers-reduced-motion`.
- **Feedback:** move the thumbs-up/down row to a quiet position that appears after the second assistant message or on hover/focus, not under the greeting.

**Business value.**

- The handoff is the most fragile moment in the funnel. A clear human transition reduces abandonment and complaints.
- Perceived responsiveness is often more important than actual latency; a calm, honest status buys patience.
- It costs little and makes the product feel premium in every conversation, not only in bookings.
- Gives the sales demo a "watch this" moment that is easy to show.

**Technical feasibility: Low–Medium.**

- **Widget:** CSS transitions and a few DOM states; no new dependency. The current `setLoading`, `setWaitingManager`, and polling already provide the hooks (`public/widget.js:1968-1977`, `2008-2104`).
- **API/config:** add optional `managerName`, `managerRole`, `responseTime` to the widget config. For future real human typing (not Wave 1; Telegram does not expose it), add a `typing` flag to the session store (`lib/widget-sessions.ts`) and return it from `GET /api/widget/messages`.
- **Honesty:** the ETA must be configured, not invented. If no ETA is known, say "Администратор подключился" and show elapsed time.
- **No sound, no confetti, no avatar animation loops.** The brand forbids bounce and spectacle.

**Visual example.**

```
┌──────────────────────────────────────┐
│ ● Нина, администратор   · отвечает   │
│   обычно за 2 минуты                 │
├──────────────────────────────────────┤
│                                      │
│  ── Передаю администратору ──        │
│                                      │
│  ┌────────────────────────────────┐  │
│  │ Н  Нина · администратор        │  │
│  │ Здравствуйте, я на связи.      │  │
│  │ Уточню время и подтвержу.      │  │
│  └────────────────────────────────┘  │
│                                      │
│  Нина на связи · ждём ответа 00:42   │
│                                      │
└──────────────────────────────────────┘
```

The rail is a 2 px line in `line-strong`, not a colored border. The manager bubble uses the same surface as the bot but with a small name tag. The transition is 220 ms; the status dot changes color with a 200 ms transition. If reduced motion, all states switch instantly.

**Success metrics.** Handoff shown → first human reply; time to first human reply; handoff abandonment; CSAT after handoff.

---

### F7. Concierge Memory — returning visitor and resumable booking

**The concept.** A concierge remembers. On return, the widget can show:

- "С возвращением, Нино" (only if the name was explicitly provided and stored with consent);
- the last appointment pass with status and actions;
- "Продолжить запись" restoring the selected service/date;
- preferred language, last specialist, last room type (for hotels), last stylist (for salons).

Phase 1 can be client-side only: `localStorage` for the last booking summary and the last canvas state, with a clear "Забыть" action. Phase 2 can persist a booking reference server-side and identify the visitor by phone after a booking, with consent; never store medical details in the widget.

**Business value.**

- Repeat bookings are the cheapest revenue a clinic/hotel can get. A one-tap "book again" is a direct conversion mechanic.
- Personalization is the difference between a chatbot and a concierge; it supports the premium story.
- Reduces re-entry friction for visitors who leave mid-booking.
- Creates a natural premium/retention feature for the $199 tier.

**Technical feasibility: Medium.**

- **Phase 1:** `localStorage` is already used for history (`public/widget.js:482-531`). Add a small `memory` object with a version, last service, last date, last appointment summary, and language. Do not store phone/name unless necessary; if stored, make it clear and clearable.
- **Phase 2:** requires `bookings` (F1/F2) and an identity step. Use the booking phone with consent; store a hash, not raw PII. Cross-device requires a login or a magic link, which is a bigger product decision.
- **Privacy:** shared devices are common in clinics and hotels. The welcome-back card must be dismissible and must not reveal a phone number or medical details. "Забыть" must clear local memory and the server session.
- **Widget:** a welcome-back card with a compact pass and two actions ("Продолжить", "Новая запись"). It replaces the generic greeting only when there is a real saved state.

**Visual example.**

```
┌──────────────────────────────────────┐
│  С возвращением, Нино                │
│  Ваша запись: чт, 5 ноября, 14:00    │
│  Чистка · Нино Беридзе               │
│  [ Открыть запись ]  [ Новая запись ]│
└──────────────────────────────────────┘
```

The card is a compact version of the pass, not a new visual language. It sits above the quick replies. If the appointment is in the past, it becomes "Спасибо, что были. Записаться снова?".

**Success metrics.** Return-visit rate, resume rate, repeat bookings, memory dismissal rate, privacy complaints (target zero).

---

## 4. Foundation work (not a feature, but the prerequisite)

These five pieces make the seven features cheap and safe. They should be approved together with Wave 1.

1. **UI block protocol.** Add a typed `ui` array to the chat response, for example a list of blocks with `type`, `version`, and validated props. The widget renders only allowlisted block types; unknown types fall back to the text `reply`. The server constructs blocks from validated data; the model never emits HTML or URLs directly. Start with six blocks: `booking_canvas`, `appointment_pass`, `service_grid`, `media`, `intake_card`, `handoff`.
2. **Versioned widget script.** Serve `/widget.js?v=2` (or a content-hashed URL) and add a `data-widget-version`/feature flag. Old cached widgets keep working because every response keeps `reply`. New clients get the new UI. Add a capability check in the widget so a new server can detect old clients and skip unsupported blocks.
3. **Event taxonomy.** Extend `widget_events` metadata (no schema change needed if `metadata` is `jsonb`): `ui_block_rendered`, `slot_viewed`, `slot_selected`, `canvas_completed`, `pass_viewed`, `pass_action`, `media_viewed`, `media_opened`, `upload_started`, `upload_completed`, `upload_failed`, `handoff_shown`, `handoff_first_reply`, `memory_resumed`. Keep the existing `open`/`message`/`booking` counters.
4. **Booking state machine.** Decide the semantics before building the canvas: `requested` (no real-time availability, administrator confirms) vs `held` (short reservation, expires) vs `confirmed` (calendar write). The current system is `requested`. A visual selector can still ship as `requested`, but the copy and pass must say so. If the business wants `confirmed`, add the `bookings` table and calendar write first.
5. **Content model.** A single normalized shape for services, rooms, menu items, staff, hours, and media. Pilots get it from `content/demos/*.json`; self-serve gets it from `accounts.widget.home`. One renderer, three presets, no per-client code.

---

## 5. Roadmap

### Wave 1 — "It already looks premium" (2–3 weeks)

| Order | Work | Why first | Effort |
|---|---|---|---|
| 1 | Foundation 1–3: UI block protocol, versioning, events | Without it, features are one-offs | 5–7 days |
| 2 | F6 Handoff Theater + micro-interactions | Cheapest visible wow; no backend risk | 3–5 days |
| 3 | F2 Appointment Pass (v1: reference from server, `.ics`, QR, actions) | Turns every booking into a tangible artifact | 4–6 days |
| 4 | F1 Booking Canvas for `booking`/beauty/auto/winery | Flagship visual feature; uses existing slot grid | 8–12 days |

**Outcome:** a visitor can book visually, receives a pass, and sees a human handoff that feels designed. This is enough to re-record the sales demo.

### Wave 2 — "It was built for your business" (3–4 weeks)

| Order | Work | Why | Effort |
|---|---|---|---|
| 5 | F3 Niche Kits: clinic, hotel, restaurant + dashboard preset | The strongest sales differentiator | 10–15 days |
| 6 | F4 Rich Media: images, PDF, video links + media library | Visual proof; feeds niche kits | 8–12 days |
| 7 | F7 Concierge Memory (Phase 1, local) | Repeat bookings; low risk | 4–6 days |

**Outcome:** each vertical has a distinct home screen and a media library. This is the product that supports a $99/$199 subscription and a $800 setup.

### Wave 3 — "The category of one" (4–6 weeks, pilot)

| Order | Work | Why | Effort |
|---|---|---|---|
| 8 | F5 Camera Intake (one dental pilot, non-diagnostic) | Highest differentiation, highest risk | 15–25 days |
| 9 | F1 Phase 2: `bookings` table, holds, idempotency, calendar write | Real confirmed bookings; removes double-booking | 8–12 days |
| 10 | F7 Phase 2: server-side memory / cross-device | Retention, but only after identity and consent | 6–10 days |

**Outcome:** a defensible premium product with a visual intake flow and real booking persistence.

### Dependencies

- F1 depends on Foundation 1, 4, and (for hotel/restaurant) a capacity/hours model that does not exist yet.
- F2 depends on F1 for a reference; a v1 pass can ship on top of the current `booking_card`.
- F3 depends on F4 for images, but can ship with typographic cards and client initials first.
- F5 depends on F4's upload/storage and a privacy review.
- F7 depends on F2 for the saved appointment and on F1 for resume state.

### What to do in parallel

- Refresh `docs/competitors/ANALYSIS.md` with the current 400×620 / 60 px measurements and the features that now exist (teaser, consent, feedback, voice).
- Add a "design debt" ticket for the mobile viewport (`dvh`, `visualViewport`) and the feedback placement. These are small and should not wait for Wave 1.
- Write the privacy copy for media and camera before the first line of upload code.

---

## 6. The business case for $800+

The $800 is a one-time setup for a high-ticket client who does not want to configure a SaaS. The current widget does not visually justify that number: it looks like a good $49 chat plugin. The proposals change the unit of sale from "a chat widget" to "a branded booking surface":

| What the client buys | Why it is worth $800 | Which feature proves it |
|---|---|---|
| A booking experience that matches their brand | Service catalog, hours, slot rules, branded canvas, pass | F1 + F2 |
| A site that feels built for their vertical | Clinic/hotel/restaurant home screen with their content | F3 |
| Visual proof of their work | Before/after, rooms, menu, PDF price list | F4 |
| A concierge, not a chatbot | Human handoff, memory, personal greeting | F6 + F7 |
| A differentiated intake | Photo triage for a clinic or hotel defect | F5 |

**Packaging recommendation.**

- **Start $49:** universal chat, booking canvas (request semantics), basic pass.
- **Growth $99:** niche kit, media library (images/PDF), handoff theater, memory (local).
- **Premium $199:** camera intake, custom preset, priority support, SLA, cross-device memory.
- **High-ticket $800 setup:** niche kit, 10–20 media assets, service/hours/booking rules, pass branding, staff training, 30 days of iteration.

**Guardrail:** do not sell "confirmed bookings" until the `bookings` table and calendar write exist. Selling a visual selector with request semantics is honest and still valuable; selling a "confirmed" pass without persistence is a refund waiting to happen.

---

## 7. Metrics and experiment plan

### Funnel

```
open → first message → booking intent → canvas shown → slot selected
     → contact completed → booking request → pass viewed → pass action
```

### Events to add

| Event | When | Properties |
|---|---|---|
| `ui_block_rendered` | Any new block is rendered | `block`, `version`, `preset` |
| `slot_viewed` | Canvas shows a day | `date`, `slots_count` |
| `slot_selected` | Visitor taps a slot | `date`, `time`, `service` |
| `canvas_completed` | Contact step submitted | `service`, `date`, `time`, `turns` |
| `pass_viewed` | Pass is rendered | `status`, `reference` |
| `pass_action` | `.ics`, QR, directions, reschedule | `action` |
| `media_viewed` / `media_opened` | Media card shown / opened | `media_id`, `kind` |
| `upload_started` / `upload_completed` / `upload_failed` | Camera/upload flow | `kind`, `size`, `reason` |
| `handoff_shown` / `handoff_first_reply` | Human transition | `reason`, `wait_ms` |
| `memory_resumed` | Return visitor resumes | `age_days` |

### Target metrics (to validate, not to promise)

- Booking completion rate per canvas started (baseline from current `booking_started`/`booking_completed`).
- Median turns and median time to booking.
- Slot conflict rate and duplicate request rate.
- Handoff abandonment rate and time to first human reply.
- Media→booking rate.
- LLM cost per booking (goal: lower, because the canvas removes clarification turns).
- p95 response time and widget size (keep the script under a defined budget; measure before/after).

### Experiment design

Run an A/B test per niche with `dialog_id` assignment on the server. Show the old flow to 50% and the new flow to 50% for two weeks. Do not compare across niches; clinic and hotel baselines are different. Track guardrails: error rate, handoff rate, no-show rate (client-reported), and complaints. Stop if the p95 latency or error rate regresses.

---

## 8. Risks and mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Cached old widget ignores new UI | New feature silently missing for existing clients | Keep `reply` fallback; version the script; feature-detect; document the rollout |
| Prompt injection tries to trigger fake UI or a malicious link | XSS/phishing inside a trusted widget | Server constructs blocks from validated data; allowlist; no model URLs/HTML; URL scheme checks |
| Media blocked by host CSP | Broken image cards on strict sites | Same-origin proxy; `onerror` fallback to a link/text; document in onboarding |
| Patient/guest photo privacy | Legal and reputational damage | Explicit consent; private bucket; retention; EXIF strip; no diagnosis; deletion path |
| Visual booking implies real availability | Double-booking, angry client | "Request" semantics until `bookings` exists; conflict UI; idempotency; honest pass status |
| Scope creep into a full booking engine | Missed deadlines, fragile product | Phase the canvas; hotel/restaurant capacity later; three presets only |
| Brand drift into "AI SaaS" | Loses mono. differentiation | Neutral default; no gradients/glow/emoji; design review against `docs/ui/RULES.md` |
| Performance regression from media/QR | Slow first paint | Lazy media; server-side QR; no heavy widget dependencies; size budget in CI |
| Accessibility regressions in custom canvas | Keyboard/screen-reader users blocked | Roving tabindex for date/slot grids; `aria-selected`; focus management; reduced motion; test with keyboard only |
| Mobile keyboard covers the composer | Cannot send a message | `dvh`, `visualViewport` resize handling, scroll into view on focus |

---

## 9. What not to build

- **No neon gradients, glass, glow, 3D, or "AI orb".** The brand rules forbid it, and it is the fastest way to look like every other AI widget.
- **No fake progress.** Do not show "Проверяю расписание" before the server is actually checking it. Honest generic states are better than theater.
- **No full calendar write in Wave 1.** The product currently creates requests, and the pass must say so.
- **No video upload in Wave 1.** Link to hosted video; upload is a separate storage/compliance project.
- **No diagnosis.** Camera Intake must say "это не диагноз" and route urgent cases to a human.
- **No second chat.** The niche home screen and the canvas are parts of the same conversation, not a parallel UI.
- **No per-client custom code.** Three presets and six block types; everything else is content.

---

## 10. Approval checklist

Please confirm the following before any code is written:

1. **Which three features should Wave 1 contain?** Recommended: F1 Booking Canvas, F2 Appointment Pass, F6 Handoff Theater, plus the foundation.
2. **Booking semantics:** keep "request" (fast, honest, no migration) or invest in `bookings` + calendar write for "confirmed"? Recommended: request first, confirmed in Wave 3.
3. **Brand direction:** keep the robot mascot and teal default, or move the default to a neutral mono. palette with the client's brand as the only accent? Recommended: neutral default; robot optional per client; no teal.
4. **Media storage:** Supabase Storage private bucket with a proxy route, or public assets for pilots? Recommended: private + proxy, with a text fallback.
5. **Camera Intake:** approve a one-clinic pilot with non-diagnostic copy, or defer to Wave 3? Recommended: defer until F4 is stable.
6. **Versioning:** approve `/widget.js?v=2` and the `reply` fallback contract. Recommended: yes, before any new UI.
7. **Event taxonomy:** approve the additional events and the A/B plan. Recommended: yes, before the first feature.

### Decision needed now

The smallest useful next step is **Foundation + F6 + F2-lite**. It produces a visibly more premium product in about two weeks without touching the booking data model, and it gives us a new sales demo while the larger canvas is built.

If you want the biggest visual jump first, choose **F1 + F2** and accept that hotel/restaurant need a follow-up capacity model. If you want the strongest sales story first, choose **F3 + F4** and accept that the booking flow stays text-based for one more wave.

---

## Appendix A. Current API response shapes

| Endpoint | Current response | What it prevents |
|---|---|---|
| `GET /api/widget/config` | `name`, `greeting`, `theme`, `avatarUrl`, `welcomeMessage`, `quickReplies`/`quick_replies`, `lang`; pilots add `mode`, `leadButton`, `demo`; self-serve adds `limit_exhausted`, `remaining` | No niche/home content for self-serve |
| `POST /api/widget/chat` | `{ reply }` or `{ type: 'booking_card', appointment }` or `{ type: 'booking_form', service, prefill? }` or `{ type: 'human_escalation' }` | No generic UI block, media, or action result |
| `POST /api/widget/lead` | `{ ok, delivered? }` | No file/attachment field |
| `GET /api/widget/messages` | `{ status, messages[] }` | No typing/manager metadata |
| `POST /api/widget/feedback` | `{ ok, stored }` | Fine |
| `POST /api/analytics/track` | `widget_opened`, `booking_started`, `booking_completed` | Too few events for visual features |

## Appendix B. Current content that can power niche kits

| File | Structured content |
|---|---|
| `content/demos/dental-house.json` | 5 services with price, duration, description; RU/KA knowledge |
| `content/demos/hotel.json` | 3 room cards with description, price, meta; FAQ; hours |
| `content/demos/restaurant.json` | 9 menu/wine cards with description, price; FAQ; hours |
| `content/demos/beauty.json` | 4 service cards; FAQ |
| `content/demos/auto.json` | 4 service cards; FAQ |
| `content/demos/winery.json` | 4 experience cards; FAQ |
| `content/clients/*.json` | Pilot knowledge, theme, quick replies, language |

This is the cheapest content migration in the project: the data is already structured, and the widget currently receives none of it.

---

*Phase 1 ends here. Wave 1 Steps 1–8 are implemented and QA-passed. Wave 3 adds real `bookings`/migration 024. Migration 023/024 and the demo → pilot → self-serve rollout remain operational steps; see the [QA and rollout document](../02-architecture/WIDGET_WAVE1_QA.md).*
