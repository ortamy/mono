# UI-система `mono.`

> Версия 1.0 · 27.10.2026 · владелец: студия `mono.`
>
> Область: компоненты интерфейса, токены, правила стиля и проверки.
> Этот раздел — единая точка правды для UI-кода. Если документ и код
> расходятся, **прав код**, а документ обновляется в том же коммите.

Мы используем подход **shadcn/ui на собственных токенах**: компоненты живут в
репозитории и принадлежат нам, а не приходят из npm-пакета дизайн-системы.
Контракт shadcn (`--background`, `--card`, `--muted`…) объявлен алиасами к
`--mono-*` и только в скоупе `/admin`; публичные страницы живут на
`components/ui/tokens.css`, `tailwind.config.ts` и классах `agentos.*`.

## 1. Что это и чего это пока не

**Есть:**

- один слой токенов с двумя темами (`components/ui/tokens.css`);
- Tailwind-ключи `agentos.*` и радиусы `rounded-agentos` / `rounded-control`;
- три примитива: `Button`, `Card`, `Input` (`components/ui/`);
- shadcn-примитив `Dialog` (`components/ui/dialog.tsx`, стиль `new-york`,
  Tailwind 3): первый компонент на контракте `--background`/`--card`/…;
  AEO-модалка уже на нём;
- стеклянное поле `GlassPanel` (`components/ui/glass.tsx`) — материал витрины,
  не палитра; цвет живёт только в анимированной кромке ([GLASS.md](GLASS.md));
- общие компоненты хрома и лендинга: `SiteHeader`, `SiteMenu`, `SiteFooter`,
  `Logo`, `ThemeToggle`, `LocaleSwitch`, `PageHero`, `Reveal`;
- строгие правила, часть из них проверяется скриптами.

**Нет (осознанно, а не забыто):**

- Storybook и витрины компонентов;
- barrel-файла `components/ui/index.ts` — импорт всегда по прямому пути;
- полной миграции лендингов на примитивы: большинство секций собраны
  Tailwind-утилитами и legacy-CSS из `app/globals.css`;
- `Select`/`Tooltip`/`DropdownMenu` из shadcn: пока импортируется только
  `Dialog`; остальные диалоги панелей (`components/admin`, `components/robots`,
  `components/dashboard`) по-прежнему на `@radix-ui/react-dialog` напрямую.
  Меню шапки собрано на `framer-motion` и собственном focus trap, без Radix.

Поэтому UI-система — это **токены + правила + несколько примитивов**, а не
готовая библиотека на все случаи. Новую секцию можно собрать утилитами, но
токены, темы, `cn()` и правила из [RULES.md](RULES.md) обязательны.

## 2. Быстрый старт

```tsx
// app/pricing/page.tsx
import SiteHeader from '@/components/site-header';
import { Card, Eyebrow } from '@/components/dashboard/ui';
import { Button } from '@/components/ui/button';

export default function Page() {
  return (
    <div className="min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased">
      <SiteHeader />
      <main id="main-content" className="mx-auto max-w-[1100px] px-5 py-20 sm:px-8">
        <Eyebrow>Тарифы</Eyebrow>
        <Card className="mt-6 p-6">
          <p className="text-agentos-muted">200 диалогов бесплатно</p>
          <Button className="mt-4">Начать бесплатно</Button>
        </Card>
      </main>
    </div>
  );
}
```

Важное про импорты:

| Импорт | Откуда | Когда |
|---|---|---|
| `{ Button }` | `@/components/ui/button` | кнопки в формах и кабинете |
| `{ Card }` | `@/components/ui/card` | карточка с пропом `padding` |
| `{ Card, Eyebrow }` | `@/components/dashboard/ui` | карточка-секция кабинета (другой `Card`!) |
| `{ Input }` | `@/components/ui/input` | поля с label/error/helper |
| `cn` | `@/lib/utils` | склейка классов — только так |
| иконки | `lucide-react` | только они |

## 3. Архитектура

```text
components/ui/tokens.css          --mono-*   один слой, две темы
        ↓ алиасы
--agentos-*, --hdr-*, --d-* (app/design/design.css)
        ↓
палитра Vercel — только /admin (html:has([data-admin-scope]))
        ↓
tailwind.config.ts                agentos.*  →  bg-agentos-*, text-agentos-*
        ↓
components/ui/*.tsx               только классы и var(); без hex
        ↓
app/**                            страницы, секции, композиция
```

| Файл | Роль |
|---|---|
| `components/ui/tokens.css` | источник цветов, радиусов, отступов, шрифтов, тем; мост shadcn в admin-скоупе |
| `tailwind.config.ts` | мост токенов в Tailwind-классы `agentos.*` и контракт shadcn (только `/admin`) |
| `components.json` | конфиг shadcn CLI: style `new-york`, Tailwind 3, aliases, `cssVariables: true` |
| `lib/utils.ts` | `cn()` = `clsx` + `tailwind-merge`; единственный способ склейки |
| `app/layout.tsx` | подключает `tokens.css`, `globals.css`, тему и `<html data-theme>` |
| `app/globals.css` | legacy-CSS (`.button`, `.page-hero`, `.service-card`…) и `.reveal` |

Тема живёт атрибутом `data-theme="light|dark"` на `<html>`; инлайн-скрипт в
`app/layout.tsx` применяет сохранённый выбор до первой отрисовки
(`lib/theme.ts`). Компонент не знает, какая тема активна, и не должен
подписываться на неё.

## 4. Карта документов

Раздел подключён к браузеру документации `/docs`: группа «UI-система» и порядок
файлов заданы в `lib/docs.ts`. Новый файл в `docs/ui/` появится в сайдбаре
автоматически, но подпись и место лучше добавить туда же.

| Документ | О чём | Читать, когда |
|---|---|---|
| [GLASS.md](GLASS.md) | стекло и дисперсия: материал, токены, бюджет, деградация | трогаете стеклянную поверхность или цветной акцент |
| [TOKENS.md](TOKENS.md) | палитра `agentos.*` с HEX, типографика, радиусы, отступы | нужен цвет, кегль, отступ или радиус |
| [COMPONENTS.md](COMPONENTS.md) | каталог компонентов с путями, пропами и примерами | подключаете готовый компонент или создаёте новый |
| [RULES.md](RULES.md) | **строгие правила UI/UX и проверки** | **всегда перед версткой или правкой UI** |
| [QUALITY_FLOOR.md](QUALITY_FLOOR.md) | числовые пороги качества: кегли, мера строки, воздух, контраст, движение, чек-лист ревью | «сделано или ещё нет», ревью готового экрана |
| [../BRAND_GUIDELINES.md](../BRAND_GUIDELINES.md) | смысл бренда, логотип, голос, контраст | вопрос «почему так» и контент |
| [../ENGINEERING_RULES.md](../ENGINEERING_RULES.md) | инженерные правила, §5 — подписи кнопок | перед коммитом |

## 5. Как добавить компонент

1. Файл — `components/ui/<name>.tsx`, именованный экспорт
   `export function Name`. Default-экспорты оставлены только у старых
   компонентов хрома и лендинга (`SiteHeader`, `SiteMenu`, `Logo`, `PageHero`,
   `Reveal`, `SiteFooter`, `ThemeToggle`, `LocaleSwitch`).
2. По умолчанию — серверный компонент. `'use client'` только если нужны хуки,
   состояние или браузерный API.
3. Динамические и условные классы — только через `cn()`; `className`
   пробрасывается последним.
4. Только токены `agentos.*` или `var(--mono-*)`. Никаких HEX.
5. Работает в светлой и тёмной теме, на 375 px и 1280 px; есть hover, focus,
   disabled (если интерактивный).
6. Иконки — `lucide-react`, размеры 16/20/24, `aria-hidden` для декоративных.
7. Кнопка: подпись ≤ 2 слов, `whitespace-nowrap`, без переноса.
8. Добавьте компонент в [COMPONENTS.md](COMPONENTS.md) — с путём, пропами и
   примером. Документация без компонента и компонент без документации — долг.

## 6. Пять правил в одну строку

Полные формулировки и исключения — в [RULES.md](RULES.md).

| # | Правило |
|---|---|
| 1 | Кнопка — максимум **2 слова**, всегда `whitespace-nowrap`, без переноса. Проверка: `npm run check:buttons` |
| 2 | Цвет — только токены `agentos.*` или CSS-переменные. Никаких HEX в компонентах |
| 3 | Каждый компонент корректно работает в **светлой и тёмной** теме |
| 4 | Классы склеиваются **только** через `cn()` из `lib/utils.ts` |
| 5 | Иконки — **только** `lucide-react`; эмодзи в UI запрещены |

## 7. Состояние внедрения (честно, на 27.10.2026)

| Что | Сейчас | Долг |
|---|---|---|
| `Button`, `Input` | импортируются в 3 формах (`components/auth`, `components/partners`) | остальные кнопки — утилиты или `.button` |
| `Card` (`components/ui/card.tsx`) | 0 импортов | кандидат на замену ручных карточек |
| `SectionHead` | три локальные копии в `app/page.tsx`, `app/product/page.tsx`, `app/concierge/page.tsx` | извлечь в `components/ui/section-head.tsx` при 4-й копии |
| `PageHero` | 2 страницы (`/brand`, `/web`), legacy-CSS `.page-hero` | перевести на токены при следующей правке |
| `font-mono` | системный моноширинный стек Tailwind, **не DM Mono** | добавить `fontFamily.mono` (см. [TOKENS.md](TOKENS.md#44-dm-mono-и-известный-разрыв)) |
| Роль-рамп кеглей | ✅ есть: `text-meta`…`text-display` (`tailwind.config.ts` + `lib/utils.ts`) | миграция компонентов с `text-[Npx]` на роли — по мере правки файлов |
| Tailwind-ключи | нет `accent*`, `grid`, `lineStrong`, `downText`, `surface`, `borderRadius.card`, `fontFamily.mono` | добавлять аддитивно, не переименовывать |
| HEX | встречается в коде и контенте (`app/`, `components/`, `data/`, `content/`) | в компонентах — только по §2.1 RULES; палитры кейсов и клиентов — не UI |

## 8. Проверки

```bash
npm run typecheck      # типы
npm run check:buttons  # подписи кнопок ≤ 2 слов
npm run check:design   # шкалы дизайна: кегли, радиусы, leading/tracking, HEX, dark: (ратчет)
npm run build:static   # статическая сборка (next build + STATIC_EXPORT)
npm test               # включает tests/theme.test.mts — токены и тема
```

Перед PR: чек-лист из [RULES.md](RULES.md#8-чек-лист-перед-pr) и
[QUALITY_FLOOR.md §8](QUALITY_FLOOR.md#8-чек-лист-ревью-за-5-минут). Для любой
правки цвета — скриншоты светлой и тёмной темы.
