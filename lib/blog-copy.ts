import type { BlogLang } from './blog-types';

/**
 * Тексты блога на двух языках.
 *
 * Копия лежит рядом с типами, а не в компонентах: страницы /blog и /en/blog —
 * обёртки над одними и теми же компонентами, и вся разница между ними должна
 * быть здесь. Иначе при правке одной фразы её забывают во второй копии.
 */

export interface BlogCopy {
  /** Подпись над заголовком списка. */
  label: string;
  indexTitle: string;
  indexLead: string;
  emptyText: string;
  emptyCta: { label: string; href: string; external?: boolean };
  /** «5 мин чтения». */
  readingTime: (minutes: number) => string;
  /** Локаль для toLocaleDateString. */
  dateLocale: string;
  backToList: string;
  relatedTitle: string;
  articleCta: {
    title: string;
    text: string;
    primary: { label: string; href: string; external?: boolean };
    secondary?: { label: string; href: string; external?: boolean };
  };
  /** Подпись под заголовком статьи. */
  byLabel: string;
}

const DEMO_URL = 'https://mono-79im.onrender.com/demo/dental-house/';
const TELEGRAM_URL = 'https://t.me/ortamy';

export const BLOG_COPY: Record<BlogLang, BlogCopy> = {
  ru: {
    label: 'Блог',
    indexTitle: 'Заметки и кейсы',
    indexLead: 'Реальный опыт: цены, сроки, ошибки и решения. Без воды.',
    emptyText: 'Скоро здесь появятся статьи',
    emptyCta: { label: 'Записаться на аудит', href: '/audit/' },
    readingTime: (minutes) => `${minutes} мин чтения`,
    dateLocale: 'ru-RU',
    backToList: '← Все статьи',
    relatedTitle: 'Похожие статьи',
    articleCta: {
      title: 'Нужен сайт под ваш бизнес?',
      text: 'Разберём задачу и предложим решение. Бесплатный аудит за 15 минут.',
      primary: { label: 'Записаться на аудит', href: '/audit' },
    },
    byLabel: 'Автор',
  },
  en: {
    label: 'Blog',
    indexTitle: 'Playbooks, not think-pieces',
    indexLead:
      'How AI concierges recover missed leads and bookings — with numbers, scripts and setup steps you can copy.',
    emptyText: 'Articles are on the way',
    emptyCta: { label: 'Try the live demo', href: DEMO_URL, external: true },
    readingTime: (minutes) => `${minutes} min read`,
    dateLocale: 'en-US',
    backToList: '← All articles',
    relatedTitle: 'Related articles',
    articleCta: {
      title: 'Want an AI concierge on your site?',
      text: 'Talk to the live demo, or message us and we will scope it for your business.',
      primary: { label: 'Open the live demo', href: DEMO_URL, external: true },
      secondary: { label: 'Message on Telegram', href: TELEGRAM_URL, external: true },
    },
    byLabel: 'By',
  },
};

export function blogCopy(lang: BlogLang): BlogCopy {
  return BLOG_COPY[lang];
}
