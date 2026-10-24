/**
 * Типы оглавления документации. Чистый модуль без `fs` — его импортируют и
 * серверный сборщик (`lib/docs.ts`), и клиентский сайдбар.
 */

/** Один markdown-файл из `docs/`. */
export interface DocEntry {
  /** Путь относительно `docs/`, например `01-product/PRICING.md`. */
  slug: string;
  /** Короткое имя для сайдбара. */
  title: string;
  /** Заголовок группы, например «Продукт». */
  groupTitle: string;
  /** ID группы, например `product`. */
  groupId: string;
  /** Готовый HTML без первого H1 (его печатает страница). */
  html: string;
}

/** Группа файлов в сайдбаре: «Продукт», «Архитектура» и т.д. */
export interface DocGroup {
  id: string;
  title: string;
  docs: DocEntry[];
}
