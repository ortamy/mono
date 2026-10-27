'use client';

/**
 * Заглушка «страница ещё не переведена».
 *
 * Грузинская и английская версии сайта пока не переведены целиком. Показывать
 * на их месте русский текст под грузинской шапкой или, хуже, пустой 404 —
 * значит терять посетителя на входе. Вместо этого одна экранная плашка
 * честно говорит, что перевода нет, и уводит на русскую версию: либо кнопкой
 * (работает и без JS), либо сама через 5 секунд.
 *
 * Вёрстка снята с прежней app/ka/page.tsx один в один (её и показывает эталонный
 * скриншот): контентная колонка 680px по центру, текст внутри неё — по левому
 * краю, вертикальное центрирование в остатке вьюпорта под шапкой 65px.
 * `min-h-[60vh]` из постановки не подошёл бы: на скриншоте блок стоит по центру
 * всего экрана, а не верхней трети.
 *
 * Почему клиентский компонент, а не серверный redirect() из next/navigation:
 * сборка умеет `output: 'export'` (scripts/build-static.mjs), и серверный
 * redirect в ней превращается в страницу ошибки — посетитель получил бы 404
 * вместо перехода. Тот же приём уже используется в app/en/agents/pipeline.
 */

import { useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

/** Языки, для которых перевод ещё не готов. */
export type UnderConstructionLang = 'en' | 'ka';

/**
 * Задержка авто-перехода. Пять секунд: хватает прочитать заголовок и
 * подзаголовок, но страница не успевает почувствовать себя «мёртвой». Кнопка
 * на странице работает и без JS, поэтому редирект — не единственный путь.
 */
const REDIRECT_DELAY_MS = 5000;

/**
 * Заголовки по языкам. Тексты намеренно разные: грузинский заголовок взят с
 * уже опубликованной страницы /ka (эталонный скриншот), английский — прямая
 * подпись «Under Construction» для /en.
 */
const TITLES: Record<UnderConstructionLang, string> = {
  ka: 'მშენებლობის პროცესში',
  en: 'Under Construction',
};

const SUBTITLE = 'This page is under construction. Redirecting to Russian version...';
const CTA_LABEL = 'Русская версия';
const NOTE = 'Автоматический переход на русскую версию через несколько секунд.';

export interface UnderConstructionProps {
  /** Локаль, в которой открыта заглушка. Определяет eyebrow и заголовок. */
  lang: UnderConstructionLang;
  /** Куда ведут кнопка и авто-переход: русская версия страницы или главная. */
  fallbackHref?: string;
  /** Перебить заголовок, если для раздела нужна своя формулировка. */
  title?: string;
}

export default function UnderConstruction({ lang, fallbackHref = '/', title }: UnderConstructionProps) {
  const router = useRouter();

  useEffect(() => {
    const timer = setTimeout(() => router.replace(fallbackHref), REDIRECT_DELAY_MS);
    // Клик по кнопке уводит на тот же адрес обычной навигацией и размонтирует
    // компонент — таймер снимается здесь, второго перехода не будет.
    return () => clearTimeout(timer);
  }, [router, fallbackHref]);

  return (
    <main
      id="main-content"
      className="flex min-h-[calc(100dvh-65px)] items-center bg-agentos-bg text-agentos-ink"
    >
      <div className="mx-auto w-full max-w-[680px] px-5 py-16 sm:px-8 sm:py-24">
        <p className="mb-5 font-mono text-[11px] uppercase tracking-[0.08em] text-agentos-faint">
          / {lang.toUpperCase()} — UNDER CONSTRUCTION
        </p>

        <h1
          lang={lang}
          // Inter не содержит грузинских глифов: без явного фолбэка Windows
          // подставляет системный шрифт с квадратами вместо букв.
          style={
            lang === 'ka'
              ? { fontFamily: 'Inter, "Noto Sans Georgian", Sylfaen, Arial, sans-serif' }
              : undefined
          }
          className="text-[clamp(28px,5vw,42px)] font-semibold leading-[1.15] tracking-[-1px]"
        >
          {title ?? TITLES[lang]}
        </h1>

        <p className="mt-4 max-w-[460px] text-[15px] leading-[1.6] text-agentos-muted">{SUBTITLE}</p>

        <div className="mt-8">
          <Link
            href={fallbackHref}
            // Инверсная пара вместо `bg-agentos-ink text-white`: в тёмной теме
            // ink — это почти белый, и белый текст на нём исчезал бы.
            className="inline-flex min-h-[46px] items-center gap-2 whitespace-nowrap rounded-control bg-agentos-inverse px-5 text-[13px] font-medium text-agentos-inverseInk transition-opacity hover:opacity-85"
          >
            {CTA_LABEL}
            <span aria-hidden="true">↗</span>
          </Link>
        </div>

        <p className="mt-6 text-[12px] text-agentos-faint">{NOTE}</p>
      </div>
    </main>
  );
}
