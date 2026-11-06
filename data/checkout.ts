import type { AuditLang } from './ai-audit';
import type { AeoServicePlanId } from '@/lib/payments/service-plans';

/**
 * Тексты гостевого чекаута AEO (шаг 2 модалки аудита).
 *
 * Отдельный словарь, а не поля `AUDIT_UI`: у чекаута своя стейт-машина
 * (методы → счёт → ожидание → paid/underpaid/expired), и держать 40 строк
 * внутри оффера аудита было бы нечитаемо. RU/EN обязательны: модалка живёт на
 * обеих страницах, `/ai-search` и `/en/ai-search`.
 *
 * Правила те же, что у остального лендинга: только lucide-иконки, подписи
 * кнопок короткие, суммы берутся из `lib/payments/service-plans.ts`, а не
 * дублируются здесь.
 */

export type CheckoutMethodId = 'sbp' | 'ru_card' | 'intl_card' | 'crypto' | 'cryptobot';

export interface CheckoutMethodCopy {
  id: CheckoutMethodId;
  label: string;
  hint: string;
}

export interface CheckoutCopy {
  eyebrow: string;
  title: string;
  subtitle: string;
  back: string;

  methodTitle: string;
  methodNote: string;
  invoiceLocked: string;
  methods: readonly CheckoutMethodCopy[];
  soon: string;

  planLabel: string;
  totalLabel: string;
  oneTime: string;
  planDescriptions: Record<AeoServicePlanId, string>;

  emailLabel: string;
  emailHint: string;
  emailPlaceholder: string;
  consentPrefix: string;
  privacyLabel: string;
  privacyHref: string;
  emailError: string;
  consentError: string;

  pay: string;
  creating: string;
  secureNote: string;

  amountLabel: string;
  networkLabel: string;
  addressLabel: string;
  copy: string;
  copied: string;
  waiting: string;
  pending: string;
  expiresIn: string;
  minimum: string;
  qrAlt: string;
  qrMissing: string;
  invoiceNote: string;
  feeNote: string;

  cancel: string;
  cancelConfirm: string;
  cancelling: string;
  cancelNotAllowed: string;
  cancelFailed: string;

  paidTitle: string;
  paidBody: string;
  paidNote: string;
  underpaidTitle: string;
  underpaidBody: string;
  expiredTitle: string;
  expiredBody: string;
  errorTitle: string;
  errorBody: string;
  unavailableTitle: string;
  unavailableBody: string;

  newInvoice: string;
  retry: string;
  telegram: string;
  close: string;
}

export const CHECKOUT_UI: Record<AuditLang, CheckoutCopy> = {
  ru: {
    eyebrow: 'AEO',
    title: 'Оплата',
    subtitle: 'Оплата в USDT (TRC20) через BlockBee.',
    back: 'Назад',

    methodTitle: 'Способ оплаты',
    methodNote: 'Остальные способы подключим позже.',
    invoiceLocked: 'Счёт уже создан.',
    soon: 'Скоро',
    methods: [
      { id: 'sbp', label: 'СБП', hint: 'Оплата по QR в банке' },
      { id: 'ru_card', label: 'Карта РФ', hint: 'Мир, Visa, Mastercard' },
      { id: 'intl_card', label: 'Международная карта', hint: 'Visa, Mastercard' },
      { id: 'crypto', label: 'Криптовалюта', hint: 'USDT · TRON (TRC20)' },
      { id: 'cryptobot', label: 'КриптоБот', hint: 'Оплата в Telegram' },
    ],

    planLabel: 'План',
    totalLabel: 'Итого',
    oneTime: 'разово',
    planDescriptions: {
      aeo_starter: 'Отчёт 24 проверок, llms.txt и JSON-LD, инструкция по внедрению.',
      aeo_pro: 'Всё из Starter плюс ежемесячный мониторинг и отчёт.',
      aeo_competitor: 'Аудит конкурента и сравнение с вашим отчётом.',
    },

    emailLabel: 'Email для связи',
    emailHint: 'Менеджер напишет на него, если Telegram недоступен.',
    emailPlaceholder: 'you@company.com',
    consentPrefix: 'Согласен с ',
    privacyLabel: 'политикой конфиденциальности',
    privacyHref: '/privacy',
    emailError: 'Укажите корректный email.',
    consentError: 'Нужно согласие на обработку данных.',

    pay: 'Оплатить',
    creating: 'Создаём счёт',
    secureNote: 'Платёж обрабатывает BlockBee.',

    amountLabel: 'К оплате',
    networkLabel: 'Сеть',
    addressLabel: 'Адрес кошелька',
    copy: 'Копировать',
    copied: 'Скопировано',
    waiting: 'Ожидаем оплату',
    pending: 'Транзакция в сети',
    expiresIn: 'Осталось',
    minimum: 'Минимум',
    qrAlt: 'QR-код адреса оплаты',
    qrMissing: 'QR недоступен — скопируйте адрес.',
    invoiceNote:
      'Отправьте ровно эту сумму — при меньшей сумме доступ не включится автоматически.',
    feeNote: 'Для перевода USDT на TRON нужен TRX на комиссию сети.',

    cancel: 'Отменить оплату',
    cancelConfirm:
      'Вы уверены, что хотите отменить счёт? Не отправляйте крипту на этот адрес.',
    cancelling: 'Отменяем…',
    cancelNotAllowed: 'Счёт уже нельзя отменить: он оплачен или недоплачен.',
    cancelFailed: 'Не удалось отменить счёт. Попробуйте ещё раз.',

    paidTitle: 'Оплачено',
    paidBody: 'Мы начали работу. Детали пришлём в Telegram.',
    paidNote: 'Ничего делать не нужно — менеджер свяжется с вами.',
    underpaidTitle: 'Недоплата',
    underpaidBody: 'Пришло меньше суммы. Мы свяжемся с вами, чтобы решить вопрос.',
    expiredTitle: 'Счёт истёк',
    expiredBody: 'Создайте новый счёт — план и цена не изменятся.',
    errorTitle: 'Не удалось создать счёт',
    errorBody: 'Попробуйте ещё раз или напишите в Telegram.',
    unavailableTitle: 'Оплата временно недоступна',
    unavailableBody: 'Мы уже знаем о проблеме. Напишите в Telegram — поможем.',

    newInvoice: 'Новый счёт',
    retry: 'Повторить',
    telegram: 'Telegram',
    close: 'Закрыть',
  },

  en: {
    eyebrow: 'AEO',
    title: 'Checkout',
    subtitle: 'Payment in USDT (TRC20) via BlockBee.',
    back: 'Back',

    methodTitle: 'Payment method',
    methodNote: 'More methods are coming soon.',
    invoiceLocked: 'Invoice already created.',
    soon: 'Soon',
    methods: [
      { id: 'sbp', label: 'SBP', hint: 'QR in your bank app' },
      { id: 'ru_card', label: 'RU card', hint: 'Mir, Visa, Mastercard' },
      { id: 'intl_card', label: 'International card', hint: 'Visa, Mastercard' },
      { id: 'crypto', label: 'Crypto', hint: 'USDT · TRON (TRC20)' },
      { id: 'cryptobot', label: 'CryptoBot', hint: 'Payment in Telegram' },
    ],

    planLabel: 'Plan',
    totalLabel: 'Total',
    oneTime: 'one-time',
    planDescriptions: {
      aeo_starter: 'Full 24-check report, llms.txt and JSON-LD, implementation guide.',
      aeo_pro: 'Everything in Starter plus monthly monitoring and report.',
      aeo_competitor: "Competitor audit and comparison with your report.",
    },

    emailLabel: 'Contact email',
    emailHint: 'The manager will use it if Telegram is unavailable.',
    emailPlaceholder: 'you@company.com',
    consentPrefix: 'I agree to the ',
    privacyLabel: 'privacy policy',
    privacyHref: '/en/privacy',
    emailError: 'Enter a valid email.',
    consentError: 'Consent is required.',

    pay: 'Pay',
    creating: 'Creating invoice',
    secureNote: 'Payment is processed by BlockBee.',

    amountLabel: 'Amount',
    networkLabel: 'Network',
    addressLabel: 'Wallet address',
    copy: 'Copy',
    copied: 'Copied',
    waiting: 'Waiting for payment',
    pending: 'Transaction in the network',
    expiresIn: 'Time left',
    minimum: 'Minimum',
    qrAlt: 'Payment address QR code',
    qrMissing: 'QR is unavailable — copy the address.',
    invoiceNote:
      'Send exactly this amount — a smaller amount will not activate access automatically.',
    feeNote: 'Sending USDT on TRON requires TRX for the network fee.',

    cancel: 'Cancel payment',
    cancelConfirm:
      'Are you sure you want to cancel the invoice? Do not send crypto to this address.',
    cancelling: 'Cancelling…',
    cancelNotAllowed: 'This invoice can no longer be cancelled: it is paid or underpaid.',
    cancelFailed: 'Could not cancel the invoice. Try again.',

    paidTitle: 'Paid',
    paidBody: 'We have started. Details will follow in Telegram.',
    paidNote: 'Nothing else to do — the manager will contact you.',
    underpaidTitle: 'Underpaid',
    underpaidBody: 'The amount received is lower than the price. We will contact you to resolve it.',
    expiredTitle: 'Invoice expired',
    expiredBody: 'Create a new invoice — the plan and price stay the same.',
    errorTitle: 'Could not create the invoice',
    errorBody: 'Try again or write to us on Telegram.',
    unavailableTitle: 'Payment is temporarily unavailable',
    unavailableBody: 'We are aware of the issue. Write to us on Telegram and we will help.',

    newInvoice: 'New invoice',
    retry: 'Retry',
    telegram: 'Telegram',
    close: 'Close',
  },
};
