import type { WhenPredicate } from './schema';

/**
 * Чистое вычисление условного перехода.
 *
 * `when` — это данные, а не код: путь в состоянии + закрытый оператор. Никаких
 * произвольных выражений, поэтому граф безопасно сериализуется в БД и не может
 * «выполнить что-нибудь». Все функции чистые — их проверяют тесты без движка.
 */

/** Достать значение по точечному пути (`a.b.c`) из состояния. */
export function resolvePath(state: Record<string, unknown>, path: string): unknown {
  if (!path) return undefined;
  let cursor: unknown = state;
  for (const part of path.split('.')) {
    if (part === '') return undefined;
    if (cursor === null || cursor === undefined) return undefined;
    if (typeof cursor !== 'object') return undefined;
    cursor = (cursor as Record<string, unknown>)[part];
  }
  return cursor;
}

/**
 * Сравнение для `eq/neq`: примитивы по `===`, объекты — по сериализации.
 *
 * Для ветвления нужны в основном скаляры (`status === 'error'`), но поддержка
 * объектов не мешает сравнивать небольшие структуры целиком. Порядок ключей
 * объекта учитывается — документируем, чтобы автор графа не удивлялся.
 */
export function deepEqual(left: unknown, right: unknown): boolean {
  if (left === right) return true;
  const leftPrimitive = left === null || typeof left !== 'object';
  const rightPrimitive = right === null || typeof right !== 'object';
  if (leftPrimitive || rightPrimitive) return false;
  return JSON.stringify(left) === JSON.stringify(right);
}

/** Порядок для `gt/lt`: числа по величине, строки лексикографически. */
function compareValues(left: unknown, right: unknown): number | null {
  if (typeof left === 'number' && typeof right === 'number') {
    return left < right ? -1 : left > right ? 1 : 0;
  }
  if (typeof left === 'string' && typeof right === 'string') {
    return left < right ? -1 : left > right ? 1 : 0;
  }
  return null;
}

/** `contains`: строка — подстрока, массив — вхождение элемента, объект — ключ. */
function containsValue(container: unknown, needle: unknown): boolean {
  if (typeof container === 'string') return container.includes(String(needle));
  if (Array.isArray(container)) return container.some((item) => deepEqual(item, needle));
  if (container !== null && typeof container === 'object') {
    return Object.prototype.hasOwnProperty.call(container as object, String(needle));
  }
  return false;
}

/** Вычислить предикат против состояния. Неизвестный оператор — `false`. */
export function evaluateWhen(
  predicate: WhenPredicate,
  state: Record<string, unknown>,
): boolean {
  const value = resolvePath(state, predicate.path);
  switch (predicate.op) {
    case 'exists':
      return value !== undefined;
    case 'eq':
      return deepEqual(value, predicate.value);
    case 'neq':
      return !deepEqual(value, predicate.value);
    case 'contains':
      return containsValue(value, predicate.value);
    case 'gt': {
      const cmp = compareValues(value, predicate.value);
      return cmp !== null && cmp > 0;
    }
    case 'lt': {
      const cmp = compareValues(value, predicate.value);
      return cmp !== null && cmp < 0;
    }
    default:
      return false;
  }
}
