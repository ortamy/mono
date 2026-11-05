import type { IntelligenceLevel } from '@/lib/accounts/types';

/**
 * Уровни интеллекта агентов: общие правила, а не разметка.
 *
 * Модуль изоморфный: ни `node:`, ни Supabase, ни React. Его читают сервер
 * (гейт дорогих вызовов, промпт), админка (бейдж роли) и кабинет клиента
 * (бейдж аккаунта). Поэтому здесь только типы, ранги и карта возможностей —
 * подписи для интерфейса живут в словарях.
 *
 * Почему отдельный модуль, а не методы в `accounts/types.ts`: аккаунт отвечает
 * на вопрос «что куплено», а этот модуль — «что из этого умеет конкретная роль».
 * Смешав их, мы получили бы либо уровень в отрыве от возможностей, либо
 * возможности, которые нельзя продать.
 */

/** Возможность, которую открывает уровень. */
export type IntelligenceFeature =
  | 'visual-audit'
  | 'competitor-analysis'
  | 'follow-up-sequence';

export const INTELLIGENCE_FEATURES: readonly IntelligenceFeature[] = [
  'visual-audit',
  'competitor-analysis',
  'follow-up-sequence',
];

/**
 * Минимальный уровень для каждой возможности.
 *
 * Это единственный источник правды и для UI (что показать), и для сервера (что
 * вообще считать). Если завтра Super Smart перестанет включать follow-up,
 * правка здесь меняет и бейджи, и гейт данных.
 */
export const FEATURE_MIN_LEVEL: Record<IntelligenceFeature, IntelligenceLevel> = {
  'visual-audit': 'mindful',
  'competitor-analysis': 'super-smart',
  'follow-up-sequence': 'super-smart',
};

/** Числовой ранг: сравнение уровней без вложенных тернарников. */
const LEVEL_RANK: Record<IntelligenceLevel, number> = {
  standard: 0,
  mindful: 1,
  'super-smart': 2,
};

export function intelligenceRank(level: IntelligenceLevel): number {
  return LEVEL_RANK[level];
}

/** `true`, если уровень не ниже требуемого. */
export function levelAtLeast(level: IntelligenceLevel, minimum: IntelligenceLevel): boolean {
  return LEVEL_RANK[level] >= LEVEL_RANK[minimum];
}

/** Более высокий из двух уровней. Нужен для `min(аккаунт, роль)`. */
export function higherIntelligenceLevel(
  left: IntelligenceLevel,
  right: IntelligenceLevel,
): IntelligenceLevel {
  return LEVEL_RANK[left] >= LEVEL_RANK[right] ? left : right;
}

/**
 * Возможности уровня.
 *
 * Возвращаем объект, а не массив: у вызывающего кода нет шанса забыть проверить
 * одну из возможностей, а TypeScript ловит опечатку в имени поля.
 */
export interface IntelligenceCapabilities {
  visualAudit: boolean;
  competitorAnalysis: boolean;
  followUps: boolean;
}

export function featuresFor(level: IntelligenceLevel): IntelligenceCapabilities {
  return {
    visualAudit: levelAtLeast(level, FEATURE_MIN_LEVEL['visual-audit']),
    competitorAnalysis: levelAtLeast(level, FEATURE_MIN_LEVEL['competitor-analysis']),
    followUps: levelAtLeast(level, FEATURE_MIN_LEVEL['follow-up-sequence']),
  };
}

/** Разблокирована ли конкретная возможность. */
export function featureUnlocked(
  level: IntelligenceLevel,
  feature: IntelligenceFeature,
): boolean {
  return levelAtLeast(level, FEATURE_MIN_LEVEL[feature]);
}

/**
 * Потолок возможностей роли.
 *
 * Зачем: писать «Super Smart» на карточке приёмной клиники, которая не умеет ни
 * смотреть скриншоты, ни искать конкурентов, — обещание, которого роль не
 * выполнит. Админка видит именно этот потолок; кабинет клиента показывает
 * уровень аккаунта и отдельно — что из него реально поддержано.
 *
 * Карта статическая, как `lib/agents/tech-stack.ts`: правда о возможностях
 * живёт рядом с кодом, а не в колонке `public.agents`, которая стала бы второй
 * копией и разъехалась бы с первой новой ролью.
 *
 * Незнакомый слаг — Standard: новая роль без явной записи не должна внезапно
 * обещать глубокий анализ.
 */
const AGENT_MAX_LEVEL: Record<string, IntelligenceLevel> = {
  // Аутрич — единственный рантайм, куда Phase A реально подключает competitor
  // analysis и follow-up. Остальные роли получают уровень по мере появления
  // пайплайна, а не авансом.
  'outreach-hunter': 'super-smart',
  // Визуальные аудиторы уже ходят в vision-модель (миграция 033).
  'ui-auditor': 'mindful',
  'ux-architect': 'mindful',
};

/** Максимальный уровень, который роль умеет отработать. */
export function agentIntelligenceLevel(slug: string): IntelligenceLevel {
  return AGENT_MAX_LEVEL[slug] ?? 'standard';
}

/**
 * Действующий уровень роли: не выше уровня аккаунта и не выше потолка роли.
 *
 * Именно это значение показывается на карточке в кабинете клиента: если клиент
 * купил Super Smart, а роль умеет только Standard, честнее показать Standard.
 */
export function effectiveIntelligenceLevel(
  accountLevel: IntelligenceLevel,
  slug: string,
): IntelligenceLevel {
  return levelAtLeast(accountLevel, agentIntelligenceLevel(slug))
    ? agentIntelligenceLevel(slug)
    : accountLevel;
}
