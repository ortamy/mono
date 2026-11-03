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
 * Почему key={context.apiKey + ':' + context.lang}: при мягкой навигации между
 * контекстами (главная → демо, RU → EN, RU → KA) React пересоздаёт загрузчик,
 * а он снимает прошлый экземпляр widget.js и поднимает новый с правильным
 * ключом и языком. Одного ключа мало: у /ka и / он одинаковый, поэтому без
 * языка виджет оставался бы на грузинском после ухода с /ka. Подробности — в
 * components/widget/widget-launcher.tsx.
 */

import { usePathname } from 'next/navigation';

import { resolveWidgetRoute } from '@/lib/widget-route';
import WidgetLauncher from './widget-launcher';

export default function GlobalWidget() {
  const pathname = usePathname();
  const context = resolveWidgetRoute(pathname);

  if (!context) return null;

  return (
    <WidgetLauncher
      key={`${context.apiKey}:${context.lang}`}
      apiKey={context.apiKey}
      lang={context.lang}
    />
  );
}
