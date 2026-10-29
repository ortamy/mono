import type { Account } from './types';

/**
 * Пользователь в шапке сайта: то, что нужно для аватара и меню профиля.
 *
 * Модуль изоморфный и намеренно отделён от `server.ts` / `browser.ts`:
 *  - сервер собирает объект из сессии Supabase и отдаёт его в SSR-разметку
 *    (components/site-header-server.tsx), поэтому профиль виден сразу, без
 *    «мигания» кнопок входа;
 *  - клиент досоздаёт такой же объект для старых сессий, которые жили только
 *    в localStorage и ещё не получили HttpOnly-куку (см. signOut/currentSnapshot
 *    в lib/accounts/browser.ts).
 *
 * В шапку не попадают ни id, ни API-ключ, ни тариф: для аватара и меню они не
 * нужны, а каждый лишний байт здесь уезжает в HTML каждой страницы.
 */
export interface HeaderUser {
  /** Отображаемое имя: название компании, иначе email (до @). */
  name: string;
  /** Полный email — единственный способ отличить два одинаковых названия. */
  email: string;
  /** Инициалы для круга аватара (1–2 символа). */
  initials: string;
  /** Роль из сессии: обычный клиент или администратор. */
  role: 'user' | 'admin';
  /** Готовый флаг для меню: сюда уже сведены роль БД и админ-сессия. */
  isAdmin: boolean;
}

/**
 * Предел имени на аватар: длинное название компании не должно растягивать
 * кнопку в шапке. Обрезаем по словам, а не многоточием — многоточие в имени
 * пользователя выглядит как ошибка загрузки данных.
 */
const MAX_NAME_LENGTH = 48;

/** Управляющие символы и повторные пробелы: имя приходит из пользовательских данных. */
function clean(value: string): string {
  return value
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function clamp(value: string, limit: number): string {
  if (value.length <= limit) return value;
  return value.slice(0, limit).trimEnd();
}

/** Отображаемое имя: компания → локальная часть email. */
export function displayNameOf(account: Pick<Account, 'clinicName' | 'email'>): string {
  const clinic = clean(account.clinicName ?? '');
  if (clinic.length > 0) return clamp(clinic, MAX_NAME_LENGTH);

  const email = clean(account.email ?? '');
  const local = email.includes('@') ? email.slice(0, email.indexOf('@')) : email;
  return clamp(local || 'mono.', MAX_NAME_LENGTH);
}

/**
 * Инициалы: до двух первых букв слов имени.
 *
 * Для email-подобного имени («owner@company.ge» → «owner») берём первые две
 * буквы: одна буква в круге выглядит потерянной, а три уже не влезают.
 * `Array.from` — чтобы эмодзи и составные символы не разрезались пополам.
 */
export function initialsOf(name: string): string {
  const letters = Array.from(clean(name));
  if (letters.length === 0) return 'M';

  const words = clean(name).split(/[\s._-]+/).filter(Boolean);
  if (words.length >= 2) {
    const first = Array.from(words[0])[0] ?? '';
    const second = Array.from(words[1])[0] ?? '';
    return `${first}${second}`.toUpperCase();
  }

  return letters.slice(0, 2).join('').toUpperCase();
}

/**
 * Собрать пользователя шапки.
 *
 * `adminSession` — валидная подписанная кука админки (`admin_token`). Это
 * единственный «паспорт» администратора в проекте: пароль админки живёт в env,
 * а не в `accounts`, поэтому роль может приходить из двух источников:
 *  1. `accounts.role = 'admin'` (миграция 022) — роль аккаунта;
 *  2. живая сессия `/admin` в том же браузере — администратор уже доказал
 *     право входа паролем из env.
 * Достаточно любого: ссылка «Админ-панель» сама по себе не даёт доступа —
 * /admin и /api/admin/* по-прежнему закрыты `admin_token`.
 */
export function headerUserOf(
  account: Account,
  options: { adminSession?: boolean } = {},
): HeaderUser {
  const name = displayNameOf(account);
  const fromRole = account.role === 'admin';
  const isAdmin = fromRole || options.adminSession === true;

  return {
    name,
    email: clean(account.email ?? ''),
    initials: initialsOf(name),
    role: isAdmin ? 'admin' : 'user',
    isAdmin,
  };
}
