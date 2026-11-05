/**
 * Заглушка «В разработке» для продуктов, у которых ещё нет лендинга.
 *
 * Отличается от components/UnderConstruction.tsx по смыслу: тот честно говорит
 * «перевода нет» и через пять секунд уводит на русскую версию. Здесь страницы
 * нет вообще, поэтому никакого авто-перехода нет: пользователь остаётся на
 * адресе из меню, читает, что продукт готовится, и уходит в форму /contact.
 * Оставить его без действия нельзя — пункт меню ведёт сюда, а не на 404.
 *
 * Почему серверный компонент: ни состояния, ни эффектов, ни обработчиков здесь
 * нет. Кнопка — обычная ссылка, поэтому работает и без JavaScript, а страница
 * остаётся статической (noindex ставится в metadata страницы, см.
 * lib/dev-pages.ts).
 *
 * Вёрстка повторяет геометрию UnderConstruction: колонка 680 px по центру,
 * вертикальное центрирование в остатке вьюпорта под шапкой. Цвета — только
 * токены agentos-*, поэтому заглушка работает в светлой и тёмной темах.
 */
import Link from 'next/link';
import { ArrowLeft, ArrowUpRight } from 'lucide-react';
import type { DevPageSection } from '@/lib/dev-pages';

export type InDevelopmentLang = 'ru' | 'en';

/** Подпись колонки меню, из которой пришёл пользователь. */
const SECTION_LABEL: Record<DevPageSection, Record<InDevelopmentLang, string>> = {
  smb: { ru: 'Малый бизнес', en: 'Small business' },
  'mid-market': { ru: 'Средний бизнес', en: 'Mid-market' },
  enterprise: { ru: 'Крупный бизнес', en: 'Enterprise' },
};

/**
 * Тексты шаблона. Подпись CTA — «Обсудить проект» / «Discuss project»: те же
 * два слова, что в шапке сайта, и тот же смысл, только адресат здесь — форма
 * /contact, а не Telegram (на заглушке нужна заявка с контекстом, а не чат).
 */
const COPY: Record<
  InDevelopmentLang,
  {
    status: string;
    cta: string;
    note: string;
    back: string;
  }
> = {
  ru: {
    status: 'В РАЗРАБОТКЕ',
    cta: 'Обсудить проект',
    note: 'Ответим в течение рабочего дня и предложим сценарий под вашу задачу.',
    back: 'Все решения',
  },
  en: {
    status: 'IN DEVELOPMENT',
    cta: 'Discuss project',
    note: 'We reply within one business day and suggest a scenario for your task.',
    back: 'All solutions',
  },
};

export interface InDevelopmentProps {
  /** Язык страницы: от него зависят надзаголовок, CTA и адрес контактов. */
  lang: InDevelopmentLang;
  /** Колонка меню, которая продаёт продукт: только для надзаголовка. */
  section: DevPageSection;
  /** Название продукта (h1). */
  title: string;
  /** Один абзац: что это за продукт. */
  summary: string;
  /**
   * Статус в надзаголовке. По умолчанию «В РАЗРАБОТКЕ» / «IN DEVELOPMENT», но
   * у живой страницы-заглушки («Клиентский поток»: оффер продаётся, готовится
   * только лендинг) честнее сказать «СТРАНИЦА ГОТОВИТСЯ» — статус страницы не
   * должен читаться как статус продукта.
   */
  status?: string;
  /**
   * Куда возвращаться. По умолчанию — хаб решений своего языка: у среднего и
   * крупного сегмента общего хаба пока нет, а /for-small-business продаёт всю лестницу.
   */
  backHref?: string;
  /** Подпись обратной ссылки, если «Все решения» не подходит. */
  backLabel?: string;
}

const CTA_CLASS =
  'inline-flex min-h-[46px] items-center gap-2 whitespace-nowrap rounded-control bg-agentos-inverse px-5 text-[13px] font-medium text-agentos-inverseInk transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg';

const BACK_CLASS =
  'inline-flex items-center gap-1.5 rounded-[2px] text-[13px] font-medium text-agentos-muted transition-colors hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg';

export default function InDevelopment({
  lang,
  section,
  title,
  summary,
  status: statusOverride,
  backHref,
  backLabel,
}: InDevelopmentProps) {
  const copy = COPY[lang];
  const contactHref = lang === 'en' ? '/en/contact' : '/contact';
  const back = backHref ?? (lang === 'en' ? '/en/for-small-business' : '/for-small-business');

  return (
    <main
      id="main-content"
      className="flex min-h-[calc(100dvh-65px)] items-center bg-agentos-bg text-agentos-ink"
    >
      <div className="mx-auto w-full max-w-[680px] px-5 py-16 sm:px-8 sm:py-24">
        <p className="mb-5 font-mono text-[11px] uppercase tracking-[0.08em] text-agentos-subtle">
          / {SECTION_LABEL[section][lang]} — {statusOverride ?? copy.status}
        </p>

        <h1 className="text-[clamp(28px,5vw,42px)] font-semibold leading-[1.15] tracking-[-1px]">
          {title}
        </h1>

        <p className="mt-4 max-w-[460px] text-[15px] leading-[1.6] text-agentos-muted">{summary}</p>

        <div className="mt-8">
          <Link href={contactHref} className={CTA_CLASS}>
            {copy.cta}
            <ArrowUpRight size={16} strokeWidth={1.8} aria-hidden="true" />
          </Link>
        </div>

        <p className="mt-6 text-[12px] text-agentos-subtle">{copy.note}</p>

        <div className="mt-8">
          <Link href={back} className={BACK_CLASS}>
            <ArrowLeft size={14} strokeWidth={1.8} aria-hidden="true" />
            {backLabel ?? copy.back}
          </Link>
        </div>
      </div>
    </main>
  );
}
