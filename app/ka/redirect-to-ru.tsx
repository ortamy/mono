'use client';

/**
 * Автоматический переход с грузинской заглушки на русскую версию.
 *
 * Почему клиентский setTimeout + router.replace, а не `redirect()` из
 * next/navigation: при статическом экспорте (output: 'export', см.
 * scripts/build-static.mjs) серверный redirect() превращается в страницу
 * ошибки — посетитель получил бы 404 вместо редиректа. Тот же приём уже
 * используется в app/en/agents/pipeline/page.tsx.
 *
 * Задержка нужна, чтобы человек успел прочитать, что страница ещё не готова:
 * мгновенный переход выглядел бы как поломка. Кнопка на самой странице
 * работает и без JS, поэтому редирект — не единственный путь.
 */
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

/** 4 секунды: хватает, чтобы прочитать заголовок и подзаголовок. */
const REDIRECT_DELAY_MS = 4000;

export default function RedirectToRussian({ to = '/' }: { to?: string }) {
  const router = useRouter();

  useEffect(() => {
    const timer = setTimeout(() => router.replace(to), REDIRECT_DELAY_MS);
    return () => clearTimeout(timer);
  }, [router, to]);

  return null;
}
