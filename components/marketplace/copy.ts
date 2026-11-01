/**
 * Copy for the Agent Marketplace smoke-test landing (RU / EN).
 *
 * Every visible string of `/marketplace` and `/en/marketplace` lives here so the
 * two locales cannot drift: the page is English-first and the Russian route is
 * the same structure with a translated dictionary. The client-side waitlist form
 * imports the same dictionary instead of receiving copy as props — functions are
 * not serializable across the server/client boundary.
 *
 * Product names (Sales Agent, HR Agent, Support Agent) stay English in both
 * locales: they are product names, not interface copy.
 */

export type MarketplaceLang = 'ru' | 'en';

export type AgentIcon = 'sales' | 'hr' | 'support';

export interface MarketplaceAgentCard {
  icon: AgentIcon;
  category: string;
  name: string;
  desc: string;
  points: readonly string[];
  status: string;
}

export interface MarketplaceStep {
  num: string;
  title: string;
  text: string;
}

export interface WaitlistCopy {
  label: string;
  placeholder: string;
  submit: string;
  sending: string;
  hint: string;
  invalid: string;
  failed: string;
  serviceDown: string;
  successTitle: string;
  successText: (email: string) => string;
  changeEmail: string;
}

export interface MarketplaceCopy {
  meta: {
    title: string;
    description: string;
  };
  hero: {
    badge: string;
    title: string;
    titleMuted: string;
    subtext: string;
    primary: string;
    secondary: string;
    note: string;
    mock: {
      label: string;
      search: string;
      status: string;
      footer: string;
    };
  };
  agents: {
    eyebrow: string;
    title: string;
    lead: string;
    cards: readonly MarketplaceAgentCard[];
  };
  steps: {
    eyebrow: string;
    title: string;
    lead: string;
    items: readonly MarketplaceStep[];
  };
  waitlist: {
    eyebrow: string;
    title: string;
    lead: string;
    points: readonly string[];
    note: string;
  };
  form: WaitlistCopy;
}

const COPY: Record<MarketplaceLang, MarketplaceCopy> = {
  ru: {
    meta: {
      title: 'Магазин AI-агентов',
      description:
        'Готовые AI-агенты для продаж, HR и поддержки: подключаются как приложения, без сборки с нуля. Оставьте email — пришлём приглашение, когда откроем каталог.',
    },
    hero: {
      badge: 'Бета · лист ожидания',
      title: 'Магазин AI-агентов.',
      titleMuted: 'Не собирайте с нуля.',
      subtext:
        'Готовые агенты для вашего бизнеса: подключаются как приложения и запускаются в тот же день.',
      primary: 'Занять место',
      secondary: 'Смотреть агентов',
      note: 'Первые три агента уже в каталоге. Доступ — по приглашению.',
      mock: {
        label: 'Каталог',
        search: 'Найти агента',
        status: 'Скоро',
        footer: '3 агента · доступ по приглашению',
      },
    },
    agents: {
      eyebrow: '/ Каталог',
      title: 'Первые три агента.',
      lead: 'Собираем то, что чаще всего просят у студии. Каталог откроется по приглашениям — ниже то, что уже в работе.',
      cards: [
        {
          icon: 'sales',
          category: 'Продажи',
          name: 'Sales Agent',
          desc: 'Квалифицирует входящие лиды, отвечает на вопросы и назначает встречи.',
          points: ['Скоринг по вашим критериям', 'Пишет в CRM и Telegram', 'Работает на сайте и в чате'],
          status: 'Скоро',
        },
        {
          icon: 'hr',
          category: 'HR',
          name: 'HR Agent',
          desc: 'Разбирает резюме, задаёт первичные вопросы и собирает фидбек по кандидатам.',
          points: ['Сортировка резюме по вакансии', 'Первичный скрининг в чате', 'Сводка для рекрутера'],
          status: 'Скоро',
        },
        {
          icon: 'support',
          category: 'Поддержка',
          name: 'Support Agent',
          desc: 'Отвечает клиентам по вашей базе знаний и передаёт сложное человеку.',
          points: ['Первая линия 24/7', 'Эскалация сложных тикетов', 'Отчёт по частым вопросам'],
          status: 'Скоро',
        },
      ],
    },
    steps: {
      eyebrow: '/ Как это работает',
      title: 'Три шага до запуска.',
      lead: 'Без разработки и интеграций на старте.',
      items: [
        {
          num: '01',
          title: 'Оставьте email',
          text: 'Напишем, когда каталог откроется, и пришлём приглашение.',
        },
        {
          num: '02',
          title: 'Выберите агента',
          text: 'Настройте под свою базу знаний и процессы — без разработки.',
        },
        {
          num: '03',
          title: 'Подключите каналы',
          text: 'Сайт, Telegram, CRM. Агент работает, вы видите отчёты.',
        },
      ],
    },
    waitlist: {
      eyebrow: '/ Ранний доступ',
      title: 'Ранний доступ.',
      lead: 'Открываем каталог по приглашениям. Оставьте email — напишем один раз, когда будет доступ.',
      points: ['Приглашение на почту', 'Доступ к каталогу', 'Поможем с настройкой'],
      note: 'Никакого спама: пишем только по делу и не передаём адрес третьим лицам.',
    },
    form: {
      label: 'Email для приглашения',
      placeholder: 'you@company.com',
      submit: 'Занять место',
      sending: 'Отправляем',
      hint: 'Одно письмо. Без рассылок и передачи адреса.',
      invalid: 'Проверьте адрес — в нём опечатка.',
      failed: 'Не удалось записать. Попробуйте ещё раз.',
      serviceDown: 'Сервис временно недоступен.',
      successTitle: 'Вы в списке',
      successText: (email) => `Напишем на ${email}, когда откроем каталог.`,
      changeEmail: 'Указать email',
    },
  },
  en: {
    meta: {
      title: 'AI Agent Marketplace',
      description:
        'Ready-made AI agents for sales, HR and support — installed like apps, without building from scratch. Leave your email and get an invitation when the catalog opens.',
    },
    hero: {
      badge: 'Beta · waitlist',
      title: 'AI Agent Marketplace.',
      titleMuted: "Don't build from scratch.",
      subtext:
        'Plug and play agents for your business — installed like apps and live the same day.',
      primary: 'Join waitlist',
      secondary: 'Browse agents',
      note: 'The first three agents are already in the catalog. Access by invitation.',
      mock: {
        label: 'Catalog',
        search: 'Find an agent',
        status: 'Soon',
        footer: '3 agents · invitation only',
      },
    },
    agents: {
      eyebrow: '/ Catalog',
      title: 'The first three agents.',
      lead: 'We are building what businesses ask for most. The catalog opens by invitation — here is what is already in progress.',
      cards: [
        {
          icon: 'sales',
          category: 'Sales',
          name: 'Sales Agent',
          desc: 'Qualifies inbound leads, answers questions and books meetings.',
          points: ['Scoring against your criteria', 'Writes to CRM and Telegram', 'Works on the site and in chat'],
          status: 'Soon',
        },
        {
          icon: 'hr',
          category: 'HR',
          name: 'HR Agent',
          desc: 'Screens CVs, asks first-round questions and collects interviewer feedback.',
          points: ['CV sorting by role', 'First-round chat screening', 'Summary for the recruiter'],
          status: 'Soon',
        },
        {
          icon: 'support',
          category: 'Support',
          name: 'Support Agent',
          desc: 'Answers customers from your knowledge base and hands complex cases to a human.',
          points: ['24/7 first line', 'Escalates complex tickets', 'Report on recurring questions'],
          status: 'Soon',
        },
      ],
    },
    steps: {
      eyebrow: '/ How it works',
      title: 'Three steps to launch.',
      lead: 'No development or integrations at the start.',
      items: [
        {
          num: '01',
          title: 'Leave your email',
          text: 'We will write when the catalog opens and send an invitation.',
        },
        {
          num: '02',
          title: 'Pick an agent',
          text: 'Configure it around your knowledge base and processes — no code.',
        },
        {
          num: '03',
          title: 'Connect channels',
          text: 'Website, Telegram, CRM. The agent works, you see the reports.',
        },
      ],
    },
    waitlist: {
      eyebrow: '/ Early access',
      title: 'Early access.',
      lead: 'We are opening the catalog by invitation. Leave your email — we will write once when access is ready.',
      points: ['Invitation by email', 'Access to the catalog', 'Help with setup'],
      note: 'No spam: we only write when it matters and never share your address.',
    },
    form: {
      label: 'Email for an invitation',
      placeholder: 'you@company.com',
      submit: 'Join waitlist',
      sending: 'Sending',
      hint: 'One email. No newsletter, no sharing your address.',
      invalid: 'Check the address — there is a typo in it.',
      failed: 'Could not save your spot. Please try again.',
      serviceDown: 'The service is temporarily unavailable.',
      successTitle: 'You are on the list',
      successText: (email) => `We will write to ${email} when the catalog opens.`,
      changeEmail: 'Change email',
    },
  },
};

export function marketplaceCopy(lang: MarketplaceLang): MarketplaceCopy {
  return lang === 'en' ? COPY.en : COPY.ru;
}
