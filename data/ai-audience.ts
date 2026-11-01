/**
 * AI Audience — продукт для сегментов и портретов аудитории.
 *
 * Один продукт продаётся трём сегментам, поэтому тексты и тарифы лежат в одном
 * типизированном словаре: RU-страница `/ai-audience` и её EN-двойник
 * `/en/ai-audience` рендерятся из одного набора. Если цена или лимит меняются,
 * они меняются здесь, а не в разметке — иначе на странице и в документации
 * снова появятся разные цифры.
 *
 * Правила, которые держат этот файл честным:
 *  - бесплатный тариф — это не trial: 1 проект, 1 пользователь, 3 сегмента,
 *    500 профилей в месяц. Срок не ограничен, карта не нужна;
 *  - у платных тарифов нет выдуманных цен: «По запросу» / «On request». Точная
 *    смета называется после созвона, как на /concierge и /enterprise;
 *  - EN-словарь не содержит кириллицы: tests/ai-audience.test.mts это проверяет;
 *  - подписи кнопок — не длиннее двух слов (docs/ui/RULES.md §1).
 */

export type AiAudienceLang = 'ru' | 'en';

/** Ключ тарифа он же ключ для проверок: free / mid-market / enterprise. */
export type AiAudiencePlanId = 'free' | 'mid-market' | 'enterprise';

export interface AiAudiencePlan {
  id: AiAudiencePlanId;
  /** Кому продаём: «Малый бизнес» и т. д. — подпись над названием тарифа. */
  audience: string;
  /** Название тарифа; «Free» — единственный тариф без счёта. */
  name: string;
  /** Цена одной строкой: «Бесплатно» или «По запросу». */
  price: string;
  /** Уточнение под ценой: «Навсегда», «Лимиты под ваш поток». */
  priceNote: string;
  /** Что входит: 5 пунктов, чтобы карточка не превращалась в прайс-лист. */
  features: readonly string[];
  cta: string;
  href: string;
  /** Средняя карточка с рамкой темнее; сейчас не используется, поле на будущее. */
  popular?: boolean;
}

export interface AiAudienceCopy {
  meta: {
    title: string;
    description: string;
  };
  hero: {
    eyebrow: string;
    title: string;
    lead: string;
    primaryCta: string;
    primaryHref: string;
    secondaryCta: string;
    secondaryHref: string;
    note: string;
    chips: readonly string[];
    /**
     * Декоративный пример сегментов в правой колонке hero. Это не данные
     * клиента: подпись под карточкой прямо говорит «демо-данные».
     */
    mockup: {
      label: string;
      note: string;
      segments: readonly { label: string; count: string; width: number }[];
    };
  };
  problem: {
    label: string;
    title: string;
    items: readonly string[];
  };
  features: {
    label: string;
    title: string;
    lead: string;
    items: readonly { title: string; desc: string }[];
  };
  how: {
    label: string;
    title: string;
    lead: string;
    steps: readonly { num: string; title: string; desc: string }[];
  };
  pricing: {
    label: string;
    title: string;
    lead: string;
    footnote: string;
    plans: readonly AiAudiencePlan[];
  };
  security: {
    label: string;
    title: string;
    lead: string;
    items: readonly string[];
  };
  faq: {
    label: string;
    title: string;
    items: readonly { q: string; a: string }[];
  };
  finalCta: {
    title: string;
    lead: string;
    primary: string;
    primaryHref: string;
    secondary: string;
    secondaryHref: string;
  };
}

const RU: AiAudienceCopy = {
  meta: {
    title: 'AI Audience — сегменты и портреты клиентов из ваших данных',
    description:
      'AI Audience собирает данные из сайта, CRM и диалогов, строит сегменты и портреты клиентов и помогает запускать кампании. Бесплатно для малого бизнеса.',
  },
  hero: {
    eyebrow: '/ AI Audience',
    title: 'AI Audience: сегменты и портреты из ваших данных',
    lead: 'Собираем данные из сайта, CRM и диалогов, строим сегменты и портреты клиентов, помогаем запускать кампании и измерять результат. Бесплатно для малого бизнеса.',
    primaryCta: 'Начать бесплатно',
    primaryHref: '/register',
    secondaryCta: 'Смотреть тарифы',
    secondaryHref: '#pricing',
    note: 'Без карты. Бесплатный тариф не пробный: 1 проект, 1 пользователь, 3 сегмента и 500 профилей в месяц.',
    chips: ['Бесплатно для малого бизнеса', 'Платные планы для среднего и крупного'],
    mockup: {
      label: 'Пример сегментов',
      note: 'Демо-данные, не клиентский проект.',
      segments: [
        { label: 'Новые клиенты', count: '1 240', width: 78 },
        { label: 'Повторные покупки', count: '860', width: 54 },
        { label: 'Спящие', count: '2 300', width: 92 },
        { label: 'B2B', count: '410', width: 26 },
      ],
    },
  },
  problem: {
    label: '/ Задача',
    title: 'Аудитория есть у всех. Понимания — у немногих.',
    items: [
      'Данные разбросаны по сайту, CRM и перепискам — цельной картины нет.',
      'Сегменты собираются вручную и устаревают к следующей кампании.',
      'Портреты клиентов пишутся на интуиции, поэтому кампании бьют мимо.',
    ],
  },
  features: {
    label: '/ Возможности',
    title: 'От сырых данных до готовых сегментов',
    lead: 'AI Audience не заменяет CRM — он собирает из неё понятную картину аудитории и доводит её до действия.',
    items: [
      {
        title: 'Сбор данных',
        desc: 'Сайт, CRM, выгрузки и диалоги — в одном рабочем пространстве.',
      },
      {
        title: 'Сегменты и портреты',
        desc: 'AI группирует клиентов по поведению и объясняет, чем группы отличаются.',
      },
      {
        title: 'Активация',
        desc: 'Сегмент выгружается в кампанию или CRM; результат видно в отчёте.',
      },
      {
        title: 'Контроль данных',
        desc: 'Доступы, история изменений и выгрузка — данные остаются вашими.',
      },
    ],
  },
  how: {
    label: '/ Как это работает',
    title: 'Три шага до первого сегмента',
    lead: 'Без внедрения на месяцы: первый сегмент можно собрать в тот же день, когда подключили источник.',
    steps: [
      {
        num: '01',
        title: 'Подключите данные',
        desc: 'Создайте проект и добавьте источник: сайт, CSV или CRM. Для платных планов доступны интеграции и API.',
      },
      {
        num: '02',
        title: 'Соберите сегменты',
        desc: 'AI предлагает группы и портреты; вы подтверждаете, правите или добавляете свои правила.',
      },
      {
        num: '03',
        title: 'Запустите и измерьте',
        desc: 'Выгрузите сегмент в кампанию и сравните результат с базовой линией.',
      },
    ],
  },
  pricing: {
    label: '/ Тарифы',
    title: 'Бесплатно для SMB. Платно для роста.',
    lead: 'Один продукт, три уровня доступа: от самостоятельного старта до выделенного контура.',
    footnote:
      'Платные тарифы считаем под ваш поток данных: точную смету называем после короткого созвона.',
    plans: [
      {
        id: 'free',
        audience: 'Малый бизнес',
        name: 'AI Audience Free',
        price: 'Бесплатно',
        priceNote: 'Навсегда',
        features: [
          '1 проект',
          '1 пользователь',
          '3 сегмента',
          '500 профилей в месяц',
          'Базовые портреты и экспорт',
        ],
        cta: 'Начать бесплатно',
        href: '/register',
      },
      {
        id: 'mid-market',
        audience: 'Средний бизнес',
        name: 'AI Audience Mid-Market',
        price: 'По запросу',
        priceNote: 'Лимиты под ваш поток',
        features: [
          'Интеграции с CRM и 1С',
          'Командный доступ',
          'AI-портреты и кампании',
          'Настраиваемые лимиты',
          'Приоритетная поддержка',
        ],
        cta: 'Обсудить',
        href: '/contact',
      },
      {
        id: 'enterprise',
        audience: 'Крупный бизнес',
        name: 'AI Audience Enterprise',
        price: 'По запросу',
        priceNote: 'Выделенный контур',
        features: [
          'Изоляция данных',
          'Контроль доступа и роли',
          'SLA и выделенная поддержка',
          'Кастомные источники и модели',
          'Аудит и выгрузка',
        ],
        cta: 'Обсудить',
        href: '/contact',
      },
    ],
  },
  security: {
    label: '/ Данные',
    title: 'Данные остаются вашими',
    lead: 'Работаем с данными, к которым вы дали доступ, и не обучаем на них публичные модели.',
    items: [
      'Не обучаем модели на данных клиента.',
      'Доступ по ролям и история изменений.',
      'Выгрузка и удаление по запросу.',
      'Выделенный контур для Enterprise.',
    ],
  },
  faq: {
    label: '/ FAQ',
    title: 'Коротко о главном',
    items: [
      {
        q: 'Что входит в бесплатный тариф?',
        a: '1 проект, 1 пользователь, 3 сегмента и 500 профилей в месяц. Этого хватает, чтобы собрать первые сегменты и проверить подход.',
      },
      {
        q: 'Бесплатный тариф — это пробный период?',
        a: 'Нет. Бесплатный тариф бессрочный и не требует карты. Платные планы нужны, когда растёт объём данных или команда.',
      },
      {
        q: 'Откуда берутся данные?',
        a: 'Из сайта, CSV, CRM и диалогов — только из источников, которые вы подключили и разрешили.',
      },
      {
        q: 'Как перейти на платный тариф?',
        a: 'Напишите нам: обсудим объём, интеграции и лимиты, затем выставим счёт. Автоматической оплаты на странице пока нет.',
      },
      {
        q: 'Обучаете ли вы модели на наших данных?',
        a: 'Нет. Данные используются для сегментов и портретов внутри вашего проекта, а не для обучения публичных моделей.',
      },
      {
        q: 'Можно ли выгрузить сегменты?',
        a: 'Да, на всех тарифах есть экспорт; на платных доступны API и интеграции.',
      },
    ],
  },
  finalCta: {
    title: 'Соберите первый сегмент сегодня',
    lead: 'Начните с бесплатного тарифа или обсудите контур для среднего и крупного бизнеса.',
    primary: 'Начать бесплатно',
    primaryHref: '/register',
    secondary: 'Обсудить',
    secondaryHref: '/contact',
  },
};

const EN: AiAudienceCopy = {
  meta: {
    title: 'AI Audience — customer segments and personas from your data',
    description:
      'AI Audience collects data from your website, CRM and conversations, builds customer segments and personas, and helps launch campaigns. Free for small business.',
  },
  hero: {
    eyebrow: '/ AI Audience',
    title: 'AI Audience: segments and personas from your own data',
    lead: 'We collect data from your website, CRM and conversations, build customer segments and personas, and help you launch campaigns and measure the result. Free for small business.',
    primaryCta: 'Start free',
    primaryHref: '/register',
    secondaryCta: 'View pricing',
    secondaryHref: '#pricing',
    note: 'No card required. The free tier is not a trial: 1 project, 1 user, 3 segments and 500 profiles per month.',
    chips: ['Free for small business', 'Paid plans for mid-market and enterprise'],
    mockup: {
      label: 'Segment example',
      note: 'Demo data, not a client project.',
      segments: [
        { label: 'New customers', count: '1,240', width: 78 },
        { label: 'Repeat buyers', count: '860', width: 54 },
        { label: 'Dormant', count: '2,300', width: 92 },
        { label: 'B2B', count: '410', width: 26 },
      ],
    },
  },
  problem: {
    label: '/ The problem',
    title: 'Everyone has an audience. Few understand it.',
    items: [
      'Data is scattered across the website, CRM and conversations — there is no single picture.',
      'Segments are built by hand and go stale before the next campaign.',
      'Personas are based on intuition, so campaigns miss the mark.',
    ],
  },
  features: {
    label: '/ What it does',
    title: 'From raw data to ready segments',
    lead: 'AI Audience does not replace your CRM — it turns it into a clear picture of your audience and carries it through to action.',
    items: [
      {
        title: 'Data collection',
        desc: 'Website, CRM, exports and conversations in one workspace.',
      },
      {
        title: 'Segments and personas',
        desc: 'AI groups customers by behaviour and explains how the groups differ.',
      },
      {
        title: 'Activation',
        desc: 'Export a segment to a campaign or CRM and see the result in a report.',
      },
      {
        title: 'Data control',
        desc: 'Access, change history and export — your data stays yours.',
      },
    ],
  },
  how: {
    label: '/ How it works',
    title: 'Three steps to your first segment',
    lead: 'No months-long rollout: the first segment can be built the same day you connect a source.',
    steps: [
      {
        num: '01',
        title: 'Connect your data',
        desc: 'Create a project and add a source: website, CSV or CRM. Paid plans include integrations and API access.',
      },
      {
        num: '02',
        title: 'Build segments',
        desc: 'AI suggests groups and personas; you confirm, edit or add your own rules.',
      },
      {
        num: '03',
        title: 'Activate and measure',
        desc: 'Export the segment to a campaign and compare the result with your baseline.',
      },
    ],
  },
  pricing: {
    label: '/ Pricing',
    title: 'Free for SMB. Paid for growth.',
    lead: 'One product, three levels of access: from a self-serve start to a dedicated environment.',
    footnote:
      'Paid plans are scoped to your data volume: we confirm the exact quote after a short call.',
    plans: [
      {
        id: 'free',
        audience: 'Small business',
        name: 'AI Audience Free',
        price: 'Free',
        priceNote: 'Forever',
        features: [
          '1 project',
          '1 user',
          '3 segments',
          '500 profiles per month',
          'Basic personas and export',
        ],
        cta: 'Start free',
        href: '/register',
      },
      {
        id: 'mid-market',
        audience: 'Mid-market',
        name: 'AI Audience Mid-Market',
        price: 'On request',
        priceNote: 'Limits that fit your volume',
        features: [
          'CRM and 1C integrations',
          'Team access',
          'AI personas and campaigns',
          'Configurable limits',
          'Priority support',
        ],
        cta: 'Discuss',
        href: '/contact',
      },
      {
        id: 'enterprise',
        audience: 'Enterprise',
        name: 'AI Audience Enterprise',
        price: 'On request',
        priceNote: 'Dedicated environment',
        features: [
          'Data isolation',
          'Access control and roles',
          'SLA and dedicated support',
          'Custom sources and models',
          'Audit and export',
        ],
        cta: 'Discuss',
        href: '/contact',
      },
    ],
  },
  security: {
    label: '/ Data',
    title: 'Your data stays yours',
    lead: 'We work with the data you grant access to and do not train public models on it.',
    items: [
      'No model training on client data.',
      'Role-based access and change history.',
      'Export and deletion on request.',
      'A dedicated environment for Enterprise.',
    ],
  },
  faq: {
    label: '/ FAQ',
    title: 'The short version',
    items: [
      {
        q: 'What is included in the free tier?',
        a: '1 project, 1 user, 3 segments and 500 profiles per month. That is enough to build your first segments and test the approach.',
      },
      {
        q: 'Is the free tier a trial?',
        a: 'No. The free tier has no end date and does not require a card. Paid plans are for larger data volumes or teams.',
      },
      {
        q: 'Where does the data come from?',
        a: 'From your website, CSV, CRM and conversations — only from the sources you connect and allow.',
      },
      {
        q: 'How do I move to a paid plan?',
        a: 'Write to us: we will discuss volume, integrations and limits, then send an invoice. There is no automatic checkout on this page yet.',
      },
      {
        q: 'Do you train models on our data?',
        a: 'No. Data is used for segments and personas inside your project, not for training public models.',
      },
      {
        q: 'Can I export segments?',
        a: 'Yes, export is available on every plan; paid plans include API access and integrations.',
      },
    ],
  },
  finalCta: {
    title: 'Build your first segment today',
    lead: 'Start free or talk to us about a setup for mid-market and enterprise.',
    primary: 'Start free',
    primaryHref: '/register',
    secondary: 'Discuss',
    secondaryHref: '/contact',
  },
};

/** RU — канонический язык, EN — двойник под /en/ai-audience. */
export const AI_AUDIENCE: Record<AiAudienceLang, AiAudienceCopy> = { ru: RU, en: EN };

export function aiAudienceCopy(lang: AiAudienceLang): AiAudienceCopy {
  return AI_AUDIENCE[lang];
}
