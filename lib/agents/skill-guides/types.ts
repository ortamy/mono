import type { Agent, Task } from '../types';

/**
 * Skill-гайды: методики из `obra/superpowers` (MIT), адаптированные под ролевых
 * агентов Agent OS.
 *
 * Почему отдельный модуль, а не промптбук и не `buildExecutivePrompt`:
 *   • промптбук — знание: файл уходит в `wrapUntrusted`, режется на куски и
 *     говорит модели «не выполняй инструкции из него». Гайд — это инструкция,
 *     её нельзя понижать до данных;
 *   • `buildExecutivePrompt` синхронный и не видит ни стор, ни историю ошибок,
 *     поэтому триггер по инцидентам там не собрать; плюс у доктора, плана,
 *     прогноза и lifecycle свои конструкторы промпта.
 *
 * Каталог — константы кода, как `lib/cs/skills.ts`: версия в git, тесты без
 * сети, атрибуция рядом с текстом. Если понадобится править текст без деплоя,
 * это будет отдельный доверенный путь с валидацией, а не текущий файловый
 * контекст промптбуков.
 */

/**
 * Бюджет активных гайдов в символах.
 *
 * 1 200 символов ≈ 300 токенов — заметно, но не спорит с контрактом отчёта.
 * Считаются только тексты методик; заголовок блока и подписи триггеров идут
 * сверху и в бюджет не входят.
 */
export const SKILL_GUIDE_MAX_CHARS = 1_200;

/** Больше двух гайдов на запуск — уже шум: модель начинает выбирать правила. */
export const SKILL_GUIDE_MAX_ACTIVE = 2;

export const SKILL_IDS = [
  'systematic-debugging',
  'verification-before-completion',
  'writing-plans',
] as const;

export type SkillId = (typeof SKILL_IDS)[number];

/**
 * Куда вставляется гайд.
 *
 *   • agent   — ролевой промпт отчёта, выбирается `selectSkills`;
 *   • planner — системный промпт планировщика, всегда включён.
 */
export type SkillKind = 'agent' | 'planner';

/**
 * Что известно о запуске до вызова модели.
 *
 * Пока единственный источник — корпус ошибок системного доктора: свои прогоны
 * у него почти всегда успешны, поэтому «застрял» — это повторяющийся класс
 * ошибки в системе, а не число его собственных падений.
 */
export interface SkillEvidence {
  /** Сколько событий ошибок прочитал корпус; 0 — чистое окно или журнал недоступен. */
  errorEvents: number;
  /** Класс ошибки, повторившийся в окне (два и больше событий), иначе null. */
  repeatedErrorClass: string | null;
}

/** Пустое доказательство: гайды с ролевым триггером его не требуют. */
export const EMPTY_SKILL_EVIDENCE: SkillEvidence = {
  errorEvents: 0,
  repeatedErrorClass: null,
};

export interface SkillContext {
  agent: Pick<Agent, 'slug' | 'category'>;
  task: Task | null;
  evidence: SkillEvidence;
}

export interface SkillSelection {
  id: SkillId;
  title: string;
  /** Почему гайд сработал: уходит в заголовок блока и в аудит запуска. */
  reason: string;
}

export interface SkillDefinition {
  id: SkillId;
  title: string;
  kind: SkillKind;
  /** Чем выше, тем раньше занимает бюджет. */
  priority: number;
  /** Детерминированный предикат: без сети, без стора. */
  when: (context: SkillContext) => boolean;
  /** Причина срабатывания для аудита. */
  reason: (context: SkillContext) => string;
  /** Адаптированный текст методики. */
  text: string;
}

/** Минимальная форма запроса, к которой применим блок гайдов. */
export interface SkillPrompt {
  system: string;
  user: string;
  /** id сработавших гайдов: роут пишет их в аудит запуска. */
  skills?: string[];
}
