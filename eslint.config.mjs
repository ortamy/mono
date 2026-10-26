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
];

export default config;
