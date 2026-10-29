import type { ChatLogEntry } from './types';

/**
 * Фикстура демо-кабинета: учётка, база знаний и журнал диалогов.
 *
 * Модуль изоморфный (как `types.ts` и `widget-config.ts`): его импортируют и
 * серверный стор, и клиентский слой авторизации. Поэтому здесь нет ни `fs`,
 * ни `localStorage` — только данные и чистая функция сборки журнала.
 *
 * Зачем отдельный модуль, а не константы в двух местах:
 *   - серверный вход (`/api/account/login`) создаёт демо-аккаунт на пустом
 *     диске (Render теряет файл при рестарте);
 *   - статический экспорт на GitHub Pages живёт без API, и кнопка «Демо»
 *     собирает тот же аккаунт в localStorage.
 * Если бы тексты лежали в двух местах, кабинет на Render и на GitHub Pages
 * показывал бы разную компанию — а демо продаёт ровно одно: «вот как это
 * выглядит у вас». Одна фикстура — один вид.
 */

/** Учётка демо-компании. Пароль не секрет: это витрина, а не чей-то кабинет. */
export const DEMO_EMAIL = 'demo@clinic.ge';
export const DEMO_PASSWORD = 'demo-pass-123';

/** Название компании: попадает в приветствие консьержа и шапку кабинета. */
export const DEMO_CLINIC_NAME = 'Dental House Tbilisi';

/**
 * База знаний демо-компании. Написана так, как её реально загрузил бы владелец:
 * прайс, часы, адрес и правила — именно по ней виджет отвечает посетителю.
 * Поэтому демо показывает не пустую форму, а работающий консьерж.
 */
export const DEMO_KNOWLEDGE = `Dental House Tbilisi — стоматология в центре Тбилиси.

Услуги и цены
— Консультация — бесплатно при записи на процедуру.
— Профессиональная чистка зубов — от 100 GEL.
— Лечение кариеса — от 150 GEL.
— Имплантация — от 800 GEL (имплант + операция).
— Отбеливание — от 400 GEL.

Режим работы
Ежедневно с 10:00 до 20:00, без выходных.

Запись и контакты
Телефон и WhatsApp: +995 XXX XX XX XX.
Адрес: Тбилиси, ул. Руставели, 24 (вход со двора).

Как записаться
Назовите услугу и удобные дату и время — администратор подтвердит запись в WhatsApp.
Перенос и отмена — не позднее чем за 3 часа до приёма.`;

/** Быстрые кнопки под приветствием: первые вопросы клиента, а не меню услуг. */
export const DEMO_QUICK_REPLIES = [
  'Сколько стоит чистка?',
  'Когда можно записаться?',
  'Где вы находитесь?',
];

interface DemoMessage {
  role: 'user' | 'assistant';
  message: string;
  /** Сколько минут назад отправлено: журнал в кабинете должен выглядеть живым. */
  minutesAgo: number;
}

/**
 * Готовые диалоги демо-компании. Без них кабинет встречал бы пустым журналом и
 * нулевым расходом лимита — а демо должно сразу показывать, как выглядит работа
 * консьержа: вопросы, ответы и запись.
 */
const DEMO_DIALOGS: { dialogId: string; messages: DemoMessage[] }[] = [
  {
    dialogId: 'demo-cleaning',
    messages: [
      { role: 'user', message: 'Здравствуйте! Сколько стоит чистка зубов?', minutesAgo: 26 },
      {
        role: 'assistant',
        message:
          'Здравствуйте! Профессиональная чистка — от 100 GEL. В неё входят ультразвук и полировка. Записать вас? Свободно завтра в 12:00 и 17:30.',
        minutesAgo: 25,
      },
      { role: 'user', message: 'Давайте завтра в 17:30', minutesAgo: 24 },
      {
        role: 'assistant',
        message:
          'Запись подтверждена: завтра в 17:30, чистка зубов. Адрес — Тбилиси, ул. Руставели, 24. Если планы изменятся, напишите не позднее чем за 3 часа.',
        minutesAgo: 23,
      },
    ],
  },
  {
    dialogId: 'demo-implant',
    messages: [
      { role: 'user', message: 'Сколько будет стоить имплантация одного зуба?', minutesAgo: 60 * 5 },
      {
        role: 'assistant',
        message:
          'Имплантация — от 800 GEL: имплант и операция. Точную сумму врач называет после осмотра, консультация бесплатная при записи на процедуру.',
        minutesAgo: 60 * 5 - 1,
      },
      { role: 'user', message: 'А рассрочка есть?', minutesAgo: 60 * 5 - 2 },
      {
        role: 'assistant',
        message:
          'Да, оплату можно разделить на два этапа: установка импланта и коронка. Подробности администратор пришлёт в WhatsApp — +995 XXX XX XX XX.',
        minutesAgo: 60 * 5 - 3,
      },
    ],
  },
  {
    dialogId: 'demo-address',
    messages: [
      { role: 'user', message: 'Вы работаете в выходные?', minutesAgo: 60 * 29 },
      {
        role: 'assistant',
        message:
          'Да, ежедневно с 10:00 до 20:00. Находимся в Тбилиси на ул. Руставели, 24, вход со двора.',
        minutesAgo: 60 * 29 - 1,
      },
    ],
  },
];

/**
 * Журнал демо-аккаунта для файлового стора и мок-хранилища.
 *
 * Id записей детерминированные (`demo-<диалог>-<номер>`): повторный посев не
 * плодит копии — вызывающий код проверяет журнал клиента перед вставкой.
 * Время считается от `now`, поэтому после рестарта демо снова выглядит свежим.
 */
export function demoChatLogs(clientId: string, now: number = Date.now()): ChatLogEntry[] {
  const logs: ChatLogEntry[] = [];

  for (let dialogIndex = 0; dialogIndex < DEMO_DIALOGS.length; dialogIndex += 1) {
    const dialog = DEMO_DIALOGS[dialogIndex];

    for (let messageIndex = 0; messageIndex < dialog.messages.length; messageIndex += 1) {
      const entry = dialog.messages[messageIndex];
      logs.push({
        id: `demo-${dialog.dialogId}-${messageIndex}`,
        clientId,
        dialogId: dialog.dialogId,
        role: entry.role,
        message: entry.message,
        createdAt: new Date(now - entry.minutesAgo * 60_000).toISOString(),
      });
    }
  }

  return logs;
}
