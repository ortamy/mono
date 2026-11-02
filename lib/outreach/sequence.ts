/**
 * Последовательность касаний аутрича: шаг 1 → 2 → 3.
 *
 * Модуль изоморфный и чистый: его импортируют промпт, пакет черновиков, UI и
 * тесты. Здесь нет ни LLM, ни базы — только правило «когда следующий шаг
 * вообще разрешён».
 *
 * Зачем отдельный модуль. Шаг хранится в ключе идемпотентности
 * (`outreach:<campaign>:<prospectId>:stepN`), а не в отдельной таблице. Значит,
 * «пора ли писать follow-up» — это вопрос к истории очереди действий: нашли
 * одобренный шаг N, проверили дату исполнения и добавили задержку. Правило
 * должно быть одинаковым для пакета, отчёта и тестов, иначе UI скажет «пора»,
 * а генератор промолчит.
 *
 * Задержки намеренно короткие: это холодный аутрич малому бизнесу, а не
 * enterprise-цикл. Шаг 2 — через 3 дня, шаг 3 — через 7 дней после шага 2.
 * Больше трёх касаний без ответа запрещены: это уже спам, а не продажа.
 */

export const MAX_OUTREACH_STEP = 3;
export const FOLLOW_UP_STEPS = [2, 3] as const;
export type FollowUpStep = (typeof FOLLOW_UP_STEPS)[number];

/** Через сколько дней после предыдущего одобренного шага можно писать следующий. */
export const FOLLOW_UP_DELAY_DAYS: Record<FollowUpStep, number> = {
  2: 3,
  3: 7,
};

const DAY_MS = 24 * 60 * 60 * 1000;

export function isOutreachStep(value: unknown): value is 1 | FollowUpStep {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= MAX_OUTREACH_STEP;
}

/** Следующий шаг или `null`, если последовательность закончена. */
export function nextOutreachStep(step: number): FollowUpStep | null {
  if (!Number.isInteger(step) || step < 1 || step >= MAX_OUTREACH_STEP) return null;
  return (step + 1) as FollowUpStep;
}

/** Предыдущий шаг или `null` у первого касания. */
export function previousOutreachStep(step: number): 1 | FollowUpStep | null {
  if (!Number.isInteger(step) || step <= 1 || step > MAX_OUTREACH_STEP) return null;
  return (step - 1) as 1 | FollowUpStep;
}

/** Задержка перед шагом. Для шага 1 — 0: первое касание не ждёт. */
export function followUpDelayMs(step: number): number {
  if (step === 2 || step === 3) return FOLLOW_UP_DELAY_DAYS[step] * DAY_MS;
  return 0;
}

/**
 * Момент, после которого шаг разрешён.
 *
 * `null`, если шаг не follow-up или дата предыдущего касания неизвестна/битая.
 * Битый `executedAt` не должен открывать follow-up «сейчас»: без даты мы не
 * знаем, не напишем ли второй раз за день.
 */
export function followUpDueAt(previousExecutedAt: string | null | undefined, step: number): Date | null {
  if (step !== 2 && step !== 3) return null;
  if (!previousExecutedAt) return null;
  const previous = Date.parse(previousExecutedAt);
  if (Number.isNaN(previous)) return null;
  return new Date(previous + followUpDelayMs(step));
}

/** Пора ли писать шаг `step` после предыдущего одобренного касания. */
export function isFollowUpDue(
  previousExecutedAt: string | null | undefined,
  step: number,
  now: number = Date.now(),
): boolean {
  const dueAt = followUpDueAt(previousExecutedAt, step);
  return dueAt !== null && now >= dueAt.getTime();
}

/** Шаг из ключа `outreach:<campaign>:<id>:stepN`. `null` — ключ не нашего формата. */
export function outreachStepFromDedupeKey(key: string | null | undefined): number | null {
  if (!key) return null;
  const match = /:step(\d+)$/.exec(key);
  if (!match) return null;
  const step = Number(match[1]);
  return isOutreachStep(step) ? step : null;
}

/** Подпись шага для отчёта оператору и UI. */
export function outreachStepLabel(step: number): string {
  if (step === 1) return 'первое касание';
  if (step === 2) return 'follow-up 1';
  if (step === 3) return 'follow-up 2 (финал)';
  return `шаг ${step}`;
}

/** Английская подпись для промпта: модель не должна видеть русский ярлык. */
export function outreachStepPromptLabel(step: number): string {
  if (step === 1) return 'first touch';
  if (step === 2) return 'follow-up 1 of 2';
  if (step === 3) return 'follow-up 2 of 2 (final)';
  return `step ${step}`;
}
