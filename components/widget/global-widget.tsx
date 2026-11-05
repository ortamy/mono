'use client';

/**
 * Виджет на всём сайте: один маунт в корневом layout вместо подключения на
 * каждой странице.
 *
 * Контекст (api key + брендинг) выбирается по URL через resolveWidgetRoute —
 * usePathname, а не шапка/селектор демо. Так на /demo/dental-house грузится
 * Dental House с его ключом и tooth-брендингом, а на главной, /pricing и
 * остальных публичных страницах — основной виджет mono. На /admin/* и
 * /dashboard/* компонент возвращает null: виджета в служебных панелях нет.
 *
 * Почему key={apiKey + ':' + lang}: при мягкой навигации между контекстами
 * (главная → демо, RU → EN, RU → KA) React пересоздаёт загрузчик, а он снимает
 * прошлый экземпляр widget.js и поднимает новый с правильным ключом и языком.
 * Одного ключа мало: у /ka и / он одинаковый, поэтому без языка виджет оставался
 * бы на грузинском после ухода с /ka. Подробности — в widget-launcher.tsx.
 *
 * У демо с переключателем языка (сейчас это /demo/dental-house) язык живёт в
 * клиентском стейте страницы, а не в URL. Страница кладёт его в общий стор
 * lib/demo-language.ts, и здесь useSyncExternalStore уточняет язык маршрута —
 * иначе после клика по EN чат остался бы грузинским. Состояние сверяется по
 * slug: переключатель клиники не должен менять язык чужого демо.
 */

import { useSyncExternalStore } from 'react';
import { usePathname } from 'next/navigation';

import {
  getDemoLanguage,
  getDemoLanguageServerSnapshot,
  subscribeDemoLanguage,
} from '@/lib/demo-language';
import {
  resolveWidgetRoute,
  type WidgetRouteContext,
} from '@/lib/widget-route';
import WidgetLauncher from './widget-launcher';

/** slug у `/demo/<slug>`; null — маршрут не демо-страница. */
function demoSlugOf(pathname: string | null): string | null {
  if (!pathname) return null;
  const match = /^\/demo\/([^/]+)\/?$/.exec(pathname);
  return match?.[1] ?? null;
}

export default function GlobalWidget() {
  const pathname = usePathname();
  const route = resolveWidgetRoute(pathname);
  const demoSlug = demoSlugOf(pathname);
  // Язык, выбранный переключателем демо-страницы. null — живём на языке URL.
  const pageLanguage = useSyncExternalStore(
    subscribeDemoLanguage,
    getDemoLanguage,
    getDemoLanguageServerSnapshot,
  );

  if (!route) return null;

  /**
   * Язык маршрута — источник правды, но демо-страница с переключателем уточняет
   * его через стор. key ниже пересоздаёт загрузчик при смене языка: у
   * /demo/dental-house api key не меняется, а data-lang обновиться обязан.
   */
  const context: WidgetRouteContext = {
    ...route,
    lang: pageLanguage?.slug === demoSlug ? pageLanguage.lang : route.lang,
  };

  return (
    <WidgetLauncher
      key={`${context.apiKey}:${context.lang}`}
      apiKey={context.apiKey}
      lang={context.lang}
      teaser={context.teaser !== false}
    />
  );
}
