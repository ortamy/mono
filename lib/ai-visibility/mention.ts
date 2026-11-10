/**
 * Упоминание домена клиента в ответе AI-поисковика.
 *
 * Чистый модуль без сети и env: его проверяют фикстурой, а вызывающий код
 * решает, откуда взялся ответ. Правила повторяют `lib/admin/aeo/probe.ts`
 * сознательно: публичный сканер и внутренний AEO-Агент должны отвечать на
 * вопрос «меня назвали?» одинаково, иначе два отчёта об одном сайте разойдутся.
 *
 * Почему ссылки проверяем строже, чем текст: домен в ответе — однозначный
 * сигнал, а совпадение бренда в тексте бывает случайным. Поэтому бренд из
 * заголовка ищем только если он различимый (≥2 слов и ≥10 символов), иначе
 * «Стоматология» совпала бы в любом ответе про любую клинику.
 */

/** Длинный ответ модели не нужен: для проверки упоминания хватит первых слов. */
const MAX_ANSWER = 4_000;

function collapse(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/**
 * URL из свободного текста. Скобки и кавычки — часть разметки ответа, а не
 * адреса; хвостовую пунктуацию срезаем, иначе `https://clinic.ge,` не совпадёт
 * с хостом сайта.
 */
export function extractUrls(text: string): string[] {
  const matches = text.match(/https?:\/\/[^\s)\]"'<>]+/gi) ?? [];
  const urls: string[] = [];
  for (const raw of matches) {
    const cleaned = raw.replace(/[.,;:]+$/, '');
    if (cleaned && !urls.includes(cleaned)) urls.push(cleaned);
  }
  return urls;
}

/**
 * Хост без `www`: `www.` — техническая деталь, а не отдельный сайт. Битая
 * строка даёт пустой хост, и вызывающий код трактует это как «судить нельзя».
 */
export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return '';
  }
}

/** Обрезает ответ перед разбором: память и регулярки не должны зависеть от длины. */
function answerText(answer: string): string {
  return collapse(answer).slice(0, MAX_ANSWER);
}

export interface MentionInput {
  /** Хост клиента без `www`; пустой — упоминание не определить. */
  siteHost: string;
  title: string;
  h1: string;
}

/**
 * Назвал ли AI-поисковик сайт клиента.
 *
 * `false` здесь — сильное утверждение «модель ответила, но сайта нет в ответе».
 * Ошибку провайдера сюда не передают (`mentioned: null` на уровне `probe.ts`),
 * иначе недоступность ChatGPT выглядела бы как слабая видимость клиента.
 */
export function mentionsSite(
  answer: string,
  citations: readonly string[],
  input: MentionInput,
): boolean {
  const host = input.siteHost.toLowerCase().replace(/^www\./, '');
  if (!host) return false;

  if (citations.some((url) => hostOf(url) === host)) return true;

  const text = answerText(answer);
  if (!text) return false;
  if (text.toLowerCase().includes(host)) return true;

  const brand = collapse(input.h1) || collapse(input.title);
  if (brand.length < 10 || brand.split(' ').length < 2) return false;
  return text.toLowerCase().includes(brand.toLowerCase());
}
