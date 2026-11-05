/**
 * Провенанс артефактов: как отличить факт снимка от выдумки модели.
 *
 * Идея проста и проверяема: снимок — это корпус текста и множество URL. Любое
 * **фактическое** значение артефакта (имя организации, название услуги, ссылка)
 * обязано встречаться в этом корпусе. Свободный текст (описание, ответ FAQ) —
 * авторский, но и он не имеет права вводить деньги, которых в корпусе нет.
 *
 * Почему сравнение подстрокой, а не «семантическая близость»: вторая требует
 * эмбеддингов, ключа и цены на каждый запуск, а первая ловит именно тот класс
 * ошибок, ради которого всё делается, — выдуманное имя, адрес или URL.
 * Нормализация снимает регистр, пунктуацию и лишние пробелы: «Dental Clinic»
 * и «dental clinic» — одна строка.
 *
 * Ограничение подхода честное: он не ловит перефразированное имя. Поэтому
 * `name` дополнительно ограничен длиной и должен быть взят из заголовка/кнопки,
 * а не сочинён.
 */

import type { AxSiteFacts } from '../tools/ax-site-fetcher';

/** Нижняя граница для фактической строки: короче — это предлог, а не факт. */
const MIN_FACT_LENGTH = 3;

/** Деньги: валюта рядом с числом или число рядом с валютой. */
const MONEY_RE =
  /(?:\d[\d\s.,]*\s*(?:₾|gel|лар|лари|usd|eur|€|\$))|(?:(?:₾|€|\$)\s*\d[\d\s.,]*)/i;

/**
 * Нормализовать текст для сравнения.
 *
 * `ё → е` — единственная содержательная замена: в русских названиях её пишут
 * непоследовательно, и «Клиника Здоровьё» не должно считаться выдумкой из-за
 * одной буквы.
 *
 * Диапазоны, а не `\p{L}`: проект собирается под `target: es5`, а
 * Unicode-property escapes требуют флага `u` и ES2018. Явные блоки покрывают
 * языки, на которых работает студия, — латиницу, кириллицу и грузинский;
 * всё остальное считается разделителем.
 */
export function normalizeFactText(value: string): string {
  return value
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^a-z0-9\u0400-\u04ff\u10a0-\u10ff]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Корпус фактов страницы.
 *
 * Включает всё, что агент мог увидеть: title, description, заголовки, подписи
 * полей, кнопки, ссылки, aria-label и submit-подписи. Не включает сырой HTML:
 * иначе «фактом» стала бы любая строка из скрипта.
 */
export function axSiteCorpus(facts: AxSiteFacts): string {
  const parts: string[] = [
    facts.title,
    facts.description,
    facts.h1,
    facts.lang,
    ...facts.headings.map((heading) => heading.text),
    ...facts.buttons.map((button) => `${button.text} ${button.ariaLabel}`),
    ...facts.links.map((link) => `${link.text} ${link.href}`),
    ...facts.forms.flatMap((form) => [
      form.submitLabel,
      ...form.fields.map((field) => `${field.label} ${field.name}`),
    ]),
    ...facts.aria.ariaLabels,
  ];
  return normalizeFactText(parts.join(' | '));
}

/** Встречается ли фактическая строка в корпусе снимка. */
export function isFactualText(value: string, corpus: string): boolean {
  const normalized = normalizeFactText(value);
  if (normalized.length < MIN_FACT_LENGTH) return false;
  return corpus.includes(normalized);
}

/**
 * Множество известных URL: origin сайта, канонический адрес и все ссылки с
 * главной. Относительные ссылки резолвятся от origin — ровно так их поймёт
 * потребитель файла.
 */
export function knownUrls(facts: AxSiteFacts): Set<string> {
  const urls = new Set<string>();
  if (facts.origin) urls.add(new URL(facts.origin).toString());
  if (facts.canonical) {
    try {
      urls.add(new URL(facts.canonical, facts.origin).toString());
    } catch {
      // битый canonical — не факт, а мусор: пропускаем
    }
  }
  for (const link of facts.links) {
    try {
      urls.add(new URL(link.href, facts.origin).toString());
    } catch {
      // mailto:/tel: и опечатки не становятся известными URL
    }
  }
  return urls;
}

/** Ссылка ведёт на известный снимку адрес (или это сам сайт). */
export function isKnownUrl(value: string, facts: AxSiteFacts): boolean {
  try {
    return knownUrls(facts).has(new URL(value, facts.origin).toString());
  } catch {
    return false;
  }
}

/**
 * Есть ли в тексте деньги, которых не было в снимке.
 *
 * Правило не запрещает цены вообще: если цена реально была на странице
 * (например, в описании услуги), её можно цитировать. Запрещено **добавлять**
 * сумму, которой потребитель файла не увидел бы на сайте.
 */
export function hasUndeclaredMoney(value: string, corpus: string): boolean {
  if (!MONEY_RE.test(value)) return false;
  return !isFactualText(value, corpus);
}

/** Количество байт UTF-8 без `Buffer`: артефакт должен считаться одинаково в тесте и на сервере. */
export function utf8Bytes(value: string): number {
  return new TextEncoder().encode(value).length;
}
