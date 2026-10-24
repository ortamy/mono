import type { Config } from 'tailwindcss';
const config: Config = {
  content: ['./app/**/*.{js,ts,jsx,tsx,mdx}', './components/**/*.{js,ts,jsx,tsx,mdx}', './lib/**/*.{js,ts,jsx,tsx,mdx}'],
  theme: {
    extend: {
      // Палитра AgentOS — строгий монохром. Исключение: семантические цвета дельт
      // (up/down) — они несут смысл роста/падения и используются только в метриках.
      colors: {
        agentos: {
          bg: '#FAFAFA',
          card: '#FFFFFF',
          line: '#E5E5E5',
          ink: '#0A0A0A',
          muted: '#737373',
          // faint — только для декора: разделители «·», иконки, точки, линии.
          // Как цвет текста он даёт 2.4:1 при норме 4.5:1, поэтому подписи и
          // метаданные набираются subtle (5.1:1 на bg, 5.3:1 на карточке).
          faint: '#A3A3A3',
          subtle: '#6B6B6B',
          soft: '#F5F5F5',
          // Промежуточный серый: второй уровень шкалы скора и текст бейджей.
          graphite: '#404040',
          up: '#16A34A',
          // Текстовая версия зелёного: #16A34A как текст даёт 3.2:1, #15803D — 5.0:1.
          upText: '#15803D',
          down: '#DC2626',
        },
      },
      borderRadius: {
        agentos: '10px',
        control: '6px',
      },
      fontFamily: {
        agentos: ['Inter', 'Arial', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
export default config;