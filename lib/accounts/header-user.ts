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
  /**
   * Отображаемое имя: у клиента — название компании, у админа — локальная часть
   * почты (чтобы тестовое название компании не выдавалось за личность).
   */
  name: string;
  /**
   * Полный email — единственный способ отличить два одинаковых названия.
   * Пустая строка у админской сессии: `admin_token` знает только staff-логин,
   * а он уже показан в `name`, дублировать его второй строкой не нужно.
   */
  email: string;
  /** Инициалы для круга аватара (1–2 символа). */
  initials: string;
  /** Роль из аккаунта: обычный клиент или администратор. */
  role: 'user' | 'admin';
  /** Готовый флаг для меню: выводится только из роли аккаунта. */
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

/** Отображаемое имя: у админа — почта (личность), у клиента — компания. */
export function displayNameOf(
  account: Pick<Account, 'clinicName' | 'email' | 'role'>,
): string {
  const email = clean(account.email ?? '');
  const local = email.includes('@') ? email.slice(0, email.indexOf('@')) : email;

  /**
   * Админ — это человек, а не компания, под которой он завёл тестовый кабинет.
   * Название компании в шапке («Dental House») читается как чужой аккаунт,
   * поэтому админ видит свой логин — локальную часть почты, а полный email уже
   * стоит строкой ниже в меню профиля. Клиентов это не касается: им название
   * компании и нужно.
   */
  if (account.role === 'admin' && local) return clamp(local, MAX_NAME_LENGTH);

  const clinic = clean(account.clinicName ?? '');
  if (clinic.length > 0) return clamp(clinic, MAX_NAME_LENGTH);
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
 * Собрать пользователя шапки из клиентского аккаунта.
 *
 * Роль здесь — только `accounts.role` (миграция 022): функция ничего не знает
 * о куках, поэтому её можно вызывать на клиенте для старых localStorage-сессий.
 * Живую админскую сессию (`admin_token`) обрабатывает `adminHeaderUser` ниже —
 * это второй, независимый источник личности в шапке.
 */
export function headerUserOf(account: Account): HeaderUser {
  const name = displayNameOf(account);
  const isAdmin = account.role === 'admin';

  return {
    name,
    email: clean(account.email ?? ''),
    initials: initialsOf(name),
    role: isAdmin ? 'admin' : 'user',
    isAdmin,
  };
}

/**
 * Пользователь шапки из живой сессии `/admin` (`admin_token`).
 *
 * Зачем: основатель входит в панель и проверяет публичный сканер и пейволл в
 * том же браузере. Без этой ветки на `/` снова появлялась кнопка «Войти», хотя
 * сервер уже знает, кто это: админская кука подписана HMAC и проверяется без
 * похода в БД (`readAdminToken`).
 *
 * Токен знает только staff-логин, поэтому:
 *  - `name` — логин: это и есть имя человека в системе, а не название его
 *    тестового кабинета;
 *  - `email` пустой: почты у staff-сессии нет, а вторая строка с тем же
 *    логином выглядела бы как сбой загрузки данных;
 *  - роль всегда admin, и это единственное место, где шапка ставит корону по
 *    куке, а не по `accounts.role`.
 *
 * Секрет в HTML не уходит: `admin_token` подписан, но сам токен сюда не
 * попадает — только логин, который его владелец и так знает.
 */
export function adminHeaderUser(login: string): HeaderUser {
  const name = clamp(clean(login), MAX_NAME_LENGTH) || 'admin';

  return {
    name,
    email: '',
    initials: initialsOf(name),
    role: 'admin',
    isAdmin: true,
  };
}
