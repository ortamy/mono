/**
 * Lesson progress for /education, stored client-side in localStorage.
 *
 * This lives outside the component and is read through `useSyncExternalStore`
 * (the same pattern as the theme toggle in components/theme-toggle.tsx) rather
 * than `useState` + `useEffect`: seeding state from an effect either causes a
 * cascading render — which `react-hooks/set-state-in-effect` rejects — or a
 * hydration mismatch, because the server cannot know the visitor's progress.
 * With an external store React renders the server snapshot first and then
 * reconciles with the saved value in a single pass.
 *
 * A module-level memory fallback keeps checkboxes usable for the current visit
 * when a write cannot be persisted (quota, blocked storage). `preferMemory` is
 * the switch: while it is set, the in-memory value is the newest one and wins
 * over whatever older value may still be readable.
 */
import { EDUCATION_MODULES } from '@/data/education';

const EDUCATION_PROGRESS_KEY = 'mono_education_progress';

/** Custom event so same-tab subscribers re-read storage after a toggle. */
const EDUCATION_PROGRESS_EVENT = 'mono:education-progress';

const KNOWN_LESSON_IDS: ReadonlySet<string> = new Set(
  EDUCATION_MODULES.flatMap((module) => module.lessons.map((lesson) => lesson.id)),
);

/** Last value written in this tab, used when localStorage is unavailable. */
let memoryFallback = '';

/** True after a failed write: the memory value is newer than storage. */
let preferMemory = false;

/** Raw JSON string; parsing and validation happen in `parseCompletedLessons`. */
export function getProgressSnapshot(): string {
  if (preferMemory) return memoryFallback;
  try {
    return window.localStorage.getItem(EDUCATION_PROGRESS_KEY) ?? '';
  } catch {
    return memoryFallback;
  }
}

/**
 * Server and hydration snapshot: the page must render "0 of N" before the
 * browser can read storage, otherwise markup and hydration disagree.
 */
export function getProgressServerSnapshot(): string {
  return '';
}

export function subscribeToProgress(onChange: () => void): () => void {
  const onLocalChange = () => onChange();

  const onStorage = (event: StorageEvent) => {
    // Unrelated writes (theme, account session, other apps on the origin) must
    // not re-render the hub. A `clear()` arrives with key === null.
    if (event.key !== null && event.key !== EDUCATION_PROGRESS_KEY) return;
    // Another tab now owns the newest value; storage is trustworthy again.
    memoryFallback = event.newValue ?? '';
    preferMemory = false;
    onChange();
  };

  window.addEventListener(EDUCATION_PROGRESS_EVENT, onLocalChange);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(EDUCATION_PROGRESS_EVENT, onLocalChange);
    window.removeEventListener('storage', onStorage);
  };
}

/**
 * Turns the stored JSON into known lesson ids. Unknown ids — left over from an
 * older curriculum or written by hand — are dropped, and duplicates are
 * collapsed, so a malformed value can never push progress past 100%.
 */
export function parseCompletedLessons(raw: string): string[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];

    // Array-based dedupe: the project targets ES5, so spreading a Set is not
    // allowed without downlevel iteration.
    const ids: string[] = [];
    for (const id of parsed) {
      if (typeof id === 'string' && KNOWN_LESSON_IDS.has(id) && !ids.includes(id)) {
        ids.push(id);
      }
    }
    return ids;
  } catch {
    return [];
  }
}

/** Toggles one lesson and notifies every subscriber in this tab. */
export function toggleStoredLesson(lessonId: string): void {
  if (!KNOWN_LESSON_IDS.has(lessonId)) return;

  const current = parseCompletedLessons(getProgressSnapshot());
  const next = current.includes(lessonId)
    ? current.filter((id) => id !== lessonId)
    : [...current, lessonId];
  const serialized = JSON.stringify(next);

  memoryFallback = serialized;
  try {
    window.localStorage.setItem(EDUCATION_PROGRESS_KEY, serialized);
    preferMemory = false;
  } catch {
    // Storage denied or full: keep the new value in memory so the checkbox
    // still responds, even if an older value remains readable.
    preferMemory = true;
  }
  window.dispatchEvent(new Event(EDUCATION_PROGRESS_EVENT));
}
