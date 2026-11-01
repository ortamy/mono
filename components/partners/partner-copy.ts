import { PARTNER_COMPARISON, formatUsd, type PartnerProductId } from '@/lib/partner-tiers';
import { REFERRAL_COOKIE_MAX_AGE } from '@/lib/affiliate';

/**
 * Копирайт партнёрской программы для двух языков.
 *
 * Один словарь на две страницы (`/partners` и `/en/partners`): лендинг общий,
 * поэтому RU- и EN-текст не могут разъехаться по структуре. Числа в строках не
 * вписаны руками — они собираются из `lib/partner-tiers.ts`, чтобы правка
 * тарифа не оставляла на странице старую сумму.
 *
 * Правила, которым подчиняется текст (docs/ui/RULES.md):
 *  - подписи кнопок ≤ 2 слов, без переносов;
 *  - только токены и lucide-иконки, без эмодзи;
 *  - английская копия без штампов (seamless, cutting-edge, empower, leverage).
 */

export interface PartnerComparisonRow {
  id: 'clientflows' | 'agentos' | 'enterprise';
  label: string;
  amount: string;
  caption: string;
  note: string;
  /** Доля от максимальной выплаты для полосы сравнения, 0–1. */
  ratio: number;
  /** Главный чек лестницы: строка выделяется тёмной полосой. */
  highlight?: boolean;
}

export interface PartnerCopy {
  meta: { title: string; description: string };
  hero: {
    eyebrow: string;
    badge: string;
    title: string;
    lead: string;
    primaryCta: string;
    secondaryCta: string;
    bullets: string[];
  };
  calculator: {
    eyebrow: string;
    hint: string;
    tablistLabel: string;
    fixedNote: string;
    notes: Record<PartnerProductId, string>;
  };
  ladder: {
    eyebrow: string;
    comparisonEyebrow: string;
    comparisonHint: string;
    title: string;
    lead: string;
    badge: string;
    rows: PartnerComparisonRow[];
    footer: string;
    mathNote: string;
    entryNote: string;
    agentOsLink: { label: string; href: string };
    enterpriseLink: { label: string; href: string };
  };
  audience: {
    eyebrow: string;
    title: string;
    lead: string;
    items: { icon: 'agency' | 'consultant' | 'integrator'; title: string; text: string }[];
  };
  steps: {
    eyebrow: string;
    title: string;
    items: { num: string; title: string; text: string }[];
  };
  terms: {
    eyebrow: string;
    title: string;
    lead: string;
    window: { title: string; text: string };
    payout: { title: string; text: string };
    ratesEyebrow: string;
    ratesHint: string;
    levelColumn: string;
    rateColumn: string;
    timeline: { phase: string; title: string; text: string }[];
    scaleNote: string;
    rulesEyebrow: string;
    rules: string[];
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
  };
}

const COOKIE_DAYS = REFERRAL_COOKIE_MAX_AGE / (24 * 60 * 60);

const comparison = PARTNER_COMPARISON;
const cf = comparison.clientFlows;
const ao = comparison.agentOs;
const ent = comparison.enterprise;
const enterprisePayout = ent.payout;

/** Иллюстративный контракт вдвое больше минимального: $250,000 → $25,000. */
const biggerEnterprise = ent.price * 2.5;
const biggerEnterprisePayout = ent.payout * 2.5;

/** Русский и английский десятичный разделитель: 22,7 против 22.7. */
function decimal(value: number, lang: 'ru' | 'en'): string {
  const fixed = value.toFixed(1);
  return lang === 'en' ? fixed : fixed.replace('.', ',');
}

/** Полоса сравнения: доля от самой большой выплаты, 0–1. */
function barRatio(payout: number): number {
  return payout / enterprisePayout;
}

const clientFlowRow = {
  ru: {
    label: `${cf.count} Client Flows`,
    caption: `${formatUsd(cf.setupTotal)} за запуск + ${formatUsd(cf.monthlyTotal)}/мес`,
    note: 'Первый год, три клиента',
  },
  en: {
    label: `${cf.count} Client Flows`,
    caption: `${formatUsd(cf.setupTotal)} in setups + ${formatUsd(cf.monthlyTotal)}/mo`,
    note: 'Year one, three clients',
  },
};

const agentOsRow = {
  ru: { label: '1 пилот Agent OS', note: 'Разово, один клиент' },
  en: { label: '1 Agent OS pilot', note: 'One-time, one client' },
};

const enterpriseRow = {
  ru: {
    label: '1 Custom Architecture',
    caption: `от ${formatUsd(ent.price)} × ${ent.rate}%`,
    note: 'Разово, минимальный контракт',
  },
  en: {
    label: '1 Custom Architecture',
    caption: `from ${formatUsd(ent.price)} × ${ent.rate}%`,
    note: 'One-time, minimum contract',
  },
};

/** Сколько клиентов и пилотов нужно на выплату одного Enterprise-контракта. */
const enterpriseVsClients = {
  ru: decimal(comparison.enterpriseVsClientFlowClients, 'ru'),
  en: decimal(comparison.enterpriseVsClientFlowClients, 'en'),
};
const enterpriseVsPilots = {
  ru: decimal(comparison.enterpriseVsAgentOs, 'ru'),
  en: decimal(comparison.enterpriseVsAgentOs, 'en'),
};

const ladderRowClientFlows = (lang: 'ru' | 'en'): PartnerComparisonRow => ({
  id: 'clientflows',
  label: clientFlowRow[lang].label,
  amount: formatUsd(cf.total),
  caption: clientFlowRow[lang].caption,
  note: clientFlowRow[lang].note,
  ratio: barRatio(cf.total),
});

const ladderRowAgentOs = (lang: 'ru' | 'en'): PartnerComparisonRow => ({
  id: 'agentos',
  label: agentOsRow[lang].label,
  amount: formatUsd(ao.payout),
  caption: `${formatUsd(ao.price)} × ${ao.rate}%`,
  note: agentOsRow[lang].note,
  ratio: barRatio(ao.payout),
});

const ladderRowEnterprise = (lang: 'ru' | 'en'): PartnerComparisonRow => ({
  id: 'enterprise',
  label: enterpriseRow[lang].label,
  amount: formatUsd(ent.payout),
  caption: enterpriseRow[lang].caption,
  note: enterpriseRow[lang].note,
  ratio: barRatio(ent.payout),
  highlight: true,
});

const ladderMathNote = {
  ru: `Расчёт: 3 × (${formatUsd(cf.setupPerClient)} + 12 × ${formatUsd(
    cf.monthlyPerClient,
  )}) = ${formatUsd(cf.total)}. ${formatUsd(ao.price)} × ${ao.rate}% = ${formatUsd(
    ao.payout,
  )}. ${formatUsd(ent.price)} × ${ent.rate}% = ${formatUsd(ent.payout)}.`,
  en: `Math: 3 × (${formatUsd(cf.setupPerClient)} + 12 × ${formatUsd(
    cf.monthlyPerClient,
  )}) = ${formatUsd(cf.total)}. ${formatUsd(ao.price)} × ${ao.rate}% = ${formatUsd(
    ao.payout,
  )}. ${formatUsd(ent.price)} × ${ent.rate}% = ${formatUsd(ent.payout)}.`,
};

/** Доля ставок для буллетов героя и дисклеймера формы. */
const rateLine = {
  ru: `${cf.rate}% с Client Flow, ${ao.rate}% с пилота Agent OS и ${ent.rate}% с Custom Architecture`,
  en: `${cf.rate}% on Client Flow, ${ao.rate}% on the Agent OS pilot and ${ent.rate}% on Custom Architecture`,
};

export const PARTNER_COPY: Record<'ru' | 'en', PartnerCopy> = {
  ru: {
    meta: {
      title: `${formatUsd(enterprisePayout)} за Enterprise-внедрение — партнёрская программа mono.`,
      description: `Продавайте high-ticket AI-системы: ${rateLine.ru}. ${formatUsd(
        cf.setupPerClient,
      )} за запуск, ${formatUsd(cf.monthlyPerClient)}/мес, ${formatUsd(
        ao.payout,
      )} за пилот и ${formatUsd(ent.payout)} за контракт от ${formatUsd(
        ent.price,
      )}. Реферальная ссылка и cookie на ${COOKIE_DAYS} дней.`,
    },
    hero: {
      eyebrow: 'Партнёрская программа',
      badge: 'New: три уровня high-ticket',
      title: 'Продавайте AI-системы, а не виджеты',
      lead: `Партнёрская программа для веб-агентств и консультантов: ${rateLine.ru}. Одна Enterprise-сделка приносит ${formatUsd(
        enterprisePayout,
      )} — без вложений, без минимального порога и без ограничения по числу компаний.`,
      primaryCta: 'Стать партнёром',
      secondaryCta: 'Войти',
      bullets: [
        `${cf.rate}% с Client Flow`,
        `${ao.rate}% с пилота Agent OS`,
        `${ent.rate}% с Custom Architecture`,
        `Cookie на ${COOKIE_DAYS} дней`,
      ],
    },
    calculator: {
      eyebrow: 'Сколько это в деньгах',
      hint: 'Выберите продукт — покажем ставку и выплату по каждому уровню.',
      tablistLabel: 'Продукт партнёрской программы',
      fixedNote: 'Ставка фиксируется за клиентом и не меняется задним числом.',
      notes: {
        clientflow: `${formatUsd(cf.perClientYearOne)} за первый год с одного клиента: ${formatUsd(
          cf.setupPerClient,
        )} за запуск и ${formatUsd(cf.monthlyPerClient)} в месяц с подписки.`,
        agentos: `${formatUsd(ao.payout)} — разовая выплата с пилота ${formatUsd(
          ao.price,
        )}. Пилот — это вход в проект, а не вершина лестницы.`,
        enterprise: `${ent.rate}% от контракта от ${formatUsd(ent.price)}. Контракт на ${formatUsd(
          biggerEnterprise,
        )} приносит партнёру ${formatUsd(biggerEnterprisePayout)}.`,
      },
    },
    ladder: {
      eyebrow: 'Лестница продуктов',
      comparisonEyebrow: 'Сравнение дохода',
      comparisonHint: 'Три уровня в одной шкале: повторяющиеся начисления, разовый пилот и главный чек.',
      title: 'Client Flow — база, Agent OS — вход, Custom Architecture — главный чек',
      lead: 'Уровни платят по-разному: подписка Client Flow даёт повторяющиеся начисления, пилот Agent OS — разовую выплату, Enterprise-контракт — сумму, ради которой стоит искать крупных клиентов.',
      badge: '3 vs 1 vs 1',
      rows: [ladderRowClientFlows('ru'), ladderRowAgentOs('ru'), ladderRowEnterprise('ru')],
      footer: `Один Enterprise-контракт — ${formatUsd(
        enterprisePayout,
      )}. Столько же приносят ${enterpriseVsClients.ru} клиента Client Flow за первый год или ${enterpriseVsPilots.ru} пилота Agent OS.`,
      mathNote: ladderMathNote.ru,
      entryNote: `Пилот Agent OS — не вершина лестницы: он открывает доступ к Enterprise-бюджету клиента, а с ним и к выплате ${ent.rate}% с контракта.`,
      agentOsLink: { label: 'Agent OS', href: '/agent-os' },
      enterpriseLink: { label: 'Custom Architecture', href: '/enterprise' },
    },
    audience: {
      eyebrow: 'Кому подходит',
      title: 'Агентствам и консультантам, которые продают системы',
      lead: 'Если вы делаете сайты, внедряете CRM или консультируете бизнес — вы уже в комнате с решением. Продавайте не подписку на чат, а систему, которая закрывает поток клиентов и операции.',
      items: [
        {
          icon: 'agency',
          title: 'Веб-агентствам',
          text: `Сдаёте сайт — предложите Client Flow как следующий шаг: ${formatUsd(
            cf.setupPerClient,
          )} за запуск и ${formatUsd(
            cf.monthlyPerClient,
          )} в месяц с подписки. Крупному клиенту продаётся Agent OS, а дальше — Custom Architecture.`,
        },
        {
          icon: 'consultant',
          title: 'Консультантам',
          text: `Ведёте проекты по автоматизации — добавьте к рекомендации систему с разовой выплатой ${formatUsd(
            ao.payout,
          )} за пилот и ${formatUsd(ent.payout)} за Enterprise-контракт.`,
        },
        {
          icon: 'integrator',
          title: 'Интеграторам',
          text: 'Внедряете CRM и процессы — техническую часть берём на себя. Вы приводите клиента и фиксируете сделку, мы строим систему и платим долю.',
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
          text: `Ставка зависит от продукта: ${rateLine.ru}. В кабинете видно, сколько накоплено и сколько уже выплачено.`,
        },
      ],
    },
    terms: {
      eyebrow: 'Условия программы',
      title: 'Прозрачно и без мелкого шрифта',
      lead: 'Ставка фиксируется за клиентом в момент регистрации, поэтому изменения условий не затрагивают уже приведённых клиентов. Ретейнера в программе нет: партнёр получает долю с контракта и подписки.',
      window: { title: 'Окно атрибуции', text: `${COOKIE_DAYS} дней с перехода по ссылке.` },
      payout: { title: 'Минимальная выплата', text: 'Нет. Выплачиваем накопленное по запросу.' },
      ratesEyebrow: 'Ставки программы',
      ratesHint: 'Сводная таблица по трём продуктам.',
      levelColumn: 'Уровень',
      rateColumn: 'Ставка',
      timeline: [
        {
          phase: 'Сейчас',
          title: 'Три уровня',
          text: `Client Flow, пилот Agent OS и Custom Architecture — от повторяющихся начислений до ${formatUsd(
            ent.payout,
          )} с одного контракта.`,
        },
        {
          phase: 'Следующий уровень',
          title: 'AI-аудиты',
          text: 'Диагностика процессов и данных перед внедрением: отдельный продукт и своя ставка.',
        },
        {
          phase: 'Дальше',
          title: 'Голосовые агенты',
          text: 'Голосовые сценарии для продаж и поддержки: новый уровень и новый чек для партнёра.',
        },
      ],
      scaleNote:
        'Партнёрская сеть масштабируется. По мере запуска новых продуктов (AI-аудиты, голосовые агенты) в этой таблице появятся новые уровни.',
      rulesEyebrow: 'Правила программы',
      rules: [
        `${formatUsd(cf.setupPerClient)} за запуск Client Flow и ${formatUsd(
          cf.monthlyPerClient,
        )} в месяц, пока клиент платит.`,
        `${formatUsd(ao.payout)} за пилот Agent OS — разово, после закрытия этапа.`,
        `${formatUsd(ent.payout)} с одного контракта Custom Architecture от ${formatUsd(
          ent.price,
        )}.`,
        'Связка фиксируется при регистрации компании и не перепривязывается.',
        `Cookie хранит код ${COOKIE_DAYS} дней: возврат по прямой ссылке тоже засчитывается.`,
        'Выплата — вручную после подтверждения; самопривлечение и накрутка кликов исключают партнёра из программы.',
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
          q: 'Когда клиент считается моим?',
          a: 'В момент регистрации, если в cookie лежит ваш код (или клиент ввёл его вручную). После этого связка не меняется: клиент остаётся за партнёром, даже если позже перейдёт по чужой ссылке.',
        },
        {
          q: 'Как считается процент?',
          a: `Ставка зависит от продукта. Client Flow — ${cf.rate}% с запуска и подписки: ${formatUsd(
            cf.setupPrice,
          )} дают ${formatUsd(cf.setupPerClient)}, ${formatUsd(
            cf.monthlyPrice,
          )} в месяц дают ${formatUsd(cf.monthlyPerClient)}. Пилот Agent OS — ${
            ao.rate
          }%: ${formatUsd(ao.price)} дают ${formatUsd(ao.payout)}. Custom Architecture — ${
            ent.rate
          }%: контракт от ${formatUsd(ent.price)} даёт ${formatUsd(ent.payout)}.`,
        },
        {
          q: 'Когда и как платят?',
          a: 'Сумма копится в кабинете. Раз в месяц или по запросу мы сверяем начисления и отмечаем выплату в админке. Выплата за Client Flow приходит после запуска, за Agent OS и Custom Architecture — после закрытия этапа.',
        },
      ],
      contactText: 'Остались вопросы по условиям или выплатам?',
      contactLink: 'Написать в Telegram',
    },
  },
  en: {
    meta: {
      title: `Partner program — ${formatUsd(enterprisePayout)} per Enterprise deal`,
      description: `Sell high-ticket AI systems: ${rateLine.en}. ${formatUsd(
        cf.setupPerClient,
      )} per launch, ${formatUsd(cf.monthlyPerClient)}/mo, ${formatUsd(
        ao.payout,
      )} per pilot and ${formatUsd(ent.payout)} per contract from ${formatUsd(
        ent.price,
      )}. Referral link with a ${COOKIE_DAYS}-day cookie.`,
    },
    hero: {
      eyebrow: 'Partner program',
      badge: 'New: three high-ticket tiers',
      title: 'Sell AI systems, not widgets',
      lead: `A partner program for web agencies and consultants: ${rateLine.en}. One Enterprise deal pays ${formatUsd(
        enterprisePayout,
      )} — no fees, no minimum and no cap on the number of companies.`,
      primaryCta: 'Sign up',
      secondaryCta: 'Sign in',
      bullets: [
        `${cf.rate}% on Client Flow`,
        `${ao.rate}% on the Agent OS pilot`,
        `${ent.rate}% on Custom Architecture`,
        `${COOKIE_DAYS}-day cookie`,
      ],
    },
    calculator: {
      eyebrow: 'What it pays',
      hint: 'Pick a product to see the rate and payout for every contract.',
      tablistLabel: 'Partner program product',
      fixedNote: 'The rate is fixed to the client and never changes retroactively.',
      notes: {
        clientflow: `${formatUsd(cf.perClientYearOne)} from one client in year one: ${formatUsd(
          cf.setupPerClient,
        )} for the setup and ${formatUsd(cf.monthlyPerClient)} per month from the subscription.`,
        agentos: `${formatUsd(ao.payout)} one-time on a ${formatUsd(
          ao.price,
        )} pilot. The pilot is the entry into the account, not the top of the ladder.`,
        enterprise: `${ent.rate}% of a contract from ${formatUsd(
          ent.price,
        )}. A ${formatUsd(biggerEnterprise)} contract pays the partner ${formatUsd(
          biggerEnterprisePayout,
        )}.`,
      },
    },
    ladder: {
      eyebrow: 'The ladder',
      comparisonEyebrow: 'Payout comparison',
      comparisonHint: 'Three levels on one scale: recurring payouts, a one-time pilot and the big cheque.',
      title: 'Client Flow is the base, Agent OS is the entry, Custom Architecture is the payout',
      lead: 'Every level pays differently: the Client Flow subscription keeps paying, the Agent OS pilot pays once, and the Enterprise contract pays the number that makes large accounts worth chasing.',
      badge: '3 vs 1 vs 1',
      rows: [ladderRowClientFlows('en'), ladderRowAgentOs('en'), ladderRowEnterprise('en')],
      footer: `One Enterprise contract pays ${formatUsd(
        enterprisePayout,
      )}. That is ${enterpriseVsClients.en} Client Flow clients in year one or ${enterpriseVsPilots.en} Agent OS pilots.`,
      mathNote: ladderMathNote.en,
      entryNote: `The Agent OS pilot is not the top of the ladder: it opens the client’s Enterprise budget, and with it the ${ent.rate}% payout on the contract.`,
      agentOsLink: { label: 'Agent OS', href: '/en/agent-os' },
      enterpriseLink: { label: 'Custom Architecture', href: '/en/enterprise' },
    },
    audience: {
      eyebrow: 'Who it is for',
      title: 'Agencies and consultants who sell systems',
      lead: 'If you build websites, implement CRM or advise businesses, you are already in the room where the decision is made. Sell a system that runs the client flow and the operations, not another chat subscription.',
      items: [
        {
          icon: 'agency',
          title: 'Web agencies',
          text: `You ship the website — offer Client Flow as the next step: ${formatUsd(
            cf.setupPerClient,
          )} per launch and ${formatUsd(
            cf.monthlyPerClient,
          )}/mo from the subscription. Large accounts move up to Agent OS and then to Custom Architecture.`,
        },
        {
          icon: 'consultant',
          title: 'Consultants',
          text: `You run automation projects — add a system to the recommendation, with ${formatUsd(
            ao.payout,
          )} one-time on the pilot and ${formatUsd(ent.payout)} on the Enterprise contract.`,
        },
        {
          icon: 'integrator',
          title: 'Integrators',
          text: 'You implement CRM and processes — we do the engineering. You bring the client and close the deal, we build the system and pay your share.',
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
          text: `The rate depends on the product: ${rateLine.en}. The cabinet shows what is accrued and what is already paid out.`,
        },
      ],
    },
    terms: {
      eyebrow: 'Program terms',
      title: 'Clear terms, no fine print',
      lead: 'The rate is fixed to the client at signup, so changes to the terms never affect clients you already referred. There is no retainer in the program: the partner earns a share of the contract and the subscription.',
      window: { title: 'Attribution window', text: `${COOKIE_DAYS} days from the link click.` },
      payout: { title: 'Minimum payout', text: 'None. We pay out the accrued amount on request.' },
      ratesEyebrow: 'Program rates',
      ratesHint: 'A single table across the three products.',
      levelColumn: 'Level',
      rateColumn: 'Rate',
      timeline: [
        {
          phase: 'Now',
          title: 'Three tiers',
          text: `Client Flow, the Agent OS pilot and Custom Architecture — from recurring payouts to ${formatUsd(
            ent.payout,
          )} on a single contract.`,
        },
        {
          phase: 'Next',
          title: 'AI audits',
          text: 'Process and data diagnostics before implementation: a separate product with its own rate.',
        },
        {
          phase: 'Later',
          title: 'Voice agents',
          text: 'Voice scenarios for sales and support: a new tier and a new cheque for the partner.',
        },
      ],
      scaleNote:
        'The partner network keeps growing. As new products launch (AI audits, voice agents), new tiers appear in this table.',
      rulesEyebrow: 'Program rules',
      rules: [
        `${formatUsd(cf.setupPerClient)} per Client Flow launch and ${formatUsd(
          cf.monthlyPerClient,
        )}/mo while the client stays.`,
        `${formatUsd(ao.payout)} per Agent OS pilot, one-time, after the stage closes.`,
        `${formatUsd(ent.payout)} per Custom Architecture contract from ${formatUsd(ent.price)}.`,
        'The link is bound to the company at signup and is never reassigned.',
        `The cookie keeps the code for ${COOKIE_DAYS} days: a direct return still counts.`,
        'Payouts are manual after verification; self-referral and click farming remove the partner from the program.',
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
          q: 'When is a client mine?',
          a: 'At signup, if the cookie carries your code (or the client types it in). After that the link never changes: the client stays with you even if they later follow another link.',
        },
        {
          q: 'How is the percentage calculated?',
          a: `The rate depends on the product. Client Flow is ${cf.rate}% of the setup and the subscription: ${formatUsd(
            cf.setupPrice,
          )} pays ${formatUsd(cf.setupPerClient)}, ${formatUsd(
            cf.monthlyPrice,
          )}/mo pays ${formatUsd(cf.monthlyPerClient)}. The Agent OS pilot is ${
            ao.rate
          }%: ${formatUsd(ao.price)} pays ${formatUsd(ao.payout)}. Custom Architecture is ${
            ent.rate
          }%: a contract from ${formatUsd(ent.price)} pays ${formatUsd(ent.payout)}.`,
        },
        {
          q: 'When and how do payouts work?',
          a: 'The amount accrues in the cabinet. Once a month or on request we verify the accruals and mark the payout in the admin panel. Client Flow pays after launch, Agent OS and Custom Architecture — after the stage closes.',
        },
      ],
      contactText: 'Still have questions about the terms or payouts?',
      contactLink: 'Message on Telegram',
    },
  },
};
