import { z } from 'zod';

import { normalizeLimits } from './capabilities';
import {
  MARKETPLACE_TIERS,
  type MarketplaceCopy,
  type MarketplaceCopyBlock,
  type MarketplaceLimits,
  type MarketplaceTier,
} from './types';

/**
 * Валидация JSONB-полей каталога.
 *
 * Тексты приходят из админки/сида, поэтому перед отдачей в UI они проверяются:
 * битая строка не должна уронить каталог или попасть в JSX как HTML.
 */

const copyBlockSchema = z.object({
  name: z.string().trim().min(1).max(120),
  summary: z.string().trim().max(400).default(''),
  description: z.string().trim().max(4000).default(''),
  features: z.array(z.string().trim().max(200)).max(20).default([]),
});

const copySchema = z.object({
  ru: copyBlockSchema,
  en: copyBlockSchema,
});

const tierSchema = z.enum(MARKETPLACE_TIERS);

/** Проверка тарифа на входе API. */
export function parseTier(value: unknown): MarketplaceTier | null {
  const parsed = tierSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

function fallbackBlock(name: string, description: string): MarketplaceCopyBlock {
  return {
    name: name.trim().slice(0, 120) || 'Agent',
    summary: description.trim().slice(0, 400),
    description: description.trim().slice(0, 4000),
    features: [],
  };
}

/**
 * Сырой `copy` → безопасная структура на двух языках.
 *
 * Если перевода нет, подставляем имя/описание роли, а не пустую карточку:
 * витрина без названия хуже, чем английская подпись в русской локали.
 */
export function parseProductCopy(
  value: unknown,
  fallbackName = 'Agent',
  fallbackDescription = '',
): MarketplaceCopy {
  const parsed = copySchema.safeParse(value);
  if (parsed.success) return parsed.data;

  const fallback = fallbackBlock(fallbackName, fallbackDescription);
  const input = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  const block = (lang: 'ru' | 'en'): MarketplaceCopyBlock => {
    const candidate = input[lang];
    const result = copyBlockSchema.safeParse(candidate);
    return result.success ? result.data : fallback;
  };

  return { ru: block('ru'), en: block('en') };
}

/** Фичи тарифа: массив строк, без мусора. */
export function parseFeatures(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim().slice(0, 200))
    .filter(Boolean)
    .slice(0, 20);
}

/** Лимиты тарифа: одна нормализация на весь проект. */
export function parseLimits(value: unknown): MarketplaceLimits {
  return normalizeLimits(value);
}

/** Валидация цены: отрицательная/NaN — не цена. */
export function parsePrice(value: unknown): number {
  const amount = typeof value === 'string' ? Number(value) : value;
  if (typeof amount !== 'number' || !Number.isFinite(amount) || amount < 0) return 0;
  return Math.round(amount * 100) / 100;
}

/** Срок: целые дни 1..3650; null — бессрочно. */
export function parseTermDays(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const days = typeof value === 'string' ? Number(value) : value;
  if (typeof days !== 'number' || !Number.isFinite(days)) return null;
  const rounded = Math.round(days);
  return rounded >= 1 && rounded <= 3650 ? rounded : null;
}
