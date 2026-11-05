/**
 * Типы раздела «Обучение» (`/admin/education`).
 *
 * Данные собираются на этапе сборки в `lib/education.ts`: сервер читает
 * `content/education/*.mdx`, разбирает frontmatter, рендерит markdown в HTML и
 * передаёт готовое дерево клиентской панели. Поэтому `fs` не попадает в
 * браузерный бандл, а раздел работает и на Render, и в статическом экспорте.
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
   * Текст без разметки. По нему работает клиентский поиск: индексируются
   * заголовок, тело и теги, включая содержимое code-блоков (там живут env-имена).
   */
  text: string;
}

/** Один материал раздела: пункт меню и набор аккордеонов. */
export interface EducationDoc {
  /** Относительный путь без расширения, например `service-supabase`. */
  slug: string;
  title: string;
  /**
   * Короткая подпись для левого меню: frontmatter `nav`, иначе `title`.
   * Меню — колонка 240 px, длинные названия в ней обрезались многоточием,
   * поэтому в списке живут 1–2 слова, а полное название остаётся в заголовке
   * материала и в `title` пункта (подсказка при наведении).
   */
  navTitle: string;
  description: string;
  /** id группы из `lib/education-groups.json`. */
  groupId: string;
  /** Подпись группы — для меню и строки поиска. */
  groupTitle: string;
  /** Порядок внутри группы: меньше — выше. */
  order: number;
  /** Кто отвечает за актуальность материала. */
  owner: string;
  /** Дата последней проверки, `YYYY-MM-DD`, либо `null`. */
  reviewed: string | null;
  /** Та же дата в формате `ДД.ММ.ГГГГ` — форматируется на сервере. */
  reviewedLabel: string | null;
  /** Проверка старше `REVIEW_DUE_DAYS` — материал помечается «требует проверки». */
  reviewDue: boolean;
  /** Путь от корня репозитория — для ссылки «Править на GitHub». */
  sourcePath: string;
  /** Готовая ссылка на файл в GitHub (ветка main). */
  githubUrl: string;
  tags: string[];
  /** Пути из frontmatter `sources`: какие файлы проекта материал описывает. */
  sources: string[];
  /** Вступление до первого `##` — показывается над аккордеонами. */
  introHtml: string;
  sections: EducationSection[];
}

/** Группа материалов: заголовок в меню и её документы. */
export interface EducationGroup {
  id: string;
  title: string;
  docs: EducationDoc[];
}
