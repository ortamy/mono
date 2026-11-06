/**
 * PNG-экспорт отчёта об AI-видимости.
 *
 * Почему Canvas 2D, а не html-to-image или серверный рендер: экспорт нужен
 * мгновенно, без нового роута и новой npm-зависимости. Документ один и тот же
 * по структуре с HTML-отчётом — заголовок, вердикт, «Вы vs Конкуренты»,
 * бизнес-проблемы и оффер внизу. Никаких технических деталей проверок здесь
 * нет и быть не должно: это документ для клиента, а не лог аудита.
 *
 * Цвета заданы HEX намеренно: в Canvas нет CSS-переменных и токенов темы.
 * Это единственное место, где палитра продублирована, — и только три цвета:
 * чернила, серый и линии. Картинка всегда светлая, независимо от темы сайта.
 *
 * Модуль клиентский: `document` проверяется на входе, поэтому импорт безопасен
 * при серверном рендере — функция просто завершится, ничего не сделав.
 */

import { AUDIT_REPORT_UI, type AuditLang, type AuditReportCopy } from '@/data/ai-audit';

export interface AuditReportPngInput {
  lang: AuditLang;
  /** Короткий домен без протокола: попадает в имя файла и шапку. */
  domain: string;
  score: number;
  competitorScore: number | null;
  /** Готовые бизнес-фразы (pain), без ID проверок и evidence. */
  problems: readonly string[];
  /** Человеческий вердикт по оценке. */
  verdict: string;
}

const CANVAS_WIDTH = 1200;
const CANVAS_HEIGHT = 1600;
const PADDING = 80;
const CONTENT_WIDTH = CANVAS_WIDTH - PADDING * 2;
const BAR_HEIGHT = 22;
const BAR_ROW_GAP = 92;

const INK = '#0A0A0A';
const GRAY = '#737373';
const LINE = '#E5E5E5';
const WHITE = '#FFFFFF';

const FONT_STACK = '"Segoe UI", Roboto, Arial, sans-serif';

const FONT_TITLE = `700 44px ${FONT_STACK}`;
const FONT_SUBTITLE = `400 22px ${FONT_STACK}`;
const FONT_META = `400 18px ${FONT_STACK}`;
const FONT_VERDICT = `600 24px ${FONT_STACK}`;
const FONT_SECTION = `700 28px ${FONT_STACK}`;
const FONT_LABEL = `500 20px ${FONT_STACK}`;
const FONT_VALUE = `600 20px ${FONT_STACK}`;
const FONT_GRID = `400 16px ${FONT_STACK}`;
const FONT_BODY = `400 22px ${FONT_STACK}`;
const FONT_NUMBER = `600 16px ${FONT_STACK}`;
const FONT_OFFER = `600 28px ${FONT_STACK}`;

/** Оценка всегда в шкале 0–100: NaN и отрицательные значения не печатаем. */
function clampScore(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, Math.round(value)));
}

/**
 * Разбивает текст на строки по ширине. Длинное неразрывное слово (URL, домен)
 * режется по символам — иначе оно вылезет за правый край холста.
 */
function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const lines: string[] = [];

  for (const paragraph of text.split('\n')) {
    let line = '';

    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const candidate = line ? `${line} ${word}` : word;

      if (ctx.measureText(candidate).width <= maxWidth) {
        line = candidate;
        continue;
      }

      if (line) lines.push(line);
      line = '';

      if (ctx.measureText(word).width > maxWidth) {
        let chunk = '';
        for (const char of word) {
          if (chunk && ctx.measureText(chunk + char).width > maxWidth) {
            lines.push(chunk);
            chunk = char;
          } else {
            chunk += char;
          }
        }
        line = chunk;
      } else {
        line = word;
      }
    }

    if (line) lines.push(line);
  }

  return lines.length > 0 ? lines : [''];
}

/** Рисует строки сверху вниз и возвращает Y следующей свободной строки. */
function drawLines(
  ctx: CanvasRenderingContext2D,
  lines: readonly string[],
  x: number,
  firstBaseline: number,
  lineHeight: number,
): number {
  lines.forEach((line, index) => {
    ctx.fillText(line, x, firstBaseline + index * lineHeight);
  });
  return firstBaseline + lines.length * lineHeight;
}

/** Тело отчёта: вынесено отдельно, чтобы не смешивать рисование с загрузкой. */
function paintReport(
  ctx: CanvasRenderingContext2D,
  input: AuditReportPngInput,
  copy: AuditReportCopy,
): void {
  const score = clampScore(input.score);
  const competitor =
    typeof input.competitorScore === 'number' && Number.isFinite(input.competitorScore)
      ? clampScore(input.competitorScore)
      : null;
  const domain = input.domain.trim() || 'site';

  ctx.fillStyle = WHITE;
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  // 1. Шапка: название, подзаголовок, домен и вердикт обычным языком.
  ctx.fillStyle = INK;
  ctx.font = FONT_TITLE;
  let cursorY = drawLines(ctx, wrapText(ctx, copy.title, CONTENT_WIDTH), PADDING, 120, 54);

  ctx.fillStyle = GRAY;
  ctx.font = FONT_SUBTITLE;
  cursorY = drawLines(
    ctx,
    wrapText(ctx, copy.subtitle, CONTENT_WIDTH),
    PADDING,
    cursorY + 8,
    32,
  );

  ctx.font = FONT_META;
  cursorY = drawLines(ctx, [domain], PADDING, cursorY + 10, 26);

  ctx.fillStyle = INK;
  ctx.font = FONT_VERDICT;
  cursorY = drawLines(
    ctx,
    wrapText(ctx, input.verdict, CONTENT_WIDTH),
    PADDING,
    cursorY + 26,
    34,
  );

  ctx.strokeStyle = LINE;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(PADDING, cursorY + 6);
  ctx.lineTo(CANVAS_WIDTH - PADDING, cursorY + 6);
  ctx.stroke();

  // 2. График «Вы vs Конкуренты»: сетка 0/50/100 и два бара.
  ctx.fillStyle = INK;
  ctx.font = FONT_SECTION;
  ctx.fillText(copy.chartTitle, PADDING, cursorY + 56);

  const chartTop = cursorY + 78;
  const rows: Array<{ label: string; value: number; color: string }> = [
    { label: copy.youLabel, value: score, color: INK },
  ];
  // Нет базовой оценки конкурента — не рисуем ложный ноль: пустая колонка
  // честнее, чем «0/100» напротив названия конкурента.
  if (competitor !== null) {
    rows.push({ label: copy.competitorLabel, value: competitor, color: GRAY });
  }

  const chartBottom =
    chartTop + 18 + (rows.length - 1) * BAR_ROW_GAP + 12 + BAR_HEIGHT + 30;

  ctx.strokeStyle = LINE;
  ctx.lineWidth = 2;
  for (const percent of [0, 50, 100]) {
    const x = PADDING + (CONTENT_WIDTH * percent) / 100;
    ctx.beginPath();
    ctx.moveTo(x, chartTop);
    ctx.lineTo(x, chartBottom);
    ctx.stroke();

    ctx.fillStyle = GRAY;
    ctx.font = FONT_GRID;
    ctx.textAlign = percent === 0 ? 'left' : percent === 100 ? 'right' : 'center';
    ctx.fillText(String(percent), x, chartBottom + 24);
    ctx.textAlign = 'left';
  }

  rows.forEach((row, index) => {
    const rowY = chartTop + 18 + index * BAR_ROW_GAP;

    ctx.fillStyle = GRAY;
    ctx.font = FONT_LABEL;
    ctx.fillText(row.label, PADDING, rowY);

    ctx.fillStyle = INK;
    ctx.font = FONT_VALUE;
    ctx.textAlign = 'right';
    ctx.fillText(`${row.value}/100`, PADDING + CONTENT_WIDTH, rowY);
    ctx.textAlign = 'left';

    const trackY = rowY + 12;
    ctx.fillStyle = LINE;
    ctx.fillRect(PADDING, trackY, CONTENT_WIDTH, BAR_HEIGHT);
    ctx.fillStyle = row.color;
    ctx.fillRect(PADDING, trackY, (CONTENT_WIDTH * row.value) / 100, BAR_HEIGHT);
  });

  // 3. Бизнес-проблемы: только боль клиента, без ID, evidence и HTTP-кодов.
  ctx.fillStyle = INK;
  ctx.font = FONT_SECTION;
  ctx.fillText(copy.problemsTitle, PADDING, chartBottom + 76);

  const numberX = PADDING + 18;
  const textX = PADDING + 56;
  const textWidth = CONTENT_WIDTH - 56;
  let itemY = chartBottom + 122;

  input.problems.forEach((problem, index) => {
    ctx.font = FONT_BODY;
    const lines = wrapText(ctx, problem, textWidth);

    // Номер — маркер списка, а не техническая метка проверки.
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(numberX, itemY, 16, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = WHITE;
    ctx.font = FONT_NUMBER;
    ctx.textAlign = 'center';
    ctx.fillText(String(index + 1), numberX, itemY + 6);
    ctx.textAlign = 'left';

    ctx.fillStyle = INK;
    ctx.font = FONT_BODY;
    const nextBaseline = drawLines(ctx, lines, textX, itemY + 8, 34);

    itemY = nextBaseline + Math.max(20, 34 - 8);
  });

  // 4. Оффер: всегда прижат к низу листа, а не «плывёт» за списком.
  const offerPadding = 36;
  ctx.font = FONT_OFFER;
  const offerLines = wrapText(ctx, copy.offer, CONTENT_WIDTH - offerPadding * 2);
  const offerLineHeight = 40;
  const offerHeight = offerPadding * 2 + offerLines.length * offerLineHeight;
  const offerTop = CANVAS_HEIGHT - PADDING - offerHeight;

  ctx.strokeStyle = INK;
  ctx.lineWidth = 3;
  ctx.strokeRect(PADDING, offerTop, CONTENT_WIDTH, offerHeight);

  ctx.fillStyle = INK;
  ctx.font = FONT_OFFER;
  drawLines(
    ctx,
    offerLines,
    PADDING + offerPadding,
    offerTop + offerPadding + 28,
    offerLineHeight,
  );
}

/**
 * Скачивает PNG-отчёт. Никаких зависимостей: Canvas 2D, `toBlob` и `<a download>`.
 *
 * Изображение не отдаётся наружу, потому что сценарий один — сохранить файл.
 * Ошибки (нет 2D-контекста, `toBlob` вернул null) пробрасываются: вызывающий
 * компонент показывает статус и не оставляет пользователя без обратной связи.
 */
export async function downloadAuditReportPng(input: AuditReportPngInput): Promise<void> {
  if (typeof document === 'undefined') return;

  const copy = AUDIT_REPORT_UI[input.lang];

  const canvas = document.createElement('canvas');
  canvas.width = CANVAS_WIDTH;
  canvas.height = CANVAS_HEIGHT;

  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('PNG-отчёт: Canvas 2D недоступен');

  paintReport(ctx, input, copy);

  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob((value) => resolve(value), 'image/png');
  });
  if (!blob) throw new Error('PNG-отчёт: не удалось получить изображение');

  const objectUrl = URL.createObjectURL(blob);
  const safeDomain = (input.domain.trim() || 'site').replace(/[\\/:*?"<>|]+/g, '-');

  try {
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = `${copy.fileName}-${safeDomain}.png`;
    link.rel = 'noopener';
    document.body.appendChild(link);
    link.click();
    link.remove();
  } finally {
    // Некоторые браузеры начинают загрузку асинхронно: мгновенный revoke
    // оставил бы пустой файл, поэтому освобождаем URL с небольшой задержкой.
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  }
}
