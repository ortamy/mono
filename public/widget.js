/**
 * mono. AI-виджет — встраиваемый консьерж для сайтов клиентов.
 *
 * Подключение на стороннем сайте:
 *
 *   <script src="https://ваш-домен/widget.js" data-api-key="pk_..." defer></script>
 *
 * Необязательные атрибуты:
 *   data-api-base — адрес API, если виджет раздаётся не с того же домена,
 *                   где живут /api/widget/* (по умолчанию берётся origin скрипта);
 *   data-title    — заголовок в шапке окна (по умолчанию имя клиента из config).
 *
 * Скрипт самодостаточный: без сборки, зависимостей и глобальных стилей.
 * Вся разметка живёт в Shadow DOM, поэтому CSS сайта-хоста (Tailwind, reset,
 * глобальные `* { box-sizing }` и т.п.) на виджет не влияет и наоборот.
 *
 * API (см. app/api/widget/*):
 *   GET  /api/widget/config?api_key=…  ->
 *        { name, welcomeMessage, theme, avatarUrl, quickReplies, lang }
 *   POST /api/widget/chat              -> { reply }
 *                                        | { type: 'booking_form', service }
 *                                        | { type: 'booking_card', appointment }
 *                                        | { type: 'human_escalation' }
 *   GET  /api/widget/messages?session_id=…&api_key=…
 *                                      -> { status, messages: [...] }
 *
 * Human-in-the-Loop: после ответа human_escalation виджет показывает системное
 * сообщение и раз в 3 секунды забирает ответы менеджера из Telegram.
 */
(function () {
  'use strict';

  if (window.__monoWidgetLoaded) return;
  window.__monoWidgetLoaded = true;

  /* ------------------------------------------------------------------ */
  /* 1. Конфигурация из тега <script>                                    */
  /* ------------------------------------------------------------------ */

  var script =
    document.currentScript ||
    (function () {
      var all = document.getElementsByTagName('script');
      for (var i = all.length - 1; i >= 0; i--) {
        if (/(?:^|\/)widget\.js(?:[?#]|$)/.test(all[i].src)) return all[i];
      }
      return null;
    })();

  var apiKey = script && (script.getAttribute('data-api-key') || '');
  if (!apiKey) {
    console.warn('[mono widget] Не задан data-api-key — виджет не запущен.');
    return;
  }

  var apiBase = (script.getAttribute('data-api-base') || '').replace(/\/+$/, '');
  if (!apiBase) {
    try {
      apiBase = new URL(script.src, window.location.href).origin;
    } catch (e) {
      apiBase = '';
    }
  }

  var storageKey = 'mono-ai-widget:' + apiKey;
  var MAX_STORED = 60;
  var REQUEST_TIMEOUT = 30000;

  // Язык интерфейса: берётся из config клиента (ru по умолчанию).
  // Бот отвечает на том же языке, на котором его настроили в pilot-clients.ts,
  // поэтому визуал и речь всегда согласованы — грузинский пациент не видит
  // русских кнопок и не слышит B2B-формулировок «записаться на созвон».
  var lang = 'ru';

  /**
   * White-label оформление. Пока конфиг не пришёл, виджет рисуется в
   * нейтральной тёмной теме — той же, что была до настройки бренда. После
   * ответа /api/widget/config значения заменяются на цвета и тексты клиники.
   */
  var DEFAULT_THEME = {
    primaryColor: '#0d9488',
    bgColor: '#0a0a0a',
    textColor: '#ffffff',
  };
  var theme = {
    primaryColor: DEFAULT_THEME.primaryColor,
    bgColor: DEFAULT_THEME.bgColor,
    textColor: DEFAULT_THEME.textColor,
  };
  var widgetName = '';

  /**
   * CTA «Оставить заявку» из конфига клиента. null — кнопки нет: у клиники
   * запись на приём идёт через чат, лишняя кнопка только отвлекает.
   */
  var leadButton = null;

  /**
   * Сценарий заявки: `lead` — B2B-сайт (цель вместо даты и услуги), иначе
   * запись на приём. Значение приходит из config.mode.
   */
  var leadMode = false;

  /**
   * Сценарий брони для подписей карточки: 'booking' — запись на приём,
   * 'hotel' — номер, 'restaurant' — столик. Значение приходит из config.mode;
   * от него зависят только заголовок карточки и подписи строк, формат
   * сообщения booking_card общий.
   */
  var bookingMode = 'booking';

  var HEX_COLOR = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

  function normalizeHex(value, fallback) {
    return typeof value === 'string' && HEX_COLOR.test(value.trim()) ? value.trim() : fallback;
  }

  /** #abc -> #aabbcc: альфа-канал в rgba складывается только из полной формы. */
  function expandHex(value) {
    if (/^#[0-9a-f]{3}$/i.test(value)) {
      return (
        '#' +
        value
          .slice(1)
          .split('')
          .map(function (char) {
            return char + char;
          })
          .join('')
      );
    }
    return HEX_COLOR.test(value) ? value : '#000000';
  }

  function rgbOf(hex) {
    var full = expandHex(hex).slice(1);
    return {
      r: parseInt(full.slice(0, 2), 16),
      g: parseInt(full.slice(2, 4), 16),
      b: parseInt(full.slice(4, 6), 16),
    };
  }

  function rgba(hex, alpha) {
    var rgb = rgbOf(hex);
    return 'rgba(' + rgb.r + ',' + rgb.g + ',' + rgb.b + ',' + alpha + ')';
  }

  /**
   * Цвет текста поверх заливки: у тёмно-бирюзовой шапки белый, у белой —
   * почти чёрный. Считаем по яркости sRGB, а не по среднему каналов: иначе
   * жёлтый primary получал бы нечитаемый белый текст.
   */
  function contrastOn(hex) {
    var rgb = rgbOf(hex);
    var luminance = (0.2126 * rgb.r + 0.7152 * rgb.g + 0.0722 * rgb.b) / 255;
    return luminance > 0.6 ? '#0a0a0a' : '#ffffff';
  }

  /** Логотип с корня (`/logo.png`) живёт рядом с API, а не с сайтом клиники. */
  function resolveAssetUrl(url) {
    if (typeof url !== 'string' || !url.trim()) return '';
    var value = url.trim();
    if (/^(?:https?:)?\/\//i.test(value) || /^data:image\//i.test(value)) return value;
    if (value.charAt(0) === '/' && apiBase) return apiBase + value;
    return value;
  }

  function applyTheme() {
    var onPrimary = contrastOn(theme.primaryColor);
    var lightBackground = contrastOn(theme.bgColor) === '#0a0a0a';
    var target = root.style;

    target.setProperty('--mw-primary', theme.primaryColor);
    target.setProperty('--mw-on-primary', onPrimary);
    target.setProperty('--mw-bg', theme.bgColor);
    target.setProperty('--mw-text', theme.textColor);
    target.setProperty('--mw-text-soft', rgba(theme.textColor, 0.72));
    target.setProperty('--mw-text-dim', rgba(theme.textColor, 0.55));
    target.setProperty('--mw-line', rgba(theme.textColor, 0.16));
    target.setProperty('--mw-line-strong', rgba(theme.textColor, 0.26));
    target.setProperty('--mw-surface', rgba(theme.textColor, 0.05));
    target.setProperty('--mw-surface-strong', rgba(theme.textColor, 0.1));
    target.setProperty('--mw-hover', rgba(theme.textColor, 0.12));
    target.setProperty('--mw-primary-soft', rgba(theme.primaryColor, 0.14));
    target.setProperty('--mw-shadow', lightBackground ? 'rgba(15,23,42,.18)' : 'rgba(0,0,0,.55)');
    target.setProperty('--mw-shadow-soft', lightBackground ? 'rgba(15,23,42,.16)' : 'rgba(0,0,0,.36)');
    target.setProperty('--mw-scheme', lightBackground ? 'light' : 'dark');
  }

  var STRINGS = {
    ru: {
      widgetTitle: 'AI Консьерж',
      fallbackGreeting: 'Привет! Я AI-консьерж. Задавайте вопросы, и я помогу вам.',
      openChat: 'Открыть AI-консьержа',
      closeChat: 'Закрыть чат',
      typing: 'Консьерж печатает',
      typingLabel: 'Печатает…',
      waitingManager: 'Ожидает менеджера',
      managerJoined: 'Администратор подключился к диалогу',
      managerName: 'Менеджер',
      waitingPlaceholder: 'Напишите менеджеру…',
      bookingCardTitle: 'Заявка оформлена',
      bookingCardNote: 'Мы свяжемся с вами для подтверждения.',
      hotelCardTitle: 'Номер забронирован',
      hotelCardNote: 'Ждём вас. Подтверждение придёт на телефон.',
      hotelDateLabel: 'Заезд / выезд',
      hotelServiceLabel: 'Гостей',
      restaurantCardTitle: 'Столик забронирован',
      restaurantCardNote: 'Ждём вас в указанное время.',
      restaurantDateLabel: 'Дата и время',
      restaurantServiceLabel: 'Гостей',
      beautyCardTitle: 'Запись оформлена',
      beautyCardNote: 'Ждём вас. Мастер подтвердит время.',
      autoCardTitle: 'Заявка оформлена',
      autoCardNote: 'Свяжемся, чтобы подтвердить время и стоимость.',
      wineryCardTitle: 'Дегустация забронирована',
      wineryCardNote: 'Ждём вас в Кахетии. Подтверждение придёт на телефон.',
      serviceDateLabel: 'Дата и время',
      wineryServiceLabel: 'Программа',
      leadButton: 'Оставить заявку',
      leadFormTitle: 'Оставить заявку',
      labelGoal: 'Цель',
      placeholderGoal: 'Например: сайт, дизайн, ИИ-агент',
      errorGoal: 'Напишите, что нужно',
      leadThanks: 'Спасибо! Заявка ушла менеджеру — свяжусь с вами.',
      message: 'Сообщение',
      send: 'Отправить',
      online: 'Онлайн',
      voiceStart: 'Сказать голосом',
      voiceStop: 'Остановить запись',
      voiceListening: 'Слушаю… Говорите',
      voicePlaceholder: 'Говорите — текст появится здесь',
      voiceDone: 'Готово. Проверьте текст и отправьте.',
      voiceDenied: 'Нет доступа к микрофону. Разрешите его в настройках браузера.',
      voiceNoSpeech: 'Не расслышал. Попробуйте ещё раз.',
      voiceError: 'Не удалось распознать речь. Попробуйте ещё раз.',
      consentPrefix: 'Отправляя сообщение, вы соглашаетесь с',
      consentLink: 'политикой конфиденциальности',
      teaserText: 'Есть вопросы? Я онлайн!',
      teaserClose: 'Закрыть подсказку',
      feedbackUp: 'Ответ полезен',
      feedbackDown: 'Ответ не полезен',
      feedbackThanks: 'Спасибо за оценку',
      formService: function (service) {
        return service ? 'Запись: ' + service : 'Оставьте контакты — мы свяжемся с вами';
      },
      labelName: 'Имя',
      labelPhone: 'Телефон',
      labelDate: 'Дата',
      labelService: 'Услуга',
      placeholderName: 'Как вас зовут',
      placeholderPhone: '+995 ...',
      placeholderService: 'Например, чистка зубов',
      submit: 'Отправить',
      submitting: 'Отправляем…',
      errorName: 'Укажите имя',
      errorPhone: 'Укажите телефон',
      errorDate: 'Выберите дату',
      thanks: 'Спасибо! Мы свяжемся с вами.',
      leadFail: 'Не удалось отправить заявку. Попробуйте ещё раз.',
      noReply: 'Извините, я не могу ответить на этот вопрос.',
      netError: 'Не удалось получить ответ. Проверьте соединение и попробуйте ещё раз.',
    },
    ka: {
      widgetTitle: 'AI კონსიერჟი',
      fallbackGreeting: 'გამარჯობა! მე ვარ AI-კონსიერჟი. დასვით კითხვა და დაგეხმარებით.',
      openChat: 'AI-კონსიერჟის გახსნა',
      closeChat: 'ჩატის დახურვა',
      typing: 'კონსიერჟი წერს',
      typingLabel: 'წერს…',
      waitingManager: 'მენეჯერს ელოდება',
      managerJoined: 'ადმინისტრატორი ჩაერთო დიალოგში',
      managerName: 'მენეჯერი',
      waitingPlaceholder: 'მისწერეთ მენეჯერს…',
      bookingCardTitle: 'განაცხადი გაფორმდა',
      bookingCardNote: 'დასადასტურებლად დაგიკავშირდებით.',
      hotelCardTitle: 'ნომერი დაჯავშნილია',
      hotelCardNote: 'გელოდებით. დადასტურება ტელეფონზე მოგივათ.',
      hotelDateLabel: 'შესვლა / გასვლა',
      hotelServiceLabel: 'სტუმრები',
      restaurantCardTitle: 'მაგიდა დაჯავშნილია',
      restaurantCardNote: 'გელოდებით მითითებულ დროს.',
      restaurantDateLabel: 'თარიღი და დრო',
      restaurantServiceLabel: 'სტუმრები',
      beautyCardTitle: 'ვიზიტი დაჯავშნილია',
      beautyCardNote: 'გელოდებით. ოსტატი დაგიდასტურებთ დროს.',
      autoCardTitle: 'განაცხადი მიღებულია',
      autoCardNote: 'დაგიკავშირდებით დროისა და ფასის დასადასტურებლად.',
      wineryCardTitle: 'დეგუსტაცია დაჯავშნილია',
      wineryCardNote: 'გელოდებით კახეთში. დადასტურება ტელეფონზე მოგივათ.',
      serviceDateLabel: 'თარიღი და დრო',
      wineryServiceLabel: 'პროგრამა',
      leadButton: 'განაცხადის დატოვება',
      leadFormTitle: 'განაცხადის დატოვება',
      labelGoal: 'მიზანი',
      placeholderGoal: 'მაგ.: საიტი, დიზაინი, AI-აგენტი',
      errorGoal: 'მოგვწერეთ, რა გჭირდებათ',
      leadThanks: 'გმადლობთ! განაცხადი მენეჯერს გაეგზავნა — დაგიკავშირდებით.',
      message: 'შეტყობინება',
      send: 'გაგზავნა',
      online: 'ონლაინ',
      voiceStart: 'ხმით თქმა',
      voiceStop: 'ჩაწერის შეჩერება',
      voiceListening: 'ვისმენ… ილაპარაკეთ',
      voicePlaceholder: 'ილაპარაკეთ — ტექსტი აქ გამოჩნდება',
      voiceDone: 'მზადაა. შეამოწმეთ ტექსტი და გაგზავნეთ.',
      voiceDenied: 'მიკროფონზე წვდომა არ არის. დაუშვით ის ბრაუზერის პარამეტრებში.',
      voiceNoSpeech: 'ვერ მოვისმინე. სცადეთ თავიდან.',
      voiceError: 'მეტყველების ამოცნობა ვერ მოხერხდა. სცადეთ თავიდან.',
      consentPrefix: 'შეტყობინების გაგზავნით თქვენ ეთანხმებით',
      consentLink: 'კონფიდენციალურობის პოლიტიკას',
      teaserText: 'კითხვები გაქვთ? მე ონლაინ ვარ!',
      teaserClose: 'მინიშნების დახურვა',
      feedbackUp: 'პასუხი სასარგებლოა',
      feedbackDown: 'პასუხი არ არის სასარგებლო',
      feedbackThanks: 'გმადლობთ შეფასებისთვის',
      formService: function (service) {
        return service ? 'ჩაწერა: ' + service : 'დატოვეთ კონტაქტი — ჩვენ დაგიკავშირდებით';
      },
      labelName: 'სახელი',
      labelPhone: 'ტელეფონი',
      labelDate: 'თარიღი',
      labelService: 'მომსახურება',
      placeholderName: 'რა გქვიათ',
      placeholderPhone: '+995 ...',
      placeholderService: 'მაგ.: კბილების გაწმენდა',
      submit: 'გაგზავნა',
      submitting: 'იგზავნება…',
      errorName: 'მიუთითეთ სახელი',
      errorPhone: 'მიუთითეთ ტელეფონი',
      errorDate: 'აირჩიეთ თარიღი',
      thanks: 'გმადლობთ! ჩვენ დაგიკავშირდებით.',
      leadFail: 'განაცხადი ვერ გაიგზავნა. სცადეთ თავიდან.',
      noReply: 'ბოდიში, ამ კითხვაზე პასუხს ვერ გაგცემთ.',
      netError: 'პასუხი ვერ მივიღე. შეამოწმეთ კავშირი და სცადეთ თავიდან.',
    },
    en: {
      widgetTitle: 'AI Concierge',
      fallbackGreeting: 'Hi! I am an AI concierge. Ask me anything and I will help.',
      openChat: 'Open AI concierge',
      closeChat: 'Close chat',
      typing: 'Concierge is typing',
      typingLabel: 'Typing…',
      waitingManager: 'Waiting for a manager',
      managerJoined: 'A human administrator has joined the dialog',
      managerName: 'Manager',
      waitingPlaceholder: 'Message the manager…',
      bookingCardTitle: 'Booking confirmed',
      bookingCardNote: 'We will contact you to confirm.',
      hotelCardTitle: 'Room booked',
      hotelCardNote: 'See you soon. We will confirm by phone.',
      hotelDateLabel: 'Check-in / out',
      hotelServiceLabel: 'Guests',
      restaurantCardTitle: 'Table booked',
      restaurantCardNote: 'See you at the reserved time.',
      restaurantDateLabel: 'Date and time',
      restaurantServiceLabel: 'Guests',
      beautyCardTitle: 'Appointment booked',
      beautyCardNote: 'See you soon. The specialist will confirm the time.',
      autoCardTitle: 'Request received',
      autoCardNote: 'We will contact you to confirm the time and price.',
      wineryCardTitle: 'Tasting booked',
      wineryCardNote: 'See you in Kakheti. We will confirm by phone.',
      serviceDateLabel: 'Date and time',
      wineryServiceLabel: 'Program',
      leadButton: 'Leave a request',
      leadFormTitle: 'Leave a request',
      labelGoal: 'Goal',
      placeholderGoal: 'e.g. website, design, AI agent',
      errorGoal: 'Tell us what you need',
      leadThanks: 'Thank you! Your request was sent to the manager.',
      message: 'Message',
      send: 'Send',
      online: 'Online',
      voiceStart: 'Speak',
      voiceStop: 'Stop recording',
      voiceListening: 'Listening… Speak now',
      voicePlaceholder: 'Speak — the text will appear here',
      voiceDone: 'Done. Check the text and send it.',
      voiceDenied: 'Microphone access is blocked. Allow it in your browser settings.',
      voiceNoSpeech: 'I did not catch that. Try again.',
      voiceError: 'Could not recognise speech. Try again.',
      consentPrefix: 'By sending a message, you agree to our',
      consentLink: 'privacy policy',
      teaserText: 'Any questions? I am online!',
      teaserClose: 'Close prompt',
      feedbackUp: 'Helpful answer',
      feedbackDown: 'Not helpful',
      feedbackThanks: 'Thanks for the feedback',
      formService: function (service) {
        return service ? 'Booking: ' + service : 'Leave your contact details and we will get back to you';
      },
      labelName: 'Name',
      labelPhone: 'Phone',
      labelDate: 'Date',
      labelService: 'Service',
      placeholderName: 'Your name',
      placeholderPhone: '+995 ...',
      placeholderService: 'e.g. teeth cleaning',
      submit: 'Send',
      submitting: 'Sending…',
      errorName: 'Enter your name',
      errorPhone: 'Enter your phone',
      errorDate: 'Choose a date',
      thanks: 'Thank you! We will contact you.',
      leadFail: 'Could not send the request. Please try again.',
      noReply: 'Sorry, I cannot answer this question.',
      netError: 'Could not get a response. Check your connection and try again.',
    },
  };

  function t(key, arg) {
    var dict = STRINGS[lang] || STRINGS.ru;
    var val = dict[key];
    if (typeof val === 'function') return val(arg);
    return val;
  }

  /* ------------------------------------------------------------------ */
  /* 2. Состояние и локальное хранилище                                  */
  /* ------------------------------------------------------------------ */

  /**
   * @typedef {{ role: 'user'|'assistant'|'system'|'manager', text: string, error?: boolean,
   *   kind?: 'form'|'booking_card', id?: string, feedback?: 'up'|'down', from?: string,
   *   appointment?: object }} Message
   */

  /** @type {Message[]} */
  var messages = [];

  var MESSAGE_ROLES = ['user', 'assistant', 'system', 'manager'];

  /** Клиентский id реплики: по нему 👍/👎 связываются с ответом в Supabase. */
  function createMessageId() {
    return 'm_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 9);
  }

  /** @returns {Message[]} */
  function loadHistory() {
    try {
      var raw = window.localStorage.getItem(storageKey);
      if (!raw) return [];
      var parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed
        .filter(function (m) {
          return m && typeof m.text === 'string' && MESSAGE_ROLES.indexOf(m.role) !== -1;
        })
        .map(function (m) {
          var item = { role: m.role, text: m.text };

          // Карточка записи и ответ менеджера переживают перезагрузку: иначе
          // пациент после обновления страницы видел бы диалог без заявки.
          if (m.kind === 'booking_card' && m.appointment && typeof m.appointment === 'object') {
            item.kind = 'booking_card';
            item.appointment = {
              name: typeof m.appointment.name === 'string' ? m.appointment.name : '',
              phone: typeof m.appointment.phone === 'string' ? m.appointment.phone : '',
              date: typeof m.appointment.date === 'string' ? m.appointment.date : '',
              service: typeof m.appointment.service === 'string' ? m.appointment.service : '',
            };
          }
          if (typeof m.id === 'string' && m.id) item.id = m.id;
          else if (m.role === 'assistant' || m.role === 'manager') item.id = createMessageId();
          if (m.feedback === 'up' || m.feedback === 'down') item.feedback = m.feedback;
          if (typeof m.from === 'string') item.from = m.from;
          return item;
        })
        .slice(-MAX_STORED);
    } catch (e) {
      return [];
    }
  }

  function saveHistory() {
    try {
      var persistable = messages
        .filter(function (m) {
          // Незаполненные формы не сохраняем: после перезагрузки пустая форма
          // без контекста только мешает.
          return !m.error && m.kind !== 'form' && m.kind !== 'lead_form';
        })
        .slice(-MAX_STORED);
      window.localStorage.setItem(storageKey, JSON.stringify(persistable));
    } catch (e) {
      /* приватный режим / quota exceeded — молча живём без истории */
    }
  }

  /* ------------------------------------------------------------------ */
  /* 3. Разметка внутри Shadow DOM                                      */
  /* ------------------------------------------------------------------ */

  var host = document.createElement('div');
  host.setAttribute('data-mono-widget', '');
  // Обёртка на весь вьюпорт: pointer-events выключены, чтобы не перехватывать
  // клики по сайту. Кликабельны только кнопка и окно чата.
  host.style.cssText =
    'position:fixed;inset:0;z-index:2147483000;pointer-events:none;';
  var shadow = host.attachShadow({ mode: 'open' });

  var style = document.createElement('style');
  style.textContent = [
    ':host{all:initial}',
    // box-sizing только внутри shadow DOM: width:100% + padding блока не должны
    // давать карточкам и формам лишние 24px, из-за которых чат получал
    // горизонтальный скроллбар.
    '*,*::before,*::after{box-sizing:border-box}',
    // Атрибут hidden должен побеждать display:flex у кнопки и панели.
    '.launcher[hidden],.panel[hidden]{display:none!important}',
    '.root{position:absolute;inset:0;pointer-events:none;',
    // Значения по умолчанию: applyTheme() переопределяет их инлайн-стилем,
    // но первый кадр (до ответа конфига) не должен быть прозрачным.
    '--mw-primary:#0d9488;--mw-on-primary:#ffffff;--mw-bg:#0a0a0a;--mw-text:#ffffff;',
    '--mw-text-soft:rgba(255,255,255,.72);--mw-text-dim:rgba(255,255,255,.55);',
    '--mw-line:rgba(255,255,255,.16);--mw-line-strong:rgba(255,255,255,.26);',
    '--mw-surface:rgba(255,255,255,.05);--mw-surface-strong:rgba(255,255,255,.1);',
    '--mw-hover:rgba(255,255,255,.12);--mw-primary-soft:rgba(13,148,136,.14);',
    '--mw-shadow:rgba(0,0,0,.55);--mw-shadow-soft:rgba(0,0,0,.28);--mw-scheme:dark;',
    "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif;}",
    '.launcher,.panel{pointer-events:auto}',

    '.launcher{position:absolute;right:24px;bottom:24px;width:56px;height:56px;',
    'border-radius:9999px;border:1px solid var(--mw-line);',
    'background:var(--mw-primary);',
    'color:var(--mw-on-primary);display:flex;align-items:center;justify-content:center;cursor:pointer;',
    'box-shadow:0 8px 24px var(--mw-shadow-soft);transition:filter .25s ease,transform .25s ease}',
    '.launcher:after{content:"";position:absolute;inset:-7px;border-radius:inherit;',
    'border:1px solid var(--mw-primary);opacity:.22;animation:mw-halo 3.2s ease-out 1;pointer-events:none}',
    '@keyframes mw-halo{0%{transform:scale(.92);opacity:.28}70%,100%{transform:scale(1.18);opacity:0}}',
    '.launcher:hover{filter:brightness(.92);transform:translateY(-1px)}',
    '.launcher:focus-visible,.close:focus-visible{',
    'outline:2px solid var(--mw-on-primary);outline-offset:2px}',
    '.send:focus-visible,.quick button:focus-visible,.form-submit:focus-visible{',
    'outline:2px solid var(--mw-primary);outline-offset:2px}',

    // Ширина: 380px вместо жёстких 340px — карточка заявки и форма читаются
    // заметно спокойнее, а min() не даёт окну вылезти за узкий экран, когда
    // медиа-запрос ниже ещё не включился.
    '.panel{position:absolute;right:24px;bottom:96px;width:min(400px,calc(100vw - 48px));',
    'height:min(600px,calc(100vh - 120px));',
    'display:flex;flex-direction:column;overflow:hidden;border-radius:20px;',
    'background:var(--mw-bg);',
    'border:1px solid var(--mw-line);box-shadow:0 24px 80px var(--mw-shadow);',
    'color:var(--mw-text);color-scheme:var(--mw-scheme);',
    'transform-origin:bottom right;animation:mw-in .18s ease-out}',
    '@keyframes mw-in{from{opacity:0;transform:scale(.96) translateY(6px)}to{opacity:1;transform:none}}',

    '.head{position:relative;overflow:hidden;display:flex;align-items:center;justify-content:space-between;',
    'padding:12px 16px;background:var(--mw-primary);color:var(--mw-on-primary);',
    'border-bottom:1px solid var(--mw-line);flex:none}',
    // Мягкий блик в шапке: глубина без градиентной «AI-заливки» на весь экран.
    '.head:after{content:"";position:absolute;right:-36px;top:-62px;width:150px;height:150px;',
    'border-radius:9999px;background:rgba(255,255,255,.14);pointer-events:none}',
    '.status,.close{position:relative;z-index:1}',
    '.status{display:flex;align-items:center;gap:8px;min-width:0}',
    '.titles{display:flex;flex-direction:column;min-width:0;gap:1px;line-height:1.2}',
    '.sub{font-size:11px;font-weight:400;color:var(--mw-on-primary);opacity:.85;',
    'white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:none}',
    '.sub[data-visible="1"]{display:block}',
    '.avatar{width:26px;height:26px;border-radius:9999px;object-fit:cover;flex:none;',
    'border:1px solid var(--mw-on-primary);background:var(--mw-primary-soft)}',
    '.avatar[hidden]{display:none}',
    '.dot{width:8px;height:8px;border-radius:9999px;background:#22c55e;flex:none;',
    'box-shadow:0 0 0 2px var(--mw-primary);animation:mw-pulse 2s ease-in-out infinite}',
    '@keyframes mw-pulse{0%,100%{opacity:1}50%{opacity:.45}}',
    '.title{font-size:14px;font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.close{background:none;border:0;cursor:pointer;color:var(--mw-on-primary);opacity:.72;padding:4px;',
    'display:flex;align-items:center;justify-content:center;border-radius:6px;transition:opacity .2s}',
    '.close:hover{opacity:1}',

    // overflow-x:hidden — иначе браузер сам включает горизонтальную прокрутку
    // (у overflow-y:auto второй осью становится auto), и любое длинное значение
    // внутри сообщения рисует в чате горизонтальный скроллбар.
    '.messages{flex:1;overflow-y:auto;overflow-x:hidden;padding:16px;',
    'display:flex;flex-direction:column;gap:12px;',
    'scrollbar-width:thin;scrollbar-color:var(--mw-line-strong) transparent}',
    '.messages::-webkit-scrollbar{width:6px}',
    '.messages::-webkit-scrollbar-thumb{background:var(--mw-line-strong);border-radius:3px}',

    '.msg{max-width:85%;padding:10px 16px;font-size:14px;line-height:1.45;',
    'white-space:pre-wrap;overflow-wrap:anywhere;border-radius:16px}',
    '.msg.user{margin-left:auto;background:var(--mw-primary);color:var(--mw-on-primary);border-top-right-radius:4px}',
    '.msg.assistant{margin-right:auto;background:var(--mw-surface-strong);color:var(--mw-text);border-top-left-radius:4px}',
    '.msg.error{background:rgba(239,68,68,.15);border:1px solid rgba(239,68,68,.35);color:#fecaca}',
    /* Модель иногда отвечает markdown-списком. Рендерим его структурой,
       а не сырыми звёздочками: текст остаётся textContent, HTML не вставляем. */
    '.msg-rich{white-space:normal}',
    '.msg-rich p{margin:0}',
    '.msg-rich p+p{margin-top:6px}',
    '.msg-rich ul,.msg-rich ol{margin:4px 0 0;padding-left:18px}',
    '.msg-rich li{margin:2px 0}',
    '.msg-rich strong{font-weight:600}',
    /* Системное событие Human-in-the-Loop: «Администратор подключился». */
    '.msg.system{align-self:center;max-width:100%;font-size:12px;line-height:1.4;text-align:center;',
    'padding:6px 12px;border-radius:9999px;background:rgba(34,197,94,.12);',
    'border:1px solid rgba(34,197,94,.35);color:#4ade80;white-space:normal}',
    '.msg.manager{margin-right:auto;background:var(--mw-surface-strong);color:var(--mw-text);',
    'border-top-left-radius:4px;border-left:2px solid #22c55e}',
    '.msg-tag{display:block;font-size:10px;font-weight:600;letter-spacing:.04em;text-transform:uppercase;',
    'color:#4ade80;margin-bottom:2px}',

    /* Оценка ответа: две маленькие иконки под репликой бота. */
    '.feedback{display:flex;align-items:center;gap:2px;align-self:flex-start;',
    'margin:-6px 0 0 4px;min-height:22px}',
    '.feedback button{width:24px;height:24px;padding:0;border:0;border-radius:6px;',
    'background:transparent;color:var(--mw-text-dim);display:flex;align-items:center;',
    'justify-content:center;cursor:pointer;transition:background .2s ease,color .2s ease}',
    '.feedback button:hover:not(:disabled){background:var(--mw-hover);color:var(--mw-text)}',
    '.feedback button:focus-visible{outline:2px solid var(--mw-primary);outline-offset:1px}',
    '.feedback button.is-selected{background:var(--mw-primary-soft);color:var(--mw-primary)}',
    '.feedback button:disabled{cursor:default;opacity:.75}',
    '.feedback-status{font-size:10px;line-height:1.3;color:var(--mw-text-dim);margin-left:2px}',

    '.typing{display:flex;align-items:center;gap:4px;margin-right:auto;',
    'background:var(--mw-surface-strong);padding:12px 16px;border-radius:16px;border-top-left-radius:4px}',
    '.typing-text{font-size:12px;color:var(--mw-text-soft);margin-right:4px}',
    '.typing i{width:6px;height:6px;border-radius:9999px;background:var(--mw-text-dim);display:block}',
    '.typing i:nth-child(2){animation-delay:.2s}',
    '.typing i:nth-child(3){animation-delay:.4s}',
    '.typing i{animation:mw-blink 1.2s infinite ease-in-out}',
    '@keyframes mw-blink{0%,80%,100%{opacity:.25}40%{opacity:1}}',

    '.quick{display:flex;flex-wrap:wrap;gap:8px;padding:0 0 4px}',
    '.quick button{border:1px solid var(--mw-line-strong);background:none;color:var(--mw-text);',
    'border-radius:9999px;padding:4px 12px;font-size:12px;cursor:pointer;font-family:inherit;',
    'transition:background .2s ease;text-align:left}',
    '.quick button:hover{background:var(--mw-hover)}',

    /* Teaser рядом с лаунчером: не автооткрывает чат и живёт в зоне кнопки. */
    '.teaser{position:absolute;right:24px;bottom:96px;max-width:262px;pointer-events:auto;',
    'padding:11px 34px 11px 14px;border-radius:16px;background:var(--mw-bg);color:var(--mw-text);',
    'border:1px solid var(--mw-line);box-shadow:0 16px 40px var(--mw-shadow-soft);',
    'animation:mw-in .2s ease-out}',
    '.teaser[hidden]{display:none!important}',
    '.teaser:after{content:"";position:absolute;right:20px;bottom:-6px;width:12px;height:12px;',
    'background:var(--mw-bg);border-right:1px solid var(--mw-line);border-bottom:1px solid var(--mw-line);',
    'transform:rotate(45deg);pointer-events:none}',
    '.teaser-body{border:0;background:none;padding:0;font:inherit;font-size:13px;line-height:1.4;',
    'color:inherit;text-align:left;cursor:pointer}',
    '.teaser-body:hover{color:var(--mw-primary)}',
    '.teaser-body:focus-visible{outline:2px solid var(--mw-primary);outline-offset:2px}',
    '.teaser-close{position:absolute;top:5px;right:5px;width:24px;height:24px;padding:0;border:0;',
    'border-radius:6px;background:transparent;color:var(--mw-text-dim);display:flex;',
    'align-items:center;justify-content:center;cursor:pointer;transition:background .2s ease,color .2s ease}',
    '.teaser-close:hover{background:var(--mw-hover);color:var(--mw-text)}',
    '.teaser-close:focus-visible{outline:2px solid var(--mw-primary);outline-offset:1px}',

    '.composer{flex:none;padding:12px;border-top:1px solid var(--mw-line);',
    'background:var(--mw-surface)}',
    '.consent{padding:0 2px 8px;font-size:10px;line-height:1.35;color:var(--mw-text-dim)}',
    '.consent a{color:var(--mw-text-soft);text-decoration:underline;text-underline-offset:2px}',
    '.consent a:hover{color:var(--mw-text)}',
    '.consent a:focus-visible{outline:2px solid var(--mw-primary);outline-offset:2px}',
    '.field{display:flex;align-items:center;gap:8px;padding:8px 12px;border-radius:12px;',
    'background:var(--mw-surface);border:1px solid var(--mw-line)}',
    '.input{flex:1;min-width:0;background:transparent;border:0;outline:none;color:var(--mw-text);',
    'font-size:14px;font-family:inherit;padding:4px 0}',
    '.input::placeholder{color:var(--mw-text-dim)}',
    '.send{width:32px;height:32px;flex:none;border-radius:9999px;border:0;cursor:pointer;',
    'background:var(--mw-primary);color:var(--mw-on-primary);display:flex;align-items:center;justify-content:center;',
    'transition:filter .2s ease,opacity .2s ease,transform .2s ease}',
    '.send:hover:not(:disabled){filter:brightness(.92)}',
    '.send:active:not(:disabled){transform:scale(.94)}',
    '.send:disabled{opacity:.45;cursor:not-allowed}',

    /* Голосовой ввод: кнопка микрофона и живые подсказки над полем. */
    '.mic{width:32px;height:32px;flex:none;border-radius:9999px;border:1px solid var(--mw-line);cursor:pointer;',
    'background:var(--mw-surface);color:var(--mw-text);display:flex;align-items:center;justify-content:center;',
    'transition:background .2s ease,color .2s ease,border-color .2s ease,transform .2s ease}',
    '.mic[hidden]{display:none!important}',
    '.mic:hover:not(:disabled){background:var(--mw-hover);border-color:var(--mw-line-strong)}',
    '.mic:active:not(:disabled){transform:scale(.92)}',
    '.mic:focus-visible{outline:2px solid var(--mw-primary);outline-offset:2px}',
    '.mic:disabled{opacity:.4;cursor:not-allowed}',
    '.mic.is-listening{background:rgba(239,68,68,.14);border-color:rgba(239,68,68,.4);color:#f87171;animation:mw-mic 1.4s ease-in-out infinite}',
    '@keyframes mw-mic{0%,100%{box-shadow:0 0 0 0 rgba(239,68,68,.34)}50%{box-shadow:0 0 0 5px rgba(239,68,68,0)}}',
    '.voice-bar{display:flex;align-items:center;gap:7px;padding:0 2px 8px;min-height:16px;',
    'font-size:11px;line-height:1.35;color:var(--mw-text-dim)}',
    '.voice-bar[hidden]{display:none!important}',
    '.voice-bar[data-tone="listening"]{color:var(--mw-text-soft)}',
    '.voice-bar[data-tone="error"]{color:#fca5a5}',
    '.voice-dot{width:6px;height:6px;border-radius:9999px;background:currentColor;flex:none}',
    '.voice-bar[data-tone="listening"] .voice-dot{background:#f87171;animation:mw-pulse 1.2s ease-in-out infinite}',
    '.voice-text{min-width:0}',

    /* Rich UI: форма записи, которую API просит показать вместо текста */
    '.form{width:100%;max-width:100%;background:var(--mw-surface);border:1px solid var(--mw-line);',
    'border-radius:14px;padding:12px;display:flex;flex-direction:column;gap:10px}',
    '.form-head{font-size:12px;color:var(--mw-text-soft);line-height:1.3}',
    '.form-row{display:flex;flex-direction:column;gap:4px}',
    '.form-label{font-size:11px;color:var(--mw-text-dim)}',
    '.form-input{width:100%;box-sizing:border-box;background:var(--mw-surface);border:1px solid var(--mw-line);',
    'border-radius:8px;padding:8px 10px;font-size:13px;color:var(--mw-text);font-family:inherit;outline:none;',
    'color-scheme:var(--mw-scheme)}',
    '.form-input:focus{border-color:var(--mw-primary)}',
    '.form-input::placeholder{color:var(--mw-text-dim)}',
    '.form-submit{height:36px;border:0;border-radius:8px;background:var(--mw-primary);color:var(--mw-on-primary);',
    'font-weight:600;font-size:13px;cursor:pointer;font-family:inherit;transition:filter .2s ease}',
    '.form-submit:hover:not(:disabled){filter:brightness(.92)}',
    '.form-submit:disabled{opacity:.55;cursor:not-allowed}',
    '.form-error{font-size:11px;color:#fecaca;line-height:1.35}',

    /* CTA «Оставить заявку»: живёт в композере, видна только в сценарии lead */
    '.cta{padding:0 0 8px}',
    '.cta[hidden]{display:none!important}',
    '.cta-btn{width:100%;height:36px;border:1px solid var(--mw-line-strong);border-radius:10px;',
    'background:var(--mw-surface-strong);color:var(--mw-text);font-family:inherit;font-size:13px;',
    'font-weight:600;cursor:pointer;transition:background .2s ease}',
    '.cta-btn:hover{background:var(--mw-hover)}',
    '.cta-btn:focus-visible{outline:2px solid var(--mw-primary);outline-offset:2px}',

    /* Rich UI: карточка оформленной записи из tool_call book_appointment */
    '.booking-card{width:100%;max-width:100%;min-width:0;background:var(--mw-surface);',
    'border:1px solid rgba(34,197,94,.35);border-radius:14px;padding:12px;',
    'display:flex;flex-direction:column;gap:8px}',
    '.booking-head{display:flex;align-items:center;gap:6px;font-size:12px;font-weight:600;color:#4ade80}',
    /* Короткие факты (имя, телефон, дата): подпись слева, значение справа.
       flex:none у подписи и min-width:0 у значения — иначе длинное значение
       отказывается сжиматься и выезжает за правый край карточки. */
    '.booking-row{display:flex;align-items:baseline;justify-content:space-between;gap:12px;',
    'font-size:12px;line-height:1.35;min-width:0}',
    '.booking-label{color:var(--mw-text-dim);flex:none}',
    '.booking-value{color:var(--mw-text);text-align:right;flex:1 1 auto;min-width:0;overflow-wrap:anywhere}',
    /* Свободный текст (цель клиента, услуга): подпись сверху, значение во всю
       ширину и с переносом — длинная цель читается целиком на 340px. */
    '.booking-block{display:flex;flex-direction:column;gap:2px;font-size:12px;line-height:1.35;min-width:0}',
    '.booking-block .booking-value{text-align:left;flex:none}',
    '.booking-note{font-size:11px;color:var(--mw-text-dim);line-height:1.35}',

    '@media (max-width:420px){',
    '.launcher{right:16px;bottom:16px}',
    '.panel{right:16px;left:16px;bottom:80px;width:auto;height:min(600px,calc(100vh - 96px))}',
    '.teaser{right:16px;bottom:80px;max-width:calc(100vw - 32px)}',
    '}',
    '@media (prefers-reduced-motion:reduce){',
    '.panel,.dot,.typing i,.launcher:after,.mic.is-listening{animation:none}',
    '}',
  ].join('');

  var root = document.createElement('div');
  root.className = 'root';

  /* --- иконки (инлайн, без внешних зависимостей) --- */
  function svg(paths, size) {
    var el = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    el.setAttribute('viewBox', '0 0 24 24');
    el.setAttribute('width', size);
    el.setAttribute('height', size);
    el.setAttribute('fill', 'none');
    el.setAttribute('stroke', 'currentColor');
    el.setAttribute('stroke-width', '2');
    el.setAttribute('stroke-linecap', 'round');
    el.setAttribute('stroke-linejoin', 'round');
    el.setAttribute('aria-hidden', 'true');
    paths.forEach(function (d) {
      var p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      p.setAttribute('d', d);
      el.appendChild(p);
    });
    return el;
  }

  var ICONS = {
    // Sparkles (lucide)
    sparkles: function (s) {
      return svg(
        [
          'M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z',
          'M20 3v4',
          'M22 5h-4',
          'M4 17v2',
          'M5 18H3',
        ],
        s,
      );
    },
    close: function (s) {
      return svg(['M18 6 6 18', 'm6 6 12 12'], s);
    },
    send: function (s) {
      return svg(['m22 2-7 20-4-9-9-4Z', 'M22 2 11 13'], s);
    },
    mic: function (s) {
      return svg(['M12 19v3', 'M8 19h8', 'M12 15a3 3 0 0 0 3-3V5a3 3 0 0 0-6 0v7a3 3 0 0 0 3 3Z'], s);
    },
    thumbUp: function (s) {
      return svg(
        [
          'M7 10v12',
          'M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z',
        ],
        s,
      );
    },
    thumbDown: function (s) {
      return svg(
        [
          'M17 14V2',
          'M9 18.12 10 14H4.17a2 2 0 0 1-1.92-2.56l2.33-8A2 2 0 0 1 6.5 2H20a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2.76a2 2 0 0 0-1.79 1.11L12 22a3.13 3.13 0 0 1-3-3.88Z',
        ],
        s,
      );
    },
    check: function (s) {
      return svg(['M20 6 9 17l-5-5'], s);
    },
  };

  /* ------------------------------------------------------------------ */
  /* 4. Элементы интерфейса                                             */
  /* ------------------------------------------------------------------ */

  var launcher = document.createElement('button');
  launcher.className = 'launcher';
  launcher.type = 'button';
  launcher.setAttribute('aria-label', t('openChat'));
  launcher.appendChild(ICONS.sparkles(24));

  var panel = document.createElement('div');
  panel.className = 'panel';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', 'AI-консьерж');
  panel.setAttribute('aria-modal', 'false');
  panel.hidden = true;

  /**
   * Проактивная подсказка. Появляется через 15 секунд, только если чат ещё не
   * открывали; не открывает панель сама и не повторяется в рамках сессии.
   */
  var teaser = document.createElement('div');
  teaser.className = 'teaser';
  teaser.hidden = true;
  teaser.setAttribute('role', 'status');

  var teaserBody = document.createElement('button');
  teaserBody.className = 'teaser-body';
  teaserBody.type = 'button';
  teaserBody.textContent = t('teaserText');

  var teaserClose = document.createElement('button');
  teaserClose.className = 'teaser-close';
  teaserClose.type = 'button';
  teaserClose.setAttribute('aria-label', t('teaserClose'));
  teaserClose.appendChild(ICONS.close(14));

  teaser.appendChild(teaserBody);
  teaser.appendChild(teaserClose);

  var head = document.createElement('div');
  head.className = 'head';

  var status = document.createElement('div');
  status.className = 'status';
  var avatar = document.createElement('img');
  avatar.className = 'avatar';
  avatar.alt = '';
  avatar.decoding = 'async';
  avatar.hidden = true;
  var dot = document.createElement('span');
  dot.className = 'dot';
  var title = document.createElement('span');
  title.className = 'title';
  title.textContent = t('widgetTitle');

  // Подпись статуса: «Ожидает менеджера» после перевода на человека.
  var subtitle = document.createElement('span');
  subtitle.className = 'sub';
  subtitle.setAttribute('aria-live', 'polite');

  var titles = document.createElement('div');
  titles.className = 'titles';
  titles.appendChild(title);
  titles.appendChild(subtitle);

  status.appendChild(avatar);
  status.appendChild(dot);
  status.appendChild(titles);

  // Две строки в шапке всегда: имя клиники и понятный статус. Подпись
  // «Ожидает менеджера» включается позже через setWaitingManager().
  subtitle.textContent = t('online');
  subtitle.setAttribute('data-visible', '1');

  /**
   * Логотип клиники из config.avatarUrl. Если картинка не загрузилась (битая
   * ссылка, блокировка хотлинка), остаётся зелёная точка «онлайн» — шапка не
   * должна показывать пустой кружок. Ошибка картинки не влияет на чат.
   */
  avatar.addEventListener('error', function () {
    avatar.hidden = true;
    dot.hidden = false;
  });
  avatar.addEventListener('load', function () {
    avatar.hidden = false;
    dot.hidden = true;
  });

  function setAvatar(url) {
    var source = resolveAssetUrl(url);
    if (!source) {
      avatar.hidden = true;
      avatar.removeAttribute('src');
      dot.hidden = false;
      return;
    }

    avatar.src = source;
    // Картинка из кэша может уже быть загружена: load после установки src
    // в этом случае не всегда приходит.
    if (avatar.complete && avatar.naturalWidth > 0) {
      avatar.hidden = false;
      dot.hidden = true;
    }
  }

  var closeBtn = document.createElement('button');
  closeBtn.className = 'close';
  closeBtn.type = 'button';
  closeBtn.setAttribute('aria-label', t('closeChat'));
  closeBtn.appendChild(ICONS.close(16));
  closeBtn.addEventListener('click', close);

  head.appendChild(status);
  head.appendChild(closeBtn);

  var messagesEl = document.createElement('div');
  messagesEl.className = 'messages';
  messagesEl.setAttribute('role', 'log');
  messagesEl.setAttribute('aria-live', 'polite');

  var quickReplies = document.createElement('div');
  quickReplies.className = 'quick';

  /**
   * Быстрые кнопки приходят из настроек клиента (config.quickReplies).
   * Раньше они были захардкожены под наш лендинг («Записаться на созвон»),
   * из-за чего стоматология показывала пациентам язык B2B-продаж.
   */
  var quickReplyTexts = [];

  function renderQuickReplies() {
    quickReplies.textContent = '';
    quickReplyTexts.forEach(function (text) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'quick';
      b.textContent = text;
      b.addEventListener('click', function () {
        sendMessage(text);
      });
      quickReplies.appendChild(b);
    });
  }

  var typing = document.createElement('div');
  typing.className = 'typing';
  typing.setAttribute('aria-label', t('typing'));
  var typingLabel = document.createElement('span');
  typingLabel.className = 'typing-text';
  typingLabel.textContent = t('typingLabel');
  typing.appendChild(typingLabel);
  typing.appendChild(document.createElement('i'));
  typing.appendChild(document.createElement('i'));
  typing.appendChild(document.createElement('i'));

  var composer = document.createElement('div');
  composer.className = 'composer';

  /**
   * Полоса согласия над полем ввода. Ссылка ведёт на политику самого сервиса
   * (apiBase), а не на домен клиента: виджет white-label, но данные уходят нам.
   */
  var consent = document.createElement('div');
  consent.className = 'consent';
  var consentText = document.createElement('span');
  var consentLink = document.createElement('a');
  consentLink.target = '_blank';
  consentLink.rel = 'noopener noreferrer';
  consent.appendChild(consentText);

  function renderConsent() {
    consentText.textContent = t('consentPrefix') + ' ';
    consentLink.textContent = t('consentLink');
    consentLink.href = (apiBase || '') + '/privacy/';
    consentLink.setAttribute('aria-label', t('consentLink'));
    consentText.appendChild(consentLink);
  }
  renderConsent();

  /**
   * Кнопка «Оставить заявку». Показывается только когда клиент включил её в
   * конфиге (leadButton). Открывает форму с именем, телефоном и целью — она
   * уходит в /api/widget/lead, без вызова модели.
   */
  var cta = document.createElement('div');
  cta.className = 'cta';
  cta.hidden = true;

  var ctaBtn = document.createElement('button');
  ctaBtn.className = 'cta-btn';
  ctaBtn.type = 'button';
  ctaBtn.textContent = t('leadButton');
  ctaBtn.setAttribute('aria-label', t('leadButton'));
  ctaBtn.addEventListener('click', function () {
    openLeadForm('');
  });
  cta.appendChild(ctaBtn);

  var field = document.createElement('div');
  field.className = 'field';

  var input = document.createElement('input');
  input.className = 'input';
  input.type = 'text';
  input.placeholder = t('message');
  input.setAttribute('aria-label', t('message'));
  input.autocomplete = 'off';
  input.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage(input.value);
    }
  });
  input.addEventListener('input', syncSendState);

  var sendBtn = document.createElement('button');
  sendBtn.className = 'send';
  sendBtn.type = 'button';
  sendBtn.setAttribute('aria-label', t('send'));
  sendBtn.appendChild(ICONS.send(16));
  sendBtn.addEventListener('click', function () {
    sendMessage(input.value);
  });

  /**
   * Голосовой ввод. Работает поверх Web Speech API и не меняет серверный
   * контракт: распознанный текст попадает в то же поле, что и набранный
   * вручную, — человек всегда может проверить и исправить его перед отправкой.
   *
   * Кнопка скрыта в браузерах без SpeechRecognition. В Shadow DOM это
   * безопасно: снаружи остаётся обычный текстовый чат.
   */
  var VOICE_LANG = { ru: 'ru-RU', ka: 'ka-GE', en: 'en-US' };
  var SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  var recognition = null;
  var voiceListening = false;
  var voiceBase = '';
  var voiceFinalText = '';
  var voiceHadFinal = false;
  var voiceHadError = false;
  var voiceNoticeTimer = null;

  var micBtn = document.createElement('button');
  micBtn.className = 'mic';
  micBtn.type = 'button';
  micBtn.setAttribute('aria-label', t('voiceStart'));
  micBtn.setAttribute('aria-pressed', 'false');
  micBtn.appendChild(ICONS.mic(16));

  var voiceBar = document.createElement('div');
  voiceBar.className = 'voice-bar';
  voiceBar.hidden = true;
  voiceBar.setAttribute('role', 'status');
  voiceBar.setAttribute('aria-live', 'polite');
  var voiceDot = document.createElement('span');
  voiceDot.className = 'voice-dot';
  voiceDot.setAttribute('aria-hidden', 'true');
  var voiceText = document.createElement('span');
  voiceText.className = 'voice-text';
  voiceBar.appendChild(voiceDot);
  voiceBar.appendChild(voiceText);

  function hideVoiceNotice() {
    if (voiceNoticeTimer !== null) {
      window.clearTimeout(voiceNoticeTimer);
      voiceNoticeTimer = null;
    }
    voiceBar.hidden = true;
  }

  function showVoiceNotice(text, tone) {
    if (voiceNoticeTimer !== null) {
      window.clearTimeout(voiceNoticeTimer);
      voiceNoticeTimer = null;
    }
    voiceBar.hidden = false;
    voiceBar.setAttribute('data-tone', tone || 'info');
    voiceText.textContent = text;
    if (tone !== 'listening') {
      voiceNoticeTimer = window.setTimeout(hideVoiceNotice, 4200);
    }
  }

  function setVoiceListening(value) {
    voiceListening = !!value;
    micBtn.classList.toggle('is-listening', voiceListening);
    micBtn.setAttribute('aria-pressed', voiceListening ? 'true' : 'false');
    micBtn.setAttribute('aria-label', voiceListening ? t('voiceStop') : t('voiceStart'));
    micBtn.title = voiceListening ? t('voiceStop') : t('voiceStart');
    input.placeholder = voiceListening
      ? t('voicePlaceholder')
      : waitingManager
        ? t('waitingPlaceholder')
        : t('message');
    if (voiceListening) showVoiceNotice(t('voiceListening'), 'listening');
  }

  function stopVoice() {
    if (recognition && voiceListening) {
      try {
        recognition.stop();
      } catch (e) {
        setVoiceListening(false);
      }
    }
  }

  function startVoice() {
    if (!recognition) return;
    if (voiceListening) {
      stopVoice();
      return;
    }
    if (isLoading) return;

    voiceBase = input.value.trim();
    voiceFinalText = '';
    voiceHadFinal = false;
    voiceHadError = false;
    hideVoiceNotice();

    try {
      recognition.lang = VOICE_LANG[lang] || 'ru-RU';
      recognition.start();
    } catch (e) {
      setVoiceListening(false);
      voiceHadError = true;
      showVoiceNotice(t('voiceError'), 'error');
    }
  }

  if (SpeechRecognition) {
    recognition = new SpeechRecognition();
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;

    recognition.onstart = function () {
      setVoiceListening(true);
    };

    recognition.onresult = function (event) {
      var interim = '';
      var finalPart = '';
      for (var i = event.resultIndex; i < event.results.length; i += 1) {
        var result = event.results[i];
        if (result.isFinal) finalPart += result[0].transcript;
        else interim += result[0].transcript;
      }
      if (finalPart) {
        voiceFinalText += finalPart;
        voiceHadFinal = true;
      }
      var spoken = (voiceBase ? voiceBase + ' ' : '') + voiceFinalText + interim;
      input.value = spoken.replace(/\s+/g, ' ').trim();
      syncSendState();
      if (finalPart) {
        showVoiceNotice(t('voiceDone'), 'done');
        input.focus();
      }
    };

    recognition.onerror = function (event) {
      voiceHadError = true;
      setVoiceListening(false);
      if (event && (event.error === 'not-allowed' || event.error === 'service-not-allowed')) {
        showVoiceNotice(t('voiceDenied'), 'error');
      } else if (event && event.error === 'no-speech') {
        showVoiceNotice(t('voiceNoSpeech'), 'error');
      } else if (!event || event.error !== 'aborted') {
        showVoiceNotice(t('voiceError'), 'error');
      }
    };

    recognition.onend = function () {
      setVoiceListening(false);
      if (!voiceHadFinal && !voiceHadError) showVoiceNotice(t('voiceNoSpeech'), 'error');
    };

    micBtn.addEventListener('click', startVoice);
  } else {
    micBtn.hidden = true;
  }

  field.appendChild(input);
  field.appendChild(micBtn);
  field.appendChild(sendBtn);
  composer.appendChild(cta);
  composer.appendChild(consent);
  composer.appendChild(voiceBar);
  composer.appendChild(field);

  panel.appendChild(head);
  panel.appendChild(messagesEl);
  panel.appendChild(composer);
  root.appendChild(teaser);
  root.appendChild(launcher);
  root.appendChild(panel);
  shadow.appendChild(style);
  shadow.appendChild(root);

  // Тема по умолчанию — сразу, до ответа сети: первый кадр не должен быть
  // серым прямоугольником, пока грузится конфиг клиники.
  applyTheme();

  var isOpen = false;
  var isLoading = false;

  /* ------------------------------------------------------------------ */
  /* 5. Рендер                                                          */
  /* ------------------------------------------------------------------ */

  /**
   * Безопасный мини-markdown для ответов консьержа: **жирный**, списки и
   * пустые строки. HTML не собираем через innerHTML — только textContent,
   * поэтому имя или сумма из ответа модели не могут стать разметкой.
   */
  function appendInlineMarkup(parent, text) {
    var pattern = /\*\*([^*]+)\*\*/g;
    var lastIndex = 0;
    var match;
    while ((match = pattern.exec(text)) !== null) {
      if (match.index > lastIndex) {
        parent.appendChild(document.createTextNode(text.slice(lastIndex, match.index)));
      }
      var strong = document.createElement('strong');
      strong.textContent = match[1];
      parent.appendChild(strong);
      lastIndex = pattern.lastIndex;
    }
    if (lastIndex < text.length) {
      parent.appendChild(document.createTextNode(text.slice(lastIndex)));
    }
  }

  function renderRichText(parent, text) {
    var lines = String(text).replace(/\r/g, '').split('\n');
    var list = null;

    lines.forEach(function (line) {
      var bullet = line.match(/^\s*[-*•]\s+(.+)$/);
      var numbered = line.match(/^\s*\d+[.)]\s+(.+)$/);
      var listTag = bullet ? 'ul' : numbered ? 'ol' : '';
      var itemText = bullet ? bullet[1] : numbered ? numbered[1] : '';

      if (listTag) {
        if (!list || list.tagName.toLowerCase() !== listTag) {
          list = document.createElement(listTag);
          parent.appendChild(list);
        }
        var item = document.createElement('li');
        appendInlineMarkup(item, itemText);
        list.appendChild(item);
        return;
      }

      list = null;
      var clean = line.replace(/^\s*#{1,6}\s+/, '').trim();
      if (!clean) return;

      var paragraph = document.createElement('p');
      appendInlineMarkup(paragraph, clean);
      parent.appendChild(paragraph);
    });

    if (!parent.childNodes.length) parent.textContent = text;
  }

  /**
   * 👍/👎 под ответом. Оценка оптимистичная: сразу фиксируем выбор в истории,
   * а если запрос не дошёл — возвращаем кнопки в исходное состояние.
   */
  function buildFeedback(m) {
    if (!m.id) m.id = createMessageId();

    var row = document.createElement('div');
    row.className = 'feedback';

    var up = document.createElement('button');
    up.type = 'button';
    up.setAttribute('aria-label', t('feedbackUp'));
    up.title = t('feedbackUp');
    up.appendChild(ICONS.thumbUp(14));

    var down = document.createElement('button');
    down.type = 'button';
    down.setAttribute('aria-label', t('feedbackDown'));
    down.title = t('feedbackDown');
    down.appendChild(ICONS.thumbDown(14));

    var status = document.createElement('span');
    status.className = 'feedback-status';
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');

    function paint() {
      var rated = m.feedback === 'up' || m.feedback === 'down';
      up.classList.toggle('is-selected', m.feedback === 'up');
      down.classList.toggle('is-selected', m.feedback === 'down');
      up.disabled = rated;
      down.disabled = rated;
      up.setAttribute('aria-pressed', m.feedback === 'up' ? 'true' : 'false');
      down.setAttribute('aria-pressed', m.feedback === 'down' ? 'true' : 'false');
    }

    function vote(rating) {
      if (m.feedback === 'up' || m.feedback === 'down') return;
      m.feedback = rating;
      saveHistory();
      paint();

      try {
        fetch(apiBase + '/api/widget/feedback/', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({
            api_key: apiKey,
            message_id: m.id,
            rating: rating,
            dialog_id: dialogId,
          }),
          credentials: 'omit',
          keepalive: true,
        })
          .then(function (res) {
            if (!res.ok) throw new Error('feedback ' + res.status);
            status.textContent = t('feedbackThanks');
            window.setTimeout(function () {
              status.textContent = '';
            }, 2400);
          })
          .catch(function () {
            m.feedback = '';
            saveHistory();
            paint();
          });
      } catch (e) {
        m.feedback = '';
        saveHistory();
        paint();
      }
    }

    up.addEventListener('click', function () {
      vote('up');
    });
    down.addEventListener('click', function () {
      vote('down');
    });

    appendFeedbackButtons(row, up, down, status);
    paint();
    return row;
  }

  function appendFeedbackButtons(row, up, down, status) {
    row.appendChild(up);
    row.appendChild(down);
    row.appendChild(status);
  }

  function renderMessages() {
    messagesEl.textContent = '';

    messages.forEach(function (m) {
      if (m.kind === 'form') {
        messagesEl.appendChild(buildBookingForm(m));
        return;
      }

      if (m.kind === 'lead_form') {
        messagesEl.appendChild(buildLeadForm(m));
        return;
      }

      if (m.kind === 'booking_card') {
        messagesEl.appendChild(buildBookingCard(m));
        return;
      }

      var bubble = document.createElement('div');
      bubble.className = 'msg ' + m.role + (m.error ? ' error' : '');

      if (m.role === 'manager') {
        var tag = document.createElement('span');
        tag.className = 'msg-tag';
        tag.textContent = t('managerName');
        bubble.appendChild(tag);
        bubble.classList.add('msg-rich');
        renderRichText(bubble, m.text);
      } else if (m.role === 'assistant' && !m.error) {
        bubble.classList.add('msg-rich');
        renderRichText(bubble, m.text);
      } else {
        bubble.textContent = m.text;
      }

      messagesEl.appendChild(bubble);

      if (m.role === 'assistant' && !m.error) {
        messagesEl.appendChild(buildFeedback(m));
      }
    });

    if (messages.length <= 1 && !isLoading) {
      messagesEl.appendChild(quickReplies);
    }

    scrollToBottom();
  }

  /**
   * Карточка оформленной записи из tool_call book_appointment.
   *
   * Показываем данные, которые ушли в landing_leads и Telegram: пациент видит,
   * что именно записано, а не только «спасибо». Значения — textContent, чтобы
   * имя из чата не могло стать HTML.
   */
  function buildBookingCard(m) {
    var appointment = m.appointment || {};
    var card = document.createElement('div');
    card.className = 'booking-card';
    card.setAttribute('role', 'status');

    /**
     * Подписи по сценарию: у отеля «Заезд / выезд» и «Гостей», у ресторана
     * «Дата и время» и «Гостей», у салона/авто — «Дата и время», у винодельни —
     * «Программа». Формат booking_card один и тот же, меняется только текст.
     */
    var titleKey = 'bookingCardTitle';
    var noteKey = 'bookingCardNote';
    var dateKey = 'labelDate';
    var serviceLabel = t('labelService');

    if (!leadMode && bookingMode === 'hotel') {
      titleKey = 'hotelCardTitle';
      noteKey = 'hotelCardNote';
      dateKey = 'hotelDateLabel';
      serviceLabel = t('hotelServiceLabel');
    } else if (!leadMode && bookingMode === 'restaurant') {
      titleKey = 'restaurantCardTitle';
      noteKey = 'restaurantCardNote';
      dateKey = 'restaurantDateLabel';
      serviceLabel = t('restaurantServiceLabel');
    } else if (!leadMode && (bookingMode === 'beauty' || bookingMode === 'auto')) {
      titleKey = bookingMode === 'beauty' ? 'beautyCardTitle' : 'autoCardTitle';
      noteKey = bookingMode === 'beauty' ? 'beautyCardNote' : 'autoCardNote';
      dateKey = 'serviceDateLabel';
    } else if (!leadMode && bookingMode === 'winery') {
      titleKey = 'wineryCardTitle';
      noteKey = 'wineryCardNote';
      dateKey = 'serviceDateLabel';
      serviceLabel = t('wineryServiceLabel');
    } else if (leadMode && leadButton) {
      serviceLabel = leadButton.goalLabel;
    }

    var head = document.createElement('div');
    head.className = 'booking-head';
    head.appendChild(ICONS.check(14));
    var headText = document.createElement('span');
    headText.textContent = t(titleKey);
    head.appendChild(headText);
    card.appendChild(head);

    /**
     * Третье поле — вёрстка строки: 'row' для коротких фактов (подпись слева,
     * значение справа) и 'block' для свободного текста вроде цели клиента —
     * он уходит под подпись и переносится, а не вылезает за край карточки.
     */
    var rows = [
      [t('labelName'), appointment.name, 'row'],
      [t('labelPhone'), appointment.phone, 'row'],
      [t(dateKey), appointment.date, 'row'],
      [serviceLabel, appointment.service, 'block'],
    ];

    rows.forEach(function (row) {
      if (!row[1]) return;
      var line = document.createElement('div');
      line.className = row[2] === 'block' ? 'booking-block' : 'booking-row';
      var label = document.createElement('span');
      label.className = 'booking-label';
      label.textContent = row[0];
      var value = document.createElement('span');
      value.className = 'booking-value';
      value.textContent = row[1];
      line.appendChild(label);
      line.appendChild(value);
      card.appendChild(line);
    });

    var note = document.createElement('div');
    note.className = 'booking-note';
    note.textContent = t(noteKey);
    card.appendChild(note);

    return card;
  }

  /**
   * Форма записи. Приходит из API как { type: 'booking_form', service }.
   *
   * Сообщение живёт в messages с kind: 'form', поэтому перерисовка чата не
   * теряет форму; введённые значения хранятся в m.values и восстанавливаются
   * при перерисовке. После успешной отправки сообщение превращается в обычный
   * текст «Спасибо…» и сохраняется в историю.
   */
  function buildBookingForm(m) {
    var values = m.values || (m.values = {});
    // Начало записи: форма отрисована. Флаг на сообщении не даёт повторной
    // перерисовке чата накрутить счётчик.
    if (!m.startReported) {
      m.startReported = true;
      reportEvent('booking_started', { kind: 'booking', service: m.service || '' });
    }
    var form = document.createElement('form');
    form.className = 'form';
    form.noValidate = true;
    form.setAttribute('aria-label', 'Форма записи');

    var head = document.createElement('div');
    head.className = 'form-head';
    head.textContent = t('formService', m.service);
    form.appendChild(head);

    var fieldId = 0;
    function addField(label, props) {
      var row = document.createElement('div');
      row.className = 'form-row';

      var id = 'mw-field-' + Date.now() + '-' + fieldId++;
      var lab = document.createElement('label');
      lab.className = 'form-label';
      lab.setAttribute('for', id);
      lab.textContent = label;

      var el = document.createElement('input');
      el.className = 'form-input';
      el.id = id;
      el.type = props.type;
      if (props.placeholder) el.placeholder = props.placeholder;
      if (props.autocomplete) el.autocomplete = props.autocomplete;
      if (props.min) el.min = props.min;
      if (props.inputMode) el.setAttribute('inputmode', props.inputMode);
      el.value = values[props.key] || props.value || '';
      values[props.key] = el.value;
      el.addEventListener('input', function () {
        values[props.key] = el.value;
      });

      row.appendChild(lab);
      row.appendChild(el);
      form.appendChild(row);
      return el;
    }

    addField(t('labelName'), { key: 'name', type: 'text', placeholder: t('placeholderName'), autocomplete: 'name' });
    addField(t('labelPhone'), { key: 'phone', type: 'tel', placeholder: t('placeholderPhone'), autocomplete: 'tel', inputMode: 'tel' });
    addField(t('labelDate'), { key: 'date', type: 'date', min: new Date().toISOString().slice(0, 10) });
    addField(t('labelService'), { key: 'service', type: 'text', placeholder: t('placeholderService'), value: m.service || '' });

    var errorEl = document.createElement('div');
    errorEl.className = 'form-error';
    errorEl.setAttribute('role', 'alert');
    form.appendChild(errorEl);

    var submitBtn = document.createElement('button');
    submitBtn.className = 'form-submit';
    submitBtn.type = 'submit';
    submitBtn.textContent = t('submit');
    form.appendChild(submitBtn);

    function showError(text) {
      errorEl.textContent = text || '';
    }

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (form.dataset.busy === '1') return;

      var name = String(values.name || '').trim();
      var phone = String(values.phone || '').trim();
      var date = String(values.date || '').trim();
      var service = String(values.service || m.service || '').trim();

      if (name.length < 2) return showError(t('errorName'));
      if (phone.replace(/\D/g, '').length < 6) return showError(t('errorPhone'));
      if (!date) return showError(t('errorDate'));

      showError('');
      form.dataset.busy = '1';
      submitBtn.disabled = true;
      submitBtn.textContent = t('submitting');

      var payload = {
        api_key: apiKey,
        name: name,
        phone: phone,
        date: date,
        service: service,
      };

      withTimeout(
        fetch(apiBase + '/api/widget/lead/', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify(payload),
          credentials: 'omit',
        }),
        REQUEST_TIMEOUT,
      )
        .then(function (res) {
          return res.json().then(function (data) {
            if (!res.ok || !data || data.ok !== true) {
              throw new Error((data && data.error) || 'lead ' + res.status);
            }
            return data;
          });
        })
        .then(function () {
          reportEvent('booking_completed', { kind: 'booking', service: service });
          m.kind = null;
          m.values = null;
          m.service = null;
          m.text = t('thanks');
          saveHistory();
          renderMessages();
        })
        .catch(function () {
          form.dataset.busy = '';
          submitBtn.disabled = false;
          submitBtn.textContent = t('submit');
          showError(t('leadFail'));
        });
    });

    return form;
  }

  /**
   * Форма «Оставить заявку»: имя, телефон и цель. Открывается кнопкой CTA или
   * фразой «хочу заказать сайт». Модель для этого не нужна, поэтому заявка
   * уходит даже при нулевом балансе OpenRouter.
   *
   * Данные идут в тот же /api/widget/lead, что и форма записи: вместо
   * service/date — поле goal, поэтому в Telegram приходит строка «Цель».
   */
  function buildLeadForm(m) {
    var values = m.values || (m.values = {});
    // Заявка тоже считается воронкой записи: форма — это начало конверсии.
    if (!m.startReported) {
      m.startReported = true;
      reportEvent('booking_started', { kind: 'lead', goal: m.goal || '' });
    }
    var form = document.createElement('form');
    form.className = 'form';
    form.noValidate = true;
    form.setAttribute('aria-label', t('leadFormTitle'));

    var head = document.createElement('div');
    head.className = 'form-head';
    head.textContent = t('leadFormTitle');
    form.appendChild(head);

    var fieldId = 0;
    function addField(label, props) {
      var row = document.createElement('div');
      row.className = 'form-row';

      var id = 'mw-lead-' + Date.now() + '-' + fieldId++;
      var lab = document.createElement('label');
      lab.className = 'form-label';
      lab.setAttribute('for', id);
      lab.textContent = label;

      var el = document.createElement('input');
      el.className = 'form-input';
      el.id = id;
      el.type = props.type;
      if (props.placeholder) el.placeholder = props.placeholder;
      if (props.autocomplete) el.autocomplete = props.autocomplete;
      if (props.inputMode) el.setAttribute('inputmode', props.inputMode);
      el.value = values[props.key] || '';
      values[props.key] = el.value;
      el.addEventListener('input', function () {
        values[props.key] = el.value;
      });

      row.appendChild(lab);
      row.appendChild(el);
      form.appendChild(row);
      return el;
    }

    addField(t('labelName'), { key: 'name', type: 'text', placeholder: t('placeholderName'), autocomplete: 'name' });
    addField(t('labelPhone'), { key: 'phone', type: 'tel', placeholder: t('placeholderPhone'), autocomplete: 'tel', inputMode: 'tel' });
    addField(leadButton ? leadButton.goalLabel : t('labelGoal'), {
      key: 'goal',
      type: 'text',
      placeholder: leadButton ? leadButton.goalPlaceholder : t('placeholderGoal'),
    });

    var errorEl = document.createElement('div');
    errorEl.className = 'form-error';
    errorEl.setAttribute('role', 'alert');
    form.appendChild(errorEl);

    var submitBtn = document.createElement('button');
    submitBtn.className = 'form-submit';
    submitBtn.type = 'submit';
    submitBtn.textContent = t('submit');
    form.appendChild(submitBtn);

    function showError(text) {
      errorEl.textContent = text || '';
    }

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (form.dataset.busy === '1') return;

      var name = String(values.name || '').trim();
      var phone = String(values.phone || '').trim();
      var goal = String(values.goal || '').trim();

      if (name.length < 2) return showError(t('errorName'));
      if (phone.replace(/\D/g, '').length < 6) return showError(t('errorPhone'));
      if (goal.length < 2) return showError(t('errorGoal'));

      showError('');
      form.dataset.busy = '1';
      submitBtn.disabled = true;
      submitBtn.textContent = t('submitting');

      var payload = {
        api_key: apiKey,
        name: name,
        phone: phone,
        goal: goal,
      };

      withTimeout(
        fetch(apiBase + '/api/widget/lead/', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify(payload),
          credentials: 'omit',
        }),
        REQUEST_TIMEOUT,
      )
        .then(function (res) {
          return res.json().then(function (data) {
            if (!res.ok || !data || data.ok !== true) {
              throw new Error((data && data.error) || 'lead ' + res.status);
            }
            return data;
          });
        })
        .then(function () {
          reportEvent('booking_completed', { kind: 'lead', goal: goal });
          m.kind = null;
          m.values = null;
          m.goal = null;
          m.text = t('leadThanks');
          saveHistory();
          renderMessages();
        })
        .catch(function () {
          form.dataset.busy = '';
          submitBtn.disabled = false;
          submitBtn.textContent = t('submit');
          showError(t('leadFail'));
        });
    });

    return form;
  }

  /** Форма заявки уже на экране: вторую по клику не рисуем. */
  function leadFormOpen() {
    for (var index = 0; index < messages.length; index += 1) {
      if (messages[index].kind === 'lead_form') return true;
    }
    return false;
  }

  /**
   * Открыть форму заявки. prefillGoal — фраза клиента («Хочу заказать сайт»),
   * которая сразу становится целью: остаётся добавить имя и телефон.
   */
  function openLeadForm(prefillGoal) {
    if (leadFormOpen()) return;

    var goal = String(prefillGoal || '').trim().slice(0, 300);
    messages.push({ role: 'assistant', kind: 'lead_form', goal: goal, values: { goal: goal } });
    renderMessages();
  }

  /**
   * Явное намерение заказать в сценарии заявки открывает форму сразу:
   * посетитель видит, что его услышали, а заявка не зависит от ответа модели.
   */
  var LEAD_INTENT =
    /(заказать|заявк|оставить\s+заяв|оформить|хочу\s+(?:сайт|дизайн|агент|виджет)|нужен\s+(?:сайт|дизайн|агент|виджет)|рассчит|order|request|quote|განაცხად|შეკვეთ)/i;

  function shouldOfferLeadForm(text) {
    if (!leadMode || !leadButton || leadFormOpen()) return false;
    return LEAD_INTENT.test(text);
  }

  function scrollToBottom() {
    // requestAnimationFrame — чтобы дождаться раскладки только что добавленных узлов.
    window.requestAnimationFrame(function () {
      messagesEl.scrollTop = messagesEl.scrollHeight;
    });
  }

  function syncSendState() {
    sendBtn.disabled = isLoading || !input.value.trim();
    if (micBtn) micBtn.disabled = isLoading;
  }

  function setLoading(value) {
    isLoading = value;
    syncSendState();
    if (value) {
      messagesEl.appendChild(typing);
      scrollToBottom();
    } else if (typing.parentNode) {
      typing.parentNode.removeChild(typing);
    }
  }

  function push(message) {
    if (!message.id) message.id = createMessageId();
    messages.push(message);
    saveHistory();
    renderMessages();
  }

  /* ------------------------------------------------------------------ */
  /* 5.1 Human-in-the-Loop: ожидание менеджера и опрос ответов          */
  /* ------------------------------------------------------------------ */

  var waitingManager = false;
  var managerPollTimer = null;
  var managerPollBusy = false;
  /** id уже показанных ответов менеджера — polling не должен дублировать строки. */
  var seenManagerIds = {};
  var waitingStorageKey = 'mono-widget-waiting:' + apiKey;

  function rememberManagerIds() {
    messages.forEach(function (m) {
      if (m.role === 'manager' && typeof m.id === 'string' && m.id) seenManagerIds[m.id] = true;
    });
  }

  /**
   * Режим «Ожидает менеджера»: зелёная подпись в шапке, другой placeholder и
   * опрос /api/widget/messages раз в 3 секунды. Флаг хранится в sessionStorage,
   * чтобы после перезагрузки страницы пациент не потерял живого менеджера.
   */
  function setWaitingManager(value) {
    waitingManager = !!value;

    try {
      if (waitingManager) window.sessionStorage.setItem(waitingStorageKey, '1');
      else window.sessionStorage.removeItem(waitingStorageKey);
    } catch (e) {
      /* приватный режим — режим живёт только в памяти */
    }

    subtitle.textContent = waitingManager ? t('waitingManager') : t('online');
    subtitle.setAttribute('data-visible', '1');

    input.placeholder = voiceListening
      ? t('voicePlaceholder')
      : waitingManager
        ? t('waitingPlaceholder')
        : t('message');

    if (waitingManager) startManagerPolling();
    else stopManagerPolling();
  }

  function startManagerPolling() {
    if (managerPollTimer !== null) return;
    managerPollTimer = window.setInterval(pollManagerMessages, 3000);
    pollManagerMessages();
  }

  function stopManagerPolling() {
    if (managerPollTimer === null) return;
    window.clearInterval(managerPollTimer);
    managerPollTimer = null;
  }

  function pollManagerMessages() {
    if (managerPollBusy) return;
    managerPollBusy = true;

    withTimeout(
      fetch(
        apiBase +
          '/api/widget/messages/?session_id=' +
          encodeURIComponent(dialogId) +
          '&api_key=' +
          encodeURIComponent(apiKey),
        {
          method: 'GET',
          headers: { Accept: 'application/json' },
          credentials: 'omit',
        },
      ),
      REQUEST_TIMEOUT,
    )
      .then(function (res) {
        if (!res.ok) throw new Error('messages ' + res.status);
        return res.json();
      })
      .then(function (data) {
        // Сессии больше нет (демо перезапустили) — выходим из режима ожидания,
        // иначе виджет опрашивал бы пустоту до закрытия вкладки.
        if (!data || data.status === 'closed') {
          setWaitingManager(false);
          return;
        }

        var list = Array.isArray(data.messages) ? data.messages : [];
        var added = false;

        list.forEach(function (msg) {
          if (!msg || typeof msg.text !== 'string' || !msg.text.trim()) return;

          var id = typeof msg.id === 'string' ? msg.id : '';
          if (id && seenManagerIds[id]) return;
          if (id) seenManagerIds[id] = true;

          messages.push({
            role: 'manager',
            text: msg.text,
            id: id,
            from: typeof msg.from === 'string' ? msg.from : undefined,
          });
          added = true;
        });

        if (added) {
          saveHistory();
          renderMessages();
        }
      })
      .catch(function () {
        // Сеть моргнула — не показываем ошибку в чате, просто ждём следующий тик.
      })
      .then(function () {
        managerPollBusy = false;
      });
  }

  /* ------------------------------------------------------------------ */
  /* 6. Открытие / закрытие                                             */
  /* ------------------------------------------------------------------ */

  var teaserTimer = null;
  var teaserStorageKey = 'mono-widget-teaser:' + apiKey;

  function teaserSeen() {
    try {
      return window.sessionStorage.getItem(teaserStorageKey) === '1';
    } catch (e) {
      return false;
    }
  }

  function markTeaserSeen() {
    try {
      window.sessionStorage.setItem(teaserStorageKey, '1');
    } catch (e) {
      /* приватный режим — подсказка просто может появиться снова */
    }
  }

  function hideTeaser() {
    if (teaserTimer !== null) {
      window.clearTimeout(teaserTimer);
      teaserTimer = null;
    }
    teaser.hidden = true;
  }

  function showTeaser() {
    teaserTimer = null;
    if (isOpen || teaserSeen()) return;
    teaser.hidden = false;
    markTeaserSeen();
  }

  function scheduleTeaser() {
    if (isOpen || teaserSeen()) return;
    if (teaserTimer !== null) window.clearTimeout(teaserTimer);
    // 15 секунд: посетитель успевает прочитать первый экран, но не теряет
    // диалог, если ушёл раньше. Панель не открываем — только подсказка.
    teaserTimer = window.setTimeout(showTeaser, 15000);
  }

  teaserBody.addEventListener('click', function () {
    markTeaserSeen();
    hideTeaser();
    open();
  });
  teaserClose.addEventListener('click', function () {
    markTeaserSeen();
    hideTeaser();
  });

  function open() {
    if (isOpen) return;
    markTeaserSeen();
    hideTeaser();
    isOpen = true;
    panel.hidden = false;
    launcher.hidden = true;
    input.focus();
    reportOpen();
  }

  /**
   * Событие воронки для внутренней аналитики. Никогда не влияет на чат:
   * запрос без await, ошибки проглатываются.
   */
  function reportEvent(event, metadata) {
    try {
      fetch(apiBase + '/api/analytics/track/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          api_key: apiKey,
          event: event,
          session_id: dialogId,
          metadata: metadata || {},
        }),
        credentials: 'omit',
        keepalive: true,
      }).catch(function () {
        /* статистика не критична */
      });
    } catch (e) {
      /* fetch может быть недоступен в очень старых браузерах */
    }
  }

  /**
   * Один раз за загрузку страницы сообщаем, что виджет открыли.
   *
   * Это единственное событие, которое нельзя посчитать на сервере: «открыл и
   * ничего не спросил» нигде больше не видно, а именно оно показывает, цепляет
   * ли приветствие.
   */
  var openReported = false;

  function reportOpen() {
    if (openReported) return;
    openReported = true;
    reportEvent('widget_opened');
  }

  function close() {
    if (!isOpen) return;
    stopVoice();
    isOpen = false;
    panel.hidden = true;
    launcher.hidden = false;
    launcher.focus();
  }

  launcher.addEventListener('click', open);
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && isOpen) close();
  });

  /* ------------------------------------------------------------------ */
  /* 7. Сеть                                                            */
  /* ------------------------------------------------------------------ */

  function withTimeout(promise, ms) {
    return new Promise(function (resolve, reject) {
      var timer = window.setTimeout(function () {
        reject(new Error('timeout'));
      }, ms);
      promise.then(
        function (value) {
          window.clearTimeout(timer);
          resolve(value);
        },
        function (err) {
          window.clearTimeout(timer);
          reject(err);
        },
      );
    });
  }

  function fetchConfig() {
    // keepalive не нужен: запрос короткий, а AbortController мог бы помешать
    // повторному открытию виджета на медленной сети.
    //
    // Слэш в конце пути обязателен: у сайта trailingSlash: true, и Next на
    // /api/widget/config без слэша отвечает 308-редиректом. Для кросс-доменного
    // POST редирект в preflight означает CORS-ошибку, поэтому оба запроса идут
    // на «канонический» адрес со слэшем и редиректа не получают.
    return withTimeout(
      fetch(apiBase + '/api/widget/config/?api_key=' + encodeURIComponent(apiKey), {
        method: 'GET',
        headers: { Accept: 'application/json' },
        credentials: 'omit',
      }),
      REQUEST_TIMEOUT,
    )
      .then(function (res) {
        if (!res.ok) throw new Error('config ' + res.status);
        return res.json();
      })
      .catch(function () {
        return null;
      });
  }

  /**
   * Идентификатор диалога: одна сессия вкладки = один диалог.
   *
   * Сервер считает по нему бесплатный лимит (200 диалогов), поэтому id должен
   * быть стабильным внутри визита и новым для следующего. sessionStorage, а не
   * localStorage: закрыл вкладку — начался новый диалог, как и у живого
   * консьержа. Если хранилище недоступно (приватный режим), id живёт в памяти.
   */
  var dialogId = (function () {
    var storageKey = 'mono-widget-dialog:' + apiKey;
    try {
      var stored = window.sessionStorage.getItem(storageKey);
      if (stored) return stored;
      var fresh = 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
      window.sessionStorage.setItem(storageKey, fresh);
      return fresh;
    } catch (error) {
      return 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
    }
  })();

  /**
   * История для модели: без текущего сообщения (его сервер добавляет сам), без
   * системных строк и карточек. Нужна, чтобы бот собрал имя и телефон по
   * нескольким репликам, а не спрашивал их заново каждый раз.
   */
  function conversationHistory() {
    return messages
      .filter(function (m) {
        return (
          (m.role === 'user' || m.role === 'assistant') &&
          typeof m.text === 'string' &&
          m.text.trim() &&
          !m.error &&
          m.kind !== 'form' &&
          m.kind !== 'booking_card'
        );
      })
      .slice(-12)
      .map(function (m) {
        return { role: m.role, text: m.text.slice(0, 1000) };
      });
  }

  function requestReply(text, history) {
    return withTimeout(
      fetch(apiBase + '/api/widget/chat/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          api_key: apiKey,
          message: text,
          dialog_id: dialogId,
          history: history || [],
        }),
        credentials: 'omit',
      }),
      REQUEST_TIMEOUT,
    ).then(function (res) {
      if (!res.ok) throw new Error('chat ' + res.status);
      return res.json();
    });
  }

  /* ------------------------------------------------------------------ */
  /* 8. Отправка сообщения                                              */
  /* ------------------------------------------------------------------ */

  function sendMessage(raw) {
    var text = String(raw || '').trim();
    if (!text || isLoading) return;

    // «Хочу заказать сайт» в сценарии заявки: показываем форму сразу, не тратя
    // вызов модели. Цель уже заполнена словами клиента — остаются контакты.
    if (shouldOfferLeadForm(text)) {
      input.value = '';
      syncSendState();
      push({ role: 'user', text: text });
      openLeadForm(text);
      return;
    }

    // Историю снимаем до добавления текущей реплики: сервер получит её отдельно.
    var history = conversationHistory();

    input.value = '';
    syncSendState();

    push({ role: 'user', text: text });
    setLoading(true);

    requestReply(text, history)
      .then(function (data) {
        setLoading(false);

        // tool_call book_appointment уже сохранён сервером: показываем карточку.
        if (data && data.type === 'booking_card') {
          var appointment = data.appointment && typeof data.appointment === 'object' ? data.appointment : {};
          var cardReply =
            typeof data.reply === 'string' && data.reply.trim() ? data.reply.trim() : t('bookingCardTitle');
          messages.push({
            role: 'assistant',
            kind: 'booking_card',
            text: cardReply,
            appointment: {
              name: typeof appointment.name === 'string' ? appointment.name : '',
              phone: typeof appointment.phone === 'string' ? appointment.phone : '',
              date: typeof appointment.date === 'string' ? appointment.date : '',
              service: typeof appointment.service === 'string' ? appointment.service : '',
            },
          });
          reportEvent('booking_completed', {
            kind: 'booking_card',
            service: typeof appointment.service === 'string' ? appointment.service : '',
          });
          saveHistory();
          renderMessages();
          return;
        }

        // Передача менеджеру: зелёное системное сообщение + опрос ответов.
        if (data && data.type === 'human_escalation') {
          if (typeof data.reply === 'string' && data.reply.trim()) {
            push({ role: 'assistant', text: data.reply.trim() });
          }
          setWaitingManager(true);
          push({ role: 'system', text: t('managerJoined') });
          return;
        }

        // Сообщение отправлено, пока менеджер уже в диалоге.
        if (data && data.type === 'waiting_manager') {
          var waitingReply =
            typeof data.reply === 'string' && data.reply.trim() ? data.reply.trim() : t('waitingManager');
          push({ role: 'assistant', text: waitingReply });
          return;
        }

        // API попросил показать форму записи — рисуем Rich UI вместо текста.
        if (data && data.type === 'booking_form') {
          var service = typeof data.service === 'string' ? data.service.trim().slice(0, 120) : '';

          /**
           * Подводка («Оставьте контакты — подберём время») — обычная реплика
           * консьержа: без неё форма появляется посреди диалога как обрывок.
           */
          var lead = data && typeof data.reply === 'string' ? data.reply.trim() : '';
          if (lead) {
            push({ role: 'assistant', text: lead });
          }

          /**
           * Предзаполнение: имя и телефон, которые клиент уже назвал в чате.
           * Сервер присылает их в prefill — не заставляем человека вводить
           * заново то, что он только что написал.
           */
          var initial = {};
          var prefill = data && data.prefill && typeof data.prefill === 'object' ? data.prefill : null;
          if (prefill) {
            if (typeof prefill.name === 'string' && prefill.name.trim()) initial.name = prefill.name.trim();
            if (typeof prefill.phone === 'string' && prefill.phone.trim()) initial.phone = prefill.phone.trim();
          }
          if (service) initial.service = service;

          messages.push({ role: 'assistant', kind: 'form', service: service, values: initial });
          renderMessages();
          return;
        }

        var reply =
          data && typeof data.reply === 'string' && data.reply.trim()
            ? data.reply
            : t('noReply');
        push({ role: 'assistant', text: reply });
      })
      .catch(function () {
        setLoading(false);
        push({
          role: 'assistant',
          text: t('netError'),
          error: true,
        });
      });
  }

  /* ------------------------------------------------------------------ */
  /* 9. Инициализация                                                   */
  /* ------------------------------------------------------------------ */

  /**
   * Применить язык к уже созданным элементам. Вызывается после ответа config:
   * DOM строится до сети (чтобы виджет появлялся мгновенно), поэтому подписи,
   * placeholder'ы и aria-label обновляются отдельным проходом.
   */
  function applyLocale() {
    launcher.setAttribute('aria-label', t('openChat'));
    closeBtn.setAttribute('aria-label', t('closeChat'));
    typing.setAttribute('aria-label', t('typing'));
    typingLabel.textContent = t('typingLabel');
    input.placeholder = voiceListening
      ? t('voicePlaceholder')
      : waitingManager
        ? t('waitingPlaceholder')
        : t('message');
    input.setAttribute('aria-label', t('message'));
    sendBtn.setAttribute('aria-label', t('send'));
    renderConsent();
    teaserBody.textContent = t('teaserText');
    teaserClose.setAttribute('aria-label', t('teaserClose'));
    micBtn.setAttribute('aria-label', voiceListening ? t('voiceStop') : t('voiceStart'));
    micBtn.title = voiceListening ? t('voiceStop') : t('voiceStart');
    subtitle.textContent = waitingManager ? t('waitingManager') : t('online');
    subtitle.setAttribute('data-visible', '1');
    // Имя клиники важнее дефолтного «AI Консьерж»: после config оно уже
    // известно, и смена языка не должна его затирать.
    title.textContent = widgetName || t('widgetTitle');
    panel.setAttribute('aria-label', widgetName ? t('widgetTitle') + ' ' + widgetName : t('widgetTitle'));
    // Подписи CTA по умолчанию — на случай, если config ещё не пришёл или
    // клиент не задал свой leadButton.
    if (!leadButton) {
      ctaBtn.textContent = t('leadButton');
      ctaBtn.setAttribute('aria-label', t('leadButton'));
    }
    renderQuickReplies();
  }

  /** Цвета и логотип из конфига. Невалидные значения уже заменены умолчанием. */
  function applyAppearance(config) {
    var incoming = config && config.theme && typeof config.theme === 'object' ? config.theme : {};
    theme = {
      primaryColor: normalizeHex(incoming.primaryColor, DEFAULT_THEME.primaryColor),
      bgColor: normalizeHex(incoming.bgColor, DEFAULT_THEME.bgColor),
      textColor: normalizeHex(incoming.textColor, DEFAULT_THEME.textColor),
    };
    applyTheme();
    setAvatar(config && config.avatarUrl);
  }

  /**
   * CTA «Оставить заявку» и сценарий из конфига. Кнопку включаем только если
   * клиент прислал leadButton: у клиники запись на приём, лишний CTA поверх
   * чата только путал бы пациента.
   */
  function applyLeadConfig(config) {
    var incoming = config && config.leadButton;
    var incomingMode = config && config.mode;
    leadMode = Boolean(incomingMode === 'lead');
    bookingMode =
      incomingMode === 'hotel' ||
      incomingMode === 'restaurant' ||
      incomingMode === 'beauty' ||
      incomingMode === 'auto' ||
      incomingMode === 'winery'
        ? incomingMode
        : 'booking';

    if (incoming && typeof incoming === 'object' && typeof incoming.label === 'string' && incoming.label.trim()) {
      leadButton = {
        label: incoming.label.trim().slice(0, 40),
        goalLabel:
          typeof incoming.goalLabel === 'string' && incoming.goalLabel.trim()
            ? incoming.goalLabel.trim().slice(0, 40)
            : t('labelGoal'),
        goalPlaceholder:
          typeof incoming.goalPlaceholder === 'string' && incoming.goalPlaceholder.trim()
            ? incoming.goalPlaceholder.trim().slice(0, 80)
            : t('placeholderGoal'),
      };
    } else {
      leadButton = null;
    }

    cta.hidden = !leadButton;
    if (leadButton) {
      ctaBtn.textContent = leadButton.label;
      ctaBtn.setAttribute('aria-label', leadButton.label);
    }
  }

  function mount() {
    document.body.appendChild(host);

    var stored = loadHistory();
    if (stored.length) {
      messages = stored;
      rememberManagerIds();
      renderMessages();
    } else {
      // Приветствие приходит из config; до ответа сети держим нейтральный текст.
      renderMessages();
    }

    // Перезагрузка во время диалога с менеджером: возвращаем режим ожидания,
    // иначе пациент останется на странице без опроса ответов.
    var waitingStored = false;
    try {
      waitingStored = window.sessionStorage.getItem(waitingStorageKey) === '1';
    } catch (e) {
      /* приватный режим — режим не переживает перезагрузку */
    }
    if (waitingStored) setWaitingManager(true);

    fetchConfig().then(function (config) {
      if (!config) {
        // API недоступен (сеть, CORS, 403) — чат должен остаться рабочим,
        // поэтому показываем нейтральное приветствие вместо пустого окна.
        if (!stored.length) push({ role: 'assistant', text: t('fallbackGreeting') });
        return;
      }

      // White-label: цвета, логотип, приветствие и кнопки из конфига клиента.
      applyAppearance(config);

      // Язык интерфейса задаёт клиент в конфиге (pilot-clients.ts / аккаунт).
      if (config.lang === 'ka' || config.lang === 'ru' || config.lang === 'en') {
        lang = config.lang;
        applyLocale();
      }

      // CTA «Оставить заявку» и сценарий заявки — после языка: подписи полей
      // по умолчанию берутся из словаря уже выбранного языка.
      applyLeadConfig(config);

      // quickReplies — новое имя; quick_replies оставлено для старых ответов API
      // (и закэшированного widget.js у клиентов).
      var replies = Array.isArray(config.quickReplies)
        ? config.quickReplies
        : Array.isArray(config.quick_replies)
          ? config.quick_replies
          : [];
      quickReplyTexts = replies.filter(function (item) {
        return typeof item === 'string' && item.trim();
      });
      renderQuickReplies();

      if (config.name) {
        widgetName = String(config.name).trim();
        title.textContent = widgetName;
        panel.setAttribute('aria-label', t('widgetTitle') + ' ' + widgetName);
      }

      var greeting =
        typeof config.welcomeMessage === 'string' && config.welcomeMessage.trim()
          ? config.welcomeMessage
          : typeof config.greeting === 'string' && config.greeting.trim()
            ? config.greeting
            : t('fallbackGreeting');

      if (!stored.length) {
        messages = [];
        push({ role: 'assistant', text: greeting });
      }
    });

    syncSendState();
    scheduleTeaser();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mount, { once: true });
  } else {
    mount();
  }

  // Небольшой публичный API — пригодится для кнопок «открыть чат» на сайте.
  window.MonoWidget = {
    open: open,
    close: close,
    toggle: function () {
      if (isOpen) close();
      else open();
    },
    /**
     * Открыть чат сразу с формой заявки. Сайт может повесить на свою кнопку
     * «Оставить заявку» вызов MonoWidget.requestLead('сайт') — цель
     * подставится в форму, а посетитель не ищет чат в углу экрана.
     */
    requestLead: function (goal) {
      open();
      openLeadForm(goal);
    },
    /**
     * Открыть чат и сразу отправить готовую фразу. Нужно для голосовых
     * сценариев на сайте: распознали речь на своей кнопке — передали текст
     * консьержу, не заставляя человека повторять его в чате.
     */
    ask: function (text) {
      var value = String(text || '').trim();
      if (!value) return;
      open();
      sendMessage(value);
    },
    reset: function () {
      messages = [];
      seenManagerIds = {};
      setWaitingManager(false);
      try {
        window.localStorage.removeItem(storageKey);
      } catch (e) {
        /* noop */
      }
      renderMessages();
    },
  };
})();
