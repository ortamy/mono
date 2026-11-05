import { Send } from 'lucide-react';

import { TELEGRAM } from '@/lib/header-nav';
import { publicPath } from '@/lib/site';
import { cn } from '@/lib/utils';

/**
 * «Слово основателя» — короткая цитата с круглым портретом по центру.
 *
 * Прежний двухколоночный манифест был слишком громоздким: перед покупкой
 * длинный текст не читают. Здесь одна фраза, лицо и подпись — блок доверия,
 * который считывается за пару секунд и не отвлекает от тарифов и формы.
 * Ставится на главной, /concierge, /ai-agents и /developer перед ценой/заявкой.
 *
 * Server Component: состояния и обработчиков нет, единственное действие —
 * внешняя ссылка в Telegram, поэтому 'use client' не нужен и блок остаётся
 * в серверном HTML (важно для статического экспорта и SEO).
 *
 * Цвета — токены agentos.*: тема сайта переключается атрибутом `data-theme`
 * на <html> (components/ui/tokens.css), а не медиазапросом prefers-color-scheme.
 * `text-neutral-500` вместо `text-agentos-subtle` дал бы #737373 на тёмном
 * фоне (#09090b) — контраст ~4.1:1, ниже AA для 14px; subtle — тот же второй
 * уровень серого, но с правильным значением в каждой теме (#6b6b6b/#a1a1aa).
 */

/** Фото лежит в public/images; publicPath учитывает подкаталог деплоя (GitHub Pages). */
const FOUNDER_PHOTO = publicPath('/images/founder.jpg');

/** Одна фраза — весь смысл, без вступлений и перечислений. */
const QUOTE = {
  ru: 'Создаю AI-системы, которые приносят прибыль, а не головную боль. Настрою всё лично под ваш бизнес.',
  en: 'I build AI systems that bring profit, not headaches. I set everything up personally for your business.',
} as const;

/** Подписи блока: на английских страницах цитата и кнопка тоже английские. */
const COPY = {
  ru: {
    section: 'Слово основателя',
    name: 'Artem Tokovinin',
    role: 'Founder & AI Engineer',
    cta: 'Написать лично',
    photoAlt: 'Артем, основатель и главный инженер студии mono.',
  },
  en: {
    section: 'A word from the founder',
    name: 'Artem Tokovinin',
    role: 'Founder & AI Engineer',
    cta: 'Message me directly',
    photoAlt: 'Artem, founder and lead engineer at mono.',
  },
} as const;

interface FounderBlockProps {
  /**
   * Блок встраивается в уже готовый контейнер страницы (/developer): свой
   * max-width и боковые отступы не нужны, а вертикальный ритм задаёт родитель.
   */
  embedded?: boolean;
  /** Язык блока: RU-страницы не передают проп и получают русский текст. */
  lang?: 'ru' | 'en';
}

export default function FounderBlock({ embedded = false, lang = 'ru' }: FounderBlockProps) {
  const copy = COPY[lang === 'en' ? 'en' : 'ru'];
  const quote = QUOTE[lang === 'en' ? 'en' : 'ru'];
  return (
    <section aria-label={copy.section}>
      <figure
        className={cn(
          'flex flex-col items-center justify-center text-center',
          embedded ? 'py-8' : 'px-5 py-16',
        )}
      >
        {/* Строго круглый монохромный портрет: 96px на мобиле, 128px на десктопе. */}
        {/* eslint-disable-next-line @next/next/no-img-element -- статика из public/: next/image с unoptimized не даёт выигрыша, а publicPath нужен для деплоя в подкаталог */}
        <img
          src={FOUNDER_PHOTO}
          alt={copy.photoAlt}
          width={128}
          height={128}
          loading="lazy"
          decoding="async"
          className="h-24 w-24 rounded-full border border-agentos-line object-cover grayscale md:h-32 md:w-32"
        />

        <blockquote
          id="founder-quote"
          className="mx-auto mt-8 max-w-xl text-balance text-center text-xl font-medium text-agentos-ink md:text-2xl"
        >
          <p>{quote}</p>
        </blockquote>

        <figcaption className="mt-4 flex flex-col items-center">
          <span className="block font-mono text-sm uppercase tracking-wider text-agentos-ink">{copy.name}</span>
          <span className="mt-1 block font-mono text-sm uppercase tracking-wider text-agentos-subtle">
            {copy.role}
          </span>

          {/* Личный канал связи: маленькая пилюля, не конкурирует с CTA страницы. */}
          <a
            href={TELEGRAM}
            target="_blank"
            rel="noreferrer"
            className="mt-6 inline-flex items-center gap-2 rounded-full border border-agentos-line px-4 py-2 text-sm font-medium text-agentos-ink transition-colors hover:bg-agentos-soft"
          >
            <Send size={14} strokeWidth={1.6} aria-hidden="true" />
            {copy.cta}
          </a>
        </figcaption>
      </figure>
    </section>
  );
}
