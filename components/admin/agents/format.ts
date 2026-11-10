import { localeTag, type Language } from '@/lib/i18n';

/**
 * Момент запуска в карточке, строке аудита и паспорте: день, месяц, часы и минуты.
 *
 * Без года намеренно: «последний запуск» — метрика карточки, а не документ, и
 * год в каждой строке только шумит. Секунды тоже не нужны: два запуска одной
 * минуты в карточке не различить, зато дата читается короче.
 *
 * Один формат на все три поверхности: иначе «последний запуск» в карточке,
 * AEO-аудит в её же строке и история в паспорте выглядели бы тремя разными
 * датами на одном экране.
 */
export function formatAgentMoment(value: string, lang: Language): string {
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
