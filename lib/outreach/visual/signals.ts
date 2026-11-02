import {
  MAX_VISUAL_CTA_LABEL,
  MAX_VISUAL_CTA_LABELS,
  type VisualSignals,
} from '@/lib/agents/action-types';

/**
 * Сигналы страницы, которые снимает браузер, а не модель.
 *
 * Зачем отдельный слой. Живой прогон показал, что vision-модель уверенно
 * отвечает «booking_cta_above_fold: false» и тут же пишет в наблюдениях «кнопка
 * записи видна на первом экране». Булевы ответы модели нельзя класть в основу
 * питча: их нельзя проверить, они плавают от прогона к прогону и стоят токенов.
 * А `querySelector` + `getBoundingClientRect` дают ровно тот же факт бесплатно и
 * воспроизводимо.
 *
 * Поэтому интерфейс разделён:
 *   • `ViewportSignals` — то, что вернул `page.evaluate` (сырой, недоверенный);
 *   • `normalizeViewportSignals` — чистка (типы, длины, мусор);
 *   • `mergeSignals` — сводка по двум вьюпортам для payload и промпта.
 *
 * `null` здесь означает «не проверяли», а не «нет»: мобильный прогон мог упасть,
 * и записать его в «кнопки нет» значило бы соврать оператору.
 */

export interface ViewportSignals {
  hasChatWidget: boolean | null;
  bookingCtaPresent: boolean | null;
  bookingCtaAboveFold: boolean | null;
  phoneLinkVisible: boolean | null;
  ctaLabels: string[];
  scrollHeight: number | null;
}

const EMPTY_VIEWPORT_SIGNALS: ViewportSignals = {
  hasChatWidget: null,
  bookingCtaPresent: null,
  bookingCtaAboveFold: null,
  phoneLinkVisible: null,
  ctaLabels: [],
  scrollHeight: null,
};

function boolOrNull(value: unknown): boolean | null {
  return typeof value === 'boolean' ? value : null;
}

/**
 * Тексты кнопок с сайта.
 *
 * Нормализуем каждый: это внешние данные (их пишет владелец сайта), они попадут
 * в промпт и в список «легальной латиницы» языкового валидатора. Поэтому
 * обрезаем по длине, схлопываем пробелы, выбрасываем пустые и технические
 * строки вида «»/«×»/«›».
 */
export function normalizeCtaLabels(value: unknown): string[] {
  if (!Array.isArray(value)) return [];

  const seen = new Set<string>();
  const labels: string[] = [];

  for (const item of value) {
    if (typeof item !== 'string') continue;
    const label = item.replace(/\s+/g, ' ').trim();
    if (label.length < 2) continue;
    // Отбрасываем «кнопки» из одной пунктуации (×, ›, «»): это крестики закрытия
    // и разделители, а не действия. Явные диапазоны вместо `\p{L}`: проект
    // собирается под es5, где unicode-флаги в регулярках запрещены.
    if (!/[0-9A-Za-z\u0400-\u04FF\u10A0-\u10FF\u1C90-\u1CBF]/.test(label)) continue;
    const clipped = label.slice(0, MAX_VISUAL_CTA_LABEL);
    const key = clipped.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    labels.push(clipped);
    if (labels.length >= MAX_VISUAL_CTA_LABELS) break;
  }

  return labels;
}

/** Сырой ответ `page.evaluate` → типизированные сигналы. Никогда не бросает. */
export function normalizeViewportSignals(raw: unknown): ViewportSignals {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return { ...EMPTY_VIEWPORT_SIGNALS };
  }

  const record = raw as Record<string, unknown>;
  const scrollHeight =
    typeof record.scrollHeight === 'number' && Number.isFinite(record.scrollHeight)
      ? Math.min(Math.max(Math.round(record.scrollHeight), 0), 500_000)
      : null;

  return {
    hasChatWidget: boolOrNull(record.hasChatWidget),
    bookingCtaPresent: boolOrNull(record.bookingCtaPresent),
    bookingCtaAboveFold: boolOrNull(record.bookingCtaAboveFold),
    phoneLinkVisible: boolOrNull(record.phoneLinkVisible),
    ctaLabels: normalizeCtaLabels(record.ctaLabels),
    scrollHeight,
  };
}

/**
 * Сводка двух вьюпортов.
 *
 * «Кнопка записи на первом экране» — единственный сигнал, который полезно
 * хранить по вьюпортам отдельно: именно на телефоне он чаще всего и ломается,
 * и это самый сильный повод для письма. Остальное складывается через «или»:
 * если чат-виджет найден хотя бы в одной версии, он на сайте есть.
 */
export function mergeSignals(
  desktop: ViewportSignals | null,
  mobile: ViewportSignals | null,
): VisualSignals {
  const anyTrue = (a: boolean | null, b: boolean | null): boolean | null => {
    if (a === true || b === true) return true;
    if (a === null && b === null) return null;
    // Один вьюпорт не проверен, второй говорит «нет»: честный ответ — «нет».
    return false;
  };

  const labels = normalizeCtaLabels([
    ...(desktop?.ctaLabels ?? []),
    ...(mobile?.ctaLabels ?? []),
  ]);

  return {
    chatWidget: anyTrue(desktop?.hasChatWidget ?? null, mobile?.hasChatWidget ?? null),
    bookingCta: anyTrue(desktop?.bookingCtaPresent ?? null, mobile?.bookingCtaPresent ?? null),
    bookingAboveFoldDesktop: desktop?.bookingCtaAboveFold ?? null,
    bookingAboveFoldMobile: mobile?.bookingCtaAboveFold ?? null,
    phoneVisible: anyTrue(desktop?.phoneLinkVisible ?? null, mobile?.phoneLinkVisible ?? null),
    ctaLabels: labels,
  };
}

/** `true` → «yes», `null` → «not checked»: модель не должна читать null как «нет». */
function tri(value: boolean | null): string {
  if (value === true) return 'yes';
  if (value === false) return 'no';
  return 'not checked';
}

/**
 * Блок PAGE_SIGNALS для промпта модели и для заметок оператору.
 *
 * Тексты кнопок идут отдельной строкой: это единственные латинские слова,
 * которые модель может цитировать в русском/грузинском тексте (валатор получает
 * их как `allowedLatin`).
 */
export function formatSignalsBlock(signals: VisualSignals): string {
  return [
    `chat widget: ${tri(signals.chatWidget)}`,
    `booking button on the page: ${tri(signals.bookingCta)}`,
    `booking button above the fold (desktop): ${tri(signals.bookingAboveFoldDesktop)}`,
    `booking button above the fold (mobile): ${tri(signals.bookingAboveFoldMobile)}`,
    `clickable phone number: ${tri(signals.phoneVisible)}`,
    signals.ctaLabels.length > 0
      ? `button labels seen on the page: ${signals.ctaLabels.map((label) => `"${label}"`).join(', ')}`
      : 'button labels seen on the page: none',
  ].join('\n');
}
