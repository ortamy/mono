import type { Metadata } from 'next';
import DentalHouseDemo from './dental-house-demo';

/**
 * Демо-сайт клиники Dental House с живым AI-консьержем.
 *
 * Это не страница студии, а пример «как будет выглядеть сайт клиента»: отдельная
 * светлая тема, собственные тексты и виджет (public/widget.js) на демо-ключе
 * sk_demo_dental. API виджета в демо-режиме не ходит в Supabase — данные берутся
 * из content/demos/dental-house.json (см. app/api/widget/*).
 *
 * Страница закрыта от индексации: это выставочный макет, а не сайт реальной
 * клиники, и в поиске ему делать нечего.
 *
 * Сам макет — клиентский компонент: язык переключается стейтом страницы
 * (KA / EN / RU), и metadata, которая не умеет жить в 'use client', остаётся
 * здесь, в серверной обёртке. Виджет по-прежнему монтирует общий layout, а не
 * страница (tests/widget-route.test.mts это стережёт).
 */
export const metadata: Metadata = {
  title: 'Dental House — стоматология в Тбилиси (демо)',
  description:
    'Демо-сайт стоматологии с AI-консьержем: отвечает на вопросы о ценах и записывает на приём 24/7.',
  robots: { index: false, follow: false },
};

export default function DentalHouseDemoPage() {
  return <DentalHouseDemo />;
}
