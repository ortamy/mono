/**
 * Типы раздела «Обучение» (`/admin/education`).
 *
 * Данные собираются на этапе сборки в `lib/education.ts`: сервер читает
 * `content/education/*.mdx`, рендерит markdown в HTML и передаёт готовое дерево
 * клиентской панели. Поэтому `fs` не попадает в браузерный бандл, а раздел
 * работает и на Render, и в статическом экспорте.
 */

/** Один свёрнутый пункт инструкции: заголовок `##` и его markdown. */
export interface EducationSection {
  /** `<slug документа>-<номер>`: уникальный id для аккордеона и `aria-controls`. */
  id: string;
  /** Заголовок `##` без markdown-разметки. */
  title: string;
  /** Тело пункта, уже отрендеренное `markdownToHtml`. */
  html: string;
  /**
   * Текст без разметки. По нему работает клиентский поиск: индексируются и
   * заголовок, и тело, включая содержимое code-блоков (там живут имена env).
   */
  text: string;
}

/** Один материал раздела: левое меню и список аккордеонов. */
export interface EducationDoc {
  slug: string;
  title: string;
  description: string;
  /** Вступление до первого `##` — показывается над аккордеонами. */
  introHtml: string;
  sections: EducationSection[];
}
