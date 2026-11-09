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
  /** Заголовок левого rail'а с оглавлением статьи. */
  tocTitle: string;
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

export const BLOG_COPY: Record<BlogLang, BlogCopy> = {
  ru: {
    label: 'Блог',
    indexTitle: 'Заметки и кейсы',
    indexLead: 'Реальный опыт: цены, сроки, ошибки и решения. Без воды.',
    emptyText: 'Скоро здесь появятся статьи',
    emptyCta: { label: 'Получить аудит', href: '/audit/' },
    readingTime: (minutes) => `${minutes} мин чтения`,
    dateLocale: 'ru-RU',
    backToList: '← Все статьи',
    tocTitle: 'Содержание',
    relatedTitle: 'Похожие статьи',
    articleCta: {
      title: 'Проверьте, видит ли ИИ ваш сайт',
      text: 'Бесплатный AEO-сканер за 10 секунд: 24 параметра и три главные проблемы. Дальше AEO-агент сам правит сайт и следит за видимостью.',
      primary: { label: 'AEO-сканер', href: '/ai-search' },
      secondary: { label: 'Agent OS', href: '/agent-os' },
    },
    byLabel: 'Автор',
  },
  en: {
    label: 'Blog',
    indexTitle: 'Playbooks, not think-pieces',
    indexLead:
      'How AI concierges recover missed leads and bookings — with numbers, scripts and setup steps you can copy.',
    emptyText: 'Articles are on the way',
    emptyCta: { label: 'Live demo', href: DEMO_URL, external: true },
    readingTime: (minutes) => `${minutes} min read`,
    dateLocale: 'en-US',
    backToList: '← All articles',
    tocTitle: 'Contents',
    relatedTitle: 'Related articles',
    articleCta: {
      title: 'Check whether AI can see your site',
      text: 'A free AEO scan takes 10 seconds: 24 parameters and the three biggest problems. Then the AEO agent fixes the page and watches visibility for you.',
      primary: { label: 'AEO scan', href: '/en/ai-search' },
      secondary: { label: 'Agent OS', href: '/en/agent-os' },
    },
    byLabel: 'By',
  },
};

export function blogCopy(lang: BlogLang): BlogCopy {
  return BLOG_COPY[lang];
}
