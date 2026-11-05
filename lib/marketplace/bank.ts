/**
 * Реквизиты для ручного банковского перевода.
 *
 * В проекте нет и не должно быть зашитых IBAN: реквизиты — это деньги, и
 * подставленный по умолчанию счёт означал бы «клиент платит не туда». Поэтому
 * банк включается только когда владелец задал env, а до тех пор модалка честно
 * пишет «реквизиты пришлём» — заказ всё равно создаётся и попадает админу.
 *
 * Переменные:
 *   MARKETPLACE_BANK_RECIPIENT — получатель (обязателен);
 *   MARKETPLACE_BANK_IBAN      — IBAN/номер счёта (обязателен);
 *   MARKETPLACE_BANK_NAME      — банк (необязателен);
 *   MARKETPLACE_BANK_SWIFT     — SWIFT/BIC (необязателен).
 */

export interface BankRequisites {
  recipient: string;
  bank: string | null;
  iban: string;
  swift: string | null;
}

function value(name: string): string {
  return (process.env[name] || '').trim();
}

export function bankRequisites(): BankRequisites | null {
  const recipient = value('MARKETPLACE_BANK_RECIPIENT');
  const iban = value('MARKETPLACE_BANK_IBAN');
  if (!recipient || !iban) return null;

  return {
    recipient,
    iban,
    bank: value('MARKETPLACE_BANK_NAME') || null,
    swift: value('MARKETPLACE_BANK_SWIFT') || null,
  };
}

export function bankConfigured(): boolean {
  return bankRequisites() !== null;
}

/**
 * Номер ручного счёта: его клиент пишет в назначении платежа, по нему админ
 * находит заказ. Короткий и однозначный — первые 8 символов uuid.
 */
export function bankReference(orderId: string): string {
  return `MKT-${orderId.replace(/-/g, '').slice(0, 8).toUpperCase()}`;
}
