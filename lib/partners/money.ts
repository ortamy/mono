/**
 * Деньги партнёрской программы: валюта выплаты и перевод платежа в неё.
 *
 * Партнёру платят в долларах — так обещает лендинг (`formatUsd`, `$200/$750/
 * $10,000`). Клиент же платит в той валюте, в которой договорился: через TBC —
 * в лари, криптой — в стейблкоине, по счёту — в долларах. Раньше начисление
 * считалось от числа без валюты, поэтому платёж 99 ₾ превращался в «US$19.80»:
 * партнёр получал 20% от цифры, а не 20% от денег.
 *
 * Здесь одна точка, где платёж приводится к валюте выплаты. Курс — конфиг
 * (`MONO_GEL_PER_USD`), а не константа в коде: лари двигается, и правка курса не
 * должна требовать релиза.
 *
 * Модуль изоморфный (только числа и `process.env`), чтобы его могли проверять
 * тесты без сервера и без базы.
 */

/** Валюта, в которой партнёр получает начисление и выплату. */
export const PAYOUT_CURRENCY = 'USD' as const;

/**
 * Курс по умолчанию: сколько лари в одном долларе.
 *
 * 2.70 — ориентир Национального банка Грузии на момент запуска программы.
 * Значение переопределяется `MONO_GEL_PER_USD` на окружении; в коде оно нужно
 * только чтобы платёж в лари не считался долларом, если переменную забыли.
 */
export const DEFAULT_GEL_PER_USD = 2.7;

/** Округление до копеек — как `numeric(10,2)` в Supabase. */
export function roundMoney(value: number): number {
  return Math.round((Number.isFinite(value) ? value : 0) * 100) / 100;
}

/**
 * Действующий курс лари к доллару.
 *
 * Невалидная или отрицательная переменная окружения не должна обнулять
 * начисления: в этом случае честно возвращаем курс по умолчанию и продолжаем.
 * Запятая как разделитель принимается: админ может вписать «2,70».
 */
export function gelPerUsd(): number {
  const raw = process.env.MONO_GEL_PER_USD;
  if (typeof raw !== 'string' || raw.trim() === '') return DEFAULT_GEL_PER_USD;

  const parsed = Number(raw.replace(',', '.').trim());
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_GEL_PER_USD;
}

/** Сумма начисления после перевода в валюту выплаты. */
export interface PayoutAmount {
  /** Сколько начисляем партнёру (в `PAYOUT_CURRENCY`). */
  amount: number;
  currency: typeof PAYOUT_CURRENCY;
  /** Сколько заплатил клиент — для сверки в админке и в истории. */
  sourceAmount: number;
  sourceCurrency: string;
  /** Применённый курс: 1 для USD, `gelPerUsd()` для GEL. */
  rate: number;
}

/**
 * Платёж клиента → сумма в валюте выплаты.
 *
 * Неизвестная валюта считается долларом: закрытый список валют задаёт схема
 * админского роута (`z.enum(['USD','GEL'])`), поэтому «неизвестная» здесь — это
 * старое значение из файлового стора, а не пользовательский ввод.
 */
export function toPayoutUsd(
  amount: number,
  sourceCurrency: string = PAYOUT_CURRENCY,
): PayoutAmount {
  const safeAmount = Number.isFinite(amount) && amount > 0 ? amount : 0;
  const currency = (sourceCurrency || PAYOUT_CURRENCY).trim().toUpperCase();

  if (currency === 'GEL') {
    const rate = gelPerUsd();
    return {
      amount: roundMoney(safeAmount / rate),
      currency: PAYOUT_CURRENCY,
      sourceAmount: roundMoney(safeAmount),
      sourceCurrency: 'GEL',
      rate,
    };
  }

  return {
    amount: roundMoney(safeAmount),
    currency: PAYOUT_CURRENCY,
    sourceAmount: roundMoney(safeAmount),
    sourceCurrency: currency || PAYOUT_CURRENCY,
    rate: 1,
  };
}
