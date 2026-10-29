/**
 * Тексты блока «Внедрение под ключ» (HighTicketBlock) на всех активных языках.
 *
 * Почему отдельный модуль, а не тексты в компоненте: блок живёт на двух
 * лендингах (/concierge и /en/concierge), и правило проекта — новый UI-блок
 * выходит сразу на всех активных языках. `Record<HighTicketLang, HighTicketCopy>`
 * превращает это правило в ошибку компиляции: добавили язык в `HighTicketLang` —
 * TypeScript потребует словарь, пока его нет, сборка не пройдёт.
 *
 * Что здесь есть, кроме видимого текста:
 *  - `source` — тег заявки в landing_leads (`high_ticket` / `high_ticket_en`),
 *    чтобы воронки двух лендингов не смешивались в дашборде;
 *  - `privacyHref` — своя политика конфиденциальности на языке страницы;
 *  - `productLabel` — значение поля product в заявке.
 *
 * Переводим смысл, а не слова (docs/BRAND_GUIDELINES.md §3.7): английский
 * вариант короче, без «seamless/cutting-edge/leverage», с той же честной
 * оговоркой, что подписка оплачивается отдельно.
 */

export type HighTicketLang = 'ru' | 'en';

export interface HighTicketCopy {
  /** Источник лида: /api/lead принимает оба значения. */
  source: 'high_ticket' | 'high_ticket_en';
  /** Куда ведёт ссылка на политику конфиденциальности в согласии. */
  privacyHref: string;
  /** Значение поля product в заявке (в Telegram видно формат услуги). */
  productLabel: string;
  eyebrow: string;
  titleLine1: string;
  titleLine2: string;
  lead: string;
  benefits: { title: string; text: string }[];
  priceEyebrow: string;
  price: string;
  priceSuffix: string;
  priceNote: string;
  included: string[];
  ctaLabel: string;
  ctaNote: string;
  stepsEyebrow: string;
  steps: { num: string; kicker: string; title: string; text: string }[];
  modal: {
    idleTitle: string;
    idleDescription: string;
    sentTitle: string;
    sentDescription: string;
    sentNote: string;
    telegramLink: string;
    close: string;
    closeAria: string;
    nameLabel: string;
    namePlaceholder: string;
    phoneLabel: string;
    phonePlaceholder: string;
    telegramLabel: string;
    telegramOptional: string;
    telegramPlaceholder: string;
    consentPrefix: string;
    consentLink: string;
    submit: string;
    sending: string;
    errorFallback: string;
    errorLink: string;
    footer: string;
    /** Заголовок сообщения в Telegram, если форма ушла в fallback. */
    telegramMessageTitle: string;
  };
}

export const HIGH_TICKET_COPY: Record<HighTicketLang, HighTicketCopy> = {
  ru: {
    source: 'high_ticket',
    privacyHref: '/privacy',
    productLabel: 'Внедрение под ключ',
    eyebrow: '/ Внедрение под ключ',
    titleLine1: 'Мы сделаем всё за вас.',
    titleLine2: 'Вам останется принимать заявки.',
    lead: 'Не нужно разбираться в SaaS, тарифах и коде и не нужно нанимать IT-специалиста. Расскажете о бизнесе на 20-минутном созвоне — консьержа настроим, наполним и подключим мы.',
    benefits: [
      {
        title: 'Вы — только на брифе',
        text: '20 минут разговора о бизнесе простыми словами. Всё остальное делаем без вас.',
      },
      {
        title: 'Мы всё настроим',
        text: 'База знаний, сценарии ответов, запись и передача администратору — наша работа.',
      },
      {
        title: 'Поставим на сайт',
        text: 'Одна строка кода или установка нашими руками. Проверим на компьютере и телефоне.',
      },
      {
        title: 'Останемся на связи',
        text: 'Покажем, где смотреть заявки в Telegram, и поможем после запуска.',
      },
    ],
    priceEyebrow: '/ Стоимость',
    price: 'от $800',
    priceSuffix: 'разово',
    priceNote: 'Фиксированная смета после 20-минутного созвона. Без скрытых доплат.',
    included: [
      'Настройка под ваш бизнес',
      'База знаний и сценарии ответов',
      'Установка на сайт',
      'Запуск и обучение команды',
    ],
    ctaLabel: 'Получить консультацию',
    ctaNote: 'Подписка на консьержа — от $49/мес, оплачивается отдельно.',
    stepsEyebrow: '/ Как проходит внедрение',
    steps: [
      {
        num: '01',
        kicker: 'Бриф',
        title: '20 минут',
        text: 'Что продаёте и о чём спрашивают клиенты. Термины и технические детали не нужны.',
      },
      {
        num: '02',
        kicker: 'Настройка',
        title: '5–7 дней',
        text: 'Собираем консьержа, наполняем базу знаний и проверяем ответы на реальных вопросах.',
      },
      {
        num: '03',
        kicker: 'Запуск',
        title: 'Готово',
        text: 'Ставим на сайт, подключаем заявки в Telegram и показываем, где их смотреть.',
      },
    ],
    modal: {
      idleTitle: 'Обсудим внедрение',
      idleDescription: '20 минут без терминов и презентаций. Оставьте контакт — вернёмся с планом и сметой.',
      sentTitle: 'Заявка у нас.',
      sentDescription:
        'Свяжемся в течение рабочего дня: разберём бизнес, ответим на вопросы и скажем, что войдёт в работу.',
      sentNote: 'Если удобнее в Telegram — напишите напрямую, ответим там же.',
      telegramLink: 'Telegram',
      close: 'Закрыть',
      closeAria: 'Закрыть',
      nameLabel: 'Имя',
      namePlaceholder: 'Как к вам обращаться',
      phoneLabel: 'Телефон',
      phonePlaceholder: '+995 …',
      telegramLabel: 'Telegram',
      telegramOptional: '— необязательно',
      telegramPlaceholder: '@username',
      consentPrefix: 'Согласен на обработку персональных данных по',
      consentLink: 'политике',
      submit: 'Отправить заявку',
      sending: 'Отправляем…',
      errorFallback: 'Ошибка. Попробуйте ещё раз или напишите в Telegram.',
      errorLink: 'Написать в Telegram',
      footer: 'Ответим в течение рабочего дня. Подписка на консьержа оплачивается отдельно.',
      telegramMessageTitle: 'Заявка на внедрение под ключ',
    },
  },

  en: {
    source: 'high_ticket_en',
    privacyHref: '/en/privacy/',
    productLabel: 'Turnkey implementation',
    eyebrow: '/ Turnkey implementation',
    // «Под ключ» в заголовке не калькируем — говорим действием. А вот лейбл
    // «Turnkey implementation» оставляем: в B2B-закупках это узнаваемый термин
    // и он же уходит в product заявки, по которому лид видно в Telegram.
    titleLine1: 'We build it for you.',
    titleLine2: 'You take the leads.',
    lead: 'You do not have to learn the product, compare plans or hire a developer. Tell us about your business on a 20-minute call — we configure, populate and launch the concierge for you.',
    benefits: [
      {
        title: 'One short call',
        text: '20 minutes about your business in plain language. Everything else happens without you.',
      },
      {
        title: 'We set it up',
        text: 'Knowledge base, reply scenarios, booking and human handoff are on us.',
      },
      {
        title: 'We install it',
        text: 'One line of code or a hands-on install. We test it on desktop and mobile.',
      },
      {
        title: 'We stay in touch',
        text: 'We show you where leads land in Telegram and help after launch.',
      },
    ],
    priceEyebrow: '/ Pricing',
    price: 'from $800',
    priceSuffix: 'one-time',
    priceNote: 'A fixed quote after a 20-minute call. No hidden fees.',
    included: [
      'Setup for your business',
      'Knowledge base and reply scenarios',
      'Installation on your website',
      'Launch and team training',
    ],
    // Два слова: лимит подписи кнопки из docs/ui/RULES.md §1 действует и в EN.
    // «Request quote» — понятнее и короче, чем «Request proposal», и совпадает
    // с обещанием фиксированной сметы в priceNote и модалке.
    ctaLabel: 'Request quote',
    ctaNote: 'The concierge subscription is from $49/mo and billed separately.',
    stepsEyebrow: '/ How it works',
    steps: [
      {
        num: '01',
        kicker: 'Brief',
        title: '20 minutes',
        text: 'What you sell and what customers ask. No technical detail required.',
      },
      {
        num: '02',
        kicker: 'Build',
        title: '5–7 days',
        text: 'We assemble the concierge, fill the knowledge base and test answers on real customer questions.',
      },
      {
        num: '03',
        kicker: 'Launch',
        title: 'Done',
        text: 'We install it on your site, connect leads to Telegram and show you where to find them.',
      },
    ],
    modal: {
      idleTitle: 'Scope your implementation',
      idleDescription:
        '20 minutes, no jargon and no slide decks. Leave a contact and we will come back with a plan and a fixed quote.',
      sentTitle: 'Request received.',
      sentDescription:
        'We reply within one business day: we go through your business, answer your questions and outline exactly what is included.',
      sentNote: 'If Telegram is easier, message us directly — we will reply there.',
      telegramLink: 'Telegram',
      close: 'Close',
      closeAria: 'Close',
      nameLabel: 'Name',
      namePlaceholder: 'How should we address you?',
      phoneLabel: 'Phone',
      phonePlaceholder: '+1 …',
      telegramLabel: 'Telegram',
      telegramOptional: '— optional',
      telegramPlaceholder: '@username',
      consentPrefix: 'I agree to the processing of my personal data in line with the',
      consentLink: 'Privacy Policy',
      submit: 'Send request',
      sending: 'Sending…',
      errorFallback: 'Something went wrong. Please try again or message us on Telegram.',
      errorLink: 'Message us on Telegram',
      footer: 'We reply within one business day. The concierge subscription is billed separately.',
      telegramMessageTitle: 'Turnkey implementation request',
    },
  },
};
