# Каталог компонентов

> Источник истины — код. Здесь — назначение, путь, пропсы и рабочий пример.
> Новый компонент без строки в этом файле считается незадокументированным.

Легенда: **stable** — можно использовать и не менять без причины;
**draft** — работает, но API может поменяться; **legacy** — оставлен для
совместимости, новый код так не пишет.

## 1. Примитивы `components/ui/`

Импорт — всегда по прямому пути, barrel-файла нет.

### 1.1 Button — `components/ui/button.tsx`

**stable · client.** Основная кнопка форм и кабинета. Несёт на себе правило
подписи: `whitespace-nowrap`, без переноса.

| Проп | Тип | По умолчанию |
|---|---|---|
| `variant` | `'primary' \| 'secondary' \| 'ghost' \| 'outline'` | `primary` |
| `size` | `'sm' \| 'md' \| 'lg'` | `md` |
| `isLoading` | `boolean` | `false` |
| `className` | `string` | — |
| остальные | `React.ButtonHTMLAttributes<HTMLButtonElement>` | — |

Размеры: `sm` — 36 px, `md` — 44 px, `lg` — 56 px. `type` по умолчанию
`button`; для формы передайте `type="submit"`. `isLoading` показывает спиннер и
блокирует кнопку.

```tsx
import { Button } from '@/components/ui/button';

<Button type="submit" size="md" isLoading={pending} className="w-full">
  Войти
</Button>
```

Варианты:

| `variant` | Классы |
|---|---|
| `primary` | `bg-agentos-ink text-white hover:bg-agentos-graphite` |
| `secondary` | `bg-agentos-soft text-agentos-ink hover:bg-agentos-card` |
| `ghost` | `text-agentos-ink hover:bg-agentos-soft` |
| `outline` | `border border-agentos-line text-agentos-ink hover:bg-agentos-soft` |

`primary` использует `text-white`: в тёмной теме читаемость возвращает шим в
`tokens.css` (`.bg-agentos-ink.text-white` → `--mono-accent-ink`). В новом коде
предпочитайте `text-agentos-inverseInk`.

### 1.2 Card — `components/ui/card.tsx`

**stable · server.** Карточка дизайн-системы: `bg-agentos-card`,
`border-agentos-line`, `rounded-agentos`.

| Проп | Тип | По умолчанию |
|---|---|---|
| `padding` | `'none' \| 'sm' \| 'md' \| 'lg'` | `md` (`p-6`) |
| `className` | `string` | — |
| остальные | `React.HTMLAttributes<HTMLDivElement>` | — |

```tsx
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';

<Card className="space-y-3">
  <p className="text-agentos-muted">Отвечает 24/7 и присылает заявки в Telegram.</p>
  <Button>Открыть демо</Button>
</Card>
```

Сейчас у компонента **0 импортов** — он готов для новых страниц, но им ещё не
заменены ручные карточки. Это безопасное внедрение, а не мёртвый код.

> **Внимание: два разных `Card`.** Второй —
> `@/components/dashboard/ui` — рендерит `<section>` без пропа `padding` и
> используется в кабинете, `/pricing` и `/partners`. Не смешивайте импорты:
> для маркетинговой карточки — `@/components/ui/card`, для карточки-секции
> кабинета — `@/components/dashboard/ui`.

> **Карточка-ссылка — stretched link, а не `<Link>` вокруг всего.** Если кликабельна
> вся карточка, не оборачивайте её содержимое в `<Link>`: доступное имя станет
> абзацем из 10–28 слов, а внутри нельзя будет разместить вторую ссылку.
> Правильно: `<article className="relative">` + короткая ссылка-подпись
> («Про агентов») с `after:absolute after:inset-0`; фокус рисуется на карточке
> через `focus-within:ring-2`, а не на подписи. Живой пример — `SERVICES` и
> `AUDIENCES` в [`app/page.tsx`](../../app/page.tsx).

### 1.3 Input — `components/ui/input.tsx`

**stable · client.** Поле с label, ошибкой и подсказкой. Генерирует `id` через
`useId`, если `id` не передан.

| Проп | Тип | По умолчанию |
|---|---|---|
| `label` | `string` | — |
| `error` | `string` | — |
| `helper` | `string` | — |
| `className` | `string` | — (уходит на **обёртку**, не на `<input>`) |
| остальные | `React.InputHTMLAttributes<HTMLInputElement>` | — |

```tsx
import { Input } from '@/components/ui/input';

<Input
  label="E-mail"
  type="email"
  placeholder="you@studio.com"
  error={errors.email}
  helper="Ответим в течение дня"
/>
```

`error` заменяет `helper`, красит границу в `down` и печатает сообщение с
`role="alert"`. Фокус — `border-agentos-ink`.

### 1.4 tokens.css — `components/ui/tokens.css`

Не компонент, а корневой stylesheet: цвета, темы, радиусы, отступы, шрифты и
несколько legacy-утилит (`.bg-agentos-*`, `.rounded-*`). Подключён в
`app/layout.tsx` **до** `globals.css`. Руками не импортируется.

Тень-токен — `--agentos-lift`: готовая `box-shadow` для hover-подъёма
карточки и кнопки (`shadow-lift` в `tailwind.config.ts`). Она чёрная и в
светлой, и в тёмной теме: белая тень на тёмном фоне читалась как неон, а
свечение у обычного UI запрещено (RULES §2). Глубину дают рамка, поверхность
и эта нейтральная тень — не гало.

### 1.5 IntelligenceBadge — `components/ui/intelligence-badge.tsx`

**stable · server.** Бейдж глубины анализа: Standard / Mindful / Super Smart.
Используется на карточке агента в админке, на карточке роли в кабинете клиента,
в паспорте агента, в карточке клиента и на `/pricing#intelligence`.
Геометрия — из общего [`Badge`](#16-badge--componentsuibadgetsx): в таблице
клиентов уровень стоит в одной строке с тарифом и статусом, и все три обязаны
иметь один рост.

| Проп | Тип | По умолчанию |
|---|---|---|
| `level` | `IntelligenceLevel` | — (обязателен) |
| `size` | `'xs' \| 'sm'` | `sm` |
| `withDot` | `boolean` | `true` |
| `muted` | `boolean` | `false` |
| `title` | `string` | подпись уровня |
| `className` | `string` | — |

`size="sm"` (24 px) — таблицы и шапки, `size="xs"` (20 px) — мета-строка
карточки. `muted` снимает цвет: уровень действует по умолчанию для сегмента, а
не выдан админом явно, поэтому колонка «Уровень» подсвечивает только исключения.

Цвета — только семантические `agentos-level-*` (не `neon-*`): бейдж стоит в
обычной карточке, а неон зарезервирован за визуалом Agent OS
([TOKENS.md](./TOKENS.md#L78)). Текст уровня всегда виден — цвет не единственный
носитель смысла. `data-intelligence-level` оставлен для тестов и точечной
стилизации.

```tsx
import { IntelligenceBadge } from '@/components/ui/intelligence-badge';

<IntelligenceBadge level="mindful" size="xs" />
```

### 1.6 Badge — `components/ui/badge.tsx`

**stable · server.** Единый бейдж интерфейса: план, уровень, статус, сегмент,
демо-метка. Заменяет самодельные «пилюли» с разными метриками — в одной строке
таблицы бейджи обязаны стоять по одной линии.

| Проп | Тип | По умолчанию |
|---|---|---|
| `tone` | `'neutral' \| 'muted' \| 'accent' \| 'success' \| 'danger'` | `neutral` |
| `size` | `'md' \| 'sm'` | `md` |
| `dot` | `boolean` | `false` |
| `dotClassName` | `string` | `bg-current` |
| `truncate` | `boolean` | `false` |
| `title` | `string` | — |
| `className` | `string` | — (переопределяет цвет) |
| остальные | `React.HTMLAttributes<HTMLSpanElement>` | — |

Метрики зафиксированы: `rounded-full`, `h-6` (`md`) / `h-5` (`sm`),
`px-2.5` / `px-2`, `text-meta` (11 px), `leading-none`. Кегль один на оба
размера: 12 px (`text-xs`) не помещается в колонку статуса на 1280 px
(«Виджет выключен», «Super Smart»), а 11 px — нижняя граница
[QUALITY_FLOOR](./QUALITY_FLOOR.md) §1.1.

`tone` задаёт семантику, а не оттенок: `muted` — «не задано» и демо, `accent` —
выбранный тариф и известный сегмент, `success` / `danger` — статус. Цвета
берутся из пар мягких поверхностей — пишутся **слитно**, как ключи в
`tailwind.config.ts`: `bg-agentos-upSoft` / `border-agentos-upLine`,
`bg-agentos-downSoft` / `border-agentos-downLine`. Kebab-вариант
(`bg-agentos-up-soft`) не существует и молча не генерируется; opacity-модификатор
(`bg-agentos-down/10`) на `var()`-цветах тоже не работает. Если палитра приходит
из общего источника (`ADMIN_STATUS_META`), `className` идёт последним и
переопределяет тон.

```tsx
import { Badge } from '@/components/ui/badge';

<Badge tone="accent">Рост</Badge>
<Badge tone="success" dot dotClassName="bg-agentos-up">Активен</Badge>
<Badge size="sm" tone="muted" title="Демо-данные: не входят в метрики">Демо</Badge>
```

### 1.7 GlassPanel — `components/ui/glass.tsx`

**stable · server.** Стеклянное поле — единственный «материал» бренда поверх
монохромных токенов. Полные правила, палитра и бюджет — [GLASS.md](GLASS.md).

| Проп | Тип | По умолчанию |
|---|---|---|
| `children` | `ReactNode` | — (обязателен) |
| `className` | `string` | — |

```tsx
import { GlassPanel } from '@/components/ui/glass';

<GlassPanel className="overflow-hidden rounded-agentos">
  {/* контент */}
</GlassPanel>
```

Что даёт класс `.glass-panel`: полупрозрачный фон, `backdrop-filter`, блик
сверху и 1 px спектральную обводку `::after`, которая медленно вращается
(`--mono-prism-angle`, 16 s). Заполнение блока нейтральное — цвет живёт только в
кромке; текста, кнопок и заливок это не касается. Без `backdrop-filter`, без
`mask-composite`, при `prefers-reduced-transparency`, `prefers-contrast: more`
панель деградирует до матовой поверхности с нейтральной кромкой. При
`prefers-reduced-motion` анимация выключается, цвет остаётся. Одно поле на
экран; в сетках карточек, админке, демо и виджете не используется.
С 2026-11-09 публичный хром (шапка и announcement-бар) стекло не использует:
это сплошной чёрный Vercel Dark, поэтому `.glass-chrome` и `--hdr-glass-bg`
удалены. Инвариант «на `<header>` нет `backdrop-filter`» остаётся важным для
`fixed inset-0` меню и закреплён в `tests/site-header.test.mts`.

## 2. Хром сайта

### 2.1 SiteHeader — `components/site-header.tsx`

**stable · client.** Единственная шапка сайта. Заменила пять реализаций,
включая удалённый `components/navigation/unified-header.tsx`
([редизайн шапок](../ux-audit/headers-redesign-2026-10-25.md)). Если нужна
шапка — подключайте её, а не собирайте новую.

- Пропсов нет намеренно: раздел, язык и навигация считаются по `pathname`
  (`lib/sections.ts`, `lib/header-nav.ts`, `lib/locale.ts`).
- **Визуальный контракт — Vercel Dark (Pure Black).** Фон всегда `#000`
  (`--hdr-bg`), текст белый, граница снизу — волосяная `#262626`
  (`--hdr-line`). Тема страницы на хром не влияет: `--hdr-*` объявлены
  фиксированными значениями, а не ссылками на `--mono-*`. Поэтому роли
  muted/ink в шапке — `text-[var(--hdr-muted)]` / `text-[var(--hdr-ink)]`, а не
  `text-agentos-*`: в светлой теме `agentos-ink` тёмный и на чёрном хроме
  растворился бы.
- В баре четыре пункта — **Каталог агентов · Agent OS · Решения · Компания**
  (`barNav` в `lib/header-nav.ts`). «Каталог агентов» ведёт на `/agents`,
  «Agent OS» — на `/pricing`; «Решения» и «Компания» раскрываются компактными
  списками (3 отрасли + «Все отрасли»; 5 страниц студии). Деления по размеру
  бизнеса и мега-меню с колонками больше нет (2026-11-10).
- Пункты меню набраны `text-ui`; цвет — muted, hover/active — ink. Выпадашка —
  одна узкая панель под пунктом, без колонок и без бейджей продукта.
- Единственная акцентная кнопка — **«Проверить сайт» → `/ai-search`**
  (EN — «Check site» → `/en/ai-search`), белая с чёрным текстом
  (`--hdr-accent-bg` / `--hdr-accent-ink`). Адрес и подпись не зависят от
  маршрута: это единственный вход в продукт из хрома. На hover — кольцо
  `ring-[var(--hdr-ring)]` с отступом 2 px; градиентов и цветного свечения нет.
- Бургер — только до `lg` (`lg:hidden`): на десктопе навигация уже стоит в баре.
- Внутри смонтированы `SiteMenu`, `ThemeToggle`, `LocaleSwitch`, `Logo`.
- Монтируется **в каждой странице** (27 точек: 21 страница + `app/ka/layout.tsx`
  и 5 компонентов-обёрток), а не в корневом layout; для `/ka`-поддерева — в
  `app/ka/layout.tsx`.

```tsx
import SiteHeader from '@/components/site-header';

<div className="min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased">
  <SiteHeader />
  <main id="main-content">…</main>
</div>
```

### 2.2 SiteMenu — `components/site-menu.tsx`

**stable · client.** Мобильное меню: focus trap, Escape, блокировка скролла,
скрытие лаунчера виджета. Пропсы передаёт `SiteHeader`; отдельно не
монтируется. Radix и `framer-motion` в меню не используются.

Меню — **один короткий список тех же четырёх пунктов**, что и бар, а не
четырёхколоночный мега-меню. Данные берутся из `barNav`, поэтому десктоп и
мобилка не могут разъехаться:

- Каталог агентов — прямая ссылка на `/agents`;
- Agent OS — прямая ссылка на `/pricing`;
- Решения — «Для стоматологий», «Для отелей», «Для юристов», «Все отрасли»;
- Компания — «Обо мне», «Кейсы», «Блог», «Партнёрам», «Контакты».

Колонок по размеру бизнеса, статус-бейджей и промо-панели больше нет
(2026-11-10). Профиль авторизованного (имя, почта, админ-ссылка, настройки,
«Выйти») стоит первым блоком; внизу — «Кабинет» для гостя, Telegram, почта и
переключатель языка. Ссылки остаются в SSR-разметке: меню скрыто CSS
(`aria-hidden`, `opacity-0`), а не размонтировано. Состояние страниц
`/audit`, `/design`, `/web`, `/ai-audience`, `/voice`, `/enterprise*`,
`/for-mid-market`, `/for-enterprise`, `/omnichannel-ai`, `/revenue-engine`
в меню больше не входит — они живут в подвале и внутренних переходах.

### 2.3 SiteFooter — `components/site-footer.tsx`

**stable · server.** Подвал: бренд-блок с подпиской (`FooterNewsletter`),
четыре плоские колонки ссылок и нижняя панель. Бренд и подписка стоят отдельной
строкой во всю ширину, ниже — четыре равные колонки: «Продукты», «Отрасли»,
«Компания», «Ресурсы» (EN: Products, Industries, Company, Resources). Вложенных
подгрупп нет: это четыре колонки одного веса, заголовки — 11 px uppercase как в
меню. Колонки — нативный аккордеон `<details>` на мобильных и всегда раскрыты на
десктопе (`lg:block`), поэтому ссылки остаются в SSR-HTML без второго набора
разметки.

Пропс один: `lang?: 'ru' | 'en'` (по умолчанию `'ru'`; английские страницы
передают `lang="en"`). Внутри также `FooterLocaleSwitch` (RU/EN), брендовые
иконки соцсетей (`components/brand/social-icons.tsx`: Telegram, WhatsApp,
Email) и статус-ссылка на `/api/health`.

```tsx
import SiteFooter from '@/components/site-footer';

<SiteFooter />
<SiteFooter lang="en" />
```

Монтируется в каждой странице, **вне** `<main id="main-content">`: подвал —
собственный landmark, а не часть основного контента.

### 2.4 Logo — `components/logo.tsx`

**stable · server.** Словесный знак «mono. / раздел». Цвет задаёт вызывающая
сторона, поэтому компонент не привязан к теме.

| Проп | Тип | По умолчанию |
|---|---|---|
| `brand` | `string` | `'mono.'` |
| `section` | `string` | — |
| `className` | `string` | — |
| `mutedClassName` | `string` | — (точка и раздел) |
| `sectionClassName` | `string` | — (только раздел) |

```tsx
import Logo from '@/components/logo';

<Logo className="text-[17px] font-semibold" mutedClassName="text-agentos-muted" section="agents" />
```

### 2.5 ThemeToggle — `components/theme-toggle.tsx`

**stable · client.** Переключатель светлой/тёмной темы, пишет `data-theme` и
localStorage через `lib/theme.ts`. Подписи обязательны (язык страницы).

```tsx
import ThemeToggle from '@/components/theme-toggle';

<ThemeToggle labelDark="Тёмная тема" labelLight="Светлая тема" />
```

### 2.6 LocaleSwitch — `components/navigation/locale-switch.tsx`

**stable · client.** Переключатель RU / EN / KA. Ссылки строит
`switchLocalePath`, поэтому переведённая страница остаётся на месте, а
непереведённая уводит на заглушку, не на 404.

Пропсы: `label?`, `className?`, `size?` (`'sm' | 'md'`), `onNavigate?`;
устаревший `tone?` игнорируется. Палитра — постоянные `--hdr-*`, а не тема
страницы: переключатель живёт только в чёрном хроме шапки и её мобильного меню.

### 2.7 AnnouncementBanner — `components/layout/announcement-banner.tsx`

**stable · client.** Верхняя полоса анонса Agent Marketplace (`banner_id:
marketplace_launch`) со ссылкой на `/marketplace` и закрытием. Монтируется
**один раз в `app/layout.tsx`**, до `children`: шапка рендерится страницами,
поэтому баннер обязан жить в корне.

- Бар `fixed` на всю ширину — **Vercel Dark (Pure Black)**: сплошной чёрный
  фон (`--hdr-bg`), белый текст, одна волосяная нижняя граница (`--hdr-line`).
  Ни стекла, ни blur, ни градиентов. CTA — прозрачная с белой обводкой; на
  hover инвертируется в белую кнопку с чёрным текстом. Это хром, а не карточка
  и не второй акцент.
- `html[data-announcement="open"]` резервирует `--announcement-banner-height`
  в `body` и сдвигает `header.sticky` на ту же высоту: sticky-навигация
  продолжает работать, layout не «прыгает».
- Показ: главная и `/ai-agents*` для RU/EN; на `/marketplace` и после визита
  туда в этой вкладке — нет (`sessionStorage`). Закрытие навсегда —
  `localStorage` (`lib/announcement.ts`). Решение принимает инлайн-скрипт в
  `<head>` до отрисовки, поэтому закрытый баннер не мигает и не даёт CLS.
- Аналитика: `banner_impression` (один раз на маршрут) и `banner_click` уходят
  в Яндекс.Метрику (`GOALS.bannerImpression` / `GOALS.bannerClick`) и dataLayer
  (`lib/announcement-events.ts`). Параметр — `banner_id: marketplace_launch`.

```tsx
import AnnouncementBanner from '@/components/layout/announcement-banner';

<body>
  <AnnouncementBanner />
  {children}
</body>
```

## 3. Базовые компоненты лендинга

### 3.1 PageHero — `components/page-hero.tsx`

**legacy · server.** Готовый hero страницы на CSS-классах `.page-hero`,
`.eyebrow`, `.page-sub`, `.hero-actions`, `.button` из `app/globals.css`.
Используется на `/brand` и `/web`. Новые страницы лучше собирать
Tailwind-утилитами с токенами, но если нужен единый вид этих двух страниц —
берите компонент.

| Проп | Тип |
|---|---|
| `eyebrow` | `string` |
| `title` | `ReactNode` |
| `sub` | `string` |
| `anchor` | `string?` |
| `cta` | `{ href: string; label: string; primary?: boolean }?` |
| `secondaryCta` | `{ href: string; label: string }?` |

```tsx
import PageHero from '@/components/page-hero';

<PageHero
  eyebrow="/ web"
  title={<>Сайты, которые продают</>}
  sub="Лендинги и сайты для гестхаусов и клиник — за 7 дней."
  cta={{ href: '/contact', label: 'Оставить заявку', primary: true }}
  secondaryCta={{ href: '/design', label: 'Смотреть кейсы' }}
/>
```

Подписи CTA — по общему лимиту в 2 слова; `.button` уже держит
`white-space: nowrap`.

### 3.2 SectionHead — локальный паттерн, не компонент

**draft · копия в трёх файлах.** Единого экспортируемого `SectionHead` нет:
функция объявлена локально в

- `app/page.tsx` (строка ~113) — без своего контейнера;
- `app/product/page.tsx` — в контейнере `max-w-[1100px]`;
- `app/concierge/page.tsx` — в контейнере, с `max-w-[620px]` у лида.

Четвёртая копия лежит в устаревшем `app/page.tsx.bak` — на него не
ориентируйтесь, файл кандидат на удаление.

Канонический вид (вариант с контейнером):

```tsx
function SectionHead({ label, title, lead }: { label: string; title: React.ReactNode; lead?: string }) {
  return (
    <div className="mx-auto max-w-[1100px] px-5 sm:px-8">
      <p className="text-[11px] uppercase tracking-[0.1em] text-agentos-faint">{label}</p>
      <h2 className="mt-4 text-[30px] font-semibold leading-[1.12] tracking-[-1.4px] text-agentos-ink sm:text-[42px]">
        {title}
      </h2>
      {lead && <p className="mt-5 max-w-[620px] text-[15px] leading-[1.65] text-agentos-muted sm:text-[17px]">{lead}</p>}
    </div>
  );
}
```

Правило: **при четвёртой копии** извлеките функцию в
`components/ui/section-head.tsx`, переведите три страницы на импорт и обновите
этот раздел. Пока копии расходятся, менять разметку нужно во всех трёх местах.

### 3.3 Reveal — `components/reveal.tsx`

**stable · client.** Появление блока при скролле (IntersectionObserver +
`.reveal` из `globals.css`). Уважает `prefers-reduced-motion` через CSS.

```tsx
import Reveal from '@/components/reveal';

<Reveal className="mt-12">…</Reveal>
```

### 3.4 HighTicketBlock — `components/concierge/high-ticket-block.tsx`

**stable · client.** Блок «Внедрение под ключ» / «Turnkey implementation» на
`/concierge` и `/en/concierge`: high-ticket оффер перед тарифами. Инверсная
поверхность (`bg-agentos-inverse`: в светлой теме тёмная, в тёмной — светлая),
без HEX, градиентов и новых акцентов. Кнопка «Получить консультацию» /
«Request quote» открывает Radix-модалку с формой (имя, телефон, Telegram,
согласие) и отправляет `POST /api/lead` в `landing_leads` с `source: high_ticket`
(RU) или `source: high_ticket_en` (EN).

```tsx
import HighTicketBlock from '@/components/concierge/high-ticket-block';

<HighTicketBlock />                    // /concierge — русский текст
<HighTicketBlock lang="en" />          // /en/concierge — английский текст
```

Тексты обоих языков и теги заявок — в
`components/concierge/high-ticket-copy.ts` (`HIGH_TICKET_COPY`,
`Record<HighTicketLang, HighTicketCopy>`). Добавляешь язык — TypeScript
потребует словарь; добавляешь текст — правь оба языка в одном месте. Новый
блок обязан выходить сразу на RU и EN (docs/ENGINEERING_RULES.md §6).

Цена и условие подписки продублированы в
[PRICING.md](../01-product/PRICING.md); меняешь оффер — правь оба места.

### 3.5 AboutLanding — `components/about/about-landing.tsx`

**stable · server.** Манифест основателя для `app/about` (RU) и
`app/en/about` (EN): центрированный hero с портретом, философия в две
колонки, bento из четырёх принципов и финальный CTA на инверсной
поверхности. Клиентского состояния нет — весь текст попадает в первый HTML.

Пропс один: `lang: 'ru' | 'en'`. Разметка общая, тексты — в
`components/about/copy.ts` (`Record<AboutLang, AboutCopy>`), поэтому RU и EN
выходят вместе и не разъезжаются. Портрет — `public/images/founder.jpg`
(через `publicPath`, тот же файл, что у `FounderBlock`).

```tsx
import AboutLanding from '@/components/about/about-landing';

<AboutLanding lang="ru" />
<AboutLanding lang="en" />
```

Секции живут рядом: `hero.tsx`, `philosophy-section.tsx`,
`principles-section.tsx`, `final-cta.tsx`. Bento — асимметричная сетка 7/5 и
5/7 на `lg` (`sm:grid-cols-2` на планшете). CTA ведёт в `TELEGRAM`
(`https://t.me/mono_supporty`); подписи «Написать лично →» / «Message me
directly →» — утверждённые строки и исключение из лимита двух слов, поэтому
лежат в словаре, а не литералом в JSX.

### 3.6 Agentic campaign components — `components/agentic/*`

**stable · mixed.** Набор кампанийного лендинга `/ai-agents/clinics-hotels` и `/en/ai-agents/clinics-hotels`.
Копирайт обоих языков — только в `components/agentic/copy.ts`; компоненты
принимают `lang` или готовый срез словаря, чтобы EN-версия не тянула русские
строки.

| Компонент | Роль |
|---|---|
| `Hero` | оффер, proof line, две CTA, booking storyboard |
| `BookingStoryboard` | честное демо записи вместо вымышленного прод-дашборда |
| `ArchitectureDiagram` | две дорожки «провал против успеха» и безопасная запись |
| `DeterministicFlow` | пять шагов «LLM → ограничители → человек → запись»; фиолетовый только LLM, зелёный только guardrails |
| `HitlSection` | четыре шага с approval-узлом и три гарантии |
| `CtaBand` | компактный CTA после Problem / Architecture / Use Cases |
| `RoiCalculator` | client-калькулятор: revenue at risk, recovered 60%, payback $400/mo |
| `AuditSection`, `AuditForm` | финальный оффер и форма (`source: agentic`) |
| `StickyAuditBar` | mobile-only CTA после 600 px, скрывается у формы |
| `CtaTracking` | делегированный `cta_click` по `data-cta` для всех CTA страницы |

Формула калькулятора — `lib/agentic-roi.ts` (`calculateAgenticRoi`,
`formatUsd`, `formatMonths`): 52 недели / 12 месяцев, capture rate 0.6,
пилот $400/мес. Это допущения, они подписаны в интерфейсе; не меняйте их без
обновления [LANDING_PAGES.md](../04-marketing/LANDING_PAGES.md).

### 3.7 Enterprise campaign components — `components/enterprise/*`

**stable · mixed.** High-ticket лендинг Agentic OS для CTO/COO: RU-версия на
`/enterprise`, EN-копия на `/en/enterprise` (пара как у `/agent-os` и
`/ai-agents/clinics-hotels`). Копирайт — только в `components/enterprise/copy.ts`:
`enterpriseCopy(lang)` выбирает словарь `ru | en`, компоненты получают готовый
объект пропом, поэтому обе версии не расходятся по структуре. Proxy и
`langFromPathname` отдают `<html lang="ru">` для `/enterprise` и
`<html lang="en">` для `/en/enterprise`; страница дополнительно оборачивается в
`lang` своего языка.

| Компонент | Роль |
|---|---|
| `Hero` | бейдж, H1 «Stop hiring. Start orchestrating.» / «Хватит нанимать. Начните оркестрировать.», один CTA, proof-строка |
| `AgentNetwork` | client-мокап тёмного control plane: 4 агента, оркестратор, метрики; чистый CSS/Tailwind, без картинок и `<svg>` |
| `ProblemSection` | три лидерборд-карточки с номерами, без рамок и теней |
| `SolutionSection` | пять шагов Intent → Orchestrator → Sub-agents → Human approver → Execution; approval-шаг — единственная инверсная карточка |
| `PricingSection` | Discovery $10k → Implementation from $100k → Retainer $10k+/mo |
| `FinalCta` | единственный полностью инверсный блок на странице |
| `Reveal` | client-обёртка Framer Motion для scroll-reveal |

**Общий хром.** `/enterprise` и `/en/enterprise` рендерят тот же `SiteHeader`
(`components/site-header-server.tsx`) и тот же `SiteFooter`
(`components/site-footer.tsx`), что и остальные страницы: бургер-меню,
переключатель языка, тема, подписка и четыре колонки ссылок — часть хрома
сайта, а не настройка кампании. Своего подвала у кампании больше нет: короткий
`EnterpriseFooter` удалён, чтобы подвал не расходился с глобальным.
`langFromPathname` и proxy выводят язык из пути, а `lib/sections.ts`
подписывает логотип «mono. / enterprise» на обеих версиях.

**Тёмный мокап.** `AgentNetwork` ставит `data-theme="dark"` и класс
`agentos-dark-scope` на рамку дашборда: экран остаётся тёмным в обеих темах
страницы, как продуктовый скриншот. Класс из `components/ui/tokens.css`
пересобирает алиасы `--agentos-*` на самой рамке — без него они остались бы
вычисленными на `:root` в светлых значениях. Это не новая палитра: внутри
работают те же `agentos.*` токены, просто в тёмном скоупе. HEX и `dark:`-утилиты
не добавлялись.

**Motion.** `framer-motion` (13.x): scroll-reveal секций, stagger карточек,
отрисовка спиц и пульс кольца оркестратора. `useReducedMotion` обнуляет
длительность, поэтому при reduced motion контент появляется без движения;
начальный inline-стиль одинаков на сервере и клиенте, чтобы не ловить
hydration mismatch.

**Кнопки.** «Book an Enterprise Discovery», «Book a Discovery Call»,
«Записаться на Enterprise Discovery» и «Записаться на Discovery» — длиннее
двух слов, но это утверждённые офферные CTA из словаря (исключение §1 в
[RULES.md](RULES.md)); в JSX они выводятся переменной, поэтому
`npm run check:buttons` остаётся зелёным.

**Без плавающего консьержа.** `/enterprise` и `/en/enterprise` исключены в
`lib/widget-route.ts` рядом с `/ai-agents/clinics-hotels`: у кампании один CTA, а консьерж
студии конкурирует за клик.

### 3.8 Agent OS campaign components — `components/agent-os/*`

**stable · mixed.** Флагманский лендинг `/agent-os` и его английская пара
`/en/agent-os`. Один body-компонент `AgentOsLanding` собирает секции в
фиксированном порядке, поэтому страницы не разъезжаются; копирайт обоих
языков — только в `components/agent-os/copy.ts`.

| Компонент | Роль |
|---|---|
| `Hero` | оффер, «Deploy your Agent OS →», proof-строка |
| `Dashboard` | client-мокап control plane: kernel → agents → approval gate, терминал, метрики |
| `Metaphor` | четыре примитива ОС в bento-сетке |
| `Architecture` | контракт исполнения и три слоя: ядро, меш агентов, человек |
| `Problem` | «SaaS Graveyard»: 10 инструментов против одной ОС |
| `Engagements` | «How we work.»: Discovery $10k → Implementation from $100k → Retainer $10k+/mo |
| `Stack` | Next.js / Supabase / OpenRouter / DeepSeek и три гарантии |
| `FounderDemo` | крупный портрет и цитата основателя с подписью (имя/роль из `lib/founder`) + mid-page CTA «Book a Demo →» в Telegram |
| `FinalCta` | финальная полоса «Ready to upgrade your company's OS?» |

**Светлая и тёмная темы.** Страница следует общему переключателю темы:
обёртки в `app/agent-os/page.tsx` и `app/en/agent-os/page.tsx` используют
только `agentos.*` токены и не ставят `data-theme`. Тёмным в обеих темах
остаётся только мокап консоли: `Dashboard` сам ставит `data-theme="dark"` и
`agentos-dark-scope` на рамку (тот же приём, что у `/enterprise`), а класс
`agent-os-mockup` в `components/ui/tokens.css` фиксирует поверхность на
`#0a0a0a`, как у консоли.

**Кнопки.** «Deploy your Agent OS →», «Book an Enterprise Demo →», «Book a
Demo →», «Развернуть Agent OS →» и «Записаться на демо →» — утверждённые
офферные CTA из словаря (исключение §1 в [RULES.md](RULES.md)); в JSX они
выводятся переменной, поэтому `npm run check:buttons` остаётся зелёным.

### 3.9 Уровни автоматизации, шаги и сценарии по ролям — `components/home/*`

**stable · server** (кроме `role-scenarios.tsx` — **stable · client**). Секции
главной `/` и `/en`, которые заменили студийную лестницу `ProductTiers`
(компонент удалён вместе с редизайном): главная продаёт маркетплейс, и «пилот
от $5,000» рядом с «подключите Agent OS за $29» читался как два разных продукта.

| Компонент | Роль |
|---|---|
| `automation-levels.tsx` | «Уровни автоматизации»: Agent OS `$29/мес`, агенты `от $49/мес`, Enterprise `Индивидуально`. Обе локали в одном словаре `COPY`; CTA — короткие кнопки (`Подключить`, `В каталог`, `Обсудить`), текст прижат к нижнему краю (`mt-auto`). Хватает `lg:grid-cols-3`: ниже карточки идут друг под другом. |
| `how-it-works.tsx` | «Как это работает»: три шага из `marketplaceCopy(lang).steps` полосой `grid gap-px bg-agentos-line` — волосяные линии вместо карточек и иконок. |
| `reviews.tsx` | «Отзывы клиентов» между тарифами и словом основателя: три карточки-цитаты по ролям (основатель SEO-агентства, маркетолог, владелец клиники). Обе локали в `COPY`; тот же массив уходит в `ReviewsJsonLd` (Schema.org `Review`), поэтому видимый текст и разметка не расходятся, а проверка AEO `reviews` видит блок без JS. Звёзды — только обводкой (RULES §5), кнопок нет. Тексты — демонстрационные до сбора реальных отзывов с согласием авторов. |
| `role-scenarios.tsx` | **client.** «Сценарии по ролям» под hero: `tablist` на три роли — «Для маркетологов», «Для SEO», «Для основателей» (EN: For marketers / For SEO / For founders). В панели — 1–2 предложения о боли роли и путь «находка → правка». Словарь `COPY` держит RU и EN рядом; roving `tabIndex` и стрелки/Home/End — как в admin-панелях; рендерится только активная панель. |

Раскладка уровней — таблица в волосяных линиях (`grid gap-px` + ячейки
`bg-agentos-card`, рекомендация — `bg-agentos-bg`), без теней, стекла и новых
цветов. Цены здесь — текущий прайс витрины, а не `data/offers.ts`: тот словарь
остался для хаба `/for-small-business`.

```tsx
import AutomationLevels from '@/components/home/automation-levels';
import HowItWorks from '@/components/home/how-it-works';
import Reviews from '@/components/home/reviews';
import RoleScenarios from '@/components/home/role-scenarios';

<RoleScenarios lang="ru" />
<HowItWorks lang="ru" />
<AutomationLevels lang="ru" />
<Reviews lang="ru" />
```

### 3.10 InDevelopment — `components/in-development.tsx`

**stable · server.** Заглушка «В разработке» для продуктов, которые уже стоят
в меню, но ещё не собраны. От `UnderConstruction` отличается намеренно: там
«перевода нет» и авто-переход через пять секунд, здесь страницы нет вообще,
поэтому пользователь остаётся на своём адресе и уходит в `/contact` (CTA
«Обсудить проект»). JavaScript не нужен: кнопка — обычная ссылка.

| Проп | Тип | По умолчанию |
|---|---|---|
| `lang` | `'ru' \| 'en'` | — |
| `section` | `'smb' \| 'mid-market' \| 'enterprise'` | — (подпись «Малый/Средний/Крупный бизнес» в надзаголовке) |
| `title` | `string` | — (название продукта, `h1`) |
| `summary` | `string` | — (абзац под заголовком) |
| `status` | `string` | «В РАЗРАБОТКЕ» / «IN DEVELOPMENT»; переопределяется, если статус страницы не совпадает со статусом продукта |
| `backHref` | `string` | `/for-small-business` (EN — `/en/for-small-business`) |
| `backLabel` | `string` | «Все решения» / «All solutions» |

Тексты страниц — только в реестре `lib/dev-pages.ts` (`DEV_PAGES`: id, секция,
RU- и EN-копия с `title`, `summary`, `path`). Страницы — тонкие обёртки
`app/mid-market/*/page.tsx` и их EN-двойники; metadata собирается через
`buildMetadata` с hreflang и `robots: { index: false, follow: true }`, в
`app/sitemap.ts` заглушки не входят. `tests/site-header.test.mts` читает
реестр и проверяет, что заглушек не осталось, а бейджа «Скоро» нет ни в одной
колонке меню.

2026-11-04 реестр опустел: последним из него вышел «Омниканальный ИИ»
(Omnichannel AI, см. 3.17). До него вышли `/ai-search` (настоящий AEO-лендинг,
3.15), `/enterprise/argus` (A.R.G.U.S., 3.16), `/agent-os` и Revenue Engine.
Поэтому `DevPageId` сейчас — `never`, а `devPage()` нельзя вызвать с
несуществующим id: это ошибка типов, а не исключение в рантайме. Механизм
оставлен целиком — шаблон, реестр и проверки: следующему продукту без лендинга
снова понадобится пара «страница + noindex».

Историческая разметка страницы (пока заглушка была живой):

```tsx
import { devPage } from '@/lib/dev-pages';

const page = devPage('customer-ai-team');

<InDevelopment lang="ru" section={page.section} title={page.ru.title} summary={page.ru.summary} />
```

Когда у продукта появляется настоящий лендинг, на странице меняется компонент,
а запись удаляется из реестра: тест требует noindex от каждой записи, поэтому
«лендинг + запись» одновременно невозможны.

### 3.11 Agent Marketplace — `components/marketplace/*`

**stable · server + client.** Каталог живёт на `/agents` и `/en/agents`: сетка
товаров из `GET /api/marketplace/catalog`, поиск, категории, сортировка,
детальные страницы и checkout. Главная показывает только полку «Топовые
агенты» и большой переход в каталог — полная витрина на первом экране
растягивала лендинг. Обе страницы каталога индексируются и входят в
`app/sitemap.ts` парой; JSON-LD ItemList/Product собирается на сервере
(`components/seo/catalog-json-ld.tsx`), чтобы названия и цены были в сыром HTML.

| Компонент | Роль |
|---|---|
| `copy.ts` | `marketplaceCopy(lang)` — единственный источник видимых строк (RU/EN); подписи кнопок в словаре, поэтому лимит §1 проверяется глазами и тестом. |
| `agent-search.tsx` | **client-остров hero главной**: огромное поле с автокомплитом по публичному каталогу; подсказка ведёт на карточку агента, Enter и кнопка «Найти» — в `/agents?q=…`. Разметка — `combobox`/`listbox`, стрелки, Escape, no-JS GET-fallback. |
| `catalog-browser.tsx` | **client**: тянет каталог только из `GET /api/marketplace/catalog/`, читает общий с главной `?q=`, фильтрует и сортирует на клиенте, объявляет число результатов через `aria-live`, держит `#catalog`. Одна сетка на весь каталог; в «Популярных» featured-товары идут первыми. |
| `product-card.tsx` | карточка товара каталога; действие прижато к низу (`mt-auto`), клик по всей площади — одна кнопка. Рядом с названием — `BetaBadge`, если у товара `isBeta`. |
| `beta-badge.tsx` | **server.** Тихо-янтарный бейдж «BETA» для товаров в раннем доступе: `border-agentos-warn` + `text-agentos-warn` на фоне страницы, без яркой заливки. Подпись приходит из `copy.card.badgeBeta`. |
| `featured-agents.tsx` | **client**: полка «Топовые агенты» на главной. Кураторский порядок `aeo-auditor → os-base → ax-designer`, fallback на featured/остальные, крупный CTA в каталог; подписка `os-base` ведёт на `/pricing`, связка — на `/bundles/<slug>`. Бета-товары получают тот же бейдж, что и в каталоге. |
| `request-form.tsx` | **client**: заявка на товар без цены, POST в общий лид-фаннел (`/api/lead/`, `source: 'marketplace'`). |
| `my-agents.tsx` | **client**: «Мои агенты» в кабинете — entitlements, расход квоты, запуск. |

#### Ранний доступ (BETA)

Флаг — `marketplace_products.is_beta` (миграция
[`115_marketplace_beta.sql`](../../supabase/migrations/115_marketplace_beta.sql)),
в файловом сиде — `isBeta` у товара. Это не `status`: товар остаётся `live` и
покупается, меняется только коммуникация. Бейдж виден в карточке каталога и на
полке главной; детальная страница добавляет плашку `copy.detail.betaNote` со
ссылкой в поддержку, а checkout — мелкий `copy.checkout.betaDisclaimer`. Все
тексты живут в `copy.ts` (RU/EN), компоненты только читают флаг.

#### Поиск с главной

Контракт: `/agents?q=аудит` (и `/en/agents?q=audit`). `AgentSearch` на главной
читает каталог тем же публичным API, фильтрует его через `filterProducts` и
показывает до шести подсказок. Подсказка ведёт на `/agents/<slug>` (подписка
Agent OS — на `/pricing`), Enter/кнопка — в каталог с `?q=`, где
`CatalogBrowser` подхватывает запрос и фильтрует карточки. «Назад/вперёд» и
пересланная ссылка восстанавливают выдачу; текст, набранный в панели каталога,
остаётся локальным, чтобы URL не менялся на каждое нажатие клавиши.

Без JS форма остаётся обычным `GET` на каталог (`action` + `name="q"`), поэтому
поиск не превращается в мёртвую кнопку.

```tsx
import AgentSearch from '@/components/marketplace/agent-search';

<AgentSearch lang="ru" />
```

#### Checkout-модал (крипта + банк)

Одна `DevModeSurface` (`size="wide"`, `tone="glass"`) со шагами
`overview → checkout → invoice → done`. Стекло — только оболочка; внутри
матовые карточки и линии. Кнопка оплаты — `copy.checkout.pay` («Оплатить» /
«Pay»), подписи из словаря, не литералы.

| Компонент | Роль |
|---|---|
| `checkout-modal.tsx` | client, проп `product`, `copy`, `lang`, `methods`: шаги, поллинг `GET /api/marketplace/orders/[id]`, ошибки 401/429. Для `product.isBeta` показывает `copy.checkout.betaDisclaimer` под методом оплаты. |
| `checkout-summary.tsx` | левая колонка: тариф-чипы, срок, лимиты, фичи; переключение тарифа заморожено на `invoice`. |
| `payment-method-selector.tsx` | radio-группа «Крипта / Банк»; крипта скрывается, если сервер не настроил BlockBee (`methods.crypto` из каталога). |
| `promo-code-field.tsx` | свёрнутое поле; валидации на клиенте нет — только ответ `/api/marketplace/promo`. |
| `order-totals.tsx` | подытог/скидка/к оплате, суммы с сервера, `formatUsdCents`. |
| `components/payments/crypto-invoice-panel.tsx` | QR (серверный data-URI), адрес, копирование, таймер. |
| `bank-invoice-panel.tsx` | номер заказа, реквизиты из env или честное «пришлём». |

Правила: скидку считает сервер (`lib/marketplace/promos.ts`), счёт выставляет
`POST /api/marketplace/orders/[id]/pay`; повторный вызов возвращает тот же счёт.
Glass — один слой на экран, `GlassPanel` внутри модалки не используется.

### 3.12 Partner programme — `components/partners/*`

**stable · server + client.** Партнёрский лендинг `/partners` и его EN-двойник
`/en/partners`. Обе страницы тонкие (`app/partners/page.tsx`,
`app/en/partners/page.tsx`): метаданные, общий хром и `<PartnerLanding lang=…>`
из `components/partners/partner-landing.tsx`.

| Компонент | Роль |
|---|---|
| `partner-landing.tsx` | server, проп `lang`: hero, каталог агентов по категориям (`partnerOffersByCategory()`), блок условий с двумя ставками, аудитория, шаги, форма. Рендерит только `<main id="main-content">`, шапку и подвал добавляет страница. |
| `partner-copy.ts` | словарь RU/EN; единственный источник видимых строк. Ни одного имени продукта: позиции приходят из `lib/partners/offers.ts`, числа — из `PARTNER_POLICY`/`partnerEarning`, поэтому правка цены обновляет каталог, калькулятор и FAQ. |
| `commission-calculator.tsx` | client, проп `lang`: нативный `<select>` с `<optgroup>` по категориям, ползунок числа клиентов, три KPI (первый месяц, устойчивый доход, год) и 12 столбиков денежного потока на `div`. Считает `revenuePlan()`. |
| `partner-register-form.tsx` | client, проп `lang`: регистрация партнёра, подписи и дисклеймер из словаря. |

Данные и ставки — [`lib/partners/offers.ts`](../../lib/partners/offers.ts):
**20%** с разовых услуг и внедрений, **25%** с подписок первые 3 месяца. Исторические
Client Flow / Agent OS / Custom Architecture остались только в биллинге
([`lib/partners/products.ts`](../../lib/partners/products.ts)) со ставками 20/15/10 —
лендинг их не продаёт. Подписи кнопок ≤ 2 слов («Стать партнёром», «Sign up»),
цветов вне `agentos.*` нет, тёмная тема наследуется от общего переключателя.

```tsx
import PartnerLanding from '@/components/partners/partner-landing';

<PartnerLanding lang="ru" />   // app/partners
<PartnerLanding lang="en" />   // app/en/partners
```

### 3.13 Бриф-модалка «Ведущего разработчика» — `components/admin/ai-agents/lead-developer-brief-modal.tsx`

**stable · client.** Панель `/admin/ai-agents` не входит в дизайн-систему (§7:
`components/admin/**` держит свои таблицы, формы и состояния), но модалки панели
используют общий паттерн Radix Dialog и те же токены `agentos.*`, поэтому фиксируем
их здесь. Эта модалка заменяет одношаговый запуск: у роли нет входа по умолчанию —
ей нужен бриф «что построить», иначе ТЗ было бы про выдуманную фичу.

| Что | Как |
|---|---|
| Триггер | «Запустить» на карточке, в паспорте и в графе при `agent.slug === 'lead-developer'`; остальные роли стартуют одним кликом |
| Обязательный вход | `textarea` «Запрос на фичу», 10–2 000 символов — тот же предел, что у `leadDeveloperBriefSchema` (`lib/agents/briefs.ts`), поэтому клиент и сервер не расходятся в том, что валидно |
| Необязательное | «Ограничения», ≤ 500 символов: что не трогать, без новых зависимостей, только free-тариф |
| Подсказки | три чипа (`copy.presets`); клик заменяет поле, только если оно пустое или всё ещё содержит предыдущую подсказку, — уже написанный текст не стирается |
| Контракт | `onSubmit(agent, LeadDeveloperBrief)`; родитель передаёт бриф в `handleRun` → `runAdminAgent(agent.id, brief)` (поле `brief` в `POST /api/admin/ai-agents/run`) |
| Доступность | `Dialog.Title` + `Dialog.Description`, фокус-трап Radix, Escape, возврат фокуса на кнопку запуска, `role="alert"` у ошибки, иконки lucide без эмодзи |
| Состояния | пусто / ошибка валидации / `runningId !== null` блокирует повторный платный запуск |

```tsx
import LeadDeveloperBriefModal from '@/components/admin/ai-agents/lead-developer-brief-modal';

<LeadDeveloperBriefModal
  agent={briefAgent}
  runningId={runningId}
  onClose={() => setBriefAgent(null)}
  onSubmit={(agent, brief) => void handleRun(agent, brief)}
/>
```

Ответ — длинный Markdown (ТЗ), поэтому отдельного экрана у роли нет: модалка
результата уже даёт «Копировать» raw-текст для вставки в DSH и печать в PDF.

### 3.14 Паспорт агента — `components/admin/ai-agents/agent-passport-modal.tsx`

**stable · client.** Модалка-дашборд роли на `/admin/ai-agents`: три вкладки вместо
одного списка полей. Панель агентов по-прежнему вне дизайн-системы (§7), но
модалка собрана из тех же токенов и того же паттерна Radix Dialog, поэтому
контракт фиксируем здесь.

| Что | Как |
|---|---|
| Триггер | кнопка ⓘ на карточке (`aria-label={t.agents.passport.open}`) |
| Ширина | `max-w-[720px]`, `max-h-[calc(100dvh_-_2rem)]`; скроллится только тело, шапка, вкладки и футер закреплены |
| Вкладки | `role="tablist"`: «Обзор», «Стек», «История»; `aria-selected`, `aria-controls`, roving `tabIndex`, стрелки ←/→ + Home/End |
| Обзор | KPI-полоса на трёх показателях (`valueCount`, `lastRunAt`, успех по прогонам задач), полное описание, регламент (частота, роль, приоритет, задачи) |
| Стек | `stackForAgent(slug)` из `lib/agents/tech-stack.ts`: вид модели, провайдерская лестница с моделями по умолчанию, список источников данных, память и гейт одобрения |
| История | последние 5 отчётов из `agent_runs` (`GET /api/admin/ai-agents/[id]/runs`); строка открывает полный текст через `onOpenRun` → общая модалка результата с оценкой и печатью |
| Состояния | загрузка (скелеты, `role="status"`), пусто (композитный empty-state), ошибка (`role="alert"` + «Повторить»), обновление вручную |
| Заглушки | вместо выдуманного стека — блок «Рантайма ещё нет», кнопка запуска заблокирована |
| Доступность | `Dialog.Title` + `Dialog.Description`, фокус-трап Radix, Escape, возврат фокуса на ⓘ; статус в истории — точка **и** слово, не только цвет |

```tsx
import AgentPassportModal from '@/components/admin/ai-agents/agent-passport-modal';

<AgentPassportModal
  key={passportAgent?.id ?? 'closed'}
  agent={passportAgent}
  runningId={runningId}
  onClose={() => setPassportAgent(null)}
  onRun={(agent) => {
    setPassportAgent(null);
    startRun(agent);
  }}
  onOpenRun={(agent, run) => {
    setPassportAgent(null);
    setResult({ agentName: agent.name, run });
  }}
/>
```

`key` по id обязателен: компонент смонтирован постоянно и при `agent === null`
рисует `null`, поэтому без пересоздания паспорт открывался бы на вкладке, где
его закрыли. Запуск и открытие отчёта закрывают паспорт первыми — две
Radix-модалки одновременно конкурируют за фокус и блокировку скролла.

### 3.15 AI Search (AEO) landing — `components/lead-gen/landing.tsx`

**stable · server.** Настоящий продуктовый лендинг AI-поиска (Answer Engine
Optimization) на историческом адресе `/ai-search` и его EN-двойнике
`/en/ai-search`. Заменил заглушку «Клиентский поток»: страница индексируется
(без `noindex`), объявлена парой RU ↔ EN в `app/sitemap.ts` и больше не входит
в `DEV_PAGES`. В меню и подвале пункт называется «AI-поиск» / "AI Search" и
идёт без бейджа «Скоро».

**Фокус на одном действии (Phase 4).** Hero — одна центрированная колонка:
H1 «Сколько клиентов вы теряете в ChatGPT?» → подзаголовок «Узнайте,
рекомендует ли ChatGPT ваш бизнес или ваших конкурентов» → три серые
пилюли (`Без регистрации`, `10 секунд`, `Средний балл рынка: 66/100` из
`AEO_AUDIT_PROOF`) → широкое поле аудита `max-w-2xl`. CTA на тарифы из hero
убран: первый экран нужен только для ввода URL. Тот же паттерн с ноября 2026
стоит на главной `/` и `/en` (см. §3.25) — только с текстовыми фактами вместо
пилюль и с полосой процесса под hero. Фон hero — волосяная сетка
клеткой 80 px по токену `--mono-grid`, гаснущая к краям радиальной маской;
картинок, цветных градиентов и тяжёлых теней нет.

Секции идут от боли к доказательствам, а не наоборот: hero → `#problem` →
`#how` (ровно три шага: бесплатный скан → подключение Agent OS $29/мес → найм
AEO-агента $49/мес) → `#method` (24 проверки в 7 категориях) → `#proof`
(реальная калибровка и client zero) → `#pricing` (переход «Узнали оценку?
Теперь исправим» и одна широкая карточка подписки вместо сетки разовых
пакетов) → `#faq` → финальный CTA. Методика и proof стоят ниже hero и не
конкурируют с аудитом.
Компонент рендерит только секции: `<main id="main-content">`, `SiteHeader`,
`FaqJsonLd` и `SiteFooter` добавляет страница (как у `/ai-audience`).

| Проп | Тип | По умолчанию |
|---|---|---|
| `lang` | `'ru' \| 'en'` | — |

Тексты, бейджи, шаги, FAQ и подписки — только в `data/lead-gen.ts`
(`leadGenCopy(lang)`), поэтому RU и EN не разъезжаются. Модель оффера:
бесплатный скан, Agent OS $29/мес (кабинет и 1000 кредитов) и AEO-агент
$49/мес (правки сайта и мониторинг 24/7). EN hero зафиксирован дословно:
"How many customers are you losing in ChatGPT?"; EN-словарь не содержит
кириллицы — это проверяет `tests/lead-gen.test.mts`.

**Бизнес-язык вместо сленга (PLG-рефакторинг).** В клиентском UI нет
`llms.txt`, `JSON-LD`, `robots.txt`, `canonical` и прочих технических имён:
блок «Что показывает оценка» говорит «Могут ли нейросети читать ваш сайт»,
«Понимает ли AI ваши услуги и цены», «Найдёт ли AI все ваши страницы»,
«Поймёт ли AI ваш ответ», «Доверит ли AI вашему бизнесу». Термины остаются в
коде: ID проверок, API, рубрика и внутренние отчёты — `lib/aeo-audit/*` и
`AUDIT_CHECK_META[].label`; в UI рендерятся `pain`, `why` и `fix`.
`why` — обязательная строка «почему это стоит денег» для всех 24 проверок:
карточка TOP ISSUES читается как «боль → цена → как исправить». В PDF и PNG
попадают только `pain` и `why` (документ продаёт, а не учит).

**Виджет аудита** — `components/lead-gen/audit-widget.tsx` (транспорт и
состояние) и `components/lead-gen/audit-result-modal.tsx` (Radix Dialog),
клиентские острова.

Idle-состояние на странице — только командная строка `поле + кнопка` (в
столбик на мобильном), под ней подсказка «Не знаете свой URL? Введите домен
вашего сайта» и дисклеймер. Submit → `POST /api/ai-search/audit/` (контракт не
менялся) и сразу открывается центрированная модалка: оверлей на токене
`--mono-scrim`, блокировка скролла и фокус-трап — из Radix, внутри — сканер
шагов (не меньше 2.4 с, чтобы ответ из кэша не мигал), затем большая оценка
`N/100`, человеческий вердикт по четырём полосам рубрики (`< 40` —
«Критически невидимы. ChatGPT советует клиентам ваших конкурентов.»,
`40–59` — «Вас можно найти, но ChatGPT чаще выбирает конкурентов.»,
`60–79` — «Вас замечают, но конкуренты обгоняют.», `80+` — «AI вас
рекомендует. Удержите позицию.»), топ-3 боли с ценой и 7 категорий. Скор
считает код на сервере, не LLM; полосу берём из `result.band`, чтобы модалка
и PDF не расходились.

Блок **«Ваша доля голоса в AI»** (`components/lead-gen/audit-visibility.tsx`)
отвечает на вопрос «называют ли вас в ответах AI-поиска» отдельно от оценки
рубрики: модель генерирует по title/description/H1 пять реальных поисковых
запросов клиента («лучшая стоматология в Тбилиси», «как лечить зубы»),
AI-поиск (по умолчанию `perplexity/sonar` с веб-поиском) отвечает на них, а код
считает, в скольких ответах назван домен:
«2 из 5 запросов (40%)». Это `AuditResponse.visibility` из
`lib/aeo-audit/types.ts`; генерация и проба живут в `lib/ai-visibility/*`,
роут `POST /api/ai-search/audit/` кэширует пробу по origin+title/description/H1
(`AEO_VISIBILITY_CACHE_HOURS`, по умолчанию 24 ч), чтобы повторный скан не жёг
токены. Модель ответов по умолчанию — `perplexity/sonar` (веб-поиск): обычный
chat-completions без поиска не цитирует локальные сайты, и 0% у всех выглядел бы
как поломка. Переопределяется `AEO_VISIBILITY_MODEL`; `AEO_PROBE_MODEL` (модель
внутреннего AEO-Агента) здесь не используется. Сеть вызывается только для
прочитанного сайта и при `OPENROUTER_API_KEY`; `AEO_VISIBILITY_ENABLED=0`
выключает пробу. Балл 0–100 от пробы не зависит. `visibility == null` — честное «не измерена» (пустое
состояние, а не 0%): так выглядит выключенная фича, отсутствие ответов или
сбой провайдера. Ошибка одного запроса — `mentioned: null` в его строке, а
подпись `partial` под процентом объясняет, сколько ответов реально пришло.

Единственное действие покупки — кнопка «Купить» внутри пейволла на вкладке
«Технический отчёт». Отдельного оффера в футере модалки нет: он дублировал
кнопку и обещал «закрыть правки» за $49, хотя за эти деньги продаётся
PDF-отчёт, а не внедрение. Копия кнопки и цена живут в `AUDIT_PAYWALL_UI`
(`data/ai-audit.ts`), адрес покупки — `AuditBuy` в
`components/lead-gen/audit-result-modal.tsx`: на лендинге это ссылка на
`/agents/aeo-auditor/`, в карточке товара — действие checkout. Цена —
`AEO_ONE_TIME_PRICE_LABEL` (одна константа на оба режима).

**Технический отчёт — платный слой.** Вкладка «Технический отчёт» в модалке
остаётся видимой, но у гостя и клиента без роли админа вместо таблицы —
`components/lead-gen/audit-paywall.tsx`: иконка `Lock` (lucide, **не** эмодзи —
`docs/ui/README.md`), заголовок «Получите полный технический план правок»,
фраза «24 проверки с указанием причин и приоритетов — в PDF-отчёте после
покупки» и кнопка «Купить» с подписью «$49 · разовый отчёт». Тексты —
`AUDIT_PAYWALL_UI[lang]`. Кнопка получает адрес покупки (`AuditBuy`): на
лендинге — ссылка на `/agents/aeo-auditor`, в карточке товара — действие,
которое закрывает отчёт и открывает checkout. Замок `aria-hidden`: смысл несёт
заголовок. Обещание сформулировано про документ, а не про работу: «план правок»
входит в PDF, внедрение под ключ — другой продукт.

Пейволл — не декорация. Ответ `POST /api/ai-search/audit/` обрезается на
сервере (`lib/aeo-audit/paywall.ts`): гостю `checks` приходят пустым массивом,
а `access: 'guest'` говорит модалке, что вкладка закрыта. Поэтому достать 24
проверки через DevTools нельзя. Админ (сессия `/admin` **или**
`accounts.role = 'admin'` — тот же критерий, что у безлимита сканера) получает
все 24 проверки и файлы: PDF, PNG, CSV, Markdown. Кэш аудита ключуется
origin+тиром (`auditCacheKey`), иначе первый скан админа «прогрел» бы кэш
полным ответом и следующий гость получил бы чек-лист. Поле `access`
необязательное; клиент открывает платный слой только по точному `'admin'`
(`isAdminAccess`), всё остальное — гость (fail-closed).

**Экспортируемый отчёт** — `components/lead-gen/audit-report.tsx`, шаг
`view: 'report'` (только админ: у гостя кнопки PDF нет, а `handlePdf` проверяет
тир): шапка документа с логотипом `mono.` и датой проверки, домен, график
«Вы vs Конкуренты» (оценка клиента против среднего балла рынка из
`AEO_AUDIT_PROOF`), блок «Ваша доля голоса в AI» с пятью запросами и статусом
каждого, список бизнес-проблем (`pain` и `why`, без HTTP-кодов), оффер и
**вторая страница** — технический чек-лист со всеми 24 проверками и evidence
(`<AuditTechReport>`), поэтому PDF — не только бизнес-вывод. «Скачать PDF» —
`window.print()` по `#printable-audit-report` с печатными правилами в
`app/globals.css`; кнопка «PDF» на экране результата открывает этот шаг и
запускает печать. Тексты — `AUDIT_REPORT_UI[lang]`.

**Экспорт и «Поделиться»** — панель `components/lead-gen/audit-export-actions.tsx`
прямо под оценкой: широкое «Поделиться», под ним «Скачать PDF» и «Скачать PNG».
PNG снимает `html2canvas` с отдельной карточки
`components/lead-gen/audit-export-card.tsx` (логотип, дата, домен, оценка,
вердикт, доля голоса в AI с пятью запросами, три боли и технический чек-лист
со всеми 24 проверками; офферных кнопок внутри нет). Карточка монтируется
**только у админа**: в ней лежат все 24 проверки, а `visibility: hidden` — не
защита от DevTools. Узел скрыт `visibility: hidden` и стоит в начале координат:
`html2canvas` снимает его из клона документа (`onclone` в `lib/audit-export.ts`),
поэтому в кадр не попадают ни прокрутка, ни вьюпорт модалки. Загрузка
начинается с пред-рендера в простое: `navigator.share` на Safari требует жеста,
и генерация внутри обработчика съедала бы активацию. «Поделиться» отдаёт файл
картинки там, где браузер умеет делиться файлами, иначе копирует текст с доменом
и оценкой и ссылку на `/ai-search/`. Офферных блоков в модалке больше нет
(единственный CTA — пейволл, он вне карточки экспорта), а механизм
`no-export`/`ignoreElements` остаётся в `lib/audit-export.ts` на случай будущих
вставок. Зависимости — только `html2canvas` (ленивый импорт);
`jspdf` и `file-saver` удалены: PDF печатается браузером, файл сохраняется
нативным `<a download>`.

У гостя файловых кнопок нет вовсе (PDF/PNG не рендерятся, CSV живёт на
техвкладке за пейволлом), а «Поделиться» остаётся на месте в **Locked State**:
`aria-disabled`, иконка `Lock`, подсказка «Доступно после покупки» в `title`.
Клик не делится, а переключает на вкладку «Технический отчёт» и ставит фокус на
`#audit-paywall-cta` — единственную кнопку покупки (`onLockedClick`). Кнопка
намеренно не `disabled`: исчезнувшее или молчащее действие читается как
поломка, а заблокированное должно объяснять, что сделать. Пред-рендер PNG в
этом режиме не запускается — снимать нечего.

**Платного гостевого чекаута в модалке нет.** После Большого взрыва
`components/lead-gen/checkout-step.tsx` удалён: вместо формы оплаты на
публичной странице модалка ведёт на карточку AEO-агента в маркетплейсе
(`/agents/aeo-auditor`), где покупка оформляется как разовый отчёт ($49);
подписка Agent OS для этого SKU не нужна (`isOneTimeProduct`). Ветки
`view: 'checkout'` и `CHECKOUT_UI` в публичном сценарии не используются — в
модалке остались только «Купить» в пейволле и «Поделиться».

Закрытие — крестик, клик по оверлею, Escape (всё на Radix). Любое закрытие
сбрасывает виджет в idle и очищает поле URL, чтобы можно было проверить другой
сайт; пока идёт запрос, закрытие отменяет его через `AbortController`.

В состоянии ошибки и на нечитаемом сайте — три действия: «Повторить» тем же
URL, Telegram и «Другой сайт» (тот же сброс, что и закрытие). Конкретную
причину из ответа API показываем только на RU-странице; EN показывает общий
текст, чтобы кириллица из сервера не попадала в английский интерфейс.
Результат озвучивается скринридером через постоянную `role="status"`-область —
она монтируется пустой, поэтому смена «сканирую → 12 из 100» реально читается.

**Продажи этого лендинга.** Тарифная карточка (`leadGenCopy().pricing.offer`) —
Agent OS $29/мес и AEO-агент $49/мес, те же цифры, что на `/pricing`; это
подписочный сценарий карточки. Модалка результата и карточка товара продают
AEO иначе — **разовый отчёт за $49** (`isOneTimeProduct('aeo-auditor')`,
`AEO_ONE_TIME_PRICE_LABEL`), Agent OS для него не нужен: пейволл так и
написан. Тест (`tests/lead-gen.test.mts`) держит цифры карточки и запрещает
возврат Starter/Pro/Agency, счёта, сметы и USDT.

```tsx
import LeadGenLanding from '@/components/lead-gen/landing';

<LeadGenLanding lang="ru" />   // app/ai-search
<LeadGenLanding lang="en" />   // app/en/ai-search
```

Кнопки страницы — не длиннее двух слов и с `whitespace-nowrap`, кроме
утверждённых подписей тарифной карточки (исключение в §1 RULES); цвета —
только `agentos.*`, обе темы наследуются от общего переключателя.

### 3.16 A.R.G.U.S. security landing — `components/argus/*`

**stable · mixed.** Лендинг безопасности ИИ для крупного бизнеса на
`/enterprise/argus` и его EN-двойнике `/en/enterprise/argus`. Один
`ArgusLanding` собирает секции в фиксированном порядке, поэтому обе версии не
разъезжаются. Копирайт — только в `components/argus/copy.ts`:
`argusCopy(lang)` возвращает типизированный словарь `ru | en`; страницы
передают `lang` в общий компонент, а не дублируют разметку.

| Компонент | Роль |
|---|---|
| `Hero` | бейдж «A.R.G.U.S. / AI security plane», H1 «Deploy AI without risking your data.», один CTA, три proof-строки |
| `SecurityConsole` | client-мокап тёмной security plane: входящий prompt injection, маскирование PII, `BLOCKED`, ноль вызовов модели, audit hash |
| `ThreatLedger` | три строки модели угроз: PII в промпте, инструкция внутри данных, непроверенное исполнение |
| `ControlPillars` | bento 7/5 → 5/7: AI firewall, deterministic execution, immutable audit log, autonomous red teaming |
| `DataPath` | пять шагов `Request → AI firewall → LLM → Executor → System of record` и панель `audit.trace` |
| `Pricing` | фиксированное внедрение от `$10,000` setup + `$2,000/mo` и Enterprise custom после аудита |
| `FinalCta` | единственный полностью инверсный блок: «Bring one prompt. We will show you where it leaks.» |
| `Reveal`, `SectionHeading` | переиспользуются из `components/enterprise/*`, новых копий нет |

**Мокапы.** `SecurityConsole` ставит `data-theme="dark"` и
`agentos-dark-scope` на рамку, поэтому остаётся тёмным в обеих темах, как
продуктовый скриншот. Рамка — один `role="img"` с `aria-label`; подпись под ней
прямо говорит, что запрос иллюстративный. Console и `audit.trace` используют
один `req_01J8K4M2Q7`, чтобы страница рассказывала одну трассировку, а не набор
несвязанных цифр. Никакой агрегированной телеметрии, логотипов клиентов и
процентов не выдумывается.

**Индекс и меню.** Обе страницы индексируются (без `noindex`), объявлены парой
RU ↔ EN в `app/sitemap.ts` и больше не входят в `DEV_PAGES`. В меню
`lib/header-nav.ts` пункт A.R.G.U.S. помечен «Бета» / «Beta»: оффер новый, но
страница уже продаёт. `lib/sections.ts` подписывает логотип «mono. / argus» на
обеих версиях.

**Кнопки и тексты.** CTA — «Book audit» / «Запросить аудит» и «Contact sales» /
«Связаться», не длиннее двух слов и с `whitespace-nowrap`; цены и описания
лежат в словаре, поэтому `npm run check:buttons` их не видит. Про аудит пишем
«append-only», а не «tamper-proof», «WORM» или «SOC 2 certified»: в репозитории
нет подтверждения сертификации. Точные строки, цена и отсутствие ложных
гарантий зафиксированы в `tests/argus.test.mts`.

### 3.17 Omnichannel AI — `components/mid-market/*`

**draft · server.** Лендинг `/omnichannel-ai` (RU) и его EN-двойник
`/en/omnichannel-ai`: омниканальный фронт поддержки и продаж —
один inbox для WhatsApp, Telegram и сайта, ИИ-агент отвечает за 3 секунды,
квалифицирует лиды и передаёт менеджерам только готовые к покупке заявки. Обе
страницы индексируются, объявлены парой RU ↔ EN в `app/sitemap.ts` и больше не
входят в `DEV_PAGES` (реестр заглушек пуст).

- `omnichannel-copy.ts` — `omnichannelCopy(lang)`; единственный источник
  видимых строк RU/EN: hero, три проблемы, три шага, пилот $5,000 и внедрение
  от $15,000, данные мокапа. Подписи кнопок в словаре, поэтому лимит §1
  проверяется глазами: сейчас все ≤ 2 слов. Иконки — имена, а не компоненты,
  чтобы словарь оставался сериализуемым.
- `omnichannel-landing.tsx` — server component, проп `lang`. Порядок секций
  повторяет Revenue Engine (`revenue-landing.tsx`): hero с мокапом → `#problem`
  (три карточки в сетке `gap-px`) → `#solution` (три шага) → `#pricing` (пилот
  — рекомендуемый вход) → финальный CTA. `SectionHeading` и классы CTA —
  локальные копии, как в остальных кампанийных лендингах (`/for-small-business`,
  `/ai-agents/clinics-hotels`, `/agent-os`): общего модуля заголовков секций в репозитории нет.

**Мокап.** `OmnichannelVisual` — сплит-скрин: слева «Входящие» с тремя каналами,
справа активный диалог с ответами ИИ (у каждого — чип скорости), под ним
уведомление «Новый лид квалифицирован и передан в CRM». Рамка ставит
`data-theme="dark"` и `agentos-dark-scope` + `agent-os-mockup`, поэтому остаётся
тёмной в обеих темах, как продуктовый скриншот. Весь кадр — один `role="img"` с
`aria-label`; подпись под ним прямо говорит, что это иллюстрация, а не
телеметрия клиента. Каналы подписаны текстом с маркерами на токенах
`agentos-neon-*`/`up`: брендовых логотипов и брендовых HEX нет —
`components/mid-market/**` не входит в список исключений §2.1, да и обещать
чужой бренд-ассет страница не вправе. Мокап передаёт лид в «CRM» и Telegram —
ровно те интеграции, которые продаёт блок тарифов.

**Индекс и меню.** В меню `lib/header-nav.ts` пункт «Омниканальный ИИ» /
"Omnichannel AI" помечен «Бета» / "Beta": страница уже продаёт, но оффер новый
(до релиза там стояло «Скоро» / "Coming soon"). `lib/sections.ts` подписывает
логотип «mono. / mid-market» на обеих версиях. Точные строки hero, цены,
уведомление мокапа, sitemap и бейдж меню зафиксированы в
`tests/omnichannel-ai.test.mts`.

**Кнопки и тексты.** CTA — «Запустить пилот» / "Start pilot" и
«Обсудить проект» / "Discuss project", не длиннее двух слов и с
`whitespace-nowrap`. Цены — канон Agent OS: пилот $5,000, полное внедрение от
$15,000 (как на `/agent-os` и в Revenue Engine), чтобы лестница среднего
сегмента не показывала два разных числа.

### 3.18 Лид-менеджер — `components/admin/outreach/lead-manager.tsx`

**client.** Третья подвкладка «Агентов» (рядом с карточками и журналом аудита):
загрузка CSV/TSV/JSON, таблица проспектов и точечный запуск Hunter по отмеченным
строкам. Отдельной вкладкой верхнего уровня не стала: порядок вкладок закреплён
`tests/pipeline.test.mts`, а панель относится к тому же аутрич-пайплайну.

- **Импорт.** Зона drag-and-drop плюс скрытый `<input type="file">`; выбранный
  файл показывается строкой `fileSelected`, импорт запускается отдельной
  кнопкой. Результат — счётчики `inserted/updated/skipped/total` и до пяти
  ошибок с номерами строк. Сводка — `role="status"`, ошибка запроса —
  `role="alert"`.
- **Таблица.** Колонки «Компания / Сайт / Телефон / Статус / Действия»,
  чекбоксы со `aria-label` по имени компании, «выбрать все» в шапке. Поиск —
  клиентский по имени, сайту и телефону: серверный `ilike` на каждое нажатие
  стоил бы round-trip.
- **Правка — инлайн-панель над таблицей, не модалка.** Все поля проспекта плюс
  `locale` и `status`; сохранение — `PUT /api/admin/outreach/prospects/[id]`.
  `dedupe_key` не пересчитывается (см. `docs/03-development/AGENTS.md`).
- **Удаление** — `window.confirm` с именем компании и предупреждением о
  каскадном удалении черновиков; кнопки строк — иконка + подпись ≤ 2 слов,
  `whitespace-nowrap`.
- **Запуск Hunter** выключен без выбора, без id агента и во время
  импорта/правки; предупреждение о строках не в `new` показывается до
  подтверждения. Долгий запуск (до 4 минут) показывает спиннер и блокирует
  повторный клик.
- **Токены и иконки.** Только `agentos.*`, `cn()`, lucide (`FileUp`, `Pencil`,
  `Trash2`, `Play`…); светлая/тёмная тема наследуется.

### 3.19 Developer Mode — `components/admin/dev-mode-*.tsx`

**draft · client.** Пять поверхностей одного инструмента: свёрнутая капсула
«Dynamic Island» и **четыре отдельные модалки** — Поток, Решения, Запуск,
Превью. Большой нижний лист удалён: он держал все блоки в одном скроллящемся
столбце, из-за чего лог диктовал скролл всему окну. Состояние поверхности —
одно: `surface: 'stream' | 'hitl' | 'run' | 'preview' | null`; одновременно
открыта максимум одна.

| Модалка | Файл | Что внутри |
|---|---|---|
| Поток | `dev-mode-stream-modal.tsx` | шаги плана (≤8, без скролла), вкладка «События», пауза, статусы БД/платных/пульса |
| Решения | `dev-mode-hitl-modal.tsx` | карточки `before/after`, дифф, `Одобрить/Отклонить`, «Показать» → превью |
| Запуск | `dev-mode-run-modal.tsx` | цель, 3 пресета, карточка плана с `Approve/Reject` (после одобрения — «Поток») |
| Превью | `dev-mode-preview-modal.tsx` | iframe (монтируется только при открытии), фокус на элементе из HITL |

Оболочка всех четырёх — `dev-mode-surface.tsx` (Radix Dialog: заголовок,
описание, `X`, фокус-трап, Esc, оверлей; на мобиле нижний лист до 92vh, от `sm` —
центрированная карточка `520/640/960`). Капсула при открытой модалке остаётся
под оверлеем и гаснет (`visible={surface === null}`), поэтому фокус и скринридер
работают только с модалкой.

Устройство: `dev-mode-provider.tsx` владеет состоянием, единственным
`EventSource` и стейт-машиной `surface`; `dev-mode-pill.tsx` — тёмная капсула
(точка связи, статус агентов, MRR, БД, решения, превью, транспорт, `⏻`, `Aa`),
`dev-mode-surface.tsx` — Radix-оболочка четырёх модалок, `dev-mode-preview.tsx` —
iframe и оверлей, `dev-mode-motion.ts` — одна кривая на все поверхности.
Провайдер монтируется в `app/admin/(panel)/layout.tsx` (внутри `AdminGate`),
поэтому поток и журнал переживают переключение вкладок и закрытие модалки.

Переход капсула ↔ модалка — **без** общей layout-проекции. Раньше обе поверхности
несли `layoutId="dev-mode-island"`, но модалка перерисовывается на каждом событии
потока (~1.2 с), и `layout` заставлял framer заново измерять геометрию: окно
дёргалось и резко расширялось по бокам. Теперь `layout` остался только у капсулы
(ширина вспышки), а модалки входят прозрачностью 200 мс — эти анимации не зависят
от измерений.

**Control plane.** Пауза и стоп управляют реальным исполнением, а не только
состоянием React: `lib/admin/dev-mode-session.ts` хранит шесть состояний
(`IDLE/RUNNING/PAUSING/PAUSED/STOPPED/ERROR`) в памяти процесса + JSON
(`data/dev-mode-session.json`), потому что в CHECK таблицы сессий этих значений
нет и DDL применяет человек. `devSessionGate(sessionId)` вызывается в цикле
`executeOrchestratorSession` **перед** каждым шагом: `PAUSING` → `PAUSED` и
ожидание resume, `STOPPED` → выход с сохранением уже полученных отчётов. Пауза
и стоп срабатывают после текущего шага — вызов модели не прерывается, поэтому UI
пишет «Остановится после шага».

API (все под `withAdmin`, с `logAdminAction` и `no-store`):
`GET /api/admin/dev-mode/session/state`, `POST .../pause`, `POST .../resume`,
`POST .../stop`. `state` — единственный запрос до Play: пайплайн мог быть
запущен из вкладки «Агенты», и капсула не должна врать про паузу; если контроль
пуст, а сессия `executing` — «примирение» отдаёт RUNNING. SSE открывается только
после Play/одобрения плана и шлёт `state_change` отдельным событием, чтобы UI не
выводил паузу из статуса сессии.

Свёрнутый островок — **без меняющегося текста**, девять целей (~300 px):
`Activity` с точкой связи внутри (поток), группа метрик `Bot` + статус агентов ·
`$` · `Database` (только отображение — листа для «тап раскрывает» больше нет),
`ShieldCheck` с бейджем решений (красный при critical), `Sparkles` (запуск),
`Monitor` (превью), `⏸/▶` (умный Play: пауза идущего, resume паузы, иначе —
«Запуск»/«Решения»), `⏻` (отключить режим с подтверждением) и `Aa` — микро-панель
оформления: тема через `useTheme` (тот же `data-theme`, что у сайта) и язык через
`useLanguage`. На экранах `≤380 px` число MRR скрывается, чтобы капсула не
переполнялась. Пока сервер не подтвердил паузу/продолжение, кнопка показывает
спиннер (`PAUSING`: шаг дорабатывает), а при ошибке API — сообщение, а не
«успешную паузу».
Пауза потока живёт в шапке листа, а не в капсуле. Текстовые вспышки и строки
лога убраны в лист: HUD не должен «дышать» и перерисовываться на каждом
событии. Живость дают короткие анимации — пульс точки в эфире, подъём
изменившегося числа на 4 px; `prefers-reduced-motion` обнуляет их. MRR и
системные статусы приходят одним запросом `fetchAdminMetrics` на монтировании
провайдера (`kpi.mrr.current`); если метрика недоступна, сегмент не рисуется.

Статусы базы данных переехали в островок: `Database` + точка синхронизации.
Зелёная — Supabase и все миграции применены, красная — схема отстаёт от кода
(в шапке листа рядом появляется `Миграции: N`), янтарная — файловый fallback или
проверка недоступна. Источники: `storageMode` из `fetchAdminMetrics` и
`fetchAdminMigrationStatus` (по одному запросу на монтирование). Поэтому баннер
миграций и чипы «Хранилище: …» убраны со страниц (пульс, аналитика, партнёры):
динамический статус живёт в шторке и не мешает работе. В верхней панели админки
от режима хранилища осталась одна точка со статусом — см. §3.22.

В шапке листа, рядом со статусом и шагами, выводятся статус БД с подписью
синхронизации, **платные клиенты** к цели (например, `0/10`) и **пульс продукта**
(`health.score`, 0–100).

Быстрые действия свёрнутой капсулы: стоит по центру низа (`inset-x-0` +
`mx-auto w-fit`, не `translate`), учитывает `env(safe-area-inset-bottom)`;
пауза — отдельная кнопка в островке (и дубль в шапке листа). Это флаг
провайдера (`paused`), который закрывает `EventSource` и опрос; resume поднимает
поток заново, состояние и буфер не теряются. На десктопе лист центрируется
(`lg:max-w-[960px]`). «Промпт» переехал в шапку листа (`Sparkles`), чтобы не
раздувать островок.

Пакет M — запуск из шторки: `dev-mode-run.tsx` даёт строку цели, пресеты и
карточку плана. Запуск идёт через существующий `POST /api/admin/ai-agents/orchestrate`
(новый роут не нужен), до нажатия честно написано «≈2 вызова модели»; план
приходит в `awaiting_approval`, `Approve`/`Reject` — тот же серверный гейт.
После одобрения провайдер перезапускает SSE (`restartStream`), чтобы поток
подхватил уже исполняемую сессию. В свёрнутой капсуле — две кнопки в одной
визуальной оболочке (вложенные `<button>` невалидны): левая раскрывает лист,
правая «Промпт» раскрывает лист и фокусирует поле цели через `composerToken`.

Прокрутка и мобильный lite: левая колонка на десктопе скроллится сама
(`lg:overflow-y-auto` + `overscroll-contain`), поэтому «Нужно решение» больше не
обрезается снизу; HITL-список не зажат фиксированной высотой, а нижний отступ
учитывает `env(safe-area-inset-bottom)`. На экранах уже `lg` iframe превью не
грузится до тапа (`matchMedia` + `showFrame`) — второй рендер сайта остаётся
самым дорогим элементом листа.

Высота и шаги: лист живёт в двух высотах — полная (`86vh` / `78vh` на десктопе) и
компактная (`58vh`). Переключают кнопка `ChevronsUpDown` в шапке и жест по
ручке: рывок вниз на полной высоте сжимает лист, на компактной — закрывает.
Прогресс шагов рисуется точками (`StepDots`, `role="img"` + `aria-label` с
текстом «Шаг N из M»), а не строкой, которая перерисовывается каждые 1.2 с.
Lite-режим включается сам ниже `lg`: остаются «Запуск» и HITL, поток и превью не
рендерятся вовсе — телефон не тянет второй сайт и простыню лога.

Правила: пружины и стекло в админке запрещены (стекло — только витрина,
`GLASS.md`), только токены, `prefers-reduced-motion` обнуляет анимацию, подписи
кнопок ≤ 2 слов, оверлей в iframe использует `var(--agentos-*)` и `textContent`
(не `innerHTML`).
Капсула не использует `bg-black`/`text-white`: тёмный HUD — токены
`bg-agentos-island` / `text-agentos-islandInk` (`TOKENS.md`), они не
переключаются вместе с темой.

```tsx
<DevModeProvider>{children}</DevModeProvider>
```

### 3.20 «Журнал фич» — `components/admin/feature-log-panel.tsx`

**stable · client.** Вкладка `/admin` «Журнал фич»: таймлайн релизов UI / AI /
Sales. Данные — статический массив `data/changelog.ts` (id, дата, версия,
категория, вид), тексты — `featureLog` в `lib/admin-i18n.ts`; новый релиз — это
строка в массиве и две строки в словаре, без БД и API.

| Проп | Тип | По умолчанию |
|---|---|---|
| — | — | панель без пропсов: читает `FEATURE_LOG` и словарь напрямую |

Устройство: `grid 18px + minmax(0,1fr)`, рельса с точкой (ink у свежей записи,
faint у остальных), карточка `rounded-agentos border-agentos-line
bg-agentos-card`. Иконка — смысл: `Rocket` для `feature`, `Bug` для `fix`,
подпись вида уходит в `sr-only`. Дата — `<time dateTime>` в ISO и парсится по
частям, без UTC-сдвига.

Правила: только токены, без стекла и градиентов в админке (`GLASS.md`), без
`text-white`; категория — нейтральный чип (up/down зарезервированы за статусом,
`RULES.md` §2); движения нет, поэтому `prefers-reduced-motion` не требуется;
подписи кнопок ≤ 2 слов (кнопок в панели нет).

```tsx
<FeatureLogPanel />
```

### 3.21 «Настройки» — `components/admin/settings-panel.tsx`

**stable · client.** Личные настройки администратора: Developer Mode, живой MRR,
стартовая вкладка, видимые разделы, диагностика и сброс. Пункт меню — в подвале
сайдбара **над «Выйти»**, а не в `TABS`: это не раздел работы.

| Проп | Тип | По умолчанию |
|---|---|---|
| `tabs` | `Array<{ id: string; label: string }>` | — (все вкладки: стартовая и скрытые) |
| `storageMode` | `'supabase' \| 'file' \| null` | `null` |

Хранилище — `lib/admin/settings.ts`: модульный стор на `useSyncExternalStore` +
`localStorage` (`mono.admin.settings.v2`). Ключ v1 читается как fallback, чтобы
обновление не сбросило выбор; `sanitize` пропускает только известные поля,
запрещает скрывать «Обзор» и «Настройки» и ограничивает список 32 id. Ни
сервера, ни таблицы: настройки персональные и должны работать на статическом
экспорте. `updateAdminSettings`/`resetAdminSettings` возвращают `boolean`: если
браузер запретил запись, панель честно говорит «Не сохранено», а не показывает
ложное «Сохранено». Провайдер Developer Mode читает тот же стор, поэтому
тумблер гасит островок сразу; при выключенном Developer Mode «Живой MRR»
заблокирован с подписью зависимости.

Формат — Linear / VS Code: шапка (15 px) с подзаголовком и живым статусом
сохранения (`Сохранено в этом браузере · ЧЧ:ММ`), поиск по настройкам (`/`
фокусирует) и группы-карточки. В каждой группе подписан scope — «Этот браузер»
или «Система». У изменённой строки есть бейдж «Изменено» и возврат к заводскому
значению; статус сохранения даёт «Отменить» на 10 секунд. Группы: «Интерфейс»
(Developer Mode, живой MRR, стартовая вкладка), «Разделы» (22 тумблера видимости
в меню, «Обзор» закреплён), «Состояние» (режим хранилища и копирование
диагностики JSON) и «Сброс» с inline-подтверждением (фокус на «Отмена»,
Escape). Переключатели — `role="switch"` с `aria-checked` и
`aria-describedby`; подписи из `lib/admin-settings-i18n.ts` (RU/EN, кнопки
≤ 2 слов).

URL синхронизирован с вкладкой: клик по рабочему разделу обновляет
`/admin?tab=<id>` (одно дерево — панель и результаты парсера не теряются),
«Обзор» — `/admin`, «Настройки» — `/admin/settings`
(`app/admin/(panel)/settings/page.tsx` с `initialTab="settings"`). Адрес
выигрывает у «Стартовой вкладки»; `startTab = 'last'` открывает последнюю
рабочую вкладку, `lastTab` обновляется при каждом переходе. `popstate`
синхронизирует состояние с адресом, поэтому «назад» не оставляет открытой
панель, с которой ушли. Скрытые разделы остаются доступны по прямому адресу.

```tsx
<SettingsPanel
  tabs={TABS.map((tab) => ({ id: tab.id, label: tabLabel }))}
  storageMode={overview?.storageMode ?? null}
/>
```

### 3.22 Верхняя панель админки — `components/admin/admin-top-bar.tsx`

**draft · client.** Один ряд высотой 44 px над всем разделом `/admin` вместо
прежней «страницы внутри страницы»: надзаголовок, крупный H1 и описание вкладки
убраны, поэтому «Пульс продукта» начинается сразу под хромом.

| Проп | Тип | По умолчанию |
|---|---|---|
| `title` | `string` — название активного раздела для скрытого `<h1>` | — |
| `storageMode` | `'supabase' \| 'file' \| null` | `null` |
| `loggingOut` | `boolean` | — |
| `onOpenSettings` | `() => void` | — |
| `onLogout` | `() => void` | — |

Слева — точка хранилища (зелёная для Supabase, нейтральная для файлового
fallback) с подсказкой и `sr-only` подписью, затем тихий бейдж «Доступ:
администратор»; справа — `LanguageToggle`, кнопка настроек и (только на
мобильном) выход. Логотип `mono. / admin` виден лишь на мобильном: на десктопе
его роль играет бренд в сайдбаре. Статус БД — именно точка, а не чип: подпись
уходит в `title` и скрытый текст, чтобы шапка не спорила с контентом.

Лента мобильных разделов (`MobileHeader` в `admin-dashboard.tsx`) осталась под
панелью: 44 px вкладок, без бренда и дублирующих кнопок. Вся шапка — один
`sticky top-0` блок с непрозрачным `bg-agentos-bg` (не стекло), темы
наследуются токенами. Иконка-кнопка без текста несёт `aria-label` и `title`;
скрытый `<h1>` получает название активной вкладки, поэтому у каждого экрана
остаётся ровно один H1.

### 3.23 «Aa» — `components/admin/dev-mode-appearance.tsx`

**stable · client.** Микро-панель оформления Developer Mode: тема (`useTheme` →
`data-theme`) и язык (`useLanguage`). Открывается кнопкой `Aa` в капсуле,
позиционируется `fixed` по центру над ней — без измерения координат и без новых
зависимостей. Немодальная: `role="dialog"`, `aria-modal="false"`, без
фокус-трапа; закрывается по Esc и `pointerdown` вне панели, фокус возвращает
кнопка-триггер. Все цвета — `island*`/`agentos*`, без HEX.

```tsx
{visible && appearanceOpen && <DevModeAppearance onClose={closeAppearance} />}
```

### 3.24 Орбы загрузки — `components/admin/ThinkingOrb.tsx`

**stable · client.** Обёртка над `thinking-orbs` для админки: canvas-точки
вместо `Loader2` там, где поверхность показывает работу агента. `state` —
`working` (общая загрузка, агент выполняется), `searching` (скан AEO),
`solving` (сборка отчёта). Размеры — только пресеты библиотеки: `64` (экран
входа в панель) и `20` (инлайн, рядом с текстом).

| Проп | Контракт |
|---|---|
| `state` | `OrbState` из пакета; тема, reduced-motion и пауза вне вьюпорта — на стороне библиотеки |
| `size` | `64 \| 32 \| 20`, дефолт библиотеки — 64 |
| `speed` / `paused` | множитель скорости и заморозка кадра |
| `label` | **обязателен**: дефолтные подписи библиотеки английские, админка — RU/EN |
| `decorative` | рядом есть текст статуса → `aria-hidden`, скринридер не читает дважды |

```tsx
<ThinkingOrb state="searching" size={20} label={copy.scanning24} decorative />
```

Тему не пробрасываем: `theme="auto"` сам читает `data-theme` на `<html>` и
следит за переключателем. `prefers-reduced-motion: reduce` рисует статичный
кадр — проверено на живой странице.

### 3.25 Главная `mono.` — маркетплейс с поиском по агентам

**stable · server + client-острова.** `/` (`app/page.tsx`) и `/en`
(`app/en/page.tsx`) — витрина маркетплейса, а не лендинг студии. Порядок
секций: hero с поиском → «Топовые агенты» → «Как это работает» → «Уровни
автоматизации» → «Слово основателя» → FAQ → подвал. Старые студийные секции
(услуги, отраслевые сценарии, разбор AI-консьержа) с главной убраны, AEO-сканер
живёт только на `/ai-search`.

Порядок элементов hero (сверху вниз, по центру):

1. **Надзаголовок** — `text-eyebrow uppercase text-agentos-subtle`
   («/ Маркетплейс AI-агентов»).
2. **H1** — две строки: «Наймите команду AI-агентов» / «для вашего бизнеса».
   Роль `text-h2` → `sm:text-h1` → `lg:text-display`, `max-w-[1040px]`,
   `text-balance`.
3. **Лид** — «Готовые AI-сотрудники для продаж, поддержки и маркетинга…»,
   `text-body-lg sm:text-lead`, `max-w-[680px]`.
4. **`AgentSearch`** — главное действие экрана: большое поле с автокомплитом,
   `max-w-[760px]`. Ниже — быстрые запросы и подсказка про Enter.
5. **Три факта** — `text-caption text-agentos-muted`: «Без регистрации»,
   «Agent OS — $29/мес», «Агенты — от $49/мес» и серверная ссылка «Все агенты»
   на `/agents` (нужна answer engine, которая не выполняет JS).

Фон hero — волосяная сетка 80 px по токену `--mono-grid` с радиальной маской;
стекла, градиентов и свечения нет (docs/ui/GLASS.md §3). Секция без
`min-h-screen`, высоту задаёт контент.

**Поиск.** `components/marketplace/agent-search.tsx` — единственный
client-остров первого экрана. Пока человек печатает, под полем раскрывается
`listbox` с подсказками из публичного каталога (имя, цена, иконка); клик ведёт
на карточку агента, Enter и кнопка «Найти» — на `/agents?q=…`
(`/en/agents?q=…`). Без JS форма остаётся обычным `GET` на каталог. Подробности
контракта — §3.11.

**Топовые агенты.** `FeaturedAgents` (`limit={3}`) — полка сразу под hero.
Кураторский порядок: AEO-аудитор → Agent OS → AX-дизайнер; если товар снят с
продажи, полка добирается featured- и остальными карточками. Под полкой —
крупный CTA «Смотреть всех агентов» (`CATALOG_CTA`, узкое исключение из
RULES §1) на `/agents`.

**Сценарии по ролям.** `RoleScenarios` — текстовый блок между hero и полкой:
три таба («Для маркетологов», «Для SEO», «Для основателей») и 1–2 предложения
на роль о пути «сканер находит → агент исправляет». Тексты — в словаре `COPY`
компонента (RU/EN рядом), панель одна, переключение без перезагрузки и без
запросов к каталогу; с клавиатуры работают стрелки, Home и End.

**Шаги и уровни.** `components/home/how-it-works.tsx` рендерит
`marketplaceCopy(lang).steps` полосой `grid gap-px bg-agentos-line` без
карточек. `components/home/automation-levels.tsx` — таблица из трёх уровней:
Agent OS `$29/мес`, агенты `от $49/мес`, Enterprise `Индивидуально`; цены —
текущий прайс витрины, а не студийная лестница из `data/offers.ts`.

**Отзывы.** `components/home/reviews.tsx` — три карточки-цитаты между уровнями
и словом основателя. Тот же массив уходит в `ReviewsJsonLd`
(`components/seo/json-ld.tsx`): Schema.org `Review` привязан к `Organization`
по `@id`, поэтому узел не дублируется. `AggregateRating` намеренно нет —
средний балл по трём отзывам выдавал бы себя за рейтинг всей компании.
Проверка AEO `reviews` ищет либо видимый текст «Отзывы», либо тип
`Review`/`AggregateRating` в JSON-LD — здесь срабатывают оба сигнала.

**Ловушка.** `app/globals.css` содержит legacy-правило `h1 span { color:
var(--mono-muted) }`. Обе строки H1 — `span`, поэтому цвет задан классом на
каждом: без `text-agentos-ink` на первом span вся первая строка становится
серой (docs/ui/RULES.md §2.1).

```tsx
import AgentSearch from '@/components/marketplace/agent-search';
import FeaturedAgents from '@/components/marketplace/featured-agents';

<AgentSearch lang="ru" />
<FeaturedAgents lang="ru" limit={3} ctaLabel="Смотреть всех агентов" />
```

### 3.26 Блог — `components/blog/*`

**stable · server.** `/blog` и `/en/blog` живут на двух компонентах: список —
`BlogIndex`, статья — `BlogArticle`. Страницы `app/blog/**` и
`app/en/blog/**` — тонкие обёртки, данные приходят из `lib/blog.ts`
(Supabase `blog_posts`, фолбэк — `content/blog/*.mdx`), тексты — `lib/blog-copy.ts`.

Статья — широкая редакционная сетка, а не центрированная колонка:

| Брейкпоинт | Раскладка |
|---|---|
| < `xl` | одна колонка `max-w-[720px]`, CTA в конце статьи |
| ≥ `xl` (1280 px) | `grid-cols-[160px_minmax(0,1fr)_220px]`: оглавление, текст, CTA |
| ≥ `2xl` (1536 px) | `grid-cols-[200px_minmax(0,1fr)_260px]`, тот же центр |

- Текст статьи — `max-w-[860px]` и роль `text-article` (19 px / 1.7). Отступы
  секций приходят из `lib/markdown.ts` (`ARTICLE_MARKDOWN_STYLES`), поэтому
  документация `/admin/docs` на дефолтных стилях не меняется.
- Оглавление собирается из отрендеренных H2 (`tableOfContents()`), якоря
  `id` ставит сам `markdownToHtml` — транслит, дубли получают `-2`, `-3`.
- Rail'ы `sticky top-20` (высота хедера 64 px + воздух). Мобильная версия
  оглавление не показывает.
- CTA ведёт на AEO-сканер (`/ai-search`), второй — Agent OS; подписи ≤ 2 слов.

```tsx
import { BlogArticle } from '@/components/blog/blog-article';

<BlogArticle post={post} related={related} lang="ru" />
```

`BlogFooterCta`/`BlogToc` — локальные подкомпоненты внутри `blog-article.tsx`
(не экспортируются): разметка нужна только этой странице, отдельный файл
добавил бы импорт ради импорта.

### 3.27 Панель фильтров агентов — `components/admin/agents/agents-filter-bar.tsx`

**stable · client.** Верхняя строка каталога агентов в `/admin?tab=agents`:
поиск, одна кнопка «Фильтры» вместо ряда таблеток и теги выбранных фильтров.
Сам список агентов фильтруется в `agents-panel.tsx`; компонент — только
контролы и их доступность.

| Проп | Контракт |
|---|---|
| `search` / `onSearchChange` | поиск по `name`, `slug`, `description`; сброс — крестик в поле |
| `statuses` / `onToggleStatus` | мультивыбор: `active`, `development`, `free`, `busy` |
| `categories` / `onToggleCategory` | мультивыбор: клиентские / внутренние (миграция 041) |
| `triggers` / `onToggleTrigger` | мультивыбор: `Daily` / `As needed` |
| `priority` / `onPriorityChange` | одиночный выбор `'all' \| AgentPriority` — сохраняет прежний фильтр |
| `onReset` | сбрасывает поиск, все группы и приоритет |
| `viewMode` / `onViewModeChange` | сетка карточек или граф связей |
| `resultCount` | число совпадений для `aria-live`, визуально не показывается |

Поповер немодальный: `role="dialog"`, `aria-modal="false"`, без фокус-трапа;
закрывается по Esc и `pointerdown` вне, фокус возвращает кнопка-триггер.
Выбранные значения видны без открытия панели — `Badge`-теги с крестиком
`aria-label` (подписи из `lib/admin-i18n.ts`, RU/EN). Radix Popover в проекте
не установлен, поэтому меню собрано тем же приёмом, что
`dev-mode-appearance.tsx`; новых зависимостей нет. Все цвета — `agentos.*`,
без HEX и `dark:`.

```tsx
<AgentsFilterBar
  search={search}
  onSearchChange={setSearch}
  statuses={statusFilters}
  onToggleStatus={toggleStatus}
  categories={categoryFilters}
  onToggleCategory={toggleCategory}
  triggers={triggerFilters}
  onToggleTrigger={toggleTrigger}
  priority={priorityFilter}
  onPriorityChange={setPriorityFilter}
  onReset={resetFilters}
  viewMode={viewMode}
  onViewModeChange={setViewMode}
  resultCount={visibleAgents.length}
/>
```

## 4. Презентационные детали кабинета — `components/dashboard/ui.tsx`

**stable · server.** Мини-набор для кабинета, `/pricing` и `/partners`.

| Компонент | Что делает |
|---|---|
| `Card` | карточка-`<section>`: `rounded-agentos border-agentos-line bg-agentos-card` |
| `Eyebrow` | надзаголовок: 11 px, капс, `tracking-[0.1em]`, `text-agentos-subtle` |
| `StatusPill` | статус подписки: pill, зелёная только точка, текст графитовый |

```tsx
import { Card, Eyebrow, StatusPill } from '@/components/dashboard/ui';

<Card className="p-6">
  <Eyebrow>Подписка</Eyebrow>
  <StatusPill label="Активна" />
</Card>
```

## 5. Сегменты кабинета — `components/dashboard/dashboard-shell.tsx`

**stable · mixed.** Один маршрут `/dashboard` обслуживает три сегмента. Режим
выбирается не тарифом, а `dashboardTierOf(account.dashboardTier, account.plan)`
из `lib/accounts/types.ts`: тариф — это деньги, сегмент — это продукт.
`accounts.dashboard_tier` появился миграцией 054; пустое значение выводится из
тарифа (`enterprise → enterprise`, остальное → `smb`), поэтому деплой не
требует миграции.

| Сегмент | Вкладки |
|---|---|
| SMB (`free` / `start` / `growth`) | Overview, Knowledge, Dialogs, Leads, Integrations, Settings |
| Mid-Market (`mid`) | Overview, Approvals, Agents, Outcomes, Knowledge, Settings |
| Enterprise (`enterprise`) | Overview, Control Plane, Agents, Projects, Settings |

| Компонент | Роль |
|---|---|
| `DashboardShell` | выбор сегмента, вкладки, шапка, подвал |
| `ControlPlane` | консоль Enterprise: ядро, ресурсы и политика, HITL-гейт, терминал |
| `EnterpriseOverviewPanel` | обзор Enterprise (демо-метрики с плашкой) |
| `EnterpriseAgentsPanel` | ростер клиентских агентов (реальный API) |
| `EnterpriseProjectsPanel` | проекты и ретейнеры (демо-данные с плашкой) |
| `MidMarketOverviewPanel` | обзор Agent OS: одобрения, агенты, действия, исходы |
| `MidMarketApprovalsPanel` | очередь одобрений: только свой аккаунт; тулбар с живым счётчиком ожидающих и «Повторить»; черновики с Battle Card рисуют Pain / Angle рядом на `sm:`, Draft и копирование текста, остальные — одним блоком; решение — в подвале карточки (RULES §6.1) |
| `MidMarketOutcomesPanel` | результаты за 30 дней: записи, заявки, спасённые диалоги |
| `OutcomeMetricsCard` | SMB-сводка: записи, диалоги, заявки, handoff, качество ответов |
| `DevPlanToggle` | имитация вида (SMB / Mid / Enterprise / Партнёрство) для демо |
| `PartnerPreviewPanel` | демо-вид партнёрского кабинета: мок-данные, ссылки на `/partners/dashboard` и `/partners` |

**Ветка — не `hidden`.** Панели чужого сегмента монтируются
взаимоисключающе: у SMB-клиента `#panel-control-plane` вообще нет в DOM.
Это важно для безопасности — консоль не должна попадать в разметку даже
скрытой.

```tsx
const simulatedTier = simulatedView === PARTNER_VIEW ? null : simulatedView;
const tier = simulatedTier ?? dashboardTierOf(account?.dashboardTier, account?.plan);
const tabs = tabIdsForScope(tier, scope).map((id) => ({ id, icon: TAB_ICONS[id] }));
```

Набор вкладок живёт в `lib/dashboard-tabs.ts` (чистый модуль, покрыт
`tests/dashboard-tiers.test.mts`), иконки — в `dashboard-shell.tsx`.

**Тема консоли.** `ControlPlane` живёт в теме кабинета: `data-theme` и
`agentos-dark-scope` на его рамке **не** ставятся, поэтому переключатель темы в
шапке переключает и консоль. Цвета — только токены `agentos-*` (`bg-agentos-bg`,
`bg-agentos-card`, `border-agentos-line`, `text-agentos-ink/muted/subtle`); «экран
редактора» внизу — `bg-agentos-soft` с `font-mono`, приглушённая поверхность в
обеих темах, а не фиксированная чёрная заливка. Неоновые акценты (cyan/violet,
`up`) остаются за статусными точками, полосами прогресса и подсветкой
HITL-заявки; в тексте и кнопках они не используются — там ink-пара. Приём с
`agentos-dark-scope` остался только у мокапов-«скриншотов продукта» (§3.7–3.8),
которые в кабинет не входят. Хром кабинета — сайдбар, шапка, подвал — следует
общему `ThemeToggle` в шапке: у `/dashboard` своего site-header нет, поэтому
переключение темы сразу видно и на консоли.

**Данные.** SMB- и Mid-сводки считаются из реальных таблиц
(`/api/dashboard/overview`, `lib/dashboard-metrics.ts`); записи читает
`/api/dashboard/bookings`, одобрения — `/api/dashboard/approvals` с фильтром по
`account_id` сессии. Цифры Enterprise-экранов пока мок
`lib/enterprise-dashboard-mock.ts` с плашкой `enterprise.mockNote`: телеметрия
контура ещё не подключена, и выдавать вымышленные значения за неё нельзя.
Тексты — в `lib/dashboard-i18n.ts` (блоки `overview`, `midmarket`,
`enterprise`), оба языка обязательны: тип `DashboardMessages` не соберётся с
пропуском.

**Переключатель вида.** `DevPlanToggle` живёт в шапке рядом с языком и темой,
пишет выбор в `localStorage` (`mono.dashboard.sim-plan.v1`) и меняет только
вид — не аккаунт, лимиты, ключи и базу знаний. Старое значение `free` читается
как `smb`. Пункта «аккаунт» больше нет: он не был отдельным видом, а снимал
имитацию и показывал реальный сегмент аккаунта. На демо-аккаунте реальный
сегмент — Enterprise, поэтому пункт выглядел дублем «Enterprise». Теперь, когда
имитации нет, селект показывает сегмент аккаунта, и подпись всегда совпадает с
тем, что на экране.

Пункт «Партнёрство» — не четвёртый сегмент: `DashboardTier` остаётся
`smb | mid | enterprise`, колонка `accounts.dashboard_tier` и миграция 054 не
меняются, а значение `partner` живёт только в имитации. `dashboard-shell`
рисует `PartnerPreviewPanel` вместо «Обзора» и скрывает сайдбар: настоящий
кабинет `/partners/dashboard` — отдельный продукт с собственной сессией
(`mono_partner`), поэтому демо показывает мок с плашкой и ссылками на вход, а
не подделывает доступ к чужим начислениям. Компонент доступен и в продакшене:
им пользуются на демо, чтобы показать все ветки продукта на одном аккаунте.

**Подписи.** Пункт «Projects & Retainers» в сайдбаре сокращён до «Проекты» /
«Projects»: правило §1 в [RULES.md](RULES.md) ограничивает подпись двумя
словами, полное имя живёт в заголовке панели.

### 5.1 GettingStartedChecklist — `components/dashboard/getting-started-checklist.tsx`

**stable · client.** Необязательный чек-лист «Начало работы» вверху вкладки
«Обзор» (SMB и Mid; у Enterprise свой обзор). Пришёл на смену блокирующему
онбордингу: мастер настройки остался в меню («Мастер настройки»), а новый
клиент сразу видит кабинет.

Четыре шага: название компании, база знаний, скопированный скрипт и первый
диалог. Прогресс считает чистая функция `gettingStartedSteps(account, usage)`
из `lib/accounts/types.ts`: название и база знаний выводятся из полей аккаунта,
скрипт — из `onboarding.snippet`, первый диалог — из `usage.used`. Установку
виджета флагом не подменяем: `widgetEnabled` означает выключатель, а не факт
вставки скрипта. Чек-лист не рендерится, когда все шаги пройдены.

| Проп | Тип |
|---|---|
| `account` | `Account \| null` |
| `usage` | `AccountUsage` |
| `snippetCopied` | `boolean?` — локальная отметка до обновления снимка |
| `onNavigate` | `(tab: DashboardTabId) => void` |
| `onSnippetCopied` | `() => void` — вызывается после успешного копирования |

```tsx
<GettingStartedChecklist
  account={account}
  usage={usage}
  snippetCopied={snippetCopied}
  onNavigate={onNavigate}
  onSnippetCopied={markSnippetCopied}
/>
```

Telegram — не шаг: отдельной интеграции нет, подключение идёт через поддержку.
Тексты — в `lib/dashboard-i18n.ts` (`gettingStarted`), оба языка обязательны.
Скопированный скрипт отмечается в аккаунте через `onCopied` из `CopyButton`:
это единственный сигнал «скрипт у клиента», установку виджета он не доказывает —
её показывает первый диалог.

### 5.2 KnowledgePanel + KnowledgeReadinessCard — `components/dashboard/knowledge-panel.tsx`

**stable · client.** Вкладка «База знаний»: структурированный редактор разделов и
карточка готовности рядом. Пришёл на смену одному большому `<textarea>`: пустое
поле не объясняло, чего не хватает — цен, часов или способа записаться.

Четыре обязательных раздела (услуги, цены, часы работы, контакты) и необязательное
«Дополнительно». Режим «Текст» показывает ровно то, что уйдёт на сервер: структура
— это представление, а не новое хранилище. `account.knowledge` остаётся одной
строкой с Markdown-заголовками, потому что это контракт виджета
(`app/api/widget/chat/route.ts`, `lib/agents/tenant.ts`); новых колонок и миграций
нет.

| Модуль (`lib/knowledge-health.ts`) | Роль |
|---|---|
| `parseKnowledge` / `serializeKnowledge` | текст ⇄ разделы; старый текст без заголовков не теряется — уходит в `extra` |
| `splitLegacyKnowledge` | кнопка «Разбить текст»: эвристика по кнопке, а не автоматически при открытии |
| `analyzeKnowledge` | оценка 0–100; потолок 69 %, пока пусты контакты — без телефона заявка не дойдёт |

| Компонент | Роль |
|---|---|
| `KnowledgePanel` | редактор, переключатель режима, загрузка TXT, сохранение |
| `KnowledgeReadinessCard` | оценка, полоса прогресса, статусы разделов |

```tsx
<KnowledgePanel account={account} onSaved={refresh} />
```

Оценка считается по черновику и растёт во время набора; объявляет её
`role="progressbar"`, а не `aria-live` — иначе скринридер читал бы каждую цифру.
Статус раздела — текстовый бейдж, цвет не единственный сигнал. Логика покрыта
`tests/knowledge-health.test.mts`, копирайт — `lib/dashboard-i18n.ts`
(`knowledge`), оба языка обязательны.

### 5.3 IntelligenceArtifacts — `components/dashboard/intelligence-artifacts.tsx`

**stable · client.** Материалы анализа в карточке уровня интеллекта: наблюдения
визуального аудита сайта и конкурентные заметки. Данные читает
`GET /api/dashboard/intelligence`; аккаунт берётся из сессии, поэтому `accountId`
в запросе не передаётся. Сервер сам вырезает закрытый уровень: компонент рисует
`locked` и пустоту, но не решает, что можно показывать.

```tsx
<IntelligenceArtifacts />
```

Правило доступа — `featureUnlocked`: аудит с Mindful, конкуренты с Super Smart.
Скриншоты в кабинет не уходят — только проверяемые наблюдения. Пустая таблица
071 показывается честным «материалы станут доступны», а не пустым блоком.
Копирайт — `lib/dashboard-i18n.ts` (`settings.intelligence*`), оба языка
обязательны; серверная часть — `lib/intelligence/artifacts.ts`.

### 5.4 IntelligenceCheckout — `components/dashboard/intelligence-checkout.tsx`

**stable · client.** Самоподключение аддона в карточке уровня: Mindful и Super
Smart покупаются той же криптокассой, что и тариф, но без переключателя тарифов
(`CryptoCheckout` с `addonLevel`). Цены и доступность отдаёт
`GET /api/dashboard/intelligence/offer`; аккаунт берётся из сессии, `accountId`
в запросе нет. Кнопка не рисуется, если сервер сказал «нельзя»: уровень уже
входит в сегмент, ниже активного или выдан бессрочно.

```tsx
<IntelligenceCheckout />
```

Цены живут только в env (`INTELLIGENCE_MINDFUL_PRICE_USD`,
`INTELLIGENCE_SUPER_SMART_PRICE_USD`, `INTELLIGENCE_ADDON_DAYS`): пустая цена —
уровень не продаётся, а не «бесплатно». Покупка не меняет `accounts.plan` и
`dashboard_tier`, только `intelligence_level` + `intelligence_expires_at`.
Продление того же уровня добавляет период к текущему сроку, апгрейд начинает
новый срок с момента оплаты; оплата младшего уровня не понижает активный.
Идемпотентность — `intelligence_purchases.note` (адрес счёта), миграция 072.
Покрытие — `tests/intelligence-billing.test.mts`.

## 6. Брендовые исключения

| Компонент | Путь | Почему исключение |
|---|---|---|
| `Logo` | `components/logo.tsx` | словесный знак, не иконка |
| `RobotMark` | `components/brand/robot-mark.tsx` | кастомная брендовая SVG-марка консьержа (`size`, `ink`, `cutout`, `title`) |

Это единственные SVG-компоненты UI-слоя помимо `lucide-react`; SVG внутри
мокапов портфолио и демо — контент макета (см. §7). Иконка приложения —
`app/icon.svg`: один чёрный круг на прозрачном фоне, без растровых вариантов.

## 7. Что не входит в дизайн-систему

- `app/demo/**` — мокапы сайтов клиентов (отель, ресторан): у них свои
  бренд-цвета, их правила намеренно не действуют.
- `components/design/**`, `components/agents/**` — портфолио и демо агентов:
  палитра `--d-*`, собственные превью и HEX внутри мокапов.
- `components/widget/**` — встраиваемый виджет на чужом сайте: изолированный
  CSS и свои токены.
- `components/admin/**`, `components/dashboard/*` — панели: используют токены,
  но собственные таблицы, формы и состояния.

## 8. Чек-лист нового компонента

- [ ] Путь `components/ui/<name>.tsx`, именованный экспорт.
- [ ] `'use client'` только при необходимости хуков/состояния.
- [ ] `cn()` для классов, `className` — последним аргументом.
- [ ] Только токены `agentos.*` / `var(--mono-*)`, без HEX.
- [ ] Обе темы, 375 px и 1280 px, hover/focus/disabled.
- [ ] Иконки `lucide-react`, `aria-hidden` для декоративных.
- [ ] Если это кнопка — подпись ≤ 2 слов и `whitespace-nowrap`.
- [ ] Запись в этом файле: путь, пропсы, пример.
- [ ] `npm run typecheck && npm run check:buttons`.


## 9. Состояния загрузки (Loaders)

**Жёсткое правило.** Запрещено использовать стандартные спиннеры (`Loader2`,
`animate-spin`) или текстовые заглушки. Все состояния загрузки в интерфейсе
`mono.` должны использовать компонент `ThinkingOrb` с соответствующим
текстовым статусом. Это стандарт дизайн-системы.

```tsx
import { ThinkingOrb } from '@/components/admin/ThinkingOrb';

<p role="status" aria-live="polite" className="inline-flex items-center gap-2">
  <ThinkingOrb state="working" size={20} label="Загружаем агентов" decorative />
  Загружаем агентов…
</p>
```

- Inline-состояния (кнопки, строки, карточки) — `size={20}`.
- Полноэкранные состояния — `size={64}`, текст обязателен.
- Если рядом есть текст, передавайте `decorative`: скринридер не должен
  читать одну и ту же фразу дважды.
- Контейнер статуса — `role="status"` + `aria-live="polite"`.
- Готовый текстовый вариант — `LoadingState` из `components/ui/loading-state.tsx`.
- `Loader2`, `LoaderCircle`, `animate-spin` и голый текст «Загружаем…»
  запрещены. CI-греп и ревью блокируют такие вхождения.
