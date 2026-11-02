# LinkedIn infographic — Standard chatbot vs mono. Agent OS

Final specification. Text, layout, tokens and image prompts for one 1080×1350
LinkedIn infographic. Nothing here is rendered yet: this file is the source of
truth for whoever builds the asset (HTML/CSS at 1080×1350 or Figma).

- Canvas: 1080×1350 (4:5), light theme, English.
- Source of positioning: `content/blog/standard-chatbot-vs-agent-os.mdx`.
- Source of colour: `components/ui/tokens.css`.
- Source of copy rules: `lib/promptbooks/social-strategy.ts` §8–§12.
- Precedents: `components/agent-os/problem.tsx`,
  `components/agentic/architecture-diagram.tsx`,
  `components/agents/agent-before-after.tsx`.

## 1. Copy

```
KICKER      THE $50,000 DIFFERENCE
H1          A chatbot is a surface —
            an Agent OS is a control plane.
MICRO       Same conversation. Different machine.
LEFT LABEL  STANDARD CHATBOT          sub: answers, then stops
RIGHT LABEL mono. AGENT OS            sub: routes, executes, proves
L01 One prompt          R01 Business intent
L02 FAQ lookup          R02 Kernel plans
L03 No write            R03 Agents execute
L04 Ticket to human     R04 Done and logged
GATE L: no gate         GATE R: policy.check()  human.approve()
FOOTERS     Relocates the work.       Removes the work.
FOOTNOTE    model · 10-person team · 3 × 1.5 h/day at $30/h
CTA         https://getmono.site/agent-os/
```

Swaps if the brief changes: `Closed in CRM` instead of R04 (more concrete,
narrower claim); `Text only` instead of L03 (states rather than negates);
`https://getmono.site/enterprise/` as CTA on an Enterprise-targeted cut.

Guardrails already checked: brand is `mono.` lowercase with a period; no emoji,
no exclamation; no banned word from §10; H1 is one sentence; the CTA is a full
`https://` link with a trailing slash; the `$50,000` figure carries its model
footnote (§10: unsourced numbers are not publishable).

## 2. The four stages

The user's frame — Input, Processing, Action, Result — and the deliberate
asymmetry: the chatbot has no ACTION. The empty row is the argument.

| Stage | Standard chatbot | mono. Agent OS |
|---|---|---|
| **01 INPUT** | One prompt | Business intent |
| **02 PROCESS** | FAQ lookup | Kernel plans |
| **03 ACTION** | No write *(dashed empty card)* | Agents execute |
| **04 RESULT** | Ticket to human | Done and logged |
| *gate between 03/04* | *no gate* | *policy.check() → human.approve()* |

Vocabulary is the product's own (`intent → kernel.plan() → agent.execute() →
policy.check() → human.approve() → audit.append()` in
`components/agent-os/copy.ts`). `Ticket to human` is the article's "opens a
ticket and hands the work back to a human"; `Done and logged` covers both the
completed write and the append-only log.

## 3. Layout

1080×1350, margin 88, content 904. Two panels on a shared row grid so the reader
compares on the same horizontal line; one 100px stage column at the far left
carries the 01–04 labels, so no label surface is duplicated.

```
 y=88   THE $50,000 DIFFERENCE                       DM Mono 22 · agentos-muted
 y=124  A chatbot is a surface —                    Inter 600 60/63 · agentos-ink
        an Agent OS is a control plane.
 y=274  Same conversation. Different machine.        Inter 26 · agentos-subtle

 y=340   ┌────────────────────────┐   ┌────────────────────────┐
         │ STANDARD CHATBOT       │   │ mono. AGENT OS         │
         │ answers, then stops    │   │ routes, executes, proves│
         ├────────────────────────┤   ├────────────────────────┤
 01      │ ✕  One prompt          │   │ ✓  Business intent     │
 INPUT   ├────────────────────────┤   ├────────────────────────┤
 02      │ ✕  FAQ lookup          │   │ ✓  Kernel plans        │
 PROCESS ├────────────────────────┤   ├────────────────────────┤
 03      │  - -  No write  - -    │   │ ✓  Agents execute      │
 ACTION  ├────────────────────────┤   ├────────────────────────┤
         │        no gate  ·······│···│··· policy.check() [approve]
 04      │ ✕  Ticket to human     │   │ ✓  Done and logged     │
 RESULT  └────────────────────────┘   └────────────────────────┘

 y=1150 ────────────────────────────────────────────────────────────
        Relocates the work.                Removes the work.
        model · 10-person team · 3 × 1.5 h/day at $30/h
        https://getmono.site/agent-os/                     mono.
```

| Block | px |
|---|---|
| Kicker / H1 (2 lines at 60/63) / micro | 88 / 124–250 / 274–300 |
| Panels | y 340–1144, each 384 wide: x 204–588 and 608–992, 2px divider at x≈597 |
| Stage column | x 88–188 (100), DM Mono 22 index + 20 name, aligned to lane centres |
| Column header | 56 (label 22 + 10 + sub 24), inside 24px panel padding |
| 4 lanes × 164 + gate band 44 | 700 |
| Footer rule / footnote / CTA | 1174 / 1186 / 1216 |
| Bottom margin | 108 |

Node card 384 − 40 padding = 344 usable. Inter 600 32px `Ticket to human` is
≈240px, one line, no clamp needed. Type scale is deliberately 2× a typical web
scale: at 4:5 in-feed the canvas renders at roughly 35–50%, so 26px canvas
becomes 9–13px on a phone. The repo's own 1080 canvas scale uses 30–36 for body
(`wbgen/src/design.ts`), the same 2× relationship.

Type in full:

| Element | Face | Size / line / tracking |
|---|---|---|
| Kicker | DM Mono 400 | 22 / 0.14em, uppercase |
| H1 | Inter 600 | 60 / 63 / −1.4px, 2 lines, measure 904 |
| Micro | Inter 400 | 26 |
| Column label | DM Mono 400 | 22, uppercase, 0.12em |
| Column sub | Inter 400 | 24 |
| Stage index | DM Mono 400 | 22, tabular |
| Stage name | DM Mono 400 | 20, uppercase, 0.1em |
| Node text | Inter 600 | 32 / 36 / −0.4px |
| Gate pills | DM Mono 400 | 20 |
| Footers | Inter 400 | 26 |
| Footnote | DM Mono 400 | 18 |
| CTA | Inter 600 | 26 |

Hairlines: 2px throughout (repo canvas standard). Radii: `radius-agentos` 10px
for panels and cards, `radius-control` 6px for pills.

## 4. Colour

The client asked for red/gray vs green/blue. Keep the semantics, drop the fills:
the house rule is that status colour lives on the lane badge and the outcome
box, not on every node (`components/agentic/architecture-diagram.tsx` comment).
A full red column and a full green column would put a status token on 40% of the
canvas and turn the 90/9/1 palette into a five-colour poster.

| Element | Left — Standard chatbot | Right — mono. Agent OS |
|---|---|---|
| Panel | 2px `agentos-line`, bg `agentos-card` | 2px `agentos-graphite`, bg `agentos-card` |
| Column label (mono 22) | `agentos-subtle` | `agentos-neon-violet` |
| Node text (32) | `agentos-ink` | `agentos-ink` |
| Node icon | ✕ 16px `agentos-faint`, box `line`/`bg` | ✓ 16px `agentos-neon-cyan`, box `neon-cyan-line`/`-soft` |
| Lane badge (1 per row) | circle `down-soft` + `agentos-down` | circle `up-soft` + `agentos-up` |
| 03 ACTION | dashed 2px `agentos-line`, text `agentos-muted` | normal node |
| 04 RESULT | 2px `down-line`, bg `down-soft`, title `ink`, meta `down-text` | 2px `up-line`, bg `up-soft`, title `ink`, meta `up-text` |
| Gate band | `no gate` in `agentos-subtle` | `policy.check()` pill `agentos-muted`; `human.approve()` pill `neon-cyan-line`/`-soft`/`neon-cyan` |
| Kernel accent | — | index 02 in `agentos-neon-violet` |
| Background | `agentos-bg` + `--mono-grid` hairline (2px / 48px pitch) | same |

Contrast measured on `#fafafa`: `ink` 19.3, `graphite` 9.93, `muted` 7.41,
`violet` 6.81, `down-text` 6.20, `cyan` 5.13, `up-text` 4.81, `down` 4.63,
`up` **3.16**, `faint` **2.42**. Therefore: `-text` variants for every piece of
coloured text, base variants only for icons, dots and badges, `faint` for
decoration only — as stated in the header of `components/ui/tokens.css`. Do not
use `--agentos-glow`: in light theme it resolves to a neutral gray shadow
(`0 16px 36px -24px rgba(10,10,10,.45)`), so a violet glow is not expressible
from tokens.

Dark cut (only if an OG or Story variant is needed): bg `#09090b`, card
`#141416`, line `#27272a`, ink `#fafafa`, muted `#a1a1aa`, down `#f87171`,
up `#22c55e`, violet `#a78bfa`, cyan `#22d3ee`.

## 5. Image generation

Generate the background only, never the type. Text in a generated image is
always worse than typeset text, and the node copy above must stay exact.

Two usage modes:

- **A (default, canon-safe):** no AI image at all — flat `agentos-bg` plus the
  repo hairline grid. This is the only variant that satisfies §12 of the social
  strategy ("Визуалы: 8 живых демо и 5 кейсов — источник скриншотов. Стоковые
  картинки не используем").
- **B (requested art):** the isometric render as a header-band texture, masked
  from full opacity at the top to zero by y≈420, so no type ever sits on it.

Midjourney v7 (exact 4:5; run at 1080×1350 or upscale):

```
clean 3D isometric illustration for a business infographic background,
two floating rounded platforms on a seamless warm-grey backdrop,
left platform: cool desaturated grey slab, one cracked tile, a single
loose cube drifting away, matte clay; right platform: deep indigo-to-cyan
block, small frosted-glass cubes joined by thin light threads, precise
and connected; tiny abstract monochrome nodes only, no characters,
soft studio softbox lighting, long soft ambient shadow, subtle ambient
occlusion, matte clay and frosted glass, muted palette, generous empty
negative space in the centre, editorial tech-diagram aesthetic,
high-key, no outlines --ar 4:5 --style raw --v 7 --s 25 --no text,
letters, words, numbers, watermark, logos, UI, screenshots, robots,
faces, arrows, clutter, neon glow, busy background
```

DALL·E 3 / GPT-Image (generate 1024×1792, crop to 1080×1350):

> A clean 3D isometric render used as a background for a business infographic,
> portrait 4:5. Two floating rounded platforms separated by a wide gap: the left
> one cool desaturated grey, matte clay, one cracked tile and a single cube
> drifting away; the right one deep indigo with cyan accents, frosted glass,
> small cubes joined by thin light lines. Muted palette, soft studio lighting,
> long soft shadows, generous empty space in the middle, evenly lit so text can
> sit on top. No text, no numbers, no logos, no people, no robots, no UI, no
> arrows, no charts.

Style anchors for an "Ashish Joshi-like" render without naming the artist in the
prompt: 30° top-down isometric, rounded slabs, matte clay plus frosted glass,
high-key studio background, tiny props, no outlines, restrained accent colour on
one side only. If the name must be kept, use it as a `--sref` reference image
rather than a word in the prompt. The style description above is from design
knowledge, not a checked source: the web-search endpoint returned HTTP 402
(insufficient balance) during research, so no external verification was possible.

## 6. Export checklist

- [ ] 1080×1350 PNG, sRGB, under 5 MB. LinkedIn compresses on upload, so keep
      hairlines at 2px and never below.
- [ ] Text legibility re-checked at 35% zoom (phone feed): kicker, footnote and
      gate pills are the first to fail.
- [ ] Copy matches this file byte for byte, including `mono.` and the trailing
      slash in the CTA.
- [ ] `$50,000` follows its model footnote on the same visual block.
- [ ] The article `content/blog/standard-chatbot-vs-agent-os.mdx` is dated
      2026-11-10. Do not link it from the graphic before that date — it 404s
      until publication. The CTA stays on `/agent-os/`.
- [ ] Filename and UTM for the post itself: `utm_source=linkedin`,
      `utm_medium=social`, `utm_campaign=midmarket-<week>` (social strategy §11).

## 7. LinkedIn caption (optional, not part of the image)

120–180 words, English, one sentence hook, paragraphs of one to two lines, no
markdown headings, no lists, no emoji, last line a verb plus a link. One thesis:
a chatbot is a surface, an Agent OS is a control plane. Say what the four rows
show, name the model basis of the $50,000, close on
`https://getmono.site/agent-os/`.
