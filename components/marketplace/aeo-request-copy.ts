/**
 * Тексты формы брифа для assisted-товара AEO-аудитора.
 *
 * Отдельный словарь, как `ax-copy.ts`: форма живёт в кабинете, а не на витрине,
 * и не должна разрастаться в общий `copy.ts`. Оба языка обязательны.
 */

export type AeoRequestLang = 'ru' | 'en';

export interface AeoRequestCopy {
  title: string;
  lead: string;
  urlLabel: string;
  urlPlaceholder: string;
  competitorsLabel: string;
  competitorsPlaceholder: string;
  competitorsHint: string;
  noteLabel: string;
  notePlaceholder: string;
  submit: string;
  sending: string;
  cancel: string;
  close: string;
  successTitle: string;
  successText: string;
  openReport: string;
  savedOnly: string;
  errorRequired: string;
  errorUrl: string;
  errorGeneric: string;
}

const RU: AeoRequestCopy = {
  title: 'Заявка на AEO-аудит',
  lead: 'Укажите сайт и конкурентов. Студия прогонит аудит в админке и пришлёт PDF на email аккаунта.',
  urlLabel: 'Сайт',
  urlPlaceholder: 'https://clinic.ge',
  competitorsLabel: 'Конкуренты (необязательно)',
  competitorsPlaceholder: 'https://a.ge, https://b.ge',
  competitorsHint: 'До трёх адресов через запятую или с новой строки.',
  noteLabel: 'Комментарий (необязательно)',
  notePlaceholder: 'Что важно проверить в первую очередь',
  submit: 'Отправить заявку',
  sending: 'Отправляем…',
  cancel: 'Отмена',
  close: 'Закрыть',
  successTitle: 'Заявка отправлена',
  successText: 'Мы прогоним аудит и пришлём PDF на email аккаунта.',
  openReport: 'Открыть отчёт',
  savedOnly: 'Заявка сохранена, но уведомление менеджеру не ушло. Напишите в поддержку, если ответа нет.',
  errorRequired: 'Укажите адрес сайта.',
  errorUrl: 'Нужен публичный адрес сайта: https://example.com',
  errorGeneric: 'Не удалось отправить заявку. Попробуйте ещё раз.',
};

const EN: AeoRequestCopy = {
  title: 'Request an AEO audit',
  lead: 'Add your site and competitors. The studio runs the audit in the admin panel and emails the PDF to the account address.',
  urlLabel: 'Website',
  urlPlaceholder: 'https://clinic.ge',
  competitorsLabel: 'Competitors (optional)',
  competitorsPlaceholder: 'https://a.ge, https://b.ge',
  competitorsHint: 'Up to three addresses, separated by commas or new lines.',
  noteLabel: 'Comment (optional)',
  notePlaceholder: 'What to check first',
  submit: 'Send request',
  sending: 'Sending…',
  cancel: 'Cancel',
  close: 'Close',
  successTitle: 'Request sent',
  successText: 'We will run the audit and email the PDF to the account address.',
  openReport: 'Open report',
  savedOnly: 'The request is saved, but the manager notification failed. Contact support if you do not hear back.',
  errorRequired: 'Add your website address.',
  errorUrl: 'A public website address is required: https://example.com',
  errorGeneric: 'Could not send the request. Try again.',
};

export function aeoRequestCopy(lang: AeoRequestLang): AeoRequestCopy {
  return lang === 'en' ? EN : RU;
}
