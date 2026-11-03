import { CANONICAL_HOST } from '@/lib/site';
import { FREE_TRIAL_MESSAGES } from '@/data/agent-packages';

/**
 * Моковые данные кабинета клиента.
 *
 * Пока кабинет не подключён к Supabase: значения ниже изображают ответы
 * `clients`, `knowledge_base` и `chat_logs` для тестового клиента «Dental House»
 * (см. scripts/seed-client.mjs). Когда появится настоящая авторизация, этот
 * модуль заменяется загрузкой данных на сервере, а компоненты панелей остаются
 * прежними — они получают данные пропсами из components/dashboard/dashboard-shell.
 */

/** Вкладки SMB-кабинета (free/start/growth): текущий вид, без Control Plane. */
export type DashboardTabId = 'overview' | 'knowledge' | 'dialogs' | 'leads' | 'integrations' | 'settings';

/**
 * Вкладки Enterprise-кабинета.
 *
 * Набор зависит от сегмента, а не от адреса: enterprise не «получает больше
 * вкладок», он получает другой продукт — Control Plane, агентов и проекты
 * вдобавок к операционным инструментам. Общие у всех режимов — «Обзор» и
 * «Настройки».
 */
export type EnterpriseTabId = 'overview' | 'control-plane' | 'agents' | 'projects' | 'settings';

/**
 * Вкладки Mid-Market-кабинета (Agent OS).
 *
 * Ядро продукта — очередь одобрений и агенты; «Результаты» показывают, что
 * автоматизация поймала (записи, заявки, спасённые диалоги). База знаний,
 * диалоги и интеграции остаются: это тот же виджет, просто с автоматизацией.
 */
export type MidMarketTabId = 'overview' | 'approvals' | 'agents' | 'outcomes' | 'settings';

/**
 * Вкладки партнёрского демо-вида.
 *
 * Это не сегмент клиентского кабинета: партнёрский кабинет — отдельный продукт
 * с собственной сессией и своим API. В демо-виде показываем только его
 * разделы, поэтому вместо клиентских вкладок сайдбар получает короткий набор.
 */
export type PartnerTabId = 'my-clients' | 'payouts';

/** Любая вкладка кабинета: конкретный набор выбирает сегмент по тарифу/колонке. */
export type DashboardViewId = DashboardTabId | MidMarketTabId | EnterpriseTabId | PartnerTabId;

export type DialogRole = 'client' | 'agent';

export type LeadStatus = 'new' | 'processed' | 'booked';

export type LeadSource = 'widget' | 'audit' | 'web';

export interface Lead {
  id: string;
  name: string;
  phone: string;
  source: LeadSource;
  /** Готовая подпись даты — как и у сообщений, без парсинга TZ на клиенте. */
  dateLabel: string;
  status: LeadStatus;
}

export interface DialogMessage {
  id: string;
  /** К какому диалогу относится сообщение. */
  dialogId: string;
  /** Готовая подпись даты: кабинет показывает её как есть, без парсинга TZ. */
  dateLabel: string;
  role: DialogRole;
  text: string;
  /**
   * `booking_form` — не реплика клиента, а системная карточка отправленной
   * формы записи. Именно её наличие переводит диалог в статус «Записан»
   * (см. resolveDialogStatus), поэтому статус не дублируется вручную.
   */
  type?: 'text' | 'booking_form';
}

export type ConversationStatus = 'booked' | 'question' | 'lost';

export interface DialogSummary {
  id: string;
  patientName: string;
  /** Телефон нужен и в шапке чата, и в поиске по списку. */
  phone: string;
  lastMessage: string;
  /** Готовая подпись для списка — без парсинга TZ на клиенте. */
  date: string;
  status: ConversationStatus;
}

export const CLIENT = {
  /**
   * Демо-ID из мок-базы (`_mock-supabase.mjs`): по нему API сохранения базы
   * знаний обновляет строку `knowledge_base`. В реальном кабинете id придёт
   * из сессии после авторизации.
   */
  id: '11111111-1111-1111-1111-111111111111',
  name: 'Dental House',
  monogram: 'DH',
  domain: 'dentalhouse.ge',
  niche: 'Стоматологическая клиника',
  city: 'Тбилиси',
  plan: 'Growth',
  planPrice: '$99 / мес',
  paidUntil: '23 ноября 2026',
  apiKey: 'sk_test_dental_123',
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
 * Freemium-лимит: в кабинете показываем прогресс «использовано X из Y».
 *
 * `used` совпадает со STATS.dialogs не случайно — это те же диалоги за месяц.
 * Лимит берётся из тарифа «Старт» (FREE_TRIAL_MESSAGES), а не пишется числом:
 * иначе цифра на сайте и в кабинете разъедется при первом же изменении тарифа.
 */
export const FREE_TRIAL = {
  used: STATS.dialogs,
  limit: FREE_TRIAL_MESSAGES,
} as const;

/** Исчерпан ли бесплатный лимит: от этого зависит текст в прогресс-баре. */
export const FREE_TRIAL_EXHAUSTED = FREE_TRIAL.limit > 0 && FREE_TRIAL.used >= FREE_TRIAL.limit;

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
 Телефон и WhatsApp: +995 XXX XX XX XX.
Адрес: Тбилиси, ул. Руставели, 24.

Правила
Перенос записи — не позднее чем за 3 часа до приёма.
Оплата на месте: наличные или карта.`;

/**
 * Пять диалогов за месяц для вкладки «Диалоги». В реальном кабинете список
 * собирается из `chat_logs`, сгруппированных по сессии; здесь важна форма:
 * клиент, последняя реплика, дата и статус.
 */
export const DIALOGS_LIST: DialogSummary[] = [
  {
    id: 'dlg-1805',
    patientName: 'Анна Ковалёва',
    phone: '+995 595 12 34 56',
    lastMessage: 'Отлично, запишите на субботу.',
    date: '23 окт., 14:04',
    status: 'booked',
  },
  {
    id: 'dlg-1804',
    patientName: 'Георгий Мамаладзе',
    phone: '+995 599 77 10 22',
    lastMessage: 'Понятно, спасибо. Подумаю.',
    date: '23 окт., 12:15',
    status: 'question',
  },
  {
    id: 'dlg-1803',
    patientName: 'Нино Берадзе',
    phone: '+995 555 03 18 90',
    lastMessage: 'Спасибо, приду в пятницу.',
    date: '22 окт., 18:40',
    status: 'booked',
  },
  {
    id: 'dlg-1802',
    patientName: 'Давид Асатиани',
    phone: '+995 593 44 21 07',
    lastMessage: 'Понял, подумаю.',
    date: '22 окт., 11:05',
    status: 'lost',
  },
  {
    id: 'dlg-1801',
    patientName: 'Мария Ломидзе',
    phone: '+995 598 30 55 14',
    lastMessage: 'Здравствуйте! Сколько стоит чистка зубов?',
    date: '21 окт., 16:20',
    status: 'question',
  },
];

/** Переписка: одна лента на все диалоги, связь — по `dialogId`. */
export const MESSAGES: DialogMessage[] = [
  // Анна: чистка → имплантация → телефон → форма записи.
  {
    id: 'msg-1805-1',
    dialogId: 'dlg-1805',
    dateLabel: '23 окт., 13:58',
    role: 'client',
    text: 'Здравствуйте! Сколько стоит чистка зубов?',
  },
  {
    id: 'msg-1805-2',
    dialogId: 'dlg-1805',
    dateLabel: '23 окт., 13:59',
    role: 'agent',
    text: 'Добрый день! Профессиональная чистка — от 100 GEL, длится около 40 минут. Записать вас?',
  },
  {
    id: 'msg-1805-3',
    dialogId: 'dlg-1805',
    dateLabel: '23 окт., 14:02',
    role: 'client',
    text: 'А сколько стоит имплантация?',
  },
  {
    id: 'msg-1805-4',
    dialogId: 'dlg-1805',
    dateLabel: '23 окт., 14:03',
    role: 'agent',
    text: 'Имплантация — от 800 GEL, точная цена после консультации.',
  },
  {
    id: 'msg-1805-5',
    dialogId: 'dlg-1805',
    dateLabel: '23 окт., 14:04',
    role: 'client',
    text: 'Отлично, запишите на субботу. Телефон +995 595 12 34 56.',
  },
  {
    id: 'msg-1805-6',
    dialogId: 'dlg-1805',
    dateLabel: '23 окт., 14:04',
    role: 'agent',
    type: 'booking_form',
    text: 'Заявка на запись отправлена',
  },

  // Георгий: спросил про отбеливание, до записи не дошёл.
  {
    id: 'msg-1804-1',
    dialogId: 'dlg-1804',
    dateLabel: '23 окт., 12:10',
    role: 'client',
    text: 'Здравствуйте! Делаете ли отбеливание?',
  },
  {
    id: 'msg-1804-2',
    dialogId: 'dlg-1804',
    dateLabel: '23 окт., 12:11',
    role: 'agent',
    text: 'Да, отбеливание — от 300 GEL. Перед процедурой нужна консультация врача.',
  },
  {
    id: 'msg-1804-3',
    dialogId: 'dlg-1804',
    dateLabel: '23 окт., 12:15',
    role: 'client',
    text: 'Понятно, спасибо. Подумаю.',
  },

  // Нино: записалась на пятницу, форма отправлена.
  {
    id: 'msg-1803-1',
    dialogId: 'dlg-1803',
    dateLabel: '22 окт., 18:32',
    role: 'client',
    text: 'Здравствуйте! Можно записаться на пятницу после 18:00?',
  },
  {
    id: 'msg-1803-2',
    dialogId: 'dlg-1803',
    dateLabel: '22 окт., 18:33',
    role: 'agent',
    text: 'Да, есть окно в 18:30. Записать вас?',
  },
  {
    id: 'msg-1803-3',
    dialogId: 'dlg-1803',
    dateLabel: '22 окт., 18:39',
    role: 'client',
    text: 'Да, давайте. +995 555 03 18 90.',
  },
  {
    id: 'msg-1803-4',
    dialogId: 'dlg-1803',
    dateLabel: '22 окт., 18:40',
    role: 'agent',
    type: 'booking_form',
    text: 'Заявка на запись отправлена',
  },

  // Давид: спросил цену и ушёл думать — статус «Потерян».
  {
    id: 'msg-1802-1',
    dialogId: 'dlg-1802',
    dateLabel: '22 окт., 10:58',
    role: 'client',
    text: 'Сколько стоит имплантация?',
  },
  {
    id: 'msg-1802-2',
    dialogId: 'dlg-1802',
    dateLabel: '22 окт., 10:59',
    role: 'agent',
    text: 'От 800 GEL, точная стоимость — после консультации.',
  },
  {
    id: 'msg-1802-3',
    dialogId: 'dlg-1802',
    dateLabel: '22 окт., 11:05',
    role: 'client',
    text: 'Понял, подумаю.',
  },

  // Мария: только вопрос, без записи.
  {
    id: 'msg-1801-1',
    dialogId: 'dlg-1801',
    dateLabel: '21 окт., 16:18',
    role: 'client',
    text: 'Здравствуйте! Сколько стоит чистка зубов?',
  },
  {
    id: 'msg-1801-2',
    dialogId: 'dlg-1801',
    dateLabel: '21 окт., 16:19',
    role: 'agent',
    text: 'Добрый день! От 100 GEL, длится около 40 минут.',
  },
  {
    id: 'msg-1801-3',
    dialogId: 'dlg-1801',
    dateLabel: '21 окт., 16:20',
    role: 'client',
    text: 'Спасибо!',
  },
];

/**
 * Статус диалога по данным, а не по ручной метке: если в переписке есть
 * отправленная форма `booking_form`, диалог точно «Записан». Остальные
 * статусы («Вопрос», «Потерян») берём из списка.
 */
export function resolveDialogStatus(dialog: DialogSummary): ConversationStatus {
  const hasBookingForm = MESSAGES.some(
    (message) => message.dialogId === dialog.id && message.type === 'booking_form',
  );

  return hasBookingForm ? 'booked' : dialog.status;
}

export const LEADS: Lead[] = [
  {
    id: 'lead-512',
    name: 'Анна Ковалёва',
    phone: '+995 595 12 34 56',
    source: 'widget',
    dateLabel: '23 окт. 2026, 14:02',
    status: 'new',
  },
  {
    id: 'lead-511',
    name: 'Георгий Мамаладзе',
    phone: '+995 599 77 10 22',
    source: 'audit',
    dateLabel: '23 окт. 2026, 12:15',
    status: 'processed',
  },
  {
    id: 'lead-510',
    name: 'Нино Берадзе',
    phone: '+995 555 03 18 90',
    source: 'web',
    dateLabel: '22 окт. 2026, 18:40',
    status: 'booked',
  },
  {
    id: 'lead-509',
    name: 'Давид Асатиани',
    phone: '+995 593 44 21 07',
    source: 'widget',
    dateLabel: '22 окт. 2026, 11:05',
    status: 'new',
  },
  {
    id: 'lead-508',
    name: 'Мария Ломидзе',
    phone: '+995 598 30 55 14',
    source: 'audit',
    dateLabel: '21 окт. 2026, 16:20',
    status: 'booked',
  },
];
