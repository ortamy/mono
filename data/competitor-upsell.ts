/**
 * Тексты конкурентного апселла «Сравнение за $49».
 *
 * Отдельный словарь, а не поля `AUDIT_UI.offer`: оффер аудита — про исправление
 * своего сайта, а этот блок продаёт другой продукт (аудит конкурента). Держать
 * их вместе значило бы однажды перепутать план в кнопке.
 *
 * Цена в подписях — плейсхолдер `{price}`: сумма берётся из серверного каталога
 * (`lib/payments/service-plans.ts`), а не печатается в двух местах.
 *
 * Правила проекта: RU/EN паритет, короткие подписи, `{delta}`/`{count}`/
 * `{price}` подставляет компонент.
 */

import type { AuditLang } from './ai-audit';

export interface CompetitorUpsellCopy {
  /** Третья кнопка в футере результата аудита. */
  cta: string;
  modalTitle: string;
  modalDescription: string;

  formTitle: string;
  formBody: string;
  urlLabel: string;
  urlPlaceholder: string;
  urlHint: string;
  urlError: string;
  sameSiteError: string;
  priceNote: string;
  submit: string;

  loadingTitle: string;
  loadingSteps: readonly string[];
  loadingNote: string;

  resultTitle: string;
  youLabel: string;
  competitorLabel: string;
  /** `{delta}` — на сколько баллов конкурент впереди, `{unit}` — «балл/балла/баллов». */
  leadCompetitor: string;
  /** `{delta}` — на сколько баллов впереди клиент. */
  leadUser: string;
  tie: string;
  scoreOnlyNote: string;

  /** `{count}` — сколько общих проблем у обоих. */
  sharedNote: string;
  issuesTitle: string;
  noGaps: string;

  failedTitle: string;
  failedBody: string;
  retry: string;

  /** Апселл на исправление: «обогнать конкурента» вместо нейтрального $199. */
  fixCta: string;
  close: string;
}

export const COMPETITOR_UPSELL_UI: Record<AuditLang, CompetitorUpsellCopy> = {
  ru: {
    cta: 'Сравнить с конкурентом · {price}',
    modalTitle: 'Сравнение с конкурентом',
    modalDescription: 'Аудит конкурента и сравнение с вашим сайтом.',

    formTitle: 'С кем сравнить?',
    formBody:
      'Введите сайт конкурента — покажем, кто из вас сильнее в ответах ChatGPT и чего не хватает вам.',
    urlLabel: 'Сайт конкурента',
    urlPlaceholder: 'competitor.com',
    urlHint: 'Домен достаточно: схему и путь добавим сами.',
    urlError: 'Укажите корректный адрес сайта.',
    sameSiteError: 'Это ваш сайт. Укажите сайт конкурента.',
    priceNote: 'Разовая оплата {price} · полный отчёт по конкуренту и сравнение.',
    submit: 'Сравнить за {price}',

    loadingTitle: 'Анализируем конкурента',
    loadingSteps: [
      'Читаем сайт конкурента',
      'Сверяем проверки с вашим сайтом',
      'Готовим сравнение и отчёт',
    ],
    loadingNote: 'Обычно занимает 20–40 секунд. Можно закрыть — оплата сохранена.',

    resultTitle: 'Сравнение',
    youLabel: 'Вы',
    competitorLabel: 'Конкурент',
    leadCompetitor: 'Конкурент обгоняет на {delta} {unit}',
    leadUser: 'Вы обгоняете конкурента на {delta} {unit}',
    tie: 'Одинаковый балл',
    scoreOnlyNote: 'Сравнение только по баллам: сайт не удалось прочитать полностью.',

    sharedNote: 'Общих проблем: {count}',
    issuesTitle: 'Чего нет у вас',
    noGaps: 'У конкурента нет проблем, которых не было бы у вас. Отличная новость.',

    failedTitle: 'Не удалось сравнить',
    failedBody: 'Оплата получена. Попробуйте ещё раз — скан запустится повторно.',
    retry: 'Повторить',

    fixCta: 'Обогнать за {price}',
    close: 'Закрыть',
  },

  en: {
    cta: 'Compare with a competitor · {price}',
    modalTitle: 'Competitor comparison',
    modalDescription: 'Competitor audit and a side-by-side comparison with your site.',

    formTitle: 'Who do you want to compare with?',
    formBody:
      "Enter your competitor's website — we'll show who wins in ChatGPT answers and what they have that you don't.",
    urlLabel: "Competitor's website",
    urlPlaceholder: 'competitor.com',
    urlHint: 'Domain is enough — we add the scheme and path.',
    urlError: 'Enter a valid website address.',
    sameSiteError: "That's your own site. Enter your competitor's.",
    priceNote: 'One-time {price} · full competitor report and comparison.',
    submit: 'Compare for {price}',

    loadingTitle: 'Analyzing competitor',
    loadingSteps: [
      'Reading the competitor site',
      'Matching checks against your site',
      'Building the comparison',
    ],
    loadingNote: 'Usually 20–40 seconds. You can close — payment is saved.',

    resultTitle: 'Comparison',
    youLabel: 'You',
    competitorLabel: 'Competitor',
    leadCompetitor: 'Competitor leads by {delta} {unit}',
    leadUser: 'You lead by {delta} {unit}',
    tie: 'Same score',
    scoreOnlyNote: 'Score-only comparison: the site could not be fully read.',

    sharedNote: 'Shared issues: {count}',
    issuesTitle: "What they have that you don't",
    noGaps: "They have no issues you don't already have.",

    failedTitle: 'Comparison failed',
    failedBody: 'Payment received. Try again and the scan will restart.',
    retry: 'Retry',

    fixCta: 'Outrank for {price}',
    close: 'Close',
  },
};
