/**
 * Пул задач с фиксированной конкурентностью.
 *
 * Почему не `Promise.all` пачками по 5: пачка ждёт самый медленный сайт, и один
 * зависший URL держит четыре свободных слота. Пул из N воркеров берёт следующую
 * задачу сразу после завершения предыдущей.
 *
 * Порядок результатов совпадает с порядком входа — CSV обязан повторять файл
 * клиента, а не порядок ответов сети.
 */

export async function mapWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  if (items.length === 0) return [];

  const requested = Number.isFinite(limit) ? Math.floor(limit) : 1;
  const size = Math.max(1, Math.min(requested, items.length));
  const results = new Array<R>(items.length);

  let cursor = 0;
  let failed = false;
  let firstError: unknown;

  async function run(): Promise<void> {
    for (;;) {
      // После первой ошибки новые задачи не берём, но уже начатые доводим до
      // конца: так не остаётся «висящих» промисов и unhandled rejection.
      if (failed) return;

      const index = cursor;
      cursor += 1;
      if (index >= items.length) return;

      try {
        results[index] = await worker(items[index] as T, index);
      } catch (error) {
        if (!failed) {
          failed = true;
          firstError = error;
        }
        return;
      }
    }
  }

  await Promise.all(Array.from({ length: size }, () => run()));

  if (failed) throw firstError;
  return results;
}
