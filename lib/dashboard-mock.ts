import { CANONICAL_HOST } from '@/lib/site';

/**
 * Моковые данные кабинета клиента.
 *
 * Пока кабинет не подключён к Supabase: значения ниже изображают ответы
 * `clients`, `knowledge_base` и `chat_logs` для тестового клиента «Dental House»
 * (см. scripts/seed-client.mjs). Когда появится настоящая авторизация, этот
 * модуль заменяется загрузкой данных на сервере, а компоненты панелей остаются
 * прежними — они получают данные пропсами из components/dashboard/dashboard-shell.
 */

export type DashboardTabId = 'overview' | 'knowledge' | 'dialogs' | 'leads' | 'settings';

export type DialogRole = 'client' | 'agent';

export type LeadStatus = 'new' | 'progress' | 'booked';

export interface Lead {
  id: string;
  name: string;
  phone: string;
  /** Готовая подпись даты — как и у сообщений, без парсинга TZ на клиенте. */
  dateLabel: string;
  status: LeadStatus;
}

export interface DialogMessage {
  id: string;
  /** Готовая подпись даты: кабинет показывает её как есть, без парсинга TZ. */
  dateLabel: string;
  role: DialogRole;
  text: string;
}

export const CLIENT = {
  name: 'Dental House',
  monogram: 'DH',
  domain: 'dentalhouse.ge',
  niche: 'Стоматологическая клиника',
  city: 'Тбилиси',
  plan: 'Growth',
  planPrice: '149 GEL / мес',
  paidUntil: '23 ноября 2026',
  apiKey: 'sk_test_123',
  email: 'hello@dentalhouse.ge',
} as const;

export const STATS = {
  dialogs: 142,
  dialogsDelta: '+18%',
  dialogsDeltaLabel: 'к сентябрю',
  leads: 12,
  leadsConversion: '8,5% от диалогов',
  /** Ряд для спарклайна — форма важнее точных значений. */
  sparkline: [38, 44, 41, 52, 49, 58, 63, 59, 71, 68, 79, 86],
} as const;

/**
 * Скрипт виджета отдаётся с канонического хоста (Render), а не с зеркала GitHub
 * Pages: API виджета (`/api/widget/*`) в статическом экспорте не существует.
 * Поэтому в сниппете именно CANONICAL_HOST, а не siteUrl текущей сборки.
 */
export function buildInstallSnippet(apiKey: string): string {
  return `<script src="${CANONICAL_HOST}/widget.js" data-api-key="${apiKey}"></script>`;
}

export const INSTALL_SNIPPET = buildInstallSnippet(CLIENT.apiKey);

export const KNOWLEDGE_BASE = `Стоматология Dental House, Тбилиси.

Услуги и цены
— Профессиональная чистка зубов — от 100 GEL.
— Отбеливание — от 300 GEL.
— Имплантация — от 800 GEL, точная стоимость после консультации.
— Консультация врача — бесплатно при записи на процедуру.

Режим работы
Ежедневно с 10:00 до 20:00, без выходных.

Запись
Телефон и WhatsApp: +995 595 77 48 55.
Адрес: Тбилиси, ул. Руставели, 24.

Правила
Перенос записи — не позднее чем за 3 часа до приёма.
Оплата на месте: наличные или карта.`;

export const DIALOGS: DialogMessage[] = [
  {
    id: 'msg-1805',
    dateLabel: '23 окт. 2026, 14:04',
    role: 'client',
    text: 'Отлично, запишите на субботу. Телефон +995 595 77 48 55.',
  },
  {
    id: 'msg-1804',
    dateLabel: '23 окт. 2026, 14:03',
    role: 'agent',
    text: 'Имплантация — от 800 GEL, точная цена после консультации. Работаем ежедневно с 10:00 до 20:00.',
  },
  {
    id: 'msg-1803',
    dateLabel: '23 окт. 2026, 14:03',
    role: 'client',
    text: 'А сколько стоит имплантация?',
  },
  {
    id: 'msg-1802',
    dateLabel: '22 окт. 2026, 11:37',
    role: 'agent',
    text: 'Добрый день! Профессиональная чистка — от 100 GEL, длится около 40 минут. Записать вас?',
  },
  {
    id: 'msg-1801',
    dateLabel: '22 окт. 2026, 11:36',
    role: 'client',
    text: 'Здравствуйте! Сколько стоит чистка зубов?',
  },
];

export const LEADS: Lead[] = [
  {
    id: 'lead-512',
    name: 'Анна Ковалёва',
    phone: '+995 595 12 34 56',
    dateLabel: '23 окт. 2026, 14:02',
    status: 'new',
  },
  {
    id: 'lead-511',
    name: 'Георгий Мамаладзе',
    phone: '+995 599 77 10 22',
    dateLabel: '23 окт. 2026, 12:15',
    status: 'progress',
  },
  {
    id: 'lead-510',
    name: 'Нино Берадзе',
    phone: '+995 555 03 18 90',
    dateLabel: '22 окт. 2026, 18:40',
    status: 'booked',
  },
  {
    id: 'lead-509',
    name: 'Давид Асатиани',
    phone: '+995 593 44 21 07',
    dateLabel: '22 окт. 2026, 11:05',
    status: 'new',
  },
  {
    id: 'lead-508',
    name: 'Мария Ломидзе',
    phone: '+995 598 30 55 14',
    dateLabel: '21 окт. 2026, 16:20',
    status: 'booked',
  },
];
