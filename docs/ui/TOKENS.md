# Токены `mono.`

> Источник истины — код: [`components/ui/tokens.css`](../../components/ui/tokens.css) и
> [`tailwind.config.ts`](../../tailwind.config.ts). Этот документ объясняет, как ими
> пользоваться, и фиксирует значения. Разошлись — прав код.

## 1. Слои токенов

```text
--mono-*        базовый слой: значения и две темы (tokens.css)
     ↓
--agentos-*     совместимые алиасы → Tailwind-классы agentos.*
--hdr-*         публичный хром: всегда Pure Black (site-header, site-menu,
                announcement-banner), от темы страницы не зависит
--d-*           палитра портфолио (/design, /agents, /stack) — app/design/design.css
     ↓
палитра Vercel  только /admin: `html:has([data-admin-scope])` переопределяет
                нейтрали и акцентную пару (блок «Vercel» в tokens.css)
     ↓
компоненты      только классы agentos.* и var(--mono-*); HEX запрещён
```

`agentos` — историческое имя. Бренд — `mono.`, CSS-переменные — `--mono-*`,
Tailwind-классы — `agentos.*`. Ключи **не переименовываются**: на них живут
сотни компонентов. Новое добавляется рядом.

Legacy-переменных `--bg/--card/--line/--muted/--white` больше нет: имена
освобождены под контракт shadcn (`--muted` там заливка, а не текст), а
`globals.css` читает `--mono-*` напрямую. Палитра Vercel ограничена админкой,
чтобы публичные страницы не менялись до отдельного решения.

## 2. Палитра `agentos.*`

Все цвета — ссылки на CSS-переменные, поэтому класс сам переключается вместе с
темой. HEX ниже — значения из `tokens.css`, а не то, что можно писать в
компоненте.

| Роль | Класс | Переменная | Светлая | Тёмная |
|---|---|---|---|---|
| Фон страницы | `bg-agentos-bg` | `--mono-bg` | `#fafafa` | `#09090b` |
| Карточка | `bg-agentos-card` | `--mono-card` | `#ffffff` | `#141416` |
| Волосяная линия | `border-agentos-line` | `--mono-line` | `#e5e5e5` | `#27272a` |
| Основной текст | `text-agentos-ink` | `--mono-ink` | `#0a0a0a` | `#fafafa` |
| Вторичный текст | `text-agentos-muted` | `--mono-muted` | `#52525b` | `#a1a1aa` |
| Подпись (AA) | `text-agentos-subtle` | `--mono-subtle` | `#6b6b6b` | `#a1a1aa` |
| Декор | `text-agentos-faint` | `--mono-faint` | `#a3a3a3` | `#71717a` |
| Мягкая заливка | `bg-agentos-soft` | `--mono-soft` | `#f5f5f5` | `#1a1a1d` |
| Графит | `text-agentos-graphite` | `--mono-graphite` | `#404040` | `#a1a1aa` |
| Рост | `text-agentos-up` | `--mono-up` | `#16a34a` | `#22c55e` |
| Рост, текст | `text-agentos-upText` | `--mono-up-text` | `#15803d` | `#4ade80` |
| Падение | `text-agentos-down` | `--mono-down` | `#dc2626` | `#f87171` |
| Успех, заливка | `bg-agentos-upSoft` | `--mono-up-soft` | `#f0fdf4` | `rgba(34,197,94,.10)` |
| Успех, линия | `border-agentos-upLine` | `--mono-up-line` | `#bbf7d0` | `rgba(34,197,94,.32)` |
| Провал, заливка | `bg-agentos-downSoft` | `--mono-down-soft` | `#fef2f2` | `rgba(248,113,113,.10)` |
| Провал, линия | `border-agentos-downLine` | `--mono-down-line` | `#fecaca` | `rgba(248,113,113,.32)` |
| LLM, текст | `text-agentos-llmText` | `--mono-llm-text` | `#5b21b6` | `#c4b5fd` |
| LLM, заливка | `bg-agentos-llmSoft` | `--mono-llm-soft` | `#f5f3ff` | `rgba(139,92,246,.10)` |
| LLM, линия | `border-agentos-llmLine` | `--mono-llm-line` | `#ddd6fe` | `rgba(139,92,246,.32)` |
| Agent OS, неон | `text-agentos-neon-violet` | `--mono-neon-violet` | `#6d28d9` | `#a78bfa` |
| Agent OS, заливка | `bg-agentos-neon-violet-soft` | `--mono-neon-violet-soft` | `#f5f3ff` | `rgba(167,139,250,.12)` |
| Agent OS, линия | `border-agentos-neon-violet-line` | `--mono-neon-violet-line` | `#ddd6fe` | `rgba(167,139,250,.32)` |
| Agent OS, циан | `text-agentos-neon-cyan` | `--mono-neon-cyan` | `#0e7490` | `#22d3ee` |
| Agent OS, заливка | `bg-agentos-neon-cyan-soft` | `--mono-neon-cyan-soft` | `#ecfeff` | `rgba(34,211,238,.10)` |
| Agent OS, линия | `border-agentos-neon-cyan-line` | `--mono-neon-cyan-line` | `#a5f3fc` | `rgba(34,211,238,.30)` |
| Уровень Mindful | `text-agentos-level-mindful` | `--agentos-level-mindful` | `#0e7490` | `#22d3ee` |
| Уровень Mindful, заливка | `bg-agentos-level-mindful-soft` | `--agentos-level-mindful-soft` | `#ecfeff` | `rgba(34,211,238,.10)` |
| Уровень Mindful, линия | `border-agentos-level-mindful-line` | `--agentos-level-mindful-line` | `#a5f3fc` | `rgba(34,211,238,.30)` |
| Уровень Super Smart | `text-agentos-level-smart` | `--agentos-level-smart` | `#6d28d9` | `#a78bfa` |
| Уровень Super Smart, заливка | `bg-agentos-level-smart-soft` | `--agentos-level-smart-soft` | `#f5f3ff` | `rgba(167,139,250,.12)` |
| Уровень Super Smart, линия | `border-agentos-level-smart-line` | `--agentos-level-smart-line` | `#ddd6fe` | `rgba(167,139,250,.32)` |
| Инверсия, фон | `bg-agentos-inverse` | `--mono-inverse-bg` | `#0a0a0a` | `#fafafa` |
| Инверсия, текст | `text-agentos-inverseInk` | `--mono-inverse-ink` | `#fafafa` | `#0a0a0a` |
| Инверсия, вторичный | `text-agentos-inverseMuted` | `--mono-inverse-muted` | `#a1a1aa` | `#52525b` |
| Dynamic Island, фон | `bg-agentos-island` | `--agentos-island-bg` | `#0a0a0a` | `#0a0a0a` |
| Dynamic Island, текст | `text-agentos-islandInk` | `--agentos-island-ink` | `#fafafa` | `#fafafa` |
| Dynamic Island, вторичный | `text-agentos-islandMuted` | `--agentos-island-muted` | `#a1a1aa` | `#a1a1aa` |

`island` — единственная роль, которая **не переключается** вместе с темой: это
HUD-капсула Developer Mode поверх контента (как Dynamic Island в iOS). Тёмная
капсула в светлой теме и в тёмной — осознанное решение, а не забытый `dark:`.
`inverse` — тёмная CTA-поверхность. Сырые токены в тёмной теме остаются
светлой парой (на ней живёт текст `bg-agentos-ink`-кнопок), а сам блок
`.bg-agentos-inverse` переопределяет палитру на тёмную — белая секция на тёмной
странице читалась как провал в свет.

**Что чем красить.**

- Текст: `ink` → `muted` → `subtle`. `faint` — **не текст**: линии, точки,
  декоративные иконки, разделители.
- Заливка: `bg` (страница) → `card` (карточка) → `soft` (hover, мягкий блок).
- Линии: всегда `border-agentos-line`; `--mono-line-strong` — hover, активное
  состояние, граница поля в фокусе.
- Статус: текст — `text-agentos-upText` или `text-[var(--mono-down-text)]`;
  точка и иконка — `up` / `down`. Мягкий статусный бокс (схема, баннер
  ошибки) — `bg-agentos-upSoft` / `bg-agentos-downSoft` с рамкой
  `border-agentos-upLine` / `border-agentos-downLine`; это заливка блока, а
  не кнопки и не обычной карточки. Семантика не красит кнопки, ссылки и
  заголовки.
- **LLM (кампанийная схема `/agentic`):** `text-agentos-llmText`,
  `bg-agentos-llmSoft`, `border-agentos-llmLine` — только для узла «LLM» в
  детерминированной схеме. Это не статус и не шестой семантический цвет:
  других применений у фиолетового нет.
- **Agent OS (`/agent-os`):** `neon-violet` и `neon-cyan` — только для визуала
  консоли: связи графа, статусные точки, узел одобрения, терминал. В тексте,
  кнопках, обычных карточках и хроме их нет; страница остаётся нейтральной
  90/9/1, а неон — её единственная иллюстрация.
- **Стекло (`glass`, `prism`):** материал, а не цвет. Только `.glass-panel` и
  токены `--mono-glass-*` / `--mono-prism-*`; максимум одно поле на экран.
  Цвет живёт в 1 px анимированной кромке, не в тексте, кнопках, заливках и
  тенях. Правила — [GLASS.md](GLASS.md). Публичный хром (шапка и анонс) стекло
  не использует: он всегда Pure Black.
- **Уровни интеллекта (`Standard / Mindful / Super Smart`):** бейдж уровня —
  обычный UI, поэтому использует не `neon-*`, а семантические
  `agentos-level-mindful-*` и `agentos-level-smart-*`. Значения совпадают с
  палитрой, но роль названа отдельно: правило «неон только в визуале ОС»
  остаётся в силе, а уровням не нужен собственный цвет.
- Инверсия — единственный «акцент» в тексте и кнопках. Главная CTA —
  единственное место, где заливка равна `ink`. Стекло — материал, а не второй
  акцент: его цвет не попадает в текст и кнопки.

**Чего нет в `agentos.*`.** Эти роли есть в CSS, но не заведены ключами
Tailwind. Пока используйте `var(--...)` или arbitrary-класс, а не хардкод:

| Роль | Переменная | Светлая | Тёмная | Обходной путь |
|---|---|---|---|---|
| Сильная линия | `--mono-line-strong` | `rgba(10,10,10,.22)` | `rgba(255,255,255,.28)` | `border-[var(--mono-line-strong)]` |
| Сетка hero | `--mono-grid` | `rgba(10,10,10,.045)` | `rgba(255,255,255,.05)` | `bg-[var(--mono-grid)]` |
| Акцент, фон | `--mono-accent-bg` | `#0a0a0a` | `#fafafa` | `bg-[var(--mono-accent-bg)]` |
| Акцент, текст | `--mono-accent-ink` | `#ffffff` | `#0a0a0a` | `text-[var(--mono-accent-ink)]` |
| Акцент, hover | `--mono-accent-hover` | `#404040` | `#d4d4d8` | `hover:bg-[var(--mono-accent-hover)]` |
| Падение, текст | `--mono-down-text` | `#b91c1c` | `#fca5a5` | `text-[var(--mono-down-text)]` |
| Поверхность | `--mono-surface` | `#ffffff` | `#111113` | `bg-[var(--mono-surface)]` |
| Инверсия, линия | `--mono-inverse-line` | `rgba(255,255,255,.22)` | `rgba(10,10,10,.18)` | `border-[var(--mono-inverse-line)]` |
| Инверсия, заливка | `--mono-inverse-soft` | `rgba(255,255,255,.1)` | `rgba(10,10,10,.06)` | `bg-[var(--mono-inverse-soft)]` |
| Фон модалки | `--mono-scrim` | `rgba(10,10,10,.45)` | `rgba(0,0,0,.62)` | `bg-[var(--mono-scrim)]` |

### 2.1 Стекло и дисперсия

Материальный слой бренда; правила и бюджет — [GLASS.md](GLASS.md). В
компонентах не используется напрямую: только через `.glass-panel`
(`components/ui/glass.tsx`).

| Роль | Переменная | Светлая | Тёмная |
|---|---|---|---|
| Стекло, поверхность | `--mono-glass-bg` | `rgba(255,255,255,.55)` | `rgba(18,20,33,.58)` |
| Стекло, матовый fallback | `--mono-glass-solid` | `#f6f7fa` | `#101220` |
| Стекло, кромка | `--mono-glass-edge` | `rgba(14,20,38,.16)` | `rgba(255,255,255,.14)` |
| Стекло, блик сверху | `--mono-glass-line` | `rgba(255,255,255,.95)` | `rgba(255,255,255,.20)` |
| Стекло, диагональный блик | `--mono-glass-sheen` | `rgba(255,255,255,.60)` | `rgba(255,255,255,.10)` |
| Стекло, тень | `--mono-glass-shadow` | нейтральная холодная | глубокая чёрная |
| Кромка | `--mono-prism-cyan` / `ice` / `blue` / `violet` | `#22d3ee` / `#eaf2ff` / `#4f8ef7` / `#8b5cf6` | светлее в тёмной |
| Угол анимации | `--mono-prism-angle` (`@property`) | `0deg` → `360deg` | то же |

Цвет живёт только в 1 px анимированной кромке. Он не красит текст, кнопки,
иконки и заливки и не растекается гало; `glass` — не статус и не акцент, а
материал.

### 2.2 Публичный хром — Vercel Dark (Pure Black)

Шапка и верхний анонс — постоянная чёрная поверхность, а не слой темы. Поэтому
`--hdr-*` объявлены в `:root` фиксированными значениями и **не**
переопределяются в `[data-theme='dark']`: страница может быть светлой, хром
остаётся чёрным.

| Роль | Переменная | Значение | Класс / использование |
|---|---|---|---|
| Фон хрома | `--hdr-bg` | `#000000` | `bg-[var(--hdr-bg)]` |
| Основной текст | `--hdr-ink` | `#ffffff` | `text-[var(--hdr-ink)]` |
| Вторичный текст | `--hdr-muted` | `#a1a1aa` | `text-[var(--hdr-muted)]` |
| Волосяная линия | `--hdr-line` | `#262626` | `border-[var(--hdr-line)]` |
| Hover-поверхность | `--hdr-soft` | `#141414` | `hover:bg-[var(--hdr-soft)]` |
| Акцентная кнопка | `--hdr-accent-bg` | `#ffffff` | фон CTA |
| Текст на акценте | `--hdr-accent-ink` | `#000000` | текст CTA |
| Hover акцента | `--hdr-accent-hover` | `#e5e5e5` | `hover:bg-[var(--hdr-accent-hover)]` |
| Кольцо фокуса/hover | `--hdr-ring` | `rgba(255,255,255,.45)` | `ring-[var(--hdr-ring)]` |
| Админ-статус | `--hdr-admin` | `#fbbf24` | корона и пункт админки |
| Опасность | `--hdr-danger` | `#fca5a5` | «Выйти» |

Контраст: ink/bg — 21:1, muted/bg — 8.2:1, accent-ink/accent-bg — 21:1.
Кольцо hover у CTA — белое, с отступом 2 px на чёрном (`ring-offset`), без
градиента и цветного гало.

Добавление ключей в `tailwind.config.ts` — аддитивная задача из
[BRAND_GUIDELINES.md §4.3](../BRAND_GUIDELINES.md#43-чего-не-хватает-аддитивная-правка).
Пока ключа нет — arbitrary-класс с переменной допустим, HEX — нет.

## 3. Семантика и инверсия

- **90 / 9 / 1.** 90 % площади — нейтральные поверхности, 9 % — текст и линии,
  1 % — инверсия.
- Белый — поверхность, а не фон страницы. Фон — `#fafafa`.
- Основной текст — `#0a0a0a`, не `#000000`.
- `up`/`down` — только статус. Для текста статуса — `upText`/`downText`.
- Градиенты, цветные тени и glow — только в 1 px анимированной кромке стекла
  ([GLASS.md](GLASS.md)); у обычных карточек и кнопок их нет. Глубина интерфейса —
  линией и поверхностью.
- Тёмная тема — **не инверсия**. У неё свои значения; `filter: invert` и
  цветовые `dark:`-классы запрещены.

Совместимость: в `tokens.css` есть правило
`[data-theme='dark'] :is(.bg-agentos-ink, .bg-agentos-graphite, .bg-agentos-down).text-white { color: var(--mono-accent-ink) }`.
Оно спасает старые кнопки с `text-white`, но новый код должен использовать
`text-agentos-inverseInk`.

## 4. Типографика

Две гарнитуры. Inter — текст, DM Mono — метки, цифры, код, ID.

| Роль | Гарнитура | Размер | Интерлиньяж | Трекинг | Вес |
|---|---|---|---|---|---|
| Display | Inter | 38–70 px | 1.03 | −0.035em | 600 |
| H1 страницы | Inter | 36–72 px | 1.05 | −0.03em | 600 |
| H2 секции | Inter | 28–52 px | 1.08–1.12 | −0.03em | 600 |
| H3 | Inter | 18–24 px | 1.2 | −0.02em | 600 |
| Lead | Inter | 17–18 px | 1.55 | 0 | 400 |
| Body | Inter | 15–16 px | 1.6 | 0 | 400 |
| Small | Inter | 13–14 px | 1.5 | 0 | 400 |
| Caption | Inter | 12 px | 1.5 | 0 | 400 |
| Eyebrow | DM Mono | 11 px | 1.2 | +0.08em, капс | 400 |
| Micro-label | Inter | 11 px | 1.4 | +0.1em, капс | 500 |
| Metric | Inter | 24–32 px | 1.1 | −0.02em | 500–600 |
| Code / ID | DM Mono | 12–13 px | 1.6 | 0 | 400 |

### 4.1 Inter (текст)

- Токен: `--font-sans: 'Inter', 'Arial', sans-serif`.
- Tailwind: `font-agentos` → `var(--font-sans)`. `body` в `globals.css` уже
  получает Inter, поэтому класс нужен только вне стандартного контекста.
- Подключение: `@import` Google Fonts в начале `app/globals.css`
  (веса 400/500/600/700/800). `next/font` не используется.
- Грузинский: Inter не содержит грузинских глифов. Fallback —
  `"Noto Sans Georgian", Sylfaen, Arial, sans-serif` (как на `/ka`).

### 4.2 DM Mono (цифры, метки, код)

- Токен: `--font-mono: 'DM Mono', 'JetBrains Mono', monospace`.
- Подключение: там же, Google Fonts, вес 400; JetBrains Mono — fallback.
- Где применять: eyebrow, метки, номера шагов, время, ID, код, подписи графиков.
- Крупные метрики и цены — **Inter** с `tabular-nums`, а не DM Mono: на 32 px
  DM Mono читается как код.

### 4.3 Размеры: роли, а не числа

`tailwind.config.ts` объявляет **роль-рамп** — `fontSize`-ключи, у которых вместе
с кеглем заданы интерлиньяж и трекинг. В коде используется роль, а не пиксель.

| Роль | Класс | Кегль | Интерлиньяж | Трекинг | Где |
|---|---|---|---|---|---|
| Meta | `text-meta` | 11 px | 1.4 | — | компактные метки, подписи, моно-микротекст |
| Eyebrow | `text-eyebrow` | 11 px | 1.2 | +0.08em | DM Mono надзаголовки капсом |
| Caption | `text-caption` | 12 px | 1.5 | — | подписи под блоками, сноски |
| Small | `text-small` | 13 px | 1.5 | — | вспомогательный текст, узкие строки |
| UI | `text-ui` | 14 px | 1.5 | — | компактный интерфейс, кабинеты, формы |
| Body | `text-body` | 15 px | 1.6 | — | основной текст лендингов |
| Body LG | `text-body-lg` | 16 px | 1.6 | — | длинные тексты, статьи |
| Article | `text-article` | 19 px | 1.7 | — | тело статьи блога: широкая колонка 800–860 px |
| Lead | `text-lead` | 17 px | 1.55 | — | вводный абзац |
| Lead LG | `text-lead-lg` | 18 px | 1.55 | — | вводный абзац на широком экране |
| H3 | `text-h3` | 20 px | 1.2 | −0.02em | заголовок карточки |
| H3 LG | `text-h3-lg` | 24 px | 1.2 | −0.02em | заголовок блока |
| Metric | `text-metric` | 28 px | 1.1 | −0.02em | крупные числа, цены |
| H2 | `text-h2` | 30 px | 1.1 | −0.03em | заголовок секции |
| H2 LG | `text-h2-lg` | 38 px | 1.08 | −0.03em | заголовок секции, десктоп |
| H1 | `text-h1` | 48 px | 1.05 | −0.03em | заголовок страницы |
| Display | `text-display` | 72 px | 1.03 | −0.035em | hero-дисплей |

Правила:

1. **Роль вместо числа.** `text-body`, а не `text-[15px] leading-[1.6]`.
   Роль уже несёт ритм — не добавляйте к ней `leading-*` и `tracking-*`.
2. **Arbitrary-кегль — только для мокапов и иллюстраций**
   (`app/demo/**`, `components/agents/previews/**`), где размер — часть макета.
   В интерфейсе `text-[11.5px]` — нарушение (RULES §2, QUALITY_FLOOR §1.1).
3. **Ниже 11 px нельзя** ни в одной роли: функциональный текст мельче нечитаем
   (QUALITY_FLOOR §1.1). `text-meta` — нижняя граница.
4. **Ключи синхронизированы с `lib/utils.ts`.** `cn()` собран через
   `extendTailwindMerge` со списком ролей; новый ключ добавляется в
   `tailwind.config.ts` **и** в `FONT_SIZE_ROLES`, иначе `tailwind-merge`
   примет `text-h3` за цвет и выкинет класс при склейке.
5. Дефолтная шкала Tailwind (`text-xs` … `text-4xl`) остаётся рабочей — на ней
   живут сотни компонентов. Миграция на роли идёт постепенно, при правке файла.
6. `--text-xs … --text-4xl` в `tokens.css` по-прежнему равны дефолтам Tailwind
   (12, 14, 16, 18, 20, 24, 30, 36 px) и оставлены для совместимости.

### 4.4 DM Mono и известный разрыв

Сейчас `font-mono` в Tailwind — **системный моноширинный стек**, а не DM Mono:
ключ `fontFamily.mono` не переопределён. `font-mono` встречается в 50+ файлах
(`app/product/page.tsx`, `app/voice/page.tsx`, `components/admin/**`,
`components/dashboard/**`, `components/docs/Content.tsx` и др.), и все они
фактически получают другой шрифт.

Пока разрыв не закрыт:

- для точного DM Mono — `font-['DM_Mono']` или
  `style={{ fontFamily: 'var(--font-mono)' }}`;
- ориентир — правило в [BRAND_GUIDELINES.md §4.3](../BRAND_GUIDELINES.md#43-чего-не-хватает-аддитивная-правка);
- менять глобальный `font-mono` без проверки скриншотов нельзя: он затронет
  демо-страницы и мокапы.

### 4.5 Правила набора

- Выключка по левому краю. По центру — только короткий hero или CTA.
- Заголовки — sentence case. Капс — только метки до трёх слов.
- Не больше трёх весов на экран.
- Отрицательный трекинг — только у крупного текста; положительный — только у
  капса.
- Цифры в таблицах, метриках и ценах — `tabular-nums`, всегда.
- Мера строки — 45–75 знаков; body — максимум 620 px. Исключение — колонка
  статьи в блоге: 800–860 px при `text-article` (19 px) и сайдбарах
  «Содержание» / CTA по бокам, иначе длинный текст не умещается в десктопную
  сетку (`components/blog/blog-article.tsx`).
- `hyphens: auto` в обычном тексте не используем.

## 5. Радиусы

| Токен | Значение | Tailwind | Где |
|---|---|---|---|
| `--radius-control` | `6px` | `rounded-control` | кнопки-примитивы, поля ввода, компактные контролы |
| `--radius-agentos` | `10px` | `rounded-agentos` | карточки, панели, контейнеры |
| `--radius-card` | `12px` | — (нет ключа) | крупные карточки; `rounded-[12px]` |
| хедер-контрол | `8px` | — (нет токена) | кнопки шапки и меню: `rounded-[8px]` |
| pill | `9999px` | `rounded-full` | только чипы, аватары, статусы, кнопка-лаунчер |

Правила:

- Волосяная линия — ровно `1px`. Толще для рамки нельзя.
- Новые радиусы не выдумываем: 6 / 8 / 10 / 12 / pill.
- `rounded-[10px]` вместо `rounded-agentos` — нарушение: используйте токен.
- Pill на карточках и секциях запрещён.

## 6. Отступы, сетка, размеры

База — **4 px**, ритм — 8 px. Все отступы кратны 4.

| Токен | Значение | Tailwind-эквивалент |
|---|---|---|
| `--space-1` | 4 px | `p-1` / `gap-1` |
| `--space-2` | 8 px | `p-2` |
| `--space-3` | 12 px | `p-3` |
| `--space-4` | 16 px | `p-4` |
| `--space-5` | 20 px | `p-5` |
| `--space-6` | 24 px | `p-6` |
| `--space-8` | 32 px | `p-8` |
| `--space-10` | 40 px | `p-10` |
| `--space-12` | 48 px | `p-12` |
| `--space-14` | 56 px | `p-14` |
| `--space-16` | 64 px | `p-16` |
| `--space-20` | 80 px | `p-20` |
| `--space-24` | 96 px | `p-24` |

CSS-переменные `--space-*` объявлены, но в `tailwind.config.ts` не проброшены.
Значения совпадают с дефолтной шкалой Tailwind, поэтому на практике используйте
`p-6`, `gap-4`, `space-y-3` и т. д. — это не хардкод, а та же 4-пиксельная сетка.

**Карточки.** `Card` по умолчанию — `p-6` (24 px). Малый вариант — `p-4`,
крупный — `p-8 sm:p-10`. Карточка без внутреннего отступа — `padding="none"`.

**Сетка.**

| Что | Значение |
|---|---|
| Контейнер | `max-w-[1100px]`; 1240 px — legacy широких секций, не расширять |
| Поля страницы | `px-5` (20 px) на мобильном, `sm:px-8` (32 px) на десктопе |
| Секции по вертикали | 80–130 px десктоп (`py-20`…`py-32`), 56–72 px мобильный |
| Шапка | 64 px (`h-16`) |
| Контрол в шапке | 40 px (`h-10`) |
| Основная CTA лендинга | 48 px (`h-12`) |
| Сетка-оверлей hero | ячейка 80 px, цвет `--mono-grid`, маска к краям |

**Размеры примитива `Button`:** `sm` — 36 px (`h-9`), `md` — 44 px (`h-11`),
`lg` — 56 px (`h-14`). Это не совпадает с «контрол 40 / CTA 48» из
бренд-гайда: для шапки и лендингов используйте `h-10` / `h-12`, примитив — в
формах и кабинете.

## 7. Тема

- Источник истины — `<html data-theme="light|dark">`; по умолчанию светлая.
- Инлайн-скрипт `THEME_INIT_SCRIPT` (`lib/theme.ts`) применяет сохранённый
  выбор до первой отрисовки. Ключ — `mono-theme`; старый `design-theme`
  читается для совместимости.
- Переключатель — `ThemeToggle` (`components/theme-toggle.tsx`), он же в шапке.
- `color-scheme` выставлен в `tokens.css`, поэтому нативные ползунки,
  чекбоксы, `select` и скроллбары следуют теме.
- Компонент не читает тему и не подписывается на неё. Он использует токены.
- **Палитра Vercel** (`tokens.css`, блок «Vercel») включается только на
  `/admin/**`: маркер `data-admin-scope` стоит в `app/admin/layout.tsx`, а
  селектор `html:has([data-admin-scope])` ставит переменные на `<html>` —
  иначе порталы Radix (модалки) остались бы на базовой палитре. Публичные
  страницы, включая лендинг, продолжают работать на базовой палитре.
- Проверка: `tests/theme.test.mts` (`npm test`) проверяет `data-theme`,
  `tokens.css`, legacy-переменные и единственный переключатель.

## 8. Контраст

Полная таблица — в [BRAND_GUIDELINES.md §2.2](../BRAND_GUIDELINES.md#22-цвет).
Ключевое:

| Пара | Светлая | Тёмная | Допустимо |
|---|---|---|---|
| ink / bg | 18.97:1 | 19.06:1 | любой текст |
| muted / bg | 7.41:1 | 7.76:1 | основной и вторичный текст |
| subtle / bg | 5.11:1 | — | подписи, AA |
| faint / bg | 2.42:1 | 4.12:1 | только декор и иконки |
| upText / bg | 4.81:1 | — | текст статуса, AA |

Любая правка цвета — пересчёт контраста и скриншоты обеих тем.

## 9. Как добавить токен

1. Значение — в `tokens.css`, в оба блока: `:root, [data-theme='light']` и
   `[data-theme='dark']`.
2. Алиас `--agentos-*` — только если токен нужен Tailwind-классам.
3. Ключ в `tailwind.config.ts` — аддитивно, рядом с существующими.
4. Обновите таблицы в этом файле и, если это роль бренда, в
   `BRAND_GUIDELINES.md §2.2/§4`.
5. Пересчитайте контраст, проверьте обе темы, прогоните `npm test`.
6. Не переименовывайте и не удаляйте существующие ключи.

## 10. Контракт shadcn/ui (только админка)

Компоненты shadcn ожидают свои CSS-переменные. Они объявлены **алиасами** к
`--mono-*` (в `tokens.css`, блок «Мост shadcn → mono») и только в скоупе
`/admin` (`html:has([data-admin-scope])`), поэтому публичные страницы их не
получают, а `bg-background` вне админки даст прозрачную заливку.

| Переменная shadcn | Источник |
|---|---|
| `--background` / `--foreground` | `--mono-bg` / `--mono-ink` |
| `--card` / `--card-foreground` | `--mono-card` / `--mono-ink` |
| `--popover` / `--popover-foreground` | `--mono-surface` / `--mono-ink` |
| `--primary` / `--primary-foreground` | `--mono-accent-bg` / `--mono-accent-ink` |
| `--secondary`, `--accent` | `--mono-soft`, foreground — `--mono-ink` |
| `--muted` / `--muted-foreground` | `--mono-soft` (**заливка**) / `--mono-muted` |
| `--destructive` / `--destructive-foreground` | `--mono-down` / `--mono-accent-ink` |
| `--border` / `--input` / `--ring` | `--mono-line` / `--mono-line` / `--mono-ink` |
| `--chart-1…5` | `ink → graphite → subtle → faint → line` (монохром) |

Правила:

- Новые shadcn-переменные добавляются **только в admin-скоуп**, не в `:root`.
- `--muted` — заливка, `--muted-foreground` — текст. `bg-muted` с текстовым
  оттенком — ошибка: именно на этой коллизии тема и не вставала напрямую.
- `--radius` намеренно не объявлен: радиусы проекта — 6/10/12
  (`rounded-control` / `rounded-agentos`), v3-компоненты используют дефолтные
  `rounded-md` (6px) и `rounded-lg` (8px).
- Дефолтный `border-color` в админке — `--border` через
  `:where(html:has([data-admin-scope])) body *`: специфичность ниже утилит,
  поэтому `border-agentos-line` и `border-border` его перекрывают.
- `components.json` — style `new-york` (Tailwind 3). Никаких `@theme inline`,
  `@import "shadcn/tailwind.css"` и `tw-animate-css`: это Tailwind 4.
- Для анимированных примитивов (`Dialog`, `DropdownMenu`, `Accordion`) нужен
  плагин `tailwindcss-animate` — он подключён в `tailwind.config.ts`, поэтому
  `animate-in`, `fade-in-0`, `zoom-in-95` и `slide-in-from-*` работают.
  Первый компонент на контракте — `components/ui/dialog.tsx` (v3-стиль, без
  `dark:`-классов); AEO-модалка использует его.
