import { z } from 'zod';

/**
 * Доменные типы аутрич-базы (миграция 044).
 *
 * Модуль изоморфный: только zod, без `fs` и Supabase. Его импортируют серверный
 * стор проспектов, промпт-модуль и тесты, поэтому здесь нет ничего, что тянуло
 * бы Node в клиентский бандл.
 *
 * Три поля описывают жизненный цикл проспекта:
 *   • `status`     — что с ним сейчас (new → drafted → replied/skipped/…);
 *   • `dedupeKey`  — нормализованный ключ, чтобы повторный импорт не плодил
 *                    дубли (домен → телефон → имя|город);
 *   • `locale`     — на каком языке писать первое сообщение.
 */

export const PROSPECT_STATUSES = ['new', 'drafted', 'skipped', 'replied', 'suppressed'] as const;
export type ProspectStatus = (typeof PROSPECT_STATUSES)[number];

export const PROSPECT_LOCALES = ['ka', 'ru', 'en'] as const;
export type ProspectLocale = (typeof PROSPECT_LOCALES)[number];

/** По умолчанию русский: большинство клиник Тбилиси говорят по-русски. */
export const DEFAULT_LOCALE: ProspectLocale = 'ru';
export const DEFAULT_CITY = 'Tbilisi';
export const DEFAULT_CATEGORY = 'dental';

export interface OutreachProspect {
  id: string;
  campaign: string;
  companyName: string;
  city: string;
  category: string;
  /** Полный URL с схемой; пустая строка — сайта нет. */
  website: string;
  email: string;
  phone: string;
  /** Instagram-хэндл как ввёл человек (`@clinic` или `clinic`). */
  instagram: string;
  locale: ProspectLocale;
  /** Факты с сайта (enrich): заголовок и description. */
  siteTitle: string;
  siteDescription: string;
  notes: string;
  status: ProspectStatus;
  dedupeKey: string;
  createdAt: string;
  enrichedAt: string | null;
}

/** Вход импорта: строка TSV, ответ Overpass или ручной вызов. */
export const prospectInputSchema = z.object({
  campaign: z.string().trim().max(80).default('mvp'),
  companyName: z.string().trim().min(1, 'Нужно название компании').max(200),
  city: z.string().trim().max(80).default(DEFAULT_CITY),
  category: z.string().trim().max(60).default(DEFAULT_CATEGORY),
  website: z.string().trim().max(500).default(''),
  email: z.string().trim().max(254).default(''),
  phone: z.string().trim().max(60).default(''),
  instagram: z.string().trim().max(120).default(''),
  locale: z.enum(PROSPECT_LOCALES).default(DEFAULT_LOCALE),
  notes: z.string().trim().max(1000).default(''),
});

export type ProspectInput = z.input<typeof prospectInputSchema>;

export interface ImportProspectsResult {
  /** Сколько строк реально вставлено. */
  inserted: number;
  /** Сколько отброшено как дубли по `dedupe_key`. */
  skipped: number;
  /** Сколько строк пришло на вход (после валидации). */
  total: number;
}

export function isProspectStatus(value: unknown): value is ProspectStatus {
  return typeof value === 'string' && (PROSPECT_STATUSES as readonly string[]).includes(value);
}

export function isProspectLocale(value: unknown): value is ProspectLocale {
  return typeof value === 'string' && (PROSPECT_LOCALES as readonly string[]).includes(value);
}

/** Длина `dedupe_key` в базе: text без ограничения, но 200 — разумный потолок. */
export const MAX_PROSPECT_DEDUPE_KEY = 200;
