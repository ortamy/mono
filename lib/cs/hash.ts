/**
 * Deterministic randomness for the mock world.
 *
 * The seed script, the simulator and the tests must agree on every number
 * across machines and runs, so nothing here uses `Math.random()`. FNV-1a is
 * enough: this is demo data, not cryptography.
 */

export function fnv1a(value: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** Stable float in [0, 1). */
export function hash01(value: string): number {
  return fnv1a(value) / 0x100000000;
}

export function hashInt(value: string, maxExclusive: number): number {
  if (maxExclusive <= 0) return 0;
  return fnv1a(value) % maxExclusive;
}

export function pick<T>(items: readonly T[], seed: string): T {
  if (items.length === 0) throw new Error('pick() needs at least one item');
  return items[hashInt(seed, items.length)];
}

export function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export function round(value: number, digits = 1): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

/** Inclusive integer range, deterministic for a seed. */
export function hashRange(seed: string, min: number, max: number): number {
  if (max <= min) return min;
  return min + hashInt(seed, max - min + 1);
}
