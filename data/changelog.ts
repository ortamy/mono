/**
 * «Журнал фич» админки: статическая лента релизов UI/AI/Sales.
 *
 * Хранилище намеренно без БД, API и миграций: запись о релизе — часть релиза,
 * живёт в git рядом с кодом и читается клиентом без запроса и без авторизации.
 * Так же устроены data/stack.ts и data/offers.ts — контент, который меняется
 * вместе с кодом, а не через админку.
 *
 * Тексты записей (title и description) лежат не здесь, а в lib/admin-i18n.ts
 * под ключом featureLog.entries. Причина: Record<ChangelogEntryId, ...> с двумя
 * словарями делает пропущенный перевод ошибкой TypeScript, а не английской
 * строкой в русской админке.
 *
 * Дата — ISO `YYYY-MM-DD` без времени: день релиза не должен уезжать на сутки
 * при рендере в другом часовом поясе. Массив отсортирован от новых к старым —
 * порядок строк и есть порядок таймлайна, отдельного sort() в панели нет.
 */

/** Категория релиза: подпись в чипе и задел под будущие фильтры. */
export type ChangelogCategory = 'UI' | 'AI' | 'Sales';

/** Вид записи: задаёт иконку — Rocket для возможности, Bug для исправления. */
export type ChangelogKind = 'feature' | 'fix';

/** Ключ записи: по нему lib/admin-i18n.ts находит title и description. */
export type ChangelogEntryId = 'dev-mode-drawer' | 'trilingual-demo' | 'torph-animations';

export interface ChangelogEntry {
  /** Ключ перевода в featureLog.entries; он же React-key в таймлайне. */
  id: ChangelogEntryId;
  /** День релиза, ISO `YYYY-MM-DD`. */
  date: string;
  /** Версия без префикса `v`: в UI рендерится как `v1.4.0`. */
  version: string;
  category: ChangelogCategory;
  kind: ChangelogKind;
}

/** Лента от новых к старым. Новый релиз добавляется строкой в начало массива. */
export const FEATURE_LOG: ChangelogEntry[] = [
  {
    id: 'dev-mode-drawer',
    date: '2026-11-04',
    version: '1.4.0',
    category: 'AI',
    kind: 'feature',
  },
  {
    id: 'trilingual-demo',
    date: '2026-11-04',
    version: '1.4.0',
    category: 'Sales',
    kind: 'feature',
  },
  {
    id: 'torph-animations',
    date: '2026-11-04',
    version: '1.4.0',
    category: 'UI',
    kind: 'feature',
  },
];
