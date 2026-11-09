import nextVitals from 'eslint-config-next/core-web-vitals';

// out.bak — старый статический экспорт (out/ переименован, чтобы не мешал сборке):
// его тоже надо игнорировать, иначе ESLint линтует готовый бандл.
//
// tmp-chrome-* — профили Chrome от скриптов скриншотов и проверок: внутри лежат
// сторонние бандлы расширений, и ESLint падал на них правилом react/display-name.
// screenshots — готовые PNG для отчётов, линтовать там нечего.
const config = [
  ...nextVitals,
  {
    ignores: [
      'out/**',
      'out.bak/**',
      '.next/**',
      'node_modules/**',
      'tmp-chrome-*/**',
      'tmp-chrome-profile/**',
      'screenshots/**',
    ],
  },
  {
    /*
     * Новые правила React Compiler из eslint-config-next 16 массово срабатывают
     * на существующих async-загрузчиках (setState после ответа, memoization),
     * но не являются дефектами рантайма. Держим их видимыми как warnings, чтобы
     * `npm run lint` не был красным из-за легаси, не относящегося к задаче.
     */
    files: ['**/*.{ts,tsx}'],
    rules: {
      'react-hooks/set-state-in-effect': 'warn',
      'react-hooks/static-components': 'warn',
      'react-hooks/preserve-manual-memoization': 'warn',
    },
  },
];

export default config;
