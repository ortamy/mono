/**
 * Клиентский экспорт результата AEO-аудита: PNG и «Поделиться».
 *
 * Почему только браузер: экспорт нужен мгновенно и бесплатно. Серверный рендер
 * (Puppeteer) на инстансе Render съел бы память и очередь, а публичный URL
 * отчёта потребовал бы таблицы в БД — MVP от обоих отказался сознательно.
 * Здесь нет ни сетевых вызовов, ни сохранения данных: картинка собирается из
 * уже отрисованного DOM и уходит в файл или в системный шит.
 *
 * Почему html2canvas, а не ручной Canvas 2D: документ в модалке свёрстан
 * Tailwind-классами, и второй (ручной) рендер той же вёрстки разъехался бы с
 * экраном при первой же правке стилей. html2canvas снимает ровно тот узел,
 * который видит человек; `no-export` убирает из картинки то, чего в документе
 * быть не должно (кнопки оплаты).
 *
 * Модуль не ставит `'use client'`: директива живёт в компоненте-потребителе.
 * Все браузерные API вызываются внутри функций, поэтому импорт безопасен для
 * серверного бандла — он ничего не трогает на этапе загрузки.
 */

import { saveAs } from 'file-saver';

import type { AuditLang } from '@/data/ai-audit';
import { localeTag } from '@/lib/i18n';

/** Класс-маркер: элемент не попадает в PNG (кнопки оффера). */
export const NO_EXPORT_CLASS = 'no-export';

const PNG_MIME = 'image/png';
/** Светлая подложка: документ остаётся читаемым даже из тёмной темы. */
const PNG_BACKGROUND = '#ffffff';
const DEFAULT_SCALE = 2;
/** `{fileName}-example.com.png` — как в словаре отчёта (`AUDIT_REPORT_UI`). */
const FILE_BASE = 'ai-visibility-report';

export interface AuditPngFile {
  blob: Blob;
  fileName: string;
}

/**
 * Снимает узел в PNG через html2canvas.
 *
 * `scale: 2` — картинка не мыльная на Retina и в мессенджерах. `useCORS`
 * разрешает подтянуть внешние изображения (логотипов в отчёте нет, но правило
 * дешёвое). Ждём `document.fonts.ready`: без этого html2canvas снимет текст
 * резервным шрифтом — Inter подгружается отдельным файлом.
 */
export async function renderAuditPng(node: HTMLElement | null, scale = DEFAULT_SCALE): Promise<Blob> {
  if (typeof document === 'undefined') throw new Error('audit-export: no DOM');
  if (!node) throw new Error('audit-export: missing export node');

  const [{ default: html2canvas }] = await Promise.all([
    import('html2canvas'),
    document.fonts?.ready ?? Promise.resolve(),
  ]);

  const canvas = await html2canvas(node, {
    scale,
    useCORS: true,
    backgroundColor: PNG_BACKGROUND,
    logging: false,
    // Оффер — не часть документа: «Fix it for $199» не должен выглядеть
    // рекламой на картинке, которую клиент пересылает партнёру.
    ignoreElements: (element) => element.classList?.contains(NO_EXPORT_CLASS) ?? false,
  });

  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob((value) => resolve(value), PNG_MIME);
  });
  if (!blob) throw new Error('audit-export: empty canvas');

  return blob;
}

/** Готовит файл отчёта: blob + имя с доменом, безопасным для файловой системы. */
export async function renderAuditPngFile(
  node: HTMLElement | null,
  domain: string,
): Promise<AuditPngFile> {
  return { blob: await renderAuditPng(node), fileName: auditPngFileName(domain) };
}

/** Скачивает PNG. `file-saver` не требует `<a download>` руками и обходит Safari. */
export async function downloadAuditPng(node: HTMLElement | null, domain: string): Promise<void> {
  const { blob, fileName } = await renderAuditPngFile(node, domain);
  saveAs(blob, fileName);
}

/** Имя файла: `ai-visibility-report-example.com.png`, без запрещённых символов. */
export function auditPngFileName(domain: string): string {
  const safe = (domain.trim() || 'site').replace(/[\\/:*?"<>|]+/g, '-').replace(/\.+$/, '');
  return `${FILE_BASE}-${safe}.png`;
}

/**
 * Короткий домен для шапки документа и имени файла: без протокола, пути и
 * хвостового слэша. Путь и query отбрасываем — в отчёте нужен адрес сайта.
 */
export function shortDomain(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return '';

  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;

  try {
    return new URL(withScheme).hostname.replace(/\/$/, '');
  } catch {
    return trimmed
      .replace(/^[a-z][a-z0-9+.-]*:\/\//i, '')
      .replace(/[?#].*$/, '')
      .replace(/\/.*$/, '')
      .replace(/\/$/, '');
  }
}

/** ISO-дата в человеческом формате; битую строку показываем как есть. */
export function formatAuditDate(value: string, lang: AuditLang): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value.slice(0, 10);

  return date.toLocaleDateString(localeTag(lang), {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

/**
 * Публичный адрес аудита — то, что уходит в «Поделиться».
 *
 * Без БД и `/report/[id]` ссылка ведёт на страницу проверки: получатель может
 * прогнать свой сайт, а не смотреть устаревший снимок чужого. Локаль сохраняем,
 * иначе из английской версии человек попадёт на русскую.
 */
export function auditShareUrl(lang: AuditLang): string {
  if (typeof window === 'undefined') return '';
  const path = lang === 'en' ? '/en/ai-search/' : '/ai-search/';
  return new URL(path, window.location.origin).toString();
}

export type AuditShareOutcome = 'shared' | 'copied' | 'cancelled';

export interface AuditShareInput {
  title: string;
  /** Текст с уже подставленными доменом и оценкой. */
  text: string;
  url: string;
  /**
   * Ленивая картинка: файл генерируется только если браузер умеет делиться
   * файлами (мобильные). На десктопе шарим ссылку — без лишней работы.
   */
  renderImage?: () => Promise<AuditPngFile>;
}

type ShareNavigator = Navigator & { canShare?: (data?: ShareData) => boolean };

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError';
}

function canShareFiles(nav: ShareNavigator): boolean {
  if (typeof nav.share !== 'function' || typeof nav.canShare !== 'function') return false;

  try {
    // Проверка типов, а не реального файла: сам файл собираем после проверки.
    return nav.canShare({ files: [new File([new Blob()], 'report.png', { type: PNG_MIME })] });
  } catch {
    return false;
  }
}

/**
 * Системный шит (мобильные, Safari, Edge) или копирование ссылки (десктоп).
 *
 * Порядок: файл-картинка → ссылка + текст → буфер обмена. Отмена пользователем
 * (`AbortError`) — не ошибка: интерфейс не показывает «не получилось».
 */
export async function shareAudit(input: AuditShareInput): Promise<AuditShareOutcome> {
  const nav = navigator as ShareNavigator;

  if (typeof nav.share === 'function') {
    try {
      if (input.renderImage && canShareFiles(nav)) {
        const { blob, fileName } = await input.renderImage();
        const files = [new File([blob], fileName, { type: PNG_MIME })];
        await nav.share({ title: input.title, text: input.text, url: input.url, files });
        return 'shared';
      }

      await nav.share({ title: input.title, text: input.text, url: input.url });
      return 'shared';
    } catch (error) {
      if (isAbortError(error)) return 'cancelled';
      // Системный шит упал (нет канала доставки, политика браузера) — не
      // оставляем человека без результата: копируем ссылку.
    }
  }

  await copyToClipboard(input.url);
  return 'copied';
}

async function copyToClipboard(value: string): Promise<void> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(value);
      return;
    }
  } catch {
    // Ниже резервный путь: Clipboard API требует secure context и разрешения.
  }

  const area = document.createElement('textarea');
  area.value = value;
  area.setAttribute('readonly', '');
  area.style.position = 'fixed';
  area.style.top = '-1000px';
  document.body.appendChild(area);
  area.select();

  const copied = document.execCommand('copy');
  area.remove();
  if (!copied) throw new Error('audit-export: clipboard unavailable');
}
