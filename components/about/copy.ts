/**
 * Copy for the /about founder page, per locale.
 *
 * RU is the canonical page at /about, EN lives at /en/about. The manifesto
 * strings are approved verbatim copy: a redesign touches styles, not promises.
 * CTA labels live here rather than as JSX literals because "Написать лично →" /
 * "Message me directly →" are the client-approved exception to the two-word
 * button rule (scripts/check-button-labels.mjs scans JSX literals only).
 *
 * The name and the role are language-neutral: they are set in small uppercase
 * Latin so the identity block reads the same on both pages.
 */

import { TELEGRAM } from '@/lib/header-nav';

export type AboutLang = 'ru' | 'en';

/**
 * Identity line under the portrait. Re-exported from `lib/founder` so the
 * /agent-os founder block signs itself with the exact same name and role.
 */
export { FOUNDER_NAME, FOUNDER_ROLE } from '@/lib/founder';

export interface AboutCopy {
  meta: {
    title: string;
    description: string;
  };
  hero: {
    /**
     * The H1 is split at the comma so the second clause can use the muted tone.
     * Rendered as `titleLead + ' ' + titleTail`, identical to the source copy.
     */
    titleLead: string;
    titleTail: string;
    subtext: string;
    cta: string;
    ctaHref: string;
    photoAlt: string;
  };
  philosophy: {
    label: string;
    title: string;
    /** Clause before the colon — emphasised in ink, the rest stays muted. */
    lead: string;
    body: string;
  };
  principles: {
    label: string;
    title: string;
    items: ReadonlyArray<{ title: string; body: string }>;
  };
  finalCta: {
    title: string;
    cta: string;
    ctaHref: string;
  };
}

const EN: AboutCopy = {
  meta: {
    title: 'Artem Tokovinin — Founder & AI Engineer',
    description:
      'The mono. founder manifesto: AI systems that print money, not chatbots that waste tokens. Architecture over models, design as engineering, ROI over hype.',
  },
  hero: {
    titleLead: 'I build AI systems that print money,',
    titleTail: 'not chatbots that waste tokens.',
    subtext:
      'I personally architect and build everything for your business. From workflow audit to secure database writes.',
    cta: 'Message me directly →',
    ctaHref: TELEGRAM,
    photoAlt: 'Artem Tokovinin, founder and AI engineer at mono.',
  },
  philosophy: {
    label: 'Philosophy',
    title: 'Why I do this',
    lead: '95% of companies implement AI wrong:',
    body:
      'they buy the tool, then look for a problem to solve. I do the opposite. First, we find the leaks in your business, then I write deterministic code to fix them. The LLM is just a translator. The architecture does the work.',
  },
  principles: {
    label: 'Principles',
    title: 'How I work.',
    items: [
      {
        title: 'Architecture > Models',
        body:
          "LLMs hallucinate. Hard code doesn't. Critical actions always run on deterministic logic.",
      },
      {
        title: 'Design-led Engineering',
        body:
          "UX is not just pretty buttons. It's the premium experience that raises trust in your product and its price.",
      },
      {
        title: 'Zero Middlemen',
        body:
          'You talk directly to the architect who writes the code. No account managers, no meaning lost in translation.',
      },
      {
        title: 'ROI Driven',
        body:
          "I don't measure success in generated tokens. I measure it in hours saved and leads captured.",
      },
    ],
  },
  finalCta: {
    title: 'Want to work together?',
    cta: 'Message me directly →',
    ctaHref: TELEGRAM,
  },
};

const RU: AboutCopy = {
  meta: {
    title: 'Артем Токовинин — основатель и AI-инженер',
    description:
      'Манифест основателя mono. — AI-системы, которые приносят прибыль, а не головную боль. Архитектура важнее моделей, дизайн — часть инженерии, ROI важнее хайпа.',
  },
  hero: {
    titleLead: 'Создаю AI-системы, которые приносят прибыль,',
    titleTail: 'а не головную боль.',
    subtext:
      'Настраиваю всё лично под ваш бизнес. От аудита процессов до безопасной записи в вашу базу данных.',
    cta: 'Написать лично →',
    ctaHref: TELEGRAM,
    photoAlt: 'Артем Токовинин, основатель и AI-инженер mono.',
  },
  philosophy: {
    label: 'Философия',
    title: 'Почему я делаю то, что делаю',
    lead: '95% компаний внедряют ИИ неправильно:',
    body:
      'они покупают инструменты, а потом ищут, куда их прикрутить. Я работаю наоборот. Сначала мы находим утечки в вашем бизнесе, а затем я пишу детерминированный код, который эти утечки закрывает. Нейросеть — это лишь переводчик. Работу выполняет архитектура.',
  },
  principles: {
    label: 'Принципы',
    title: 'Как я работаю.',
    items: [
      {
        title: 'Архитектура > Модели',
        body:
          'LLM галлюцинируют. Жесткий код — нет. Критические действия всегда выполняет детерминированная логика.',
      },
      {
        title: 'Дизайн как часть инженерии',
        body:
          'UX — это не просто красивые кнопки. Это премиальный опыт, который повышает доверие к вашему продукту и цену.',
      },
      {
        title: 'Без посредников',
        body:
          'Вы общаетесь напрямую с архитектором, который пишет код. Никаких менеджеров и потери смысла в ТЗ.',
      },
      {
        title: 'Фокус на ROI',
        body:
          'Я не измеряю успех в сгенерированных токенах. Я измеряю его в сэкономленных часах и пойманных заявках.',
      },
    ],
  },
  finalCta: {
    title: 'Хотите работать вместе?',
    cta: 'Написать лично →',
    ctaHref: TELEGRAM,
  },
};

const COPY: Record<AboutLang, AboutCopy> = { ru: RU, en: EN };

export function aboutCopy(lang: AboutLang): AboutCopy {
  return COPY[lang];
}
