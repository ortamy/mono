/**
 * Ошибка правки заявки с HTTP-статусом.
 *
 * Отдельный класс, а не общий `Error`: роут должен отличать «заявка не
 * найдена» (404) и «неизвестный статус» (400) от падения базы (500), иначе
 * админка покажет 500 на любую опечатку.
 */
export class LeadError extends Error {
  status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.name = 'LeadError';
    this.status = status;
  }
}
