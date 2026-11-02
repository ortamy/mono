import { localeTag, type Language } from '@/lib/i18n';

/**
 * Момент запуска в паспорте: день, месяц, часы и минуты.
 *
 * Без года намеренно: история карточки — это последние пять запусков, и год в
 * каждой строке только шумит. Секунды тоже не нужны: два запуска одной минуты
 * в паспорте не различить нельзя, зато дата читается короче. Формат совпадает
 * с карточкой агента (`formatDate` в `agents-panel.tsx`), чтобы «последний
 * запуск» не выглядел двумя разными датами в двух местах.
 */
export function formatMoment(value: string, lang: Language): string {
  try {
    return new Date(value).toLocaleString(localeTag(lang), {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return value;
  }
}
