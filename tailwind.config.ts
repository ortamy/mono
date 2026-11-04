import type { Config } from 'tailwindcss';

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
      boxShadow: {
        // Свечение узла графа: в светлой теме сдержанная тень, в тёмной — неон.
        agentos: 'var(--agentos-glow)',
        // Подъём карточки при hover: цвет тени — ink, поэтому в светлой теме это
        // мягкая тёмная тень, в тёмной — светлое гало. Никакого HEX в классах.
        lift: '0 18px 40px -28px var(--agentos-ink)',
      },
    },
  },
  plugins: [],
};
export default config;
