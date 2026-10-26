'use client';

import { useSyncExternalStore } from 'react';

/**
 * Название бизнеса в демо: по умолчанию из JSON, `?name=` перекрывает его.
 *
 * Почему не `searchParams` страницы: `/demo/[niche]` объявлен `force-static`,
 * иначе не собирается статический экспорт (`npm run build:static`). В этом
 * режиме Next игнорирует query на сервере, поэтому имя из
 * `/demo/hotel/?name=TestHotel` подставляется на клиенте. Навигация внутри
 * страницы — обычные хэши, так что query сохраняется при переходах по разделам.
 *
 * `useSyncExternalStore`, а не `useState` + `useEffect`: сервер отдаёт `fallback`,
 * клиент сразу читает query, и React сам делает гидрацию согласованной без
 * каскадного рендера (`react-hooks/set-state-in-effect`).
 */
const MAX_NAME_LENGTH = 80;

function subscribe(onChange: () => void): () => void {
  window.addEventListener('popstate', onChange);
  return () => window.removeEventListener('popstate', onChange);
}

function queryName(): string | null {
  const value = new URLSearchParams(window.location.search).get('name');
  // Схлопываем пробелы и ограничиваем длину: имя выводится в h1, километровая
  // строка сломала бы вёрстку, а переводы строк — заголовок.
  const clean = value?.trim().replace(/\s+/g, ' ').slice(0, MAX_NAME_LENGTH);
  return clean || null;
}

export default function DemoBusinessName({
  fallback,
  className,
}: {
  fallback: string;
  className?: string;
}) {
  const name = useSyncExternalStore(
    subscribe,
    () => queryName() ?? fallback,
    () => fallback,
  );

  return <h1 className={className}>{name}</h1>;
}
