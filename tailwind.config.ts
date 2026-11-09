import type { Config } from 'tailwindcss';
import tailwindcssAnimate from 'tailwindcss-animate';

/**
 * Палитра сайта — ссылки на CSS-переменные из components/ui/tokens.css.
 *
 * Значения намеренно не хардкодятся: классы `bg-agentos-bg`, `text-agentos-ink`,
 * `border-agentos-line` должны переключаться вместе с темой (`data-theme` на
 * `<html>`), а не оставаться светлыми в тёмной теме. Семантические цвета
 * (up/down) тоже приходят из токенов — у них свои оттенки в каждой теме.
 */
const config: Config = {
  content: ['./app/**/*.{js,ts,jsx,tsx,mdx}', './components/**/*.{js,ts,jsx,tsx,mdx}', './lib/**/*.{js,ts,jsx,tsx,mdx}'],
  theme: {
    extend: {
      colors: {
        /*
         * Контракт shadcn/ui. Значения — переменные из admin-скоупа
         * (`components/ui/tokens.css`, блок «Мост shadcn → mono»). На публичных
         * страницах этих переменных нет, поэтому `bg-background` там даст
         * прозрачную заливку: классы ниже — только для /admin.
         *
         * Ключ `agentos.*` не переименовывается: на нём 11k классов.
         */
        background: 'var(--background)',
        foreground: 'var(--foreground)',
        card: {
          DEFAULT: 'var(--card)',
          foreground: 'var(--card-foreground)',
        },
        popover: {
          DEFAULT: 'var(--popover)',
          foreground: 'var(--popover-foreground)',
        },
        primary: {
          DEFAULT: 'var(--primary)',
          foreground: 'var(--primary-foreground)',
        },
        secondary: {
          DEFAULT: 'var(--secondary)',
          foreground: 'var(--secondary-foreground)',
        },
        muted: {
          DEFAULT: 'var(--muted)',
          foreground: 'var(--muted-foreground)',
        },
        accent: {
          DEFAULT: 'var(--accent)',
          foreground: 'var(--accent-foreground)',
        },
        destructive: {
          DEFAULT: 'var(--destructive)',
          foreground: 'var(--destructive-foreground)',
        },
        border: 'var(--border)',
        input: 'var(--input)',
        ring: 'var(--ring)',
        chart: {
          1: 'var(--chart-1)',
          2: 'var(--chart-2)',
          3: 'var(--chart-3)',
          4: 'var(--chart-4)',
          5: 'var(--chart-5)',
        },
        sidebar: {
          DEFAULT: 'var(--sidebar)',
          foreground: 'var(--sidebar-foreground)',
          primary: 'var(--sidebar-primary)',
          'primary-foreground': 'var(--sidebar-primary-foreground)',
          accent: 'var(--sidebar-accent)',
          'accent-foreground': 'var(--sidebar-accent-foreground)',
          border: 'var(--sidebar-border)',
          ring: 'var(--sidebar-ring)',
        },
        agentos: {
          bg: 'var(--agentos-bg)',
          card: 'var(--agentos-card)',
          line: 'var(--agentos-line)',
          ink: 'var(--agentos-ink)',
          muted: 'var(--agentos-muted)',
          // subtle — второй уровень серого для подписей (AA на bg и на карточке).
          subtle: 'var(--agentos-subtle)',
          // faint — только декор: разделители «·», иконки, точки, линии.
          faint: 'var(--agentos-faint)',
          soft: 'var(--agentos-soft)',
          graphite: 'var(--agentos-graphite)',
          up: 'var(--agentos-up)',
          // Текстовая версия зелёного: в светлой теме темнее, в тёмной светлее.
          upText: 'var(--agentos-up-text)',
          down: 'var(--agentos-down)',
          // Мягкие поверхности статуса: заливка и рамка статусного блока.
          // opacity-модификатор (`bg-agentos-down/10`) не работает на var()-цветах,
          // поэтому оттенки заданы отдельными токенами с тёмной темой.
          upSoft: 'var(--agentos-up-soft)',
          upLine: 'var(--agentos-up-line)',
          downSoft: 'var(--agentos-down-soft)',
          downLine: 'var(--agentos-down-line)',
          // «LLM» на /agentic: фиолетовый акцент вероятностного слоя. Не статус.
          llmText: 'var(--agentos-llm-text)',
          llmSoft: 'var(--agentos-llm-soft)',
          llmLine: 'var(--agentos-llm-line)',
          // Agent OS: неон только для визуала ОС (граф, статусы, approval-узел).
          // В тексте, кнопках и обычных карточках не используется.
          neon: {
            violet: 'var(--agentos-neon-violet)',
            'violet-soft': 'var(--agentos-neon-violet-soft)',
            'violet-line': 'var(--agentos-neon-violet-line)',
            cyan: 'var(--agentos-neon-cyan)',
            'cyan-soft': 'var(--agentos-neon-cyan-soft)',
            'cyan-line': 'var(--agentos-neon-cyan-line)',
          },
          // Уровни интеллекта (Standard / Mindful / Super Smart): семантический
          // слой, а не «неон Agent OS». Значения те же, роль — другая, поэтому
          // бейдж в обычной карточке не нарушает правило про неон.
          level: {
            mindful: 'var(--agentos-level-mindful)',
            'mindful-soft': 'var(--agentos-level-mindful-soft)',
            'mindful-line': 'var(--agentos-level-mindful-line)',
            smart: 'var(--agentos-level-smart)',
            'smart-soft': 'var(--agentos-level-smart-soft)',
            'smart-line': 'var(--agentos-level-smart-line)',
          },
          // Янтарный статус (приоритет «рутинный», роль админа): в обеих темах
          // это не «опасность», а спокойный тёплый акцент.
          warn: 'var(--mono-admin)',
          // Инверсный блок (CTA на главной): в светлой теме тёмный, в тёмной светлый.
          inverse: 'var(--mono-inverse-bg)',
          inverseInk: 'var(--mono-inverse-ink)',
          inverseMuted: 'var(--mono-inverse-muted)',
          // Dynamic Island свёрнутого Developer Mode: тёмный HUD в обеих темах,
          // поэтому отдельные токены, а не inverse (тот переключается).
          island: 'var(--agentos-island-bg)',
          islandInk: 'var(--agentos-island-ink)',
          islandMuted: 'var(--agentos-island-muted)',
          islandLine: 'var(--agentos-island-line)',
          islandSoft: 'var(--agentos-island-soft)',
        },
      },
      borderRadius: {
        agentos: '10px',
        control: '6px',
      },
      fontFamily: {
        agentos: ['Inter', 'Arial', 'sans-serif'],
      },
      /**
       * Роль-рамп кеглей — docs/ui/TOKENS.md §4.3, docs/ui/QUALITY_FLOOR.md §1.
       *
       * Зачем: без ролей компонент пишет `text-[11.5px]` и `leading-[1.55]`, и
       * шкала расползается (на 05.11.2026 — 4232 литерала, 48 разных размеров).
       * Здесь у каждой роли уже есть кегль, интерлиньяж и трекинг, поэтому
       * `text-body` — это и размер, и ритм, и нечего выбирать «на глаз».
       *
       * Правило: роль вместо числа. `text-[15px]` — только для мокапов и
       * иллюстраций (`app/demo/**`, `components/agents/previews/**`).
       *
       * Имена сознательно не совпадают с дефолтными (`sm`, `lg`, `xl`): роль
       * `text-body` не перепутаешь со `text-sm`, а миграция идёт постепенно.
       * Все роли зарегистрированы в `lib/utils.ts` (extendTailwindMerge), иначе
       * `cn()` принимает `text-body` за цвет и выкидывает при склейке.
       */
      fontSize: {
        meta: ['11px', { lineHeight: '1.4' }],
        eyebrow: ['11px', { lineHeight: '1.2', letterSpacing: '0.08em' }],
        caption: ['12px', { lineHeight: '1.5' }],
        small: ['13px', { lineHeight: '1.5' }],
        ui: ['14px', { lineHeight: '1.5' }],
        body: ['15px', { lineHeight: '1.6' }],
        'body-lg': ['16px', { lineHeight: '1.6' }],
        // Тело статьи в блоге: крупнее body и с воздухом — колонка 800-860px,
        // поэтому кегль и интерлиньяж держат меру строки читаемой.
        article: ['19px', { lineHeight: '1.7' }],
        lead: ['17px', { lineHeight: '1.55' }],
        'lead-lg': ['18px', { lineHeight: '1.55' }],
        h3: ['20px', { lineHeight: '1.2', letterSpacing: '-0.02em' }],
        'h3-lg': ['24px', { lineHeight: '1.2', letterSpacing: '-0.02em' }],
        metric: ['28px', { lineHeight: '1.1', letterSpacing: '-0.02em' }],
        h2: ['30px', { lineHeight: '1.1', letterSpacing: '-0.03em' }],
        'h2-lg': ['38px', { lineHeight: '1.08', letterSpacing: '-0.03em' }],
        h1: ['48px', { lineHeight: '1.05', letterSpacing: '-0.03em' }],
        display: ['72px', { lineHeight: '1.03', letterSpacing: '-0.035em' }],
      },
      boxShadow: {
        // Подъём карточки/кнопки при hover. Тень чёрная в обеих темах
        // (`--agentos-lift` в tokens.css): белая тень на тёмном фоне читалась
        // как неон. Никакого HEX в классах.
        lift: 'var(--agentos-lift)',
      },
    },
  },
  /**
   * Анимации shadcn-компонентов (`animate-in`, `fade-in-0`, `zoom-in-95`,
   * `slide-in-from-*`). Плагин только добавляет утилиты: на существующую
   * разметку он не влияет, пока классы не используются.
   */
  plugins: [tailwindcssAnimate],
};
export default config;
