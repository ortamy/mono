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
 * when storage is blocked (private mode, third-party storage restrictions).
 */
import { EDUCATION_MODULES } from '@/data/education';

export const EDUCATION_PROGRESS_KEY = 'mono_education_progress';

/** Custom event so same-tab subscribers re-read storage after a toggle. */
const EDUCATION_PROGRESS_EVENT = 'mono:education-progress';

const KNOWN_LESSON_IDS: ReadonlySet<string> = new Set(
  EDUCATION_MODULES.flatMap((module) => module.lessons.map((lesson) => lesson.id)),
);

/** Last value written in this tab, used when localStorage is unavailable. */
let memoryFallback = '';

/** Raw JSON string; parsing and validation happen in `parseCompletedLessons`. */
export function getProgressSnapshot(): string {
  try {
    const stored = window.localStorage.getItem(EDUCATION_PROGRESS_KEY);
    if (stored !== null) return stored;
  } catch {
    return memoryFallback;
  }
  return memoryFallback;
}

/**
 * Server and hydration snapshot: the page must render "0 of N" before the
 * browser can read storage, otherwise markup and hydration disagree.
 */
export function getProgressServerSnapshot(): string {
  return '';
}

export function subscribeToProgress(onChange: () => void): () => void {
  window.addEventListener(EDUCATION_PROGRESS_EVENT, onChange);
  window.addEventListener('storage', onChange);
  return () => {
    window.removeEventListener(EDUCATION_PROGRESS_EVENT, onChange);
    window.removeEventListener('storage', onChange);
  };
}

/**
 * Turns the stored JSON into known lesson ids. Unknown ids — left over from an
 * older curriculum or written by hand — are dropped so they can never inflate
 * the progress bar.
 */
export function parseCompletedLessons(raw: string): string[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (id): id is string => typeof id === 'string' && KNOWN_LESSON_IDS.has(id),
    );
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
  } catch {
    // Storage denied or full: the memory fallback still drives this visit.
  }
  window.dispatchEvent(new Event(EDUCATION_PROGRESS_EVENT));
}
