import { REFERRAL_COOKIE_MAX_AGE } from '@/lib/affiliate';
import {
  PARTNER_OFFERS,
  PARTNER_POLICY,
  formatUsd,
  offerModel,
  offerPrice,
  partnerEarning,
  partnerOfferById,
  type PartnerCategory,
  type PartnerOffer,
} from '@/lib/partners/offers';
import { PARTNER_EMAIL } from '@/lib/header-nav';

/**
 * Копирайт партнёрской программы маркетплейса для двух языков.
 *
 * Один словарь на две страницы (`/partners` и `/en/partners`): лендинг общий,
 * поэтому RU- и EN-текст не могут разъехаться по структуре.
 *
 * Главное правило: **ни одного имени продукта**. Раньше страница продавала три
 * конкретных продукта, и каждый новый агент требовал переписать полстраницы.
 * Теперь здесь только «каталог», «экосистема» и «агенты», а конкретные позиции
 * приходят из `PARTNER_OFFERS`. Тест `tests/partners.test.mts` валит сборку,
 * если имя продукта вернётся в словарь.
 *
 * Числа не вписаны руками: ставки — из `PARTNER_POLICY`, количество позиций — из
 * `PARTNER_OFFERS`, суммы — из `partnerEarning`. Правка цены агента обновляет
 * каталог, калькулятор, FAQ и метаданные одновременно.
 *
 * Правила текста (docs/ui/RULES.md):
 *  - подписи кнопок ≤ 2 слов, без переносов;
 *  - только токены и lucide-иконки, без эмодзи;
 *  - английская копия без штампов (seamless, cutting-edge, empower, leverage).
 */

/** Язык публичных лендингов программы. */
export type PartnerLang = 'ru' | 'en';

const COOKIE_DAYS = REFERRAL_COOKIE_MAX_AGE / (24 * 60 * 60);

const ONE_TIME = PARTNER_POLICY['one-time'];
const SUBSCRIPTION = PARTNER_POLICY.subscription;
/** Окно подписки в месяцах. `null` политика не допускает, но тип это разрешает. */
const WINDOW_MONTHS = SUBSCRIPTION.months ?? 0;

const OFFER_COUNT = PARTNER_OFFERS.length;

/** Главный чек программы: позиция «внедрение» и её выплата. */
const ENTERPRISE_OFFER = partnerOfferById('enterprise');
const ENTERPRISE_PRICE = ENTERPRISE_OFFER ? offerPrice(ENTERPRISE_OFFER) : 10_000;
const ENTERPRISE_PAYOUT = ENTERPRISE_OFFER ? partnerEarning(ENTERPRISE_OFFER).oneTimeUsd : 2_000;

/** Пример подписки для FAQ: первая позиция с помесячной оплатой. */
const SUBSCRIPTION_EXAMPLE = PARTNER_OFFERS.find(
  (offer) => offer.monetization.kind === 'subscription',
);
const SUBSCRIPTION_PRICE = SUBSCRIPTION_EXAMPLE ? offerPrice(SUBSCRIPTION_EXAMPLE) : 99;
const SUBSCRIPTION_PAYOUT = SUBSCRIPTION_EXAMPLE
  ? partnerEarning(SUBSCRIPTION_EXAMPLE).monthlyUsd
  : 24.75;

/** Деньги без лишних нулей: `$2,000`, но `$39.80`. */
function money(amount: number): string {
  return Number.isInteger(amount) ? formatUsd(amount) : formatUsd(amount, { cents: true });
}

/** Подпись цены в карточке каталога: `$199 разово`, `$99/мес`, `от $10,000`. */
function priceLabel(lang: PartnerLang, offer: PartnerOffer): string {
  const price = offerPrice(offer);

  if (offer.monetization.kind === 'enterprise') {
    return lang === 'en' ? `from ${formatUsd(price)}` : `от ${formatUsd(price)}`;
  }
  if (offer.monetization.kind === 'subscription') {
    return `${formatUsd(price)}${lang === 'en' ? '/mo' : '/мес'}`;
  }
  return `${formatUsd(price)} ${lang === 'en' ? 'one-time' : 'разово'}`;
}

/** Подпись выплаты в карточке: `вам $39.80` или `вам $24.75/мес`. */
function payoutLabel(lang: PartnerLang, offer: PartnerOffer): string {
  const earning = partnerEarning(offer);
  const prefix = lang === 'en' ? 'you get' : 'вам';

  if (offerModel(offer) === 'subscription') {
    return `${prefix} ${money(earning.monthlyUsd)}${lang === 'en' ? '/mo' : '/мес'}`;
  }
  return `${prefix} ${money(earning.oneTimeUsd)}`;
}

export interface PartnerCopy {
  meta: { title: string; description: string };
  hero: {
    eyebrow: string;
    badge: (count: number) => string;
    title: string;
    lead: string;
    primaryCta: string;
    secondaryCta: string;
    bullets: string[];
  };
  catalog: {
    eyebrow: string;
    title: string;
    lead: string;
    growth: string;
    categories: Record<PartnerCategory, string>;
    priceLabel: (offer: PartnerOffer) => string;
    payoutLabel: (offer: PartnerOffer) => string;
  };
  calculator: {
    eyebrow: string;
    title: string;
    hint: string;
    agentLabel: string;
    clientsLabel: string;
    clientsHint: string;
    firstMonth: string;
    firstMonthHint: string;
    steady: string;
    year: string;
    yearHint: string;
    perMonth: string;
    steadyHint: (months: number | null) => string;
    chartAria: (first: string, steady: string) => string;
    chartCaption: string;
    math: (input: {
      price: string;
      rate: number;
      payout: string;
      clients: number;
      months: number | null;
      steady: string;
    }) => string;
    windowNote: (months: number) => string;
    lifetimeNote: string;
    oneTimeNote: string;
    fixedNote: string;
  };
  terms: {
    eyebrow: string;
    title: string;
    lead: string;
    oneTime: { label: string; rate: string; note: string };
    subscription: { label: string; rate: string; note: string };
    example: string;
    window: { title: string; text: string };
    payout: { title: string; text: string };
    rulesEyebrow: string;
    rules: string[];
    note: string;
  };
  audience: {
    eyebrow: string;
    title: string;
    lead: string;
    items: { icon: 'agency' | 'seo' | 'consultant'; title: string; text: string }[];
  };
  steps: {
    eyebrow: string;
    title: string;
    items: { num: string; title: string; text: string }[];
  };
  join: {
    eyebrow: string;
    title: string;
    lead: string;
    bullets: string[];
    loginPrompt: string;
    loginLink: string;
  };
  register: {
    name: string;
    namePlaceholder: string;
    email: string;
    password: string;
    passwordPlaceholder: string;
    passwordHelper: string;
    submit: string;
    pending: string;
    disclaimer: string;
    errorFallback: string;
  };
  faq: {
    eyebrow: string;
    title: string;
    items: { q: string; a: string }[];
    contactText: string;
    contactLink: string;
    contactEmail: string;
  };
}

/** Полоса ставок одной строкой: используется в герое, шагах, форме и FAQ. */
const rateLine = {
  ru: `${ONE_TIME.rate}% с разовых услуг и ${SUBSCRIPTION.rate}% с подписок первые ${WINDOW_MONTHS} месяца`,
  en: `${ONE_TIME.rate}% on one-time services and ${SUBSCRIPTION.rate}% on subscriptions for the first ${WINDOW_MONTHS} months`,
};

export const PARTNER_COPY: Record<PartnerLang, PartnerCopy> = {
  ru: {
    meta: {
      title: `Партнёрская программа маркетплейса AI-агентов — ${ONE_TIME.rate}% с разовых услуг и ${SUBSCRIPTION.rate}% с подписок`,
      description: `Каталог AI-агентов и прозрачные ставки: ${rateLine.ru}. Ссылка с cookie на ${COOKIE_DAYS} дней, кабинет с начислениями и выплатами.`,
    },
    hero: {
      eyebrow: 'Партнёрская программа',
      badge: (count) => `${count} позиций в программе`,
      title: 'Одна ссылка. Весь каталог AI-агентов.',
      lead: `Партнёрская программа маркетплейса: вы продаёте доступ к экосистеме AI-агентов — аудиты, маркетинг, поддержка, внедрения. ${ONE_TIME.rate}% с разовых услуг и ${SUBSCRIPTION.rate}% с подписок первые ${WINDOW_MONTHS} месяца. Каталог растёт, условия программы не меняются.`,
      primaryCta: 'Стать партнёром',
      secondaryCta: 'Войти',
      bullets: [
        `${ONE_TIME.rate}% с разовых услуг`,
        `${SUBSCRIPTION.rate}% с подписок, ${WINDOW_MONTHS} месяца`,
        `Окно атрибуции ${COOKIE_DAYS} дней`,
        `${OFFER_COUNT} позиций в каталоге`,
      ],
    },
    catalog: {
      eyebrow: 'Каталог программы',
      title: 'Каталог, который растёт без вас',
      lead: 'Каждый агент — отдельная карточка со своей ценой и выплатой. Новый агент появляется в программе автоматически: переучиваться не нужно.',
      growth: `Сейчас в программе ${OFFER_COUNT} позиций. Когда каталог пополнится, новая карточка появится здесь и в калькуляторе сама: условия программы не зависят от продукта.`,
      categories: {
        audit: 'Аудиты',
        marketing: 'Маркетинг',
        support: 'Поддержка',
        ops: 'Операции и внедрение',
        sales: 'Продажи',
        hr: 'HR',
        analytics: 'Аналитика',
        bundle: 'Связки',
      },
      priceLabel: (offer) => priceLabel('ru', offer),
      payoutLabel: (offer) => payoutLabel('ru', offer),
    },
    calculator: {
      eyebrow: 'Калькулятор дохода',
      title: 'Сколько приносит один клиент',
      hint: 'Выберите агента и число новых клиентов в месяц — покажем доход по месяцам.',
      agentLabel: 'Агент',
      clientsLabel: 'Клиентов в месяц',
      clientsHint: 'Сколько новых клиентов вы приводите каждый месяц.',
      firstMonth: 'Первый месяц',
      firstMonthHint: 'быстрые деньги',
      steady: 'Устойчивый доход',
      year: 'За 12 месяцев',
      yearHint: 'год целиком',
      perMonth: '/мес',
      steadyHint: (months) => {
        if (months === null) return 'пока клиент платит';
        if (months > 0) return `после ${months} месяцев по каждому клиенту`;
        return 'каждый клиент платит один раз';
      },
      chartAria: (first, steady) =>
        `Доход по месяцам: с ${first} в первый месяц до ${steady} на плато.`,
      chartCaption: 'Доход по месяцам',
      math: ({ price, rate, payout, clients, months, steady }) => {
        if (months !== null && months > 0) {
          return `${price} × ${rate}% = ${payout}/мес с клиента · ${months} месяца окна · ${clients} клиентов в месяц = ${steady}/мес`;
        }
        return `${price} × ${rate}% = ${payout} с клиента · ${clients} клиентов в месяц = ${steady}/мес`;
      },
      windowNote: (months) =>
        `Подписка приносит комиссию ${months} месяца; дальше доход держится на новых сделках.`,
      lifetimeNote: 'Подписка приносит комиссию, пока клиент платит.',
      oneTimeNote: 'Разовая услуга платит один раз; доход растёт с числом новых клиентов.',
      fixedNote: 'Ставка фиксируется за клиентом и не меняется задним числом.',
    },
    terms: {
      eyebrow: 'Условия программы',
      title: 'Два правила вместо прайса на каждого агента',
      lead: 'Ставка зависит от того, как платит клиент, а не от того, какого агента вы продали. Поэтому новый агент не меняет условий.',
      oneTime: {
        label: 'Разовые услуги и внедрения',
        rate: `${ONE_TIME.rate}%`,
        note: 'Аудит, разбор, внедрение — комиссия с каждого платежа.',
      },
      subscription: {
        label: 'Подписки',
        rate: `${SUBSCRIPTION.rate}%`,
        note: `Первые ${WINDOW_MONTHS} месяца по каждому клиенту; дальше доход держится на новых сделках.`,
      },
      example: `Сделка на ${formatUsd(ENTERPRISE_PRICE)} приносит партнёру ${formatUsd(ENTERPRISE_PAYOUT)}.`,
      window: { title: 'Окно атрибуции', text: `${COOKIE_DAYS} дней с перехода по ссылке.` },
      payout: { title: 'Минимальная выплата', text: 'Нет. Выплачиваем накопленное по запросу.' },
      rulesEyebrow: 'Правила программы',
      rules: [
        `${ONE_TIME.rate}% с разового платежа: аудит, разбор, внедрение.`,
        `${SUBSCRIPTION.rate}% с подписок первые ${WINDOW_MONTHS} месяца по каждому клиенту.`,
        'Связка агентов — подписка со ставкой 20%: скидка уже внутри цены, поэтому ставка ниже общей.',
        'Связка фиксируется при регистрации компании и не перепривязывается.',
        `Cookie хранит код ${COOKIE_DAYS} дней: возврат по прямой ссылке тоже засчитывается.`,
        'Выплата — вручную после подтверждения; самопривлечение и накрутка кликов исключают партнёра из программы.',
      ],
      note: 'Ставка фиксируется за клиентом в момент регистрации, поэтому изменения условий не затрагивают уже приведённых клиентов.',
    },
    audience: {
      eyebrow: 'Кому подходит',
      title: 'Digital-агентствам, SEO-специалистам и консультантам',
      lead: 'Вы уже в комнате, где решают, что внедрять. Продавайте не отдельного агента, а доступ к экосистеме, которая закрывает аудит, маркетинг, поддержку и операции.',
      items: [
        {
          icon: 'agency',
          title: 'Digital-агентствам',
          text: 'Сдаёте сайт — предложите следующий шаг: аудит, агента из каталога или внедрение. Вы остаётесь подрядчиком, мы — платформой.',
        },
        {
          icon: 'seo',
          title: 'SEO-специалистам',
          text: 'Проверка разметки, machine-readable файлов и правил для AI-краулеров уже в каталоге. Продавайте аудит того, что сайт говорит AI-системам, и получайте процент с каждого запуска.',
        },
        {
          icon: 'consultant',
          title: 'Консультантам и интеграторам',
          text: 'Ведёте проекты по автоматизации — добавляйте к рекомендации агентов и внедрения. Техническую часть берём на себя.',
        },
      ],
    },
    steps: {
      eyebrow: 'Как это работает',
      title: 'Три шага, без интеграций и отчётов',
      items: [
        {
          num: '01',
          title: 'Регистрация',
          text: 'Имя, email и пароль — кабинет создаётся сразу. Партнёрский код генерируется автоматически, его нельзя занять дважды.',
        },
        {
          num: '02',
          title: 'Ссылка',
          text: `Копируете ссылку вида /?ref=КОД и отправляете компании. Переход сохраняется в cookie на ${COOKIE_DAYS} дней — клиент засчитается, даже если вернётся позже.`,
        },
        {
          num: '03',
          title: 'Выплаты',
          text: `Ставка зависит от модели оплаты: ${rateLine.ru}. В кабинете видно, сколько накоплено и сколько уже выплачено.`,
        },
      ],
    },
    join: {
      eyebrow: 'Регистрация партнёра',
      title: 'Кабинет и ссылка — за минуту',
      lead: 'После регистрации сразу откроется кабинет: ссылка с вашим кодом, статистика по компаниям и начислениям. Пароль хранится только в виде хеша.',
      bullets: [
        'Ссылку можно отправлять в мессенджере, ставить на сайт или в подпись.',
        `Клиент, вернувшийся в течение ${COOKIE_DAYS} дней, всё равно засчитается.`,
        'Одна компания — один партнёр: чужих клиентов перехватить нельзя.',
      ],
      loginPrompt: 'Уже зарегистрированы?',
      loginLink: 'Войти в кабинет',
    },
    register: {
      name: 'Имя',
      namePlaceholder: 'Как к вам обращаться',
      email: 'Email',
      password: 'Пароль',
      passwordPlaceholder: 'Минимум 8 символов',
      passwordHelper: 'Пароль хранится только в виде хеша.',
      submit: 'Стать партнёром',
      pending: 'Создаю кабинет…',
      disclaimer: `Регистрируясь, вы принимаете условия программы: ${rateLine.ru}.`,
      errorFallback: 'Не удалось зарегистрироваться',
    },
    faq: {
      eyebrow: 'Частые вопросы',
      title: 'Что обычно спрашивают',
      items: [
        {
          q: 'Что я продаю?',
          a: `Доступ к экосистеме AI-агентов: ${OFFER_COUNT} позиций в каталоге — аудиты, маркетинг, поддержка, продажи, HR и внедрения. Каждый агент продаётся по цене из своей карточки.`,
        },
        {
          q: 'Как считается процент?',
          a: `Ставка зависит от модели оплаты. ${ONE_TIME.rate}% с разовых услуг: сделка на ${formatUsd(
            ENTERPRISE_PRICE,
          )} даёт ${formatUsd(ENTERPRISE_PAYOUT)}. ${SUBSCRIPTION.rate}% с подписок первые ${WINDOW_MONTHS} месяца: подписка за ${formatUsd(
            SUBSCRIPTION_PRICE,
          )} в месяц даёт ${money(SUBSCRIPTION_PAYOUT)} в месяц.`,
        },
        {
          q: 'Что будет, когда выйдет новый агент?',
          a: 'Он появится в каталоге и калькуляторе автоматически. Условия те же: ставка зависит от модели оплаты, а не от продукта. Переучиваться не нужно.',
        },
        {
          q: 'Когда и как платят?',
          a: 'Сумма копится в кабинете. Раз в месяц или по запросу мы сверяем начисления и отмечаем выплату в админке.',
        },
      ],
      contactText: 'Остались вопросы по условиям или выплатам?',
      contactLink: 'Написать в Telegram',
      contactEmail: PARTNER_EMAIL,
    },
  },
  en: {
    meta: {
      title: `Marketplace partner program — ${ONE_TIME.rate}% on one-time services and ${SUBSCRIPTION.rate}% on subscriptions`,
      description: `AI-agent catalogue with clear rates: ${rateLine.en}. A referral link with a ${COOKIE_DAYS}-day cookie and a cabinet with accruals and payouts.`,
    },
    hero: {
      eyebrow: 'Partner program',
      badge: (count) => `${count} offers in the program`,
      title: 'One link. The whole AI-agent catalogue.',
      lead: `The marketplace partner program: you sell access to an ecosystem of AI agents — audits, marketing, support and implementation. ${ONE_TIME.rate}% on one-time services and ${SUBSCRIPTION.rate}% on subscriptions for the first ${WINDOW_MONTHS} months. The catalogue grows; the terms do not.`,
      primaryCta: 'Sign up',
      secondaryCta: 'Sign in',
      bullets: [
        `${ONE_TIME.rate}% on one-time services`,
        `${SUBSCRIPTION.rate}% on subscriptions, ${WINDOW_MONTHS} months`,
        `${COOKIE_DAYS}-day attribution window`,
        `${OFFER_COUNT} offers in the catalogue`,
      ],
    },
    catalog: {
      eyebrow: 'The catalogue',
      title: 'A catalogue that grows without you',
      lead: 'Every agent is its own card with its own price and payout. A new agent joins the program automatically — there is nothing to re-learn.',
      growth: `The program has ${OFFER_COUNT} offers. When the catalogue grows, the new card appears here and in the calculator on its own: the terms never depend on the product.`,
      categories: {
        audit: 'Audits',
        marketing: 'Marketing',
        support: 'Support',
        ops: 'Ops and implementation',
        sales: 'Sales',
        hr: 'HR',
        analytics: 'Analytics',
        bundle: 'Bundles',
      },
      priceLabel: (offer) => priceLabel('en', offer),
      payoutLabel: (offer) => payoutLabel('en', offer),
    },
    calculator: {
      eyebrow: 'Revenue calculator',
      title: 'What one client is worth',
      hint: 'Pick an agent and the number of new clients per month — the income is shown month by month.',
      agentLabel: 'Agent',
      clientsLabel: 'Clients per month',
      clientsHint: 'How many new clients you bring each month.',
      firstMonth: 'First month',
      firstMonthHint: 'fast money',
      steady: 'Steady income',
      year: '12 months',
      yearHint: 'the full year',
      perMonth: '/mo',
      steadyHint: (months) => {
        if (months === null) return 'while the client pays';
        if (months > 0) return `after ${months} months per client`;
        return 'every client pays once';
      },
      chartAria: (first, steady) =>
        `Income by month: from ${first} in the first month to ${steady} at the plateau.`,
      chartCaption: 'Income by month',
      math: ({ price, rate, payout, clients, months, steady }) => {
        if (months !== null && months > 0) {
          return `${price} × ${rate}% = ${payout}/mo per client · ${months} months of the window · ${clients} clients per month = ${steady}/mo`;
        }
        return `${price} × ${rate}% = ${payout} per client · ${clients} clients per month = ${steady}/mo`;
      },
      windowNote: (months) =>
        `A subscription pays for ${months} months; after that the income comes from new deals.`,
      lifetimeNote: 'A subscription pays while the client stays.',
      oneTimeNote: 'A one-time service pays once; the income grows with new clients.',
      fixedNote: 'The rate is fixed to the client and never changes retroactively.',
    },
    terms: {
      eyebrow: 'Program terms',
      title: 'Two rules instead of a price list per agent',
      lead: 'The rate depends on how the client pays, not on which agent you sold. That is why a new agent never changes the terms.',
      oneTime: {
        label: 'One-time services and implementation',
        rate: `${ONE_TIME.rate}%`,
        note: 'An audit, a review, an implementation — a commission on the payment.',
      },
      subscription: {
        label: 'Subscriptions',
        rate: `${SUBSCRIPTION.rate}%`,
        note: `The first ${WINDOW_MONTHS} months per client; after that the income comes from new deals.`,
      },
      example: `A ${formatUsd(ENTERPRISE_PRICE)} deal pays the partner ${formatUsd(ENTERPRISE_PAYOUT)}.`,
      window: { title: 'Attribution window', text: `${COOKIE_DAYS} days from the link click.` },
      payout: { title: 'Minimum payout', text: 'None. We pay out the accrued amount on request.' },
      rulesEyebrow: 'Program rules',
      rules: [
        `${ONE_TIME.rate}% of a one-time payment: an audit, a review, an implementation.`,
        `${SUBSCRIPTION.rate}% of subscriptions for the first ${WINDOW_MONTHS} months per client.`,
        'An agent bundle is a subscription at 20%: the discount is already inside the price, so the rate is lower.',
        'The link is bound to the company at signup and is never reassigned.',
        `The cookie keeps the code for ${COOKIE_DAYS} days: a direct return still counts.`,
        'Payouts are manual after verification; self-referral and click farming remove the partner from the program.',
      ],
      note: 'The rate is fixed to the client at signup, so changes to the terms never affect clients you already referred.',
    },
    audience: {
      eyebrow: 'Who it is for',
      title: 'Digital agencies, SEO specialists and consultants',
      lead: 'You are already in the room where the decision is made. Sell access to an ecosystem that covers audits, marketing, support and operations — not a single agent.',
      items: [
        {
          icon: 'agency',
          title: 'Digital agencies',
          text: 'You ship the site — offer the next step: an audit, an agent from the catalogue or an implementation. You stay the contractor; we stay the platform.',
        },
        {
          icon: 'seo',
          title: 'SEO specialists',
          text: 'Structured data, machine-readable files and the rules AI crawlers read are already in the catalogue. Sell a review of what the site tells AI systems and take a share of every run.',
        },
        {
          icon: 'consultant',
          title: 'Consultants and integrators',
          text: 'You run automation projects — add agents and implementation to the recommendation. We do the engineering.',
        },
      ],
    },
    steps: {
      eyebrow: 'How it works',
      title: 'Three steps, no integrations and no reporting',
      items: [
        {
          num: '01',
          title: 'Sign up',
          text: 'Name, email and password — the cabinet is created straight away. The partner code is generated automatically and cannot be taken twice.',
        },
        {
          num: '02',
          title: 'Share link',
          text: `Copy a link like /?ref=CODE and send it to the company. The visit is stored in a cookie for ${COOKIE_DAYS} days — the client counts even if they come back later.`,
        },
        {
          num: '03',
          title: 'Get paid',
          text: `The rate depends on how the client pays: ${rateLine.en}. The cabinet shows what is accrued and what is already paid out.`,
        },
      ],
    },
    join: {
      eyebrow: 'Partner signup',
      title: 'A cabinet and a link in a minute',
      lead: 'Right after signup you get the cabinet: your link, the companies it brought and the payouts. The password is stored only as a hash.',
      bullets: [
        'Send the link in a messenger, put it on a site or in your signature.',
        `A client who returns within ${COOKIE_DAYS} days still counts.`,
        'One company has one partner: nobody can take your clients.',
      ],
      loginPrompt: 'Already signed up?',
      loginLink: 'Sign in to cabinet',
    },
    register: {
      name: 'Name',
      namePlaceholder: 'How we address you',
      email: 'Email',
      password: 'Password',
      passwordPlaceholder: 'At least 8 characters',
      passwordHelper: 'The password is stored only as a hash.',
      submit: 'Sign up',
      pending: 'Creating cabinet…',
      disclaimer: `By signing up you accept the program terms: ${rateLine.en}.`,
      errorFallback: 'Could not sign up',
    },
    faq: {
      eyebrow: 'FAQ',
      title: 'What partners usually ask',
      items: [
        {
          q: 'What do I sell?',
          a: `Access to the AI-agent ecosystem: ${OFFER_COUNT} offers in the catalogue — audits, marketing, support, sales, HR and implementation. Every agent sells at the price on its card.`,
        },
        {
          q: 'How is the percentage calculated?',
          a: `The rate depends on how the client pays. ${ONE_TIME.rate}% on one-time services: a ${formatUsd(
            ENTERPRISE_PRICE,
          )} deal pays ${formatUsd(ENTERPRISE_PAYOUT)}. ${SUBSCRIPTION.rate}% on subscriptions for the first ${WINDOW_MONTHS} months: a ${formatUsd(
            SUBSCRIPTION_PRICE,
          )}/mo subscription pays ${money(SUBSCRIPTION_PAYOUT)}/mo.`,
        },
        {
          q: 'What happens when a new agent launches?',
          a: 'It appears in the catalogue and the calculator automatically. The terms stay the same: the rate depends on how the client pays, not on the product. Nothing to re-learn.',
        },
        {
          q: 'When and how do payouts work?',
          a: 'The amount accrues in the cabinet. Once a month or on request we verify the accruals and mark the payout in the admin panel.',
        },
      ],
      contactText: 'Still have questions about the terms or payouts?',
      contactLink: 'Message on Telegram',
      contactEmail: PARTNER_EMAIL,
    },
  },
};
