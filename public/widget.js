/**
 * mono. AI-виджет — встраиваемый консьерж для сайтов клиентов.
 *
 * Подключение на стороннем сайте:
 *
 *   <script src="https://ваш-домен/widget.js?v=2" data-api-key="pk_..." defer></script>
 *
 * Необязательные атрибуты:
 *   data-api-base — адрес API, если виджет раздаётся не с того же домена,
 *                   где живут /api/widget/* (по умолчанию берётся origin скрипта);
 *   data-title    — заголовок в шапке окна (по умолчанию имя клиента из config);
 *   data-lang     — язык интерфейса от страницы (ru|ka|en). На своих страницах
 *                   mono. он авторитетнее localStorage, чтобы застрявший выбор
 *                   с прошлого визита не перебивал /en и /ka. На сторонних
 *                   вставках без атрибута приоритет прежний: localStorage →
 *                   lang документа → ru.
 *   data-teaser   — on|off: проактивная подсказка рядом с лаунчером. На
 *                   /ai-search WidgetLauncher ставит off, чтобы подсказка не
 *                   перекрывала CTA аудита на мобильном.
 *
 * Скрипт самодостаточный: без сборки, зависимостей и глобальных стилей.
 * Вся разметка живёт в Shadow DOM, поэтому CSS сайта-хоста (Tailwind, reset,
 * глобальные `* { box-sizing }` и т.п.) на виджет не влияет и наоборот.
 *
 * API (см. app/api/widget/*):
 *   GET  /api/widget/config?api_key=…&lang=ru|ka|en
 *        -> { name, welcomeMessage, theme, avatarUrl, quickReplies, lang }
 *   POST /api/widget/chat { api_key, message, dialog_id, history, lang }
 *        -> { reply }
 *         | { type: 'booking_form', service }
 *         | { type: 'booking_card', appointment }
 *         | { type: 'human_escalation' }
 *         | { reply, ui_version: 1, ui: [...] }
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
  /**
   * Версия клиентского скрипта. Сервер не может обновить закэшированный
   * `widget.js` у клиента, поэтому новая разметка всегда приходит аддитивно:
   * старый скрипт видит только `reply`, новый — ещё и `ui`.
   */
  window.__monoWidgetVersion = 3;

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

  /**
   * Проактивный тизер. На /ai-search страница сама продаёт аудит, и подсказка
   * «Есть вопросы? Я онлайн!» перекрывает CTA на мобильном. WidgetLauncher
   * передаёт data-teaser="off"; по умолчанию (сторонние вставки) тизер включён.
   */
  var teaserEnabled = (script && script.getAttribute('data-teaser')) !== 'off';

  var apiBase = (script.getAttribute('data-api-base') || '').replace(/\/+$/, '');
  if (!apiBase) {
    try {
      apiBase = new URL(script.src, window.location.href).origin;
    } catch (e) {
      apiBase = '';
    }
  }

  var storageKey = 'mono-ai-widget:' + apiKey;
  var passStorageKey = 'mono-widget-pass:' + apiKey;
  /**
   * Выбор языка посетителем. Ключ не привязан к api_key намеренно: это
   * предпочтение человека, а не настройка компании — перешёл на сайт другого
   * клиента с тем же виджетом, и язык остался прежним.
   */
  var LANG_STORAGE_KEY = 'mono_widget_lang';
  var MAX_STORED = 60;
  var REQUEST_TIMEOUT = 30000;

  /**
   * UI-протокол. Те же лимиты, что в `lib/widget-ui.ts`: виджет не доверяет
   * серверу настолько, чтобы рисовать произвольный объект.
   */
  var MAX_UI_BLOCKS = 4;
  var MAX_UI_PAYLOAD_BYTES = 32 * 1024;

  /**
   * Язык интерфейса. Приоритет зависит от вставки:
   *
   *  • свои страницы mono. (WidgetLauncher ставит data-lang): язык маршрута
   *    важнее сохранённого выбора. Иначе застрявший в localStorage 'ru' с
   *    прошлого визита перебивал бы /en и /ka — это и был баг «русский виджет
   *    на английской странице». data-lang — часть URL-контекста, а не
   *    предпочтение посетителя;
   *  • сторонние вставки без data-lang: выбор в localStorage (кнопки в шапке),
   *    затем язык страницы, затем русский. Язык страницы читаем на случай,
   *    если виджет стоит на EN/KA-сайте без сохранённого выбора: посетитель не
   *    должен открывать английскую страницу и получать русскую шапку.
   */
  function pageLanguage() {
    try {
      var docLang = (document.documentElement.getAttribute('lang') || '').toLowerCase();
      if (!docLang) return '';
      // Сравниваем с локалью целиком: `ka` не должен совпадать с `kab`
      // (кабильский), а `en` — с `enm`.
      if (docLang === 'en' || docLang.indexOf('en-') === 0) return 'en';
      if (docLang === 'ka' || docLang.indexOf('ka-') === 0) return 'ka';
      if (docLang === 'ru' || docLang.indexOf('ru-') === 0) return 'ru';
    } catch (error) {
      /* нет document — считаем, что локаль страницы неизвестна */
    }
    return '';
  }

  function storedLanguage() {
    try {
      var saved = window.localStorage.getItem(LANG_STORAGE_KEY);
      if (saved === 'ru' || saved === 'ka' || saved === 'en') return saved;
    } catch (error) {
      /* приватный режим — живём на языке страницы */
    }
    return '';
  }

  function persistLanguage(code) {
    try {
      window.localStorage.setItem(LANG_STORAGE_KEY, code);
    } catch (error) {
      /* приватный режим — язык переживёт только эту страницу */
    }
  }

  // Явный выбор посетителя важнее языка страницы: он же передаётся в чат,
  // чтобы консьерж отвечал на выбранном языке. Язык страницы без клика —
  // только оформление, ответы модели по-прежнему идут на языке вопроса.
  //
  // data-lang (свои страницы mono.) — наоборот, авторитетнее сохранённого
  // выбора: маршрут /en или /ka задаёт язык страницы, а не предпочтение из
  // прошлого визита. В этом случае explicitLang остаётся false: ответы чата,
  // как и раньше, идут на языке вопроса, пока посетитель не кликнул по языку.
  var savedLanguage = storedLanguage();
  var routeLanguage = (script && script.getAttribute('data-lang')) || '';
  if (routeLanguage !== 'ru' && routeLanguage !== 'ka' && routeLanguage !== 'en') {
    routeLanguage = '';
  }
  var explicitLang = Boolean(savedLanguage) && !routeLanguage;
  var lang = routeLanguage || savedLanguage || pageLanguage() || 'ru';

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
   * Контакт менеджера из config.manager. Handoff-блок может прислать своего
   * менеджера; конфиг — запасной вариант и источник для повторного открытия.
   */
  var widgetManager = null;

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
    target.setProperty('--mw-text-dim', rgba(theme.textColor, 0.48));
    target.setProperty('--mw-line', rgba(theme.textColor, 0.1));
    target.setProperty('--mw-line-strong', rgba(theme.textColor, 0.2));
    target.setProperty('--mw-surface', rgba(theme.textColor, 0.05));
    target.setProperty('--mw-surface-strong', rgba(theme.textColor, 0.08));
    target.setProperty('--mw-hover', rgba(theme.textColor, 0.08));
    target.setProperty('--mw-primary-soft', rgba(theme.primaryColor, 0.14));
    target.setProperty('--mw-shadow', lightBackground ? 'rgba(15,23,42,.18)' : 'rgba(0,0,0,.62)');
    target.setProperty('--mw-shadow-soft', lightBackground ? 'rgba(15,23,42,.16)' : 'rgba(0,0,0,.28)');
    target.setProperty('--mw-scheme', lightBackground ? 'light' : 'dark');

    /*
     * Светлая тема клиента (например, Dental House с bg #ffffff): шапка остаётся
     * чернильной, но пузыри и поле ввода инвертируются — белый пузырь на белом
     * фоне был бы невидим, а белая кнопка отправки слилась бы с полем.
     */
    target.setProperty('--mw-bubble-bot', lightBackground ? '#f1f1f4' : '#1e1e24');
    target.setProperty('--mw-bubble-bot-text', lightBackground ? theme.textColor : '#ffffff');
    target.setProperty('--mw-bubble-user', lightBackground ? '#0a0a0a' : '#ffffff');
    target.setProperty('--mw-bubble-user-text', lightBackground ? '#ffffff' : '#0a0a0a');
    target.setProperty('--mw-field', lightBackground ? '#f1f1f4' : '#1e1e24');
    target.setProperty('--mw-field-line', lightBackground ? 'rgba(10,10,10,.06)' : 'rgba(255,255,255,.06)');
    target.setProperty('--mw-chip-line', lightBackground ? 'rgba(10,10,10,.18)' : 'rgba(255,255,255,.20)');
    target.setProperty('--mw-chip-hover', lightBackground ? 'rgba(10,10,10,.05)' : 'rgba(255,255,255,.08)');
    target.setProperty('--mw-send-bg', lightBackground ? '#0a0a0a' : '#ffffff');
    target.setProperty('--mw-send-ink', lightBackground ? '#ffffff' : '#0a0a0a');
    target.setProperty(
      '--mw-send-ink-dim',
      lightBackground ? 'rgba(255,255,255,.42)' : 'rgba(10,10,10,.32)',
    );
    target.setProperty('--mw-danger', lightBackground ? '#dc2626' : '#f87171');
    target.setProperty('--mw-danger-text', lightBackground ? '#991b1b' : '#fecaca');
    target.setProperty('--mw-danger-soft', rgba(lightBackground ? '#dc2626' : '#f87171', 0.1));
    target.setProperty('--mw-danger-line', rgba(lightBackground ? '#dc2626' : '#f87171', 0.28));
    target.setProperty('--mw-success', lightBackground ? '#15803d' : '#4ade80');
    target.setProperty('--mw-success-soft', rgba(lightBackground ? '#15803d' : '#22c55e', 0.12));
    target.setProperty('--mw-success-line', rgba(lightBackground ? '#15803d' : '#22c55e', 0.3));
  }

  var STRINGS = {
    ru: {
      widgetTitle: 'AI Консьерж',
      fallbackGreeting: 'Привет! Я AI-консьерж. Задавайте вопросы, и я помогу вам.',
      configError:
        'Виджет не может подключиться: домен этого сайта не разрешён для ключа. Напишите в Telegram: https://t.me/mono_supporty',
      openChat: 'Открыть AI-консьержа',
      closeChat: 'Закрыть чат',
      langLabel: 'Язык интерфейса',
      langRu: 'Русский',
      langKa: 'ქართული',
      langEn: 'English',
      typing: 'Консьерж печатает',
      typingLabel: 'Печатает…',
      thinking: 'Секунду, проверяю…',
      handoffLine: 'Передаю администратору…',
      handoffWaiting: 'На связи · ждём ответа',
      handoffDefaultRole: 'Администратор',
      waitingManager: 'Ожидает менеджера',
      managerJoined: 'Администратор подключился к диалогу',
      managerName: 'Менеджер',
      waitingPlaceholder: 'Напишите менеджеру…',
      bookingCardTitle: 'Заявка оформлена',
      bookingCardNote: 'Мы свяжемся с вами для подтверждения.',
      passRequested: 'Заявка принята',
      passConfirmed: 'Подтверждено',
      passNote: 'Администратор подтвердит время.',
      passConfirmedNote: 'Время подтверждено. Ждём вас.',
      passAddCalendar: 'В календарь',
      passDirections: 'Маршрут',
      passCall: 'Позвонить',
      passReschedule: 'Перенести',
      passShowQr: 'Показать QR',
      passHideQr: 'Скрыть QR',
      passQrHint: 'Покажите QR администратору',
      passRefLabel: 'Заявка',
      passSpecialist: 'Специалист',
      passAddress: 'Адрес',
      passPrice: 'Стоимость',
      passDuration: 'Длительность',
      passMinutes: function (minutes) {
        return minutes + ' мин';
      },
      passCalendarError: 'Не удалось создать файл календаря.',
      passRescheduleMessage: function (reference) {
        return 'Хочу перенести запись ' + reference;
      },
      canvasTitle: 'Выберите время',
      canvasService: 'Услуга',
      canvasDate: 'Дата',
      canvasTime: 'Время',
      canvasContact: 'Контакты',
      canvasContinue: 'Продолжить',
      canvasConfirm: 'Подтвердить',
      canvasSending: 'Отправляю…',
      canvasBack: 'Назад',
      canvasChange: 'Изменить',
      canvasConflict: 'Это время уже заняли. Выберите другое.',
      canvasNoSlots: 'Свободных окон нет. Оставьте телефон — администратор подберёт время.',
      canvasServicePlaceholder: 'Какая услуга?',
      canvasErrorService: 'Укажите услугу',
      canvasErrorDate: 'Выберите дату',
      canvasErrorTime: 'Выберите время',
      canvasErrorName: 'Укажите имя',
      canvasErrorPhone: 'Укажите телефон',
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
      helperStatus: 'Всегда на связи',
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
      netError: 'Не получается ответить прямо сейчас. Попробуйте ещё раз через минуту или оставьте номер телефона.',
    },
    ka: {
      widgetTitle: 'AI კონსიერჟი',
      fallbackGreeting: 'გამარჯობა! მე ვარ AI-კონსიერჟი. დასვით კითხვა და დაგეხმარებით.',
      configError:
        'ვიჯეტი ვერ დაუკავშირდა: ამ საიტის დომენი ამ გასაღებისთვის ნებადართული არ არის. მოგვწერეთ Telegram-ში: https://t.me/mono_supporty',
      openChat: 'AI-კონსიერჟის გახსნა',
      closeChat: 'ჩატის დახურვა',
      langLabel: 'ინტერფეისის ენა',
      langRu: 'რუსული',
      langKa: 'ქართული',
      langEn: 'ინგლისური',
      typing: 'კონსიერჟი წერს',
      typingLabel: 'წერს…',
      thinking: 'ერთი წამი, ვამოწმებ…',
      handoffLine: 'ადმინისტრატორს გადავცემ…',
      handoffWaiting: 'ონლაინ · ველოდებით პასუხს',
      handoffDefaultRole: 'ადმინისტრატორი',
      waitingManager: 'მენეჯერს ელოდება',
      managerJoined: 'ადმინისტრატორი ჩაერთო დიალოგში',
      managerName: 'მენეჯერი',
      waitingPlaceholder: 'მისწერეთ მენეჯერს…',
      bookingCardTitle: 'განაცხადი გაფორმდა',
      bookingCardNote: 'დასადასტურებლად დაგიკავშირდებით.',
      passRequested: 'განაცხადი მიღებულია',
      passConfirmed: 'დადასტურებულია',
      passNote: 'ადმინისტრატორი დაგიდასტურებთ დროს.',
      passConfirmedNote: 'დრო დადასტურებულია. გელოდებით.',
      passAddCalendar: 'კალენდარში',
      passDirections: 'მარშრუტი',
      passCall: 'დარეკვა',
      passReschedule: 'გადატანა',
      passShowQr: 'QR-ის ჩვენება',
      passHideQr: 'QR-ის დამალვა',
      passQrHint: 'აჩვენეთ QR ადმინისტრატორს',
      passRefLabel: 'ჯავშანი',
      passSpecialist: 'სპეციალისტი',
      passAddress: 'მისამართი',
      passPrice: 'ფასი',
      passDuration: 'ხანგრძლივობა',
      passMinutes: function (minutes) {
        return minutes + ' წთ';
      },
      passCalendarError: 'კალენდრის ფაილის შექმნა ვერ მოხერხდა.',
      passRescheduleMessage: function (reference) {
        return 'მინდა გადავიტანო ჯავშანი ' + reference;
      },
      canvasTitle: 'აირჩიეთ დრო',
      canvasService: 'მომსახურება',
      canvasDate: 'თარიღი',
      canvasTime: 'დრო',
      canvasContact: 'კონტაქტი',
      canvasContinue: 'გაგრძელება',
      canvasConfirm: 'დადასტურება',
      canvasSending: 'იგზავნება…',
      canvasBack: 'უკან',
      canvasChange: 'შეცვლა',
      canvasConflict: 'ეს დრო უკვე დაკავებულია. აირჩიეთ სხვა.',
      canvasNoSlots: 'თავისუფალი დრო არ არის. დატოვეთ ტელეფონი — ადმინისტრატორი შემოგთავაზებთ დროს.',
      canvasServicePlaceholder: 'რა მომსახურება გჭირდებათ?',
      canvasErrorService: 'მიუთითეთ მომსახურება',
      canvasErrorDate: 'აირჩიეთ თარიღი',
      canvasErrorTime: 'აირჩიეთ დრო',
      canvasErrorName: 'შეიყვანეთ სახელი',
      canvasErrorPhone: 'შეიყვანეთ ტელეფონი',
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
      helperStatus: 'ყოველთვის კავშირზე',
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
      netError: 'ახლა ვერ გიპასუხებთ. სცადეთ თავიდან ერთ წუთში ან დატოვეთ ტელეფონის ნომერი.',
    },
    en: {
      widgetTitle: 'AI Concierge',
      fallbackGreeting: 'Hi! I am an AI concierge. Ask me anything and I will help.',
      configError:
        'The widget cannot connect: this site domain is not allowed for the key. Message us on Telegram: https://t.me/mono_supporty',
      openChat: 'Open AI concierge',
      closeChat: 'Close chat',
      langLabel: 'Interface language',
      langRu: 'Russian',
      langKa: 'Georgian',
      langEn: 'English',
      typing: 'Concierge is typing',
      typingLabel: 'Typing…',
      thinking: 'One moment, checking…',
      handoffLine: 'Passing you to the administrator…',
      handoffWaiting: 'Online · waiting for a reply',
      handoffDefaultRole: 'Administrator',
      waitingManager: 'Waiting for a manager',
      managerJoined: 'A human administrator has joined the dialog',
      managerName: 'Manager',
      waitingPlaceholder: 'Message the manager…',
      bookingCardTitle: 'Booking confirmed',
      bookingCardNote: 'We will contact you to confirm.',
      passRequested: 'Request received',
      passConfirmed: 'Confirmed',
      passNote: 'The administrator will confirm the time.',
      passConfirmedNote: 'Your time is confirmed. See you.',
      passAddCalendar: 'Add to calendar',
      passDirections: 'Directions',
      passCall: 'Call',
      passReschedule: 'Reschedule',
      passShowQr: 'Show QR',
      passHideQr: 'Hide QR',
      passQrHint: 'Show this QR at the desk',
      passRefLabel: 'Booking',
      passSpecialist: 'Specialist',
      passAddress: 'Address',
      passPrice: 'Price',
      passDuration: 'Duration',
      passMinutes: function (minutes) {
        return minutes + ' min';
      },
      passCalendarError: 'Could not create the calendar file.',
      passRescheduleMessage: function (reference) {
        return 'I want to reschedule booking ' + reference;
      },
      canvasTitle: 'Choose a time',
      canvasService: 'Service',
      canvasDate: 'Date',
      canvasTime: 'Time',
      canvasContact: 'Contact',
      canvasContinue: 'Continue',
      canvasConfirm: 'Confirm',
      canvasSending: 'Sending…',
      canvasBack: 'Back',
      canvasChange: 'Change',
      canvasConflict: 'That time was just taken. Choose another.',
      canvasNoSlots: 'No open slots. Leave your phone and the administrator will find a time.',
      canvasServicePlaceholder: 'Which service?',
      canvasErrorService: 'Enter a service',
      canvasErrorDate: 'Choose a date',
      canvasErrorTime: 'Choose a time',
      canvasErrorName: 'Enter your name',
      canvasErrorPhone: 'Enter your phone',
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
      helperStatus: 'Always here to help',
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
      netError: "I'm having trouble connecting right now. Please try again in a minute or leave your phone number.",
    },
  };

  function tFor(code, key, arg) {
    var dict = STRINGS[code] || STRINGS.ru;
    var val = dict[key];
    if (typeof val === 'function') return val(arg);
    return val;
  }

  function t(key, arg) {
    return tFor(lang, key, arg);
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
          // UI-сообщения не сохраняем: canvas может содержать PII, а pass —
          // контакт. История чата остаётся текстовой, как и раньше.
          return !m.error && m.kind !== 'form' && m.kind !== 'lead_form' && m.kind !== 'ui';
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
    '--mw-text-soft:rgba(255,255,255,.72);--mw-text-dim:rgba(255,255,255,.48);',
    '--mw-line:rgba(255,255,255,.10);--mw-line-strong:rgba(255,255,255,.20);',
    '--mw-surface:rgba(255,255,255,.05);--mw-surface-strong:rgba(255,255,255,.08);',
    '--mw-hover:rgba(255,255,255,.08);--mw-primary-soft:rgba(13,148,136,.14);',
    '--mw-shadow:rgba(0,0,0,.62);--mw-shadow-soft:rgba(0,0,0,.28);--mw-scheme:dark;',
    '--mw-vv-height:100vh;--mw-vv-offset:0px;',
    // Палитра премиальной тёмной темы. Шапка и кнопка запуска всегда чернильные,
    // даже если сайт клиента светлый: робот-консьерж остаётся единым брендом,
    // а фон окна, пузыри и поле ввода подстраиваются в applyTheme().
    '--mw-head-bg:#0a0a0a;--mw-head-text:#fafafa;--mw-head-muted:rgba(255,255,255,.52);',
    '--mw-head-line:rgba(255,255,255,.10);--mw-avatar-bg:#141417;--mw-avatar-ink:#ffffff;',
    '--mw-bubble-bot:#1e1e24;--mw-bubble-bot-text:#ffffff;',
    '--mw-bubble-user:#ffffff;--mw-bubble-user-text:#0a0a0a;',
    '--mw-field:#1e1e24;--mw-field-line:rgba(255,255,255,.06);',
    '--mw-chip-line:rgba(255,255,255,.20);--mw-chip-hover:rgba(255,255,255,.08);',
    '--mw-send-bg:#ffffff;--mw-send-ink:#0a0a0a;--mw-send-ink-dim:rgba(10,10,10,.35);',
    '--mw-online:#22c55e;--mw-warn:#fbbf24;--mw-danger:#f87171;--mw-danger-text:#fecaca;',
    '--mw-danger-soft:rgba(248,113,113,.12);--mw-danger-line:rgba(248,113,113,.32);',
    '--mw-success:#4ade80;--mw-success-soft:rgba(34,197,94,.12);--mw-success-line:rgba(34,197,94,.32);',
    "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif;",
    '-webkit-font-smoothing:antialiased;-moz-osx-font-smoothing:grayscale;}',
    '.launcher,.panel{pointer-events:auto}',

    '.launcher{position:absolute;right:24px;bottom:24px;width:60px;height:60px;',
    'border-radius:9999px;border:1px solid rgba(255,255,255,.12);',
    'background:var(--mw-avatar-bg);color:#ffffff;display:flex;align-items:center;justify-content:center;',
    'cursor:pointer;overflow:hidden;padding:0;',
    'box-shadow:0 18px 44px -18px rgba(0,0,0,.7);transition:transform .22s ease,box-shadow .22s ease,background .22s ease}',
    '.launcher:hover{transform:translateY(-2px);background:#19191e;box-shadow:0 24px 52px -20px rgba(0,0,0,.78)}',
    '.launcher:active{transform:translateY(0) scale(.96)}',
    '.launcher svg{display:block}',
    '.launcher-logo{width:100%;height:100%;object-fit:cover;display:block}',
    '.launcher-logo[hidden],.launcher-mark[hidden]{display:none!important}',
    '.launcher:focus-visible,.close:focus-visible{outline:2px solid #ffffff;outline-offset:2px}',
    '.send:focus-visible,.quick button:focus-visible,.form-submit:focus-visible,.cta-btn:focus-visible,.mic:focus-visible{',
    'outline:2px solid var(--mw-primary);outline-offset:2px}',

    // Ширина 400px: карточка заявки и форма читаются спокойно, а min() не даёт
    // окну вылезти за узкий экран, когда медиа-запрос ниже ещё не включился.
    '.panel{position:absolute;right:24px;bottom:100px;width:min(400px,calc(100vw - 32px));',
    'height:min(620px,calc(var(--mw-vv-height,100vh) - 128px));',
    'display:flex;flex-direction:column;overflow:hidden;border-radius:24px;',
    'background:var(--mw-bg);',
    'border:1px solid var(--mw-line);box-shadow:0 32px 90px -30px var(--mw-shadow);',
    'color:var(--mw-text);color-scheme:var(--mw-scheme);',
    'transform-origin:bottom right;animation:mw-in .2s cubic-bezier(.22,1,.36,1)}',
    '@keyframes mw-in{from{opacity:0;transform:translateY(10px) scale(.98)}to{opacity:1;transform:none}}',

    // Шапка всегда тёмная: чёрный фон, тонкая полупрозрачная граница и
    // робот-аватар. Белая тема клиента меняет только тело окна.
    '.head{position:relative;overflow:hidden;display:flex;align-items:center;justify-content:space-between;',
    'gap:12px;padding:13px 14px 13px 15px;background:var(--mw-head-bg);color:var(--mw-head-text);',
    'border-bottom:1px solid var(--mw-head-line);flex:none}',
    '.status,.head-actions{position:relative;z-index:1}',
    '.status{display:flex;align-items:center;gap:11px;min-width:0}',
    // Правая группа шапки: переключатель языка и крестик. flex:none, чтобы
    // длинное название компании не выдавливало их за край.
    '.head-actions{display:flex;align-items:center;gap:4px;flex:none}',
    '.avatar{width:40px;height:40px;flex:none;border-radius:9999px;background:var(--mw-avatar-bg);',
    'display:flex;align-items:center;justify-content:center;overflow:hidden;',
    'box-shadow:inset 0 0 0 1px rgba(255,255,255,.08)}',
    '.avatar svg{display:block}',
    '.robot-ink{fill:var(--mw-avatar-ink)}',
    '.robot-cut{fill:var(--mw-avatar-bg)}',
    '.robot-cut-stroke{fill:none;stroke:var(--mw-avatar-bg)}',
    '.titles{display:flex;flex-direction:column;gap:3px;min-width:0}',
    '.title{font-size:14px;font-weight:600;letter-spacing:-.01em;line-height:1.2;color:var(--mw-head-text);',
    'white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.subtitle{display:flex;align-items:center;gap:6px;min-width:0}',
    '.dot{width:6px;height:6px;border-radius:9999px;background:var(--mw-online);flex:none;',
    'transition:background .2s ease}',
    '.head[data-state="waiting"] .dot{background:var(--mw-warn)}',
    '.head[data-state="connected"] .dot{background:var(--mw-success)}',
    '.sub{font-size:11px;line-height:1.3;color:var(--mw-head-muted);',
    'white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.close{flex:none;width:32px;height:32px;padding:0;border:0;border-radius:9999px;background:transparent;',
    'color:var(--mw-head-muted);cursor:pointer;display:flex;align-items:center;justify-content:center;',
    'transition:background .2s ease,color .2s ease,transform .18s ease}',
    '.close:hover{background:rgba(255,255,255,.08);color:#ffffff}',
    '.close:active{transform:scale(.94)}',
    // Переключатель языка: три текстовых кода в шапке. Активный язык — светлая
    // пилюля, а не ссылка с подчёркиванием: в тёмной шапке так читается чище.
    '.lang{display:flex;align-items:center;gap:2px;margin-right:2px}',
    '.lang button{height:28px;min-width:28px;padding:0 6px;border:0;border-radius:9999px;',
    'background:transparent;color:var(--mw-head-muted);font-family:inherit;font-size:10px;',
    'font-weight:600;letter-spacing:.06em;line-height:1;cursor:pointer;',
    'transition:background .18s ease,color .18s ease,transform .18s ease}',
    '.lang button:hover{background:rgba(255,255,255,.08);color:var(--mw-head-text)}',
    '.lang button:active{transform:scale(.94)}',
    '.lang button[aria-pressed="true"]{background:rgba(255,255,255,.14);color:var(--mw-head-text)}',
    '.lang button:focus-visible{outline:2px solid #ffffff;outline-offset:1px}',

    // overflow-x:hidden — иначе браузер сам включает горизонтальную прокрутку
    // (у overflow-y:auto второй осью становится auto), и любое длинное значение
    // внутри сообщения рисует в чате горизонтальный скроллбар.
    '.messages{flex:1;overflow-y:auto;overflow-x:hidden;padding:18px 16px 14px;',
    'display:flex;flex-direction:column;gap:10px;',
    'scrollbar-width:thin;scrollbar-color:var(--mw-line-strong) transparent}',
    '.messages::-webkit-scrollbar{width:6px}',
    '.messages::-webkit-scrollbar-thumb{background:var(--mw-line-strong);border-radius:3px}',

    // Плоские пузыри без теней: 16px (rounded-2xl) и один «хвостовой» угол 4px.
    '.msg{max-width:84%;padding:11px 14px;font-size:14px;line-height:1.5;',
    'white-space:pre-wrap;overflow-wrap:anywhere;border-radius:16px}',
    '.msg.user{margin-left:auto;background:var(--mw-bubble-user);color:var(--mw-bubble-user-text);border-top-right-radius:4px}',
    '.msg.assistant{margin-right:auto;background:var(--mw-bubble-bot);color:var(--mw-bubble-bot-text);border-top-left-radius:4px}',
    '.msg.error{background:var(--mw-danger-soft);border:1px solid var(--mw-danger-line);color:var(--mw-danger-text)}',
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
    'padding:6px 12px;border-radius:9999px;background:var(--mw-success-soft);',
    'border:1px solid var(--mw-success-line);color:var(--mw-success);white-space:normal}',
    '.msg.manager{margin-right:auto;background:var(--mw-bubble-bot);color:var(--mw-bubble-bot-text);',
    'border-top-left-radius:4px;border-left:2px solid var(--mw-success)}',
    '.msg-tag{display:block;font-size:10px;font-weight:600;letter-spacing:.04em;text-transform:uppercase;',
    'color:var(--mw-success);margin-bottom:2px}',

    /* Оценка ответа: две маленькие иконки под репликой бота. */
    '.feedback{display:flex;align-items:center;gap:2px;align-self:flex-start;',
    'margin:-4px 0 0 2px;min-height:24px}',
    '.feedback button{width:26px;height:26px;padding:0;border:0;border-radius:8px;',
    'background:transparent;color:var(--mw-text-dim);display:flex;align-items:center;',
    'justify-content:center;cursor:pointer;transition:background .2s ease,color .2s ease}',
    '.feedback button:hover:not(:disabled){background:var(--mw-hover);color:var(--mw-text)}',
    '.feedback button:focus-visible{outline:2px solid var(--mw-primary);outline-offset:1px}',
    '.feedback button.is-selected{background:var(--mw-primary-soft);color:var(--mw-primary)}',
    '.feedback button:disabled{cursor:default;opacity:.75}',
    '.feedback-status{font-size:10px;line-height:1.3;color:var(--mw-text-dim);margin-left:2px}',

    '.typing{display:flex;align-items:center;gap:4px;margin-right:auto;',
    'background:var(--mw-bubble-bot);color:var(--mw-bubble-bot-text);',
    'padding:13px 16px;border-radius:16px;border-top-left-radius:4px}',
    '.typing-text{font-size:12px;color:var(--mw-text-dim);margin-right:4px}',
    '.typing i{width:5px;height:5px;border-radius:9999px;background:var(--mw-bubble-bot-text);opacity:.5;display:block}',
    '.typing i:nth-child(2){animation-delay:.2s}',
    '.typing i:nth-child(3){animation-delay:.4s}',
    '.typing i{animation:mw-blink 1.2s infinite ease-in-out}',
    '@keyframes mw-blink{0%,80%,100%{opacity:.2}40%{opacity:.75}}',

    // Быстрые ответы: вертикальный список кнопок с тонкой обводкой, без заливки.
    '.quick{display:flex;flex-direction:column;gap:8px;padding:2px 0 4px}',
    '.quick button{width:100%;display:flex;align-items:center;gap:10px;',
    'border:1px solid var(--mw-chip-line);background:transparent;color:var(--mw-text);',
    'border-radius:12px;padding:10px 13px;font-size:12.5px;line-height:1.35;cursor:pointer;font-family:inherit;',
    'transition:background .18s ease,border-color .18s ease,transform .18s ease;text-align:left}',
    '.quick button:after{content:"";width:6px;height:6px;margin-left:auto;flex:none;',
    'border-top:1.5px solid currentColor;border-right:1.5px solid currentColor;',
    'transform:rotate(45deg);opacity:.35;transition:opacity .18s ease}',
    '.quick button:hover{background:var(--mw-chip-hover);border-color:var(--mw-line-strong)}',
    '.quick button:hover:after{opacity:.7}',
    '.quick button:active{transform:scale(.99)}',

    /* Teaser рядом с лаунчером: не автооткрывает чат и живёт в зоне кнопки. */
    '.teaser{position:absolute;right:24px;bottom:100px;max-width:262px;pointer-events:auto;',
    'padding:12px 34px 12px 14px;border-radius:16px;background:var(--mw-bg);color:var(--mw-text);',
    'border:1px solid var(--mw-line);box-shadow:0 20px 48px -24px var(--mw-shadow);',
    'animation:mw-in .2s ease-out;transition:bottom .18s ease}',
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

    '.composer{flex:none;padding:12px 12px 14px;border-top:1px solid var(--mw-line);',
    'background:var(--mw-bg)}',
    '.consent{padding:0 4px 9px;font-size:10px;line-height:1.4;color:var(--mw-text-dim)}',
    '.consent a{color:var(--mw-text-soft);text-decoration:underline;text-underline-offset:2px}',
    '.consent a:hover{color:var(--mw-text)}',
    '.consent a:focus-visible{outline:2px solid var(--mw-primary);outline-offset:2px}',
    // Поле ввода — тёмная (в светлой теме — серая) «пилюля» с белой кнопкой.
    '.field{display:flex;align-items:center;gap:6px;padding:6px 6px 6px 16px;border-radius:9999px;',
    'background:var(--mw-field);border:1px solid var(--mw-field-line);',
    'transition:border-color .2s ease}',
    '.field:focus-within{border-color:var(--mw-line-strong)}',
    '.input{flex:1;min-width:0;background:transparent;border:0;outline:none;color:var(--mw-text);',
    'font-size:14px;font-family:inherit;padding:6px 0;line-height:1.4}',
    '.input::placeholder{color:var(--mw-text-dim)}',
    '.send{width:38px;height:38px;flex:none;border-radius:9999px;border:0;cursor:pointer;',
    'background:var(--mw-send-bg);color:var(--mw-send-ink);display:flex;align-items:center;justify-content:center;',
    'transition:opacity .2s ease,transform .18s ease}',
    '.send:hover:not(:disabled){opacity:.88}',
    '.send:active:not(:disabled){transform:scale(.94)}',
    // Пустое поле: кнопка остаётся белой (как в референсе), гаснет только
    // стрелка — заливка не превращается в серое пятно на тёмном поле.
    '.send:disabled{background:var(--mw-send-bg);color:var(--mw-send-ink-dim);cursor:not-allowed}',

    /* Голосовой ввод: кнопка микрофона и живые подсказки над полем. */
    '.mic{width:34px;height:34px;flex:none;border-radius:9999px;border:0;cursor:pointer;',
    'background:transparent;color:var(--mw-text-dim);display:flex;align-items:center;justify-content:center;',
    'transition:background .2s ease,color .2s ease,transform .18s ease}',
    '.mic[hidden]{display:none!important}',
    '.mic:hover:not(:disabled){background:var(--mw-hover);color:var(--mw-text)}',
    '.mic:active:not(:disabled){transform:scale(.92)}',
    '.mic:disabled{opacity:.4;cursor:not-allowed}',
    '.mic.is-listening{background:var(--mw-danger-soft);color:var(--mw-danger);animation:mw-mic 1.4s ease-in-out infinite}',
    '@keyframes mw-mic{0%,100%{box-shadow:0 0 0 0 rgba(248,113,113,.34)}50%{box-shadow:0 0 0 5px rgba(248,113,113,0)}}',
    '.voice-bar{display:flex;align-items:center;gap:7px;padding:0 4px 8px;min-height:16px;',
    'font-size:11px;line-height:1.35;color:var(--mw-text-dim)}',
    '.voice-bar[hidden]{display:none!important}',
    '.voice-bar[data-tone="listening"]{color:var(--mw-text-soft)}',
    '.voice-bar[data-tone="error"]{color:var(--mw-danger-text)}',
    '.voice-dot{width:6px;height:6px;border-radius:9999px;background:currentColor;flex:none}',
    '.voice-bar[data-tone="listening"] .voice-dot{background:var(--mw-danger);animation:mw-pulse 1.2s ease-in-out infinite}',
    '@keyframes mw-pulse{0%,100%{opacity:1}50%{opacity:.45}}',
    '.voice-text{min-width:0}',

    /* Rich UI: форма записи, которую API просит показать вместо текста */
    '.form{width:100%;max-width:100%;background:var(--mw-surface);border:1px solid var(--mw-line);',
    'border-radius:16px;padding:14px;display:flex;flex-direction:column;gap:10px}',
    '.form-head{font-size:12px;color:var(--mw-text-soft);line-height:1.3}',
    '.form-row{display:flex;flex-direction:column;gap:4px}',
    '.form-label{font-size:11px;color:var(--mw-text-dim)}',
    '.form-input{width:100%;box-sizing:border-box;background:var(--mw-field);border:1px solid var(--mw-field-line);',
    'border-radius:10px;padding:9px 11px;font-size:13px;color:var(--mw-text);font-family:inherit;outline:none;',
    'color-scheme:var(--mw-scheme)}',
    '.form-input:focus{border-color:var(--mw-primary)}',
    '.form-input::placeholder{color:var(--mw-text-dim)}',
    '.form-submit{height:38px;border:0;border-radius:10px;background:var(--mw-primary);color:var(--mw-on-primary);',
    'font-weight:600;font-size:13px;cursor:pointer;font-family:inherit;transition:filter .2s ease}',
    '.form-submit:hover:not(:disabled){filter:brightness(.92)}',
    '.form-submit:disabled{opacity:.55;cursor:not-allowed}',
    '.form-error{font-size:11px;color:var(--mw-danger-text);line-height:1.35}',

    /* CTA «Оставить заявку»: живёт в композере, видна только в сценарии lead */
    '.cta{padding:0 0 8px}',
    '.cta[hidden]{display:none!important}',
    '.cta-btn{width:100%;height:38px;border:1px solid var(--mw-line-strong);border-radius:12px;',
    'background:transparent;color:var(--mw-text);font-family:inherit;font-size:13px;',
    'font-weight:600;cursor:pointer;transition:background .2s ease}',
    '.cta-btn:hover{background:var(--mw-hover)}',

    /* Rich UI: карточка оформленной записи из tool_call book_appointment */
    '.booking-card{width:100%;max-width:100%;min-width:0;background:var(--mw-bubble-bot);',
    'border:1px solid var(--mw-success-line);border-radius:16px;padding:14px;',
    'display:flex;flex-direction:column;gap:8px;color:var(--mw-bubble-bot-text)}',
    '.booking-head{display:flex;align-items:center;gap:6px;font-size:12px;font-weight:600;color:var(--mw-success)}',
    /* Короткие факты (имя, телефон, дата): подпись слева, значение справа.
       flex:none у подписи и min-width:0 у значения — иначе длинное значение
       отказывается сжиматься и выезжает за правый край карточки. */
    '.booking-row{display:flex;align-items:baseline;justify-content:space-between;gap:12px;',
    'font-size:12px;line-height:1.35;min-width:0}',
    '.booking-label{color:var(--mw-text-dim);flex:none}',
    '.booking-value{color:var(--mw-bubble-bot-text);text-align:right;flex:1 1 auto;min-width:0;overflow-wrap:anywhere}',
    /* Свободный текст (цель клиента, услуга): подпись сверху, значение во всю
       ширину и с переносом — длинная цель читается целиком на 340px. */
    '.booking-block{display:flex;flex-direction:column;gap:2px;font-size:12px;line-height:1.35;min-width:0}',
    '.booking-block .booking-value{text-align:left;flex:none}',
    '.booking-note{font-size:11px;color:var(--mw-text-dim);line-height:1.35}',

    /* Human handoff: тонкая линия «передаю», карточка человека и живой таймер. */
    '.handoff{width:100%;display:flex;flex-direction:column;gap:9px;animation:mw-in .22s ease-out}',
    '.handoff-system{display:flex;align-items:center;gap:10px;font-size:11px;line-height:1.35;',
    'color:var(--mw-text-dim);text-align:center}',
    '.handoff-system:before,.handoff-system:after{content:"";height:1px;background:var(--mw-line);flex:1}',
    '.handoff-card{display:flex;align-items:center;gap:12px;padding:12px 14px;',
    'border:1px solid var(--mw-line);border-radius:14px;background:var(--mw-surface);min-width:0}',
    '.handoff-card.is-connected{border-color:var(--mw-success-line)}',
    '.handoff-avatar{width:36px;height:36px;flex:none;border-radius:9999px;',
    'display:flex;align-items:center;justify-content:center;background:var(--mw-primary-soft);',
    'color:var(--mw-text);font-size:13px;font-weight:600}',
    '.handoff-copy{min-width:0;flex:1;display:flex;flex-direction:column;gap:2px}',
    '.handoff-name{font-size:13px;font-weight:600;line-height:1.25;color:var(--mw-text);',
    'overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '.handoff-meta{font-size:11px;line-height:1.35;color:var(--mw-text-dim);min-width:0}',
    '.handoff-timer{font-variant-numeric:tabular-nums;color:var(--mw-text-soft);margin-left:6px}',
    '.handoff-dot{width:6px;height:6px;border-radius:9999px;background:var(--mw-warn);flex:none;',
    'animation:mw-pulse 1.2s ease-in-out infinite}',
    '.handoff-card.is-connected .handoff-dot{background:var(--mw-success);animation:none}',

    /* Appointment pass: билет с крупной датой, reference, QR и действиями. */
    '.pass{width:100%;max-width:100%;min-width:0;display:flex;flex-direction:column;gap:10px;',
    'padding:14px;border:1px solid var(--mw-success-line);border-radius:16px;',
    'background:var(--mw-bubble-bot);color:var(--mw-bubble-bot-text);animation:mw-in .22s ease-out}',
    '.pass-head{display:flex;align-items:center;gap:6px;font-size:11px;font-weight:600;',
    'color:var(--mw-success);line-height:1.3}',
    '.pass-ref{margin-left:auto;color:var(--mw-text-dim);font-size:11px;font-weight:500;',
    'letter-spacing:.04em;font-variant-numeric:tabular-nums;white-space:nowrap}',
    '.pass-rule{border:0;border-top:1px dashed var(--mw-line-strong);margin:0}',
    '.pass-date{font-size:26px;font-weight:600;line-height:1.08;letter-spacing:-.02em;',
    'color:var(--mw-bubble-bot-text);text-wrap:balance}',
    '.pass-time{font-size:15px;line-height:1.3;color:var(--mw-text-soft)}',
    '.pass-service{font-size:13px;font-weight:600;line-height:1.35;color:var(--mw-bubble-bot-text)}',
    '.pass-meta{display:flex;flex-wrap:wrap;gap:4px 12px;font-size:11px;line-height:1.35;color:var(--mw-text-dim)}',
    '.pass-actions{display:flex;flex-wrap:wrap;gap:2px 14px;padding-top:2px}',
    '.pass-action{min-height:36px;padding:8px 0;border:0;background:transparent;font:inherit;',
    'font-size:12px;line-height:1.3;color:var(--mw-text);text-decoration:underline;',
    'text-underline-offset:3px;cursor:pointer;white-space:nowrap}',
    '.pass-action:hover{color:var(--mw-text-soft)}',
    '.pass-action:focus-visible{outline:2px solid var(--mw-primary);outline-offset:2px}',
    '.pass-qr{display:flex;align-items:center;gap:12px;padding-top:10px;',
    'border-top:1px dashed var(--mw-line-strong)}',
    '.pass-qr[hidden]{display:none!important}',
    '.pass-qr img{width:84px;height:84px;flex:none;padding:4px;border-radius:8px;background:#fff}',
    '.pass-qr-text{font-size:11px;line-height:1.35;color:var(--mw-text-dim);min-width:0;overflow-wrap:anywhere}',
    '.pass-note{font-size:11px;line-height:1.4;color:var(--mw-text-dim)}',
    '.pass-prep{font-size:11px;line-height:1.4;color:var(--mw-text-soft)}',

    /* Booking Canvas: услуга → дата → время → контакты → подтверждение. */
    '.canvas{width:100%;max-width:100%;min-width:0;display:flex;flex-direction:column;gap:10px;',
    'padding:14px;border:1px solid var(--mw-line);border-radius:16px;background:var(--mw-surface);',
    'color:var(--mw-text);animation:mw-in .18s ease-out}',
    '.canvas-head{display:flex;flex-direction:column;gap:2px;min-width:0}',
    '.canvas-title{font-size:13px;font-weight:600;line-height:1.25;color:var(--mw-text)}',
    '.canvas-sub{font-size:11px;line-height:1.35;color:var(--mw-text-dim)}',
    '.canvas-field{display:flex;flex-direction:column;gap:4px;min-width:0}',
    '.canvas-label{font-size:11px;line-height:1.3;color:var(--mw-text-dim)}',
    '.canvas-input{width:100%;box-sizing:border-box;background:var(--mw-field);border:1px solid var(--mw-field-line);',
    'border-radius:10px;padding:9px 11px;font-size:13px;color:var(--mw-text);font-family:inherit;outline:none;',
    'color-scheme:var(--mw-scheme)}',
    '.canvas-input:focus{border-color:var(--mw-primary)}',
    '.canvas-input::placeholder{color:var(--mw-text-dim)}',
    '.canvas-days{display:flex;gap:6px;overflow-x:auto;padding-bottom:2px;scrollbar-width:none}',
    '.canvas-days::-webkit-scrollbar{display:none}',
    '.canvas-day{flex:none;min-width:58px;min-height:44px;padding:7px 9px;border:1px solid var(--mw-line-strong);',
    'border-radius:10px;background:transparent;color:var(--mw-text);font:inherit;font-size:11px;line-height:1.25;',
    'cursor:pointer;white-space:nowrap;transition:background .15s ease,color .15s ease,border-color .15s ease}',
    '.canvas-day:hover{background:var(--mw-hover)}',
    '.canvas-day.is-selected{background:var(--mw-text);color:var(--mw-bg);border-color:var(--mw-text)}',
    '.canvas-times{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}',
    '.canvas-time{min-height:36px;padding:7px 8px;border:1px solid var(--mw-line-strong);border-radius:9px;',
    'background:transparent;color:var(--mw-text);font:inherit;font-size:12px;font-variant-numeric:tabular-nums;',
    'cursor:pointer;transition:background .15s ease,color .15s ease,border-color .15s ease}',
    '.canvas-time:hover:not(:disabled){background:var(--mw-hover)}',
    '.canvas-time.is-selected{background:var(--mw-text);color:var(--mw-bg);border-color:var(--mw-text)}',
    '.canvas-time:disabled{opacity:.4;cursor:not-allowed}',
    '.canvas-contact{display:grid;grid-template-columns:1fr 1fr;gap:8px}',
    '.canvas-summary{display:flex;flex-wrap:wrap;gap:4px 10px;font-size:11px;line-height:1.35;color:var(--mw-text-dim)}',
    '.canvas-summary strong{font-weight:600;color:var(--mw-text-soft)}',
    '.canvas-error{font-size:11px;line-height:1.35;color:var(--mw-danger-text)}',
    '.canvas-actions{display:flex;align-items:center;gap:10px;flex-wrap:wrap}',
    '.canvas-submit{height:38px;padding:0 16px;border:0;border-radius:10px;background:var(--mw-primary);',
    'color:var(--mw-on-primary);font:inherit;font-size:13px;font-weight:600;cursor:pointer;white-space:nowrap}',
    '.canvas-submit:hover:not(:disabled){filter:brightness(.92)}',
    '.canvas-submit:disabled{opacity:.55;cursor:not-allowed}',
    '.canvas-back{border:0;background:transparent;color:var(--mw-text-soft);font:inherit;font-size:12px;',
    'text-decoration:underline;text-underline-offset:3px;cursor:pointer;padding:8px 0;white-space:nowrap}',
    '.canvas-hint{font-size:11px;line-height:1.4;color:var(--mw-text-dim)}',

    '@media (max-width:420px){',
    '.launcher{right:16px;bottom:16px}',
    '.panel{right:16px;left:16px;bottom:calc(84px + var(--mw-vv-offset,0px));width:auto;height:min(620px,calc(var(--mw-vv-height,100vh) - 100px))}',
    '.canvas-contact{grid-template-columns:1fr}',
    '.teaser{right:16px;bottom:84px;max-width:calc(100vw - 32px)}',
    '}',
    '@media (prefers-reduced-motion:reduce){',
    '.panel,.dot,.typing i,.mic.is-listening,.launcher,.handoff,.handoff-card,.handoff-system,.handoff-dot,.pass,.canvas{animation:none;transition:none}',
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

  /* --- Робот-джентльмен: инлайн-SVG, единый знак AI-консьержа ---
     Геометрия в viewBox 0 0 64 64: антенна, квадратная голова, круглые глаза,
     усы с поднятыми кончиками и бабочка. Тёмные «вырезы» (зрачки и линия над
     усами) заливаются цветом подложки, поэтому знак одинаково чётко читается
     и на 40px в шапке, и крупно на лендинге, и на Retina-экранах. */
  var ROBOT_PATHS = {
    mustache:
      'M8 44 C8 39 13 36.5 19 36.5 C25 36.5 30 39 32 41.5 C34 39 39 36.5 45 36.5 C51 36.5 56 39 56 44 C56 49 50 52 43 51.5 C37 51 33 48 32 46 C31 48 27 51 21 51.5 C14 52 8 49 8 44 Z',
    smileGap:
      'M8.5 41.5 C14 37.5 24 37 31 40 C31.5 40.4 32.5 40.4 33 40 C40 37 50 37.5 55.5 41.5',
    bowLeft: 'M21 55 L21 63 L30.5 59 Z',
    bowRight: 'M43 55 L43 63 L33.5 59 Z',
  };

  function robotMark(size) {
    var el = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    el.setAttribute('viewBox', '0 0 64 64');
    el.setAttribute('width', size);
    el.setAttribute('height', size);
    el.setAttribute('fill', 'none');
    el.setAttribute('aria-hidden', 'true');
    el.setAttribute('focusable', 'false');
    el.setAttribute('shape-rendering', 'geometricPrecision');

    function shape(tag, attrs, className) {
      var node = document.createElementNS('http://www.w3.org/2000/svg', tag);
      Object.keys(attrs).forEach(function (key) {
        node.setAttribute(key, attrs[key]);
      });
      node.setAttribute('class', className);
      el.appendChild(node);
      return node;
    }

    shape('circle', { cx: 32, cy: 5.5, r: 4 }, 'robot-ink');
    shape('rect', { x: 30.4, y: 8.5, width: 3.2, height: 5, rx: 1.6 }, 'robot-ink');
    shape('rect', { x: 13, y: 13, width: 38, height: 26, rx: 9.5 }, 'robot-ink');
    shape('rect', { x: 7.6, y: 22.5, width: 3.4, height: 9.5, rx: 1.7 }, 'robot-ink');
    shape('rect', { x: 53, y: 22.5, width: 3.4, height: 9.5, rx: 1.7 }, 'robot-ink');
    shape('path', { d: ROBOT_PATHS.mustache }, 'robot-ink');
    shape('path', { d: ROBOT_PATHS.bowLeft }, 'robot-ink');
    shape('path', { d: ROBOT_PATHS.bowRight }, 'robot-ink');
    shape('circle', { cx: 32, cy: 59, r: 2.5 }, 'robot-ink');
    shape('circle', { cx: 24, cy: 24.5, r: 4.2 }, 'robot-cut');
    shape('circle', { cx: 40, cy: 24.5, r: 4.2 }, 'robot-cut');
    shape(
      'path',
      { d: ROBOT_PATHS.smileGap, 'stroke-width': 2.2, 'stroke-linecap': 'round' },
      'robot-cut-stroke',
    );
    return el;
  }

  /* ------------------------------------------------------------------ */
  /* 4. Элементы интерфейса                                             */
  /* ------------------------------------------------------------------ */

  var launcher = document.createElement('button');
  launcher.className = 'launcher';
  launcher.type = 'button';
  launcher.setAttribute('aria-label', t('openChat'));

  /**
   * Кнопка запуска: робот по умолчанию. Если клиент задал logo (avatarUrl),
   * показываем его — белый лейбл не теряет брендинг, а битая ссылка мягко
   * возвращает робота.
   */
  var launcherMark = robotMark(40);
  launcherMark.setAttribute('class', 'launcher-mark');
  var launcherLogo = document.createElement('img');
  launcherLogo.className = 'launcher-logo';
  launcherLogo.alt = '';
  launcherLogo.decoding = 'async';
  launcherLogo.setAttribute('hidden', '');
  launcher.appendChild(launcherMark);
  launcher.appendChild(launcherLogo);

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
  head.setAttribute('data-state', 'online');

  var status = document.createElement('div');
  status.className = 'status';

  // Робот-джентльмен — постоянное лицо консьержа в шапке. Логотип клиники из
  // config.avatarUrl живёт на кнопке запуска: шапка остаётся узнаваемой, а
  // white-label не теряет брендинг.
  var avatar = document.createElement('div');
  avatar.className = 'avatar';
  avatar.setAttribute('aria-hidden', 'true');
  avatar.appendChild(robotMark(40));

  var dot = document.createElement('span');
  dot.className = 'dot';

  var title = document.createElement('span');
  title.className = 'title';
  title.textContent = t('widgetTitle');

  // Подпись статуса: «Всегда на связи», после эскалации — «Ожидает менеджера».
  var subtitle = document.createElement('span');
  subtitle.className = 'sub';
  subtitle.setAttribute('aria-live', 'polite');
  subtitle.textContent = t('helperStatus');

  var subtitleRow = document.createElement('span');
  subtitleRow.className = 'subtitle';
  subtitleRow.appendChild(dot);
  subtitleRow.appendChild(subtitle);

  var titles = document.createElement('div');
  titles.className = 'titles';
  titles.appendChild(title);
  titles.appendChild(subtitleRow);

  status.appendChild(avatar);
  status.appendChild(titles);

  /**
   * Логотип клиники на кнопке запуска. Картинка из кэша может уже быть
   * загружена — load после установки src приходит не всегда, поэтому
   * проверяем complete/naturalWidth. Ошибка картинки не влияет на чат.
   */
  function setAvatar(url) {
    var source = resolveAssetUrl(url);
    if (!source) {
      launcherLogo.setAttribute('hidden', '');
      launcherLogo.removeAttribute('src');
      launcherMark.removeAttribute('hidden');
      return;
    }

    launcherLogo.src = source;
    if (launcherLogo.complete && launcherLogo.naturalWidth > 0) {
      launcherLogo.removeAttribute('hidden');
      launcherMark.setAttribute('hidden', '');
    }
  }

  launcherLogo.addEventListener('error', function () {
    launcherLogo.setAttribute('hidden', '');
    launcherLogo.removeAttribute('src');
    launcherMark.removeAttribute('hidden');
  });
  launcherLogo.addEventListener('load', function () {
    launcherLogo.removeAttribute('hidden');
    launcherMark.setAttribute('hidden', '');
  });

  /**
   * Переключатель языка в шапке: три кодовых подписи RU / KA / EN вместо
   * выпадающего списка. В шапке высотой 66px это дешевле по месту и понятнее
   * для гостя клиники: язык — не настройка, а одна кнопка.
   *
   * Выбор хранится в localStorage (см. LANG_STORAGE_KEY) и главнее языка
   * страницы: посетитель мог открыть KA-версию сайта, но читать по-русски.
   */
  var langSwitch = document.createElement('div');
  langSwitch.className = 'lang';
  langSwitch.setAttribute('role', 'group');
  langSwitch.setAttribute('aria-label', t('langLabel'));

  var LANG_LABEL_KEYS = { ru: 'langRu', ka: 'langKa', en: 'langEn' };
  var langButtons = {};

  ['ru', 'ka', 'en'].forEach(function (code) {
    var button = document.createElement('button');
    button.type = 'button';
    button.textContent = code.toUpperCase();
    button.setAttribute('data-lang', code);
    button.setAttribute('aria-pressed', code === lang ? 'true' : 'false');
    button.setAttribute('aria-label', t(LANG_LABEL_KEYS[code]));
    button.title = t(LANG_LABEL_KEYS[code]);
    button.addEventListener('click', function () {
      setLanguage(code);
    });
    langSwitch.appendChild(button);
    langButtons[code] = button;
  });

  var closeBtn = document.createElement('button');
  closeBtn.className = 'close';
  closeBtn.type = 'button';
  closeBtn.setAttribute('aria-label', t('closeChat'));
  closeBtn.appendChild(ICONS.close(16));
  closeBtn.addEventListener('click', close);

  // Правая группа: язык и крестик. Отдельная обёртка нужна, чтобы flex-шапка
  // не растягивала переключатель и кнопку закрытия по отдельности.
  var headActions = document.createElement('div');
  headActions.className = 'head-actions';
  headActions.appendChild(langSwitch);
  headActions.appendChild(closeBtn);

  head.appendChild(status);
  head.appendChild(headActions);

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
  typingLabel.textContent = t('thinking');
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
  input.addEventListener('focus', function () {
    // На iOS клавиатура меняет visualViewport уже после focus. Ждём кадр и
    // подтягиваем высоту панели, чтобы композер не оказался под клавиатурой.
    window.setTimeout(function () {
      syncViewport();
      scrollToBottom();
    }, 250);
  });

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

  /**
   * Allowlist UI-блоков. Сервер присылает только три типа; всё остальное —
   * текст. Реестр пуст до шагов 3/5/6, поэтому новый блок без рендерера
   * деградирует в `reply`, а не ломает чат.
   */
  var UI_BLOCK_TYPES = {
    booking_canvas: true,
    appointment_pass: true,
    handoff: true,
  };
  var UI_BLOCK_RENDERERS = {};
  /** Какой тип уже пожаловался в консоль: renderMessages вызывается часто. */
  var warnedUiTypes = {};

  /** Первое значение из handoff-блока: время старта ожидания. */
  function handoffStartFromBlocks(blocks) {
    for (var index = 0; index < blocks.length; index += 1) {
      var props = blocks[index] && blocks[index].props;
      if (
        blocks[index].type === 'handoff' &&
        props &&
        typeof props.startedAt === 'string' &&
        props.startedAt
      ) {
        return props.startedAt;
      }
    }
    return '';
  }

  /**
   * Мягкая проверка `ui`-конверта. Если сервер прислал что-то не то, виджет
   * должен показать `reply`, а не упасть и не нарисовать половину карточки.
   */
  function readUiPayload(data) {
    if (!data || data.ui_version !== 1 || !Array.isArray(data.ui)) return [];
    if (data.ui.length === 0 || data.ui.length > MAX_UI_BLOCKS) return [];

    try {
      if (JSON.stringify(data.ui).length > MAX_UI_PAYLOAD_BYTES) return [];
    } catch (error) {
      return [];
    }

    return data.ui
      .filter(function (block) {
        if (!block || typeof block !== 'object') return false;
        if (block.version !== 1) return false;
        if (!Object.prototype.hasOwnProperty.call(UI_BLOCK_TYPES, block.type)) return false;
        if (typeof block.id !== 'string' || !/^[a-z0-9_]{6,64}$/.test(block.id)) return false;
        return Boolean(block.props) && typeof block.props === 'object' && !Array.isArray(block.props);
      })
      .slice(0, MAX_UI_BLOCKS);
  }

  /**
   * Нарисовать UI-блоки сообщения. Возвращает false, если ни один рендерер
   * не сработал: тогда renderMessages покажет текстовый fallback `m.text`.
   */
  function renderUiMessage(m) {
    var blocks = Array.isArray(m.blocks) ? m.blocks : [];
    var reported = m.uiRendered || (m.uiRendered = {});
    var reportedErrors = m.uiErrors || (m.uiErrors = {});
    var rendered = false;

    blocks.forEach(function (block) {
      var reportKey = block.type + ':' + block.id;
      var renderer = UI_BLOCK_RENDERERS[block.type];
      if (!Object.prototype.hasOwnProperty.call(UI_BLOCK_RENDERERS, block.type) || typeof renderer !== 'function') {
        if (!Object.prototype.hasOwnProperty.call(warnedUiTypes, block.type)) {
          warnedUiTypes[block.type] = true;
          console.info('[mono widget] ui block has no renderer:', block.type);
        }
        if (!reportedErrors[reportKey]) {
          reportedErrors[reportKey] = true;
          reportEvent('ui_block_error', { block: block.type, reason: 'no_renderer' });
        }
        return;
      }
      try {
        var node = renderer(block, m);
        if (node) {
          messagesEl.appendChild(node);
          rendered = true;
          if (!reported[reportKey]) {
            reported[reportKey] = true;
            reportEvent('ui_block_rendered', { block: block.type, version: block.version });
          }
        }
      } catch (error) {
        console.warn('[mono widget] ui block renderer failed:', block.type, error);
        if (!reportedErrors[reportKey]) {
          reportedErrors[reportKey] = true;
          reportEvent('ui_block_error', { block: block.type, reason: 'render_failed' });
        }
      }
    });

    return rendered;
  }

  /* ------------------------------------------------------------------ */
  /* WebMCP: инструменты для агентов браузера                            */
  /* ------------------------------------------------------------------ */

  /**
   * Контроллер регистрации. Один на экземпляр виджета: AbortSignal — это и есть
   * способ снять инструменты (другого API в спецификации нет).
   *
   * Лежит на window для widget-launcher: при мягкой навигации он снимает
   * скрипт, но не имеет доступа к его замыканию. Без этого агент видел бы
   * «записаться в Dental House» на странице другого клиента.
   */
  var webmcpController = null;

  /**
   * Дескриптор из конфига → безопасный аргумент registerTool.
   *
   * Конфиг приходит с нашего сервера, но проверяем как данные: имя должно быть
   * валидным для спецификации (1–64 символа, латиница/цифры/`_ - .`), описание
   * — непустым, схема — объектом. Иначе tool с мусорным именем сломает
   * регистрацию всему набору.
   */
  function normalizeWebmcpTool(tool) {
    if (!tool || typeof tool !== 'object') return null;
    if (typeof tool.name !== 'string' || !/^[a-z0-9_.-]{1,64}$/.test(tool.name)) return null;
    if (typeof tool.description !== 'string' || !tool.description.trim()) return null;
    if (!tool.inputSchema || typeof tool.inputSchema !== 'object') return null;

    return {
      name: tool.name,
      description: tool.description.trim().slice(0, 500),
      inputSchema: tool.inputSchema,
      annotations:
        tool.annotations && typeof tool.annotations === 'object' ? tool.annotations : undefined,
    };
  }

  /**
   * `mono_prepare_booking`: открыть панель записи с предзаполненными полями.
   *
   * Бронь не создаёт. Строку ответа для агента собирает сервер
   * (`tool_output`), потому что контракт вывода живёт в TS-модуле и второй
   * копии в этом файле быть не должно.
   */
  function runPrepareBooking(args, options) {
    var payload = {
      api_key: apiKey,
      lang: lang,
      service: args && typeof args.service === 'string' ? args.service : '',
    };
    if (args && typeof args.date === 'string' && args.date) payload.date = args.date;
    if (args && typeof args.time === 'string' && args.time) payload.time = args.time;
    if (args && typeof args.name === 'string' && args.name) payload.name = args.name;
    if (args && typeof args.phone === 'string' && args.phone) payload.phone = args.phone;

    return fetch(apiBase + '/api/widget/prepare/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(payload),
      credentials: 'omit',
      signal: options && options.signal,
    })
      .then(function (response) {
        return response
          .json()
          .catch(function () {
            return null;
          })
          .then(function (data) {
            return { ok: response.ok, status: response.status, data: data };
          });
      })
      .then(function (result) {
        var data = result.data && typeof result.data === 'object' ? result.data : {};
        if (!result.ok || data.ok !== true) {
          // Текст отказа сервера полезнее общего: лимит, домен, закрытая
          // запись. Агент должен увидеть причину, а не «не удалось».
          var reason = typeof data.error === 'string' && data.error ? data.error : t('netError');
          throw new Error(reason);
        }

        var blocks = readUiPayload(data);
        if (blocks.length) {
          // Вызов инструмента обязан быть видимым: открываем виджет и рисуем
          // ту же панель, что пришла бы из чата.
          open();
          push({
            role: 'assistant',
            kind: 'ui',
            blocks: blocks,
            text: typeof data.reply === 'string' ? data.reply.trim() : '',
          });
          reportEvent('webmcp_prepare', { blocks: blocks.length });
        } else if (typeof data.reply === 'string' && data.reply.trim()) {
          open();
          push({ role: 'assistant', text: data.reply.trim() });
        }

        return typeof data.tool_output === 'string' && data.tool_output
          ? data.tool_output
          : JSON.stringify({ ok: true });
      });
  }

  var WEBMCP_EXECUTORS = {
    mono_prepare_booking: runPrepareBooking,
  };

  /**
   * Регистрация инструментов из `config.webmcp`.
   *
   * Выключено по умолчанию: поля нет — ничего не делаем. Нет
   * `document.modelContext` (обычный Chrome без флага/токена) — молча выходим:
   * виджет не должен зависеть от экспериментального API.
   */
  function registerWebmcpTools(config) {
    var spec = config && config.webmcp;
    if (!spec || spec.enabled !== true || !Array.isArray(spec.tools) || !spec.tools.length) return;
    if (typeof document === 'undefined' || !document.modelContext) return;
    if (typeof document.modelContext.registerTool !== 'function') return;
    // Конфиг приходит повторно при смене языка и refresh — второй регистрации
    // с тем же именем быть не должно.
    if (webmcpController) return;

    var controller = new AbortController();
    webmcpController = controller;
    window.__monoWidgetWebmcp = controller;

    spec.tools.forEach(function (rawTool) {
      var tool = normalizeWebmcpTool(rawTool);
      if (!tool) return;
      var execute = WEBMCP_EXECUTORS[tool.name];
      if (typeof execute !== 'function') return;

      try {
        var registered = document.modelContext.registerTool(
          {
            name: tool.name,
            description: tool.description,
            inputSchema: tool.inputSchema,
            annotations: tool.annotations,
            execute: execute,
          },
          { signal: controller.signal }
        );
        if (registered && typeof registered.catch === 'function') {
          registered.catch(function (error) {
            // NotAllowedError = запрещено Permissions Policy, TypeError = битая
            // схема. Оба не должны ломать чат: инструменты — надстройка.
            console.warn(
              '[mono widget] webmcp registerTool failed:',
              error && error.message ? error.message : error
            );
          });
        }
      } catch (error) {
        console.warn(
          '[mono widget] webmcp registerTool threw:',
          error && error.message ? error.message : error
        );
      }
    });
  }

  function padTwo(value) {
    return value < 10 ? '0' + value : String(value);
  }

  function parseTimestamp(value) {
    if (typeof value === 'number' && isFinite(value)) return value;
    if (typeof value === 'string' && value) {
      var parsed = Date.parse(value);
      if (isFinite(parsed)) return parsed;
    }
    return 0;
  }

  function formatElapsed(ms) {
    var total = Math.max(0, Math.floor(ms / 1000));
    var minutes = Math.floor(total / 60);
    var seconds = total % 60;
    if (minutes >= 60) {
      return Math.floor(minutes / 60) + ':' + padTwo(minutes % 60) + ':' + padTwo(seconds);
    }
    return padTwo(minutes) + ':' + padTwo(seconds);
  }

  function stopHandoffTimer() {
    if (handoffTimer !== null) {
      window.clearInterval(handoffTimer);
      handoffTimer = null;
    }
  }

  function updateHandoffTimers() {
    var nodes = messagesEl.querySelectorAll('[data-handoff-started]');
    if (!nodes.length) {
      stopHandoffTimer();
      return;
    }
    for (var index = 0; index < nodes.length; index += 1) {
      var startedAt = parseTimestamp(nodes[index].getAttribute('data-handoff-started'));
      if (startedAt > 0) nodes[index].textContent = formatElapsed(Date.now() - startedAt);
    }
  }

  function ensureHandoffTimer() {
    if (handoffTimer !== null) {
      updateHandoffTimers();
      return;
    }
    handoffTimer = window.setInterval(updateHandoffTimers, 10000);
    updateHandoffTimers();
  }

  function managerFrom(blockManager) {
    var manager = {};
    var sources = [widgetManager, blockManager];
    for (var index = 0; index < sources.length; index += 1) {
      var source = sources[index];
      if (!source || typeof source !== 'object') continue;
      if (!manager.name && typeof source.name === 'string' && source.name.trim()) {
        manager.name = source.name.trim().slice(0, 60);
      }
      if (!manager.role && typeof source.role === 'string' && source.role.trim()) {
        manager.role = source.role.trim().slice(0, 60);
      }
      if (
        !manager.responseTimeText &&
        typeof source.responseTimeText === 'string' &&
        source.responseTimeText.trim()
      ) {
        manager.responseTimeText = source.responseTimeText.trim().slice(0, 60);
      }
    }
    return manager;
  }

  function managerInitial(name) {
    var value = String(name || '').trim();
    return value ? value.charAt(0).toUpperCase() : 'A';
  }

  /**
   * Handoff-блок: тонкая линия «передаю», карточка менеджера и таймер ожидания.
   * Имя и ETA приходят из конфига/блока; если их нет, показываем нейтрального
   * администратора и не выдумываем срок ответа.
   */
  function buildHandoffCard(block) {
    var props = block.props && typeof block.props === 'object' ? block.props : {};
    var copy = props.copy && typeof props.copy === 'object' ? props.copy : {};
    var manager = managerFrom(props.manager);
    var startedAt = parseTimestamp(props.startedAt) || handoffStartedAt || Date.now();
    handoffStartedAt = startedAt;

    var wrapper = document.createElement('div');
    wrapper.className = 'handoff';

    var system = document.createElement('div');
    system.className = 'handoff-system';
    system.textContent =
      typeof copy.systemLine === 'string' && copy.systemLine.trim()
        ? copy.systemLine.trim()
        : t('handoffLine');
    wrapper.appendChild(system);

    var card = document.createElement('div');
    card.className = 'handoff-card' + (managerConnected ? ' is-connected' : '');
    card.setAttribute('role', 'status');

    var avatar = document.createElement('div');
    avatar.className = 'handoff-avatar';
    avatar.setAttribute('aria-hidden', 'true');
    avatar.textContent = managerInitial(manager.name);

    var body = document.createElement('div');
    body.className = 'handoff-copy';

    var name = document.createElement('div');
    name.className = 'handoff-name';
    var displayName = manager.name || t('handoffDefaultRole');
    name.textContent = manager.name && manager.role ? displayName + ' · ' + manager.role : displayName;

    var meta = document.createElement('div');
    meta.className = 'handoff-meta';

    if (managerConnected) {
      meta.textContent =
        typeof copy.connected === 'string' && copy.connected.trim()
          ? copy.connected.trim()
          : t('managerJoined');
    } else {
      var waitingText =
        typeof copy.waiting === 'string' && copy.waiting.trim()
          ? copy.waiting.trim()
          : manager.responseTimeText || t('handoffWaiting');
      meta.textContent = waitingText + ' ';
      var timer = document.createElement('span');
      timer.className = 'handoff-timer';
      timer.setAttribute('data-handoff-started', String(startedAt));
      timer.textContent = formatElapsed(Date.now() - startedAt);
      meta.appendChild(timer);
    }

    body.appendChild(name);
    body.appendChild(meta);

    var dot = document.createElement('span');
    dot.className = 'handoff-dot';
    dot.setAttribute('aria-hidden', 'true');

    card.appendChild(avatar);
    card.appendChild(body);
    card.appendChild(dot);
    wrapper.appendChild(card);
    return wrapper;
  }

  UI_BLOCK_RENDERERS.handoff = buildHandoffCard;

  function passDateParts(value) {
    var match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || '').trim());
    if (!match) return null;
    return { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) };
  }

  function passTimeParts(value) {
    var match = /^(\d{2}):(\d{2})$/.exec(String(value || '').trim());
    if (!match) return null;
    return { hours: Number(match[1]), minutes: Number(match[2]) };
  }

  function formatPassDate(value, code) {
    var parts = passDateParts(value);
    if (!parts) return String(value || '');
    try {
      var date = new Date(Date.UTC(parts.year, parts.month - 1, parts.day));
      var locale = code === 'ka' ? 'ka-GE' : code === 'en' ? 'en-US' : 'ru-RU';
      return new Intl.DateTimeFormat(locale, {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC',
      }).format(date);
    } catch (error) {
      return value;
    }
  }

  function icsStamp(timestamp) {
    var date = new Date(timestamp);
    return (
      date.getUTCFullYear() +
      padTwo(date.getUTCMonth() + 1) +
      padTwo(date.getUTCDate()) +
      'T' +
      padTwo(date.getUTCHours()) +
      padTwo(date.getUTCMinutes()) +
      padTwo(date.getUTCSeconds()) +
      'Z'
    );
  }

  function icsEscape(value) {
    return String(value || '')
      .replace(/\\/g, '\\\\')
      .replace(/\r?\n/g, '\\n')
      .replace(/,/g, '\\,')
      .replace(/;/g, '\\;');
  }

  /**
   * .ics собирается в браузере: сервер не должен знать часовой пояс календаря
   * пользователя. Тбилиси — UTC+4 без DST, поэтому время переводим в UTC.
   */
  function buildPassIcs(appointment, reference, code) {
    var date = passDateParts(appointment.date);
    var time = passTimeParts(appointment.time);
    if (!date || !time) return '';

    var duration = typeof appointment.durationMin === 'number' ? appointment.durationMin : 60;
    duration = Math.max(5, Math.min(480, Math.round(duration)));
    var start = Date.UTC(date.year, date.month - 1, date.day, time.hours - 4, time.minutes, 0, 0);
    var end = start + duration * 60000;

    var lines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//mono.//AI Concierge//' + String(code || 'ru').toUpperCase(),
      'CALSCALE:GREGORIAN',
      'BEGIN:VEVENT',
      'UID:mono-' + reference + '@getmono.site',
      'DTSTAMP:' + icsStamp(Date.now()),
      'DTSTART:' + icsStamp(start),
      'DTEND:' + icsStamp(end),
      'SUMMARY:' + icsEscape((appointment.service || '') + (widgetName ? ' · ' + widgetName : '')),
      'DESCRIPTION:' +
        icsEscape(
          (reference ? tFor(code, 'passRefLabel') + ' ' + reference + '. ' : '') +
            tFor(code, 'passNote'),
        ),
      'STATUS:TENTATIVE',
    ];
    if (appointment.address) lines.push('LOCATION:' + icsEscape(appointment.address));
    lines.push('END:VEVENT', 'END:VCALENDAR');
    return lines.join('\r\n') + '\r\n';
  }

  function downloadPassIcs(appointment, reference, code) {
    var ics = buildPassIcs(appointment, reference, code);
    if (!ics) {
      console.warn('[mono widget] cannot build .ics: invalid date or time');
      return;
    }

    try {
      var blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
      var url = window.URL.createObjectURL(blob);
      var link = document.createElement('a');
      link.href = url;
      link.download = 'mono-' + (reference || 'booking') + '.ics';
      link.rel = 'noopener';
      document.body.appendChild(link);
      link.click();
      window.setTimeout(function () {
        if (link.parentNode) link.parentNode.removeChild(link);
        window.URL.revokeObjectURL(url);
      }, 1000);
    } catch (error) {
      console.warn('[mono widget] .ics download failed:', error);
    }
  }

  function buildPassQrPanel(qr, reference, blockId, code) {
    if (
      !qr ||
      typeof qr.dataUrl !== 'string' ||
      qr.dataUrl.indexOf('data:image/png;base64,') !== 0 ||
      qr.dataUrl.length > 24000
    ) {
      return null;
    }

    var panel = document.createElement('div');
    panel.className = 'pass-qr';
    panel.id = 'pass-qr-' + blockId;
    panel.hidden = true;

    var image = document.createElement('img');
    image.src = qr.dataUrl;
    image.alt = typeof qr.alt === 'string' && qr.alt.trim() ? qr.alt.trim() : tFor(code, 'passQrHint');
    image.width = 84;
    image.height = 84;
    image.loading = 'lazy';
    image.decoding = 'async';
    image.addEventListener('error', function () {
      panel.hidden = true;
    });

    var text = document.createElement('div');
    text.className = 'pass-qr-text';
    text.textContent = tFor(code, 'passQrHint') + (reference ? ' · ' + reference : '');

    panel.appendChild(image);
    panel.appendChild(text);
    return panel;
  }

  function buildPassAction(action, appointment, reference, qrPanel, code) {
    if (!action || typeof action !== 'object') return null;
    var label = typeof action.label === 'string' ? action.label.trim() : '';
    if (!label) return null;

    if (action.id === 'directions' || action.id === 'call') {
      var href = typeof action.href === 'string' ? action.href : '';
      if (!/^(https:|tel:)/i.test(href)) return null;
      var link = document.createElement('a');
      link.className = 'pass-action';
      link.href = href;
      link.textContent = label;
      if (action.id === 'directions') {
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
      }
      link.addEventListener('click', function () {
        reportEvent('pass_action', { action: action.id, reference: reference });
      });
      return link;
    }

    var button = document.createElement('button');
    button.type = 'button';
    button.className = 'pass-action';
    button.textContent = label;

    if (action.id === 'ics') {
      button.addEventListener('click', function () {
        reportEvent('pass_action', { action: 'ics', reference: reference });
        downloadPassIcs(appointment, reference, code);
      });
      return button;
    }

    if (action.id === 'reschedule') {
      button.addEventListener('click', function () {
        reportEvent('pass_action', { action: 'reschedule', reference: reference });
        sendMessage(tFor(code, 'passRescheduleMessage', reference));
      });
      return button;
    }

    if (action.id === 'qr' && qrPanel) {
      button.setAttribute('aria-expanded', 'false');
      button.setAttribute('aria-controls', qrPanel.id);
      button.addEventListener('click', function () {
        reportEvent('pass_action', { action: 'qr', reference: reference });
        var open = qrPanel.hidden;
        qrPanel.hidden = !open;
        button.setAttribute('aria-expanded', open ? 'true' : 'false');
        button.textContent = open ? tFor(code, 'passHideQr') : tFor(code, 'passShowQr');
      });
      return button;
    }

    return null;
  }

  function appendPassMeta(parent, label, value) {
    if (typeof value !== 'string' || !value.trim()) return;
    var line = document.createElement('span');
    line.textContent = label + ': ' + value.trim();
    parent.appendChild(line);
  }

  /**
   * Appointment Pass: «билет» с крупной датой, reference, действиями и QR.
   * Значения приходят только из серверного блока; HTML не собираем.
   */
  function buildAppointmentPassCard(block, m) {
    var props = block.props && typeof block.props === 'object' ? block.props : {};
    var appointment =
      props.appointment && typeof props.appointment === 'object' ? props.appointment : {};
    var copy = props.copy && typeof props.copy === 'object' ? props.copy : {};
    var code = props.lang === 'ka' || props.lang === 'en' ? props.lang : 'ru';
    var reference = typeof props.reference === 'string' ? props.reference.trim() : '';
    if (!m.passReported) {
      m.passReported = true;
      reportEvent('pass_viewed', {
        status: props.status === 'confirmed' ? 'confirmed' : 'requested',
        reference: reference,
      });
    }
    var appointmentForIcs = {
      date: appointment.date,
      time: appointment.time,
      service: appointment.service,
      durationMin: appointment.durationMin,
      address: appointment.address,
    };

    var card = document.createElement('div');
    card.className = 'pass';
    card.setAttribute('role', 'status');

    var head = document.createElement('div');
    head.className = 'pass-head';
    head.appendChild(ICONS.check(14));
    var status = document.createElement('span');
    status.textContent =
      typeof copy.statusLabel === 'string' && copy.statusLabel.trim()
        ? copy.statusLabel.trim()
        : tFor(code, props.status === 'confirmed' ? 'passConfirmed' : 'passRequested');
    head.appendChild(status);
    if (reference) {
      var ref = document.createElement('span');
      ref.className = 'pass-ref';
      ref.textContent = reference;
      head.appendChild(ref);
    }
    card.appendChild(head);

    var rule = document.createElement('hr');
    rule.className = 'pass-rule';
    card.appendChild(rule);

    var date = document.createElement('div');
    date.className = 'pass-date';
    date.textContent = formatPassDate(appointment.date, code);
    if (date.textContent) card.appendChild(date);

    var time = document.createElement('div');
    time.className = 'pass-time';
    time.textContent = typeof appointment.time === 'string' ? appointment.time : '';
    if (time.textContent) card.appendChild(time);

    var service = document.createElement('div');
    service.className = 'pass-service';
    service.textContent = typeof appointment.service === 'string' ? appointment.service : '';
    if (service.textContent) card.appendChild(service);

    var meta = document.createElement('div');
    meta.className = 'pass-meta';
    appendPassMeta(meta, tFor(code, 'passSpecialist'), appointment.specialist);
    appendPassMeta(meta, tFor(code, 'passAddress'), appointment.address);
    appendPassMeta(meta, tFor(code, 'passPrice'), appointment.priceText);
    appendPassMeta(meta, tFor(code, 'labelPhone'), appointment.phoneMasked);
    if (typeof appointment.durationMin === 'number' && appointment.durationMin > 0) {
      appendPassMeta(meta, tFor(code, 'passDuration'), tFor(code, 'passMinutes', appointment.durationMin));
    }
    if (meta.childNodes.length) card.appendChild(meta);

    var actions = document.createElement('div');
    actions.className = 'pass-actions';
    var qrPanel = buildPassQrPanel(props.qr, reference, block.id, code);
    var listed = Array.isArray(props.actions) ? props.actions : [];
    for (var index = 0; index < listed.length; index += 1) {
      var node = buildPassAction(listed[index], appointmentForIcs, reference, qrPanel, code);
      if (node) actions.appendChild(node);
    }
    if (actions.childNodes.length) card.appendChild(actions);
    if (qrPanel) card.appendChild(qrPanel);

    var note = document.createElement('div');
    note.className = 'pass-note';
    note.textContent =
      typeof copy.note === 'string' && copy.note.trim()
        ? copy.note.trim()
        : tFor(code, props.status === 'confirmed' ? 'passConfirmedNote' : 'passNote');
    if (note.textContent) card.appendChild(note);

    if (typeof copy.prep === 'string' && copy.prep.trim()) {
      var prep = document.createElement('div');
      prep.className = 'pass-prep';
      prep.textContent = copy.prep.trim();
      card.appendChild(prep);
    }
    if (typeof copy.disclaimer === 'string' && copy.disclaimer.trim()) {
      var disclaimer = document.createElement('div');
      disclaimer.className = 'pass-note';
      disclaimer.textContent = copy.disclaimer.trim();
      card.appendChild(disclaimer);
    }

    return card;
  }

  UI_BLOCK_RENDERERS.appointment_pass = buildAppointmentPassCard;

  function passBlockFrom(blocks) {
    for (var index = 0; index < blocks.length; index += 1) {
      if (blocks[index] && blocks[index].type === 'appointment_pass') return blocks[index];
    }
    return null;
  }

  /**
   * На перезагрузке нельзя восстанавливать полный pass: в нём телефон и QR.
   * Храним только reference/дату/время/услугу/статус/язык — этого хватает,
   * чтобы показать компактную карточку без PII.
   */
  function readPassSummary() {
    try {
      var raw = window.localStorage.getItem(passStorageKey);
      if (!raw) return null;
      var data = JSON.parse(raw);
      if (!data || typeof data !== 'object') return null;
      if (typeof data.reference !== 'string' || !/^[A-Z]{2,4}-[A-HJ-NP-Z2-9]{4,8}$/.test(data.reference)) {
        return null;
      }
      if (typeof data.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(data.date)) return null;
      if (typeof data.time !== 'string' || !/^\d{2}:\d{2}$/.test(data.time)) return null;
      if (typeof data.service !== 'string' || !data.service.trim()) return null;
      if (data.status !== 'requested' && data.status !== 'confirmed') return null;
      return {
        reference: data.reference,
        date: data.date,
        time: data.time,
        service: data.service.trim().slice(0, 120),
        status: data.status,
        lang: data.lang === 'ka' || data.lang === 'en' ? data.lang : 'ru',
      };
    } catch (error) {
      return null;
    }
  }

  function writePassSummary(pass) {
    var props = pass && pass.props && typeof pass.props === 'object' ? pass.props : null;
    var appointment = props && props.appointment && typeof props.appointment === 'object' ? props.appointment : null;
    if (!props || !appointment) return;

    try {
      window.localStorage.setItem(
        passStorageKey,
        JSON.stringify({
          reference: props.reference,
          date: appointment.date,
          time: appointment.time,
          service: appointment.service,
          status: props.status === 'confirmed' ? 'confirmed' : 'requested',
          lang: props.lang,
        }),
      );
    } catch (error) {
      /* приватный режим — summary просто не переживёт перезагрузку */
    }
  }

  function clearPassSummary() {
    try {
      window.localStorage.removeItem(passStorageKey);
    } catch (error) {
      /* noop */
    }
  }

  function buildPassSummaryBlock(summary) {
    var code = summary.lang === 'ka' || summary.lang === 'en' ? summary.lang : 'ru';
    return {
      type: 'appointment_pass',
      version: 1,
      id: 'pass_summary',
      props: {
        status: summary.status,
        reference: summary.reference,
        lang: code,
        appointment: {
          date: summary.date,
          time: summary.time,
          service: summary.service,
        },
        actions: [{ id: 'reschedule', label: tFor(code, 'passReschedule') }],
        createdAt: new Date().toISOString(),
      },
    };
  }

  function newIdempotencyKey() {
    try {
      if (window.crypto && typeof window.crypto.randomUUID === 'function') {
        return window.crypto.randomUUID();
      }
    } catch (error) {
      /* старый браузер — ниже есть текстовый запасной ключ */
    }
    return 'idem_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  }

  function canvasDays(props) {
    return Array.isArray(props.days) ? props.days : [];
  }

  function canvasFindDay(props, date) {
    var days = canvasDays(props);
    for (var index = 0; index < days.length; index += 1) {
      if (days[index] && days[index].date === date) return days[index];
    }
    return null;
  }

  function canvasFindSlot(day, time) {
    if (!day || !Array.isArray(day.slots)) return null;
    for (var index = 0; index < day.slots.length; index += 1) {
      if (day.slots[index] && day.slots[index].time === time) return day.slots[index];
    }
    return null;
  }

  function canvasStateFor(m, props) {    if (!m.canvasState || typeof m.canvasState !== 'object') {
      m.canvasState = {
        service: props.service && typeof props.service.name === 'string' ? props.service.name : '',
        date: '',
        time: '',
        name: props.prefill && typeof props.prefill.name === 'string' ? props.prefill.name : '',
        phone: props.prefill && typeof props.prefill.phone === 'string' ? props.prefill.phone : '',
        error: '',
        submitting: false,
        idempotencyKey: '',
      };
      if (props.selection && typeof props.selection.date === 'string') {
        m.canvasState.date = props.selection.date;
      }
      if (props.selection && typeof props.selection.time === 'string') {
        m.canvasState.time = props.selection.time;
      }
    }

    var state = m.canvasState;
    if (props.error && props.error.message && !state.error) state.error = String(props.error.message);

    var day = state.date ? canvasFindDay(props, state.date) : null;
    if (!day) {
      state.date = '';
      state.time = '';
      return state;
    }
    if (state.time) {
      var selectedSlot = canvasFindSlot(day, state.time);
      if (!selectedSlot || selectedSlot.disabled) state.time = '';
    }
    return state;
  }

  function reportCanvasSlotsViewed(m, props, state) {
    if (!state.date) return;
    if (!m.slotReports) m.slotReports = {};
    if (m.slotReports[state.date]) return;
    m.slotReports[state.date] = true;
    var day = canvasFindDay(props, state.date);
    reportEvent('slot_viewed', {
      date: state.date,
      slots_count: day && Array.isArray(day.slots) ? day.slots.length : 0,
    });
  }

  function handleCanvasSuccess(m, data, uiBlocks) {
    var pass = passBlockFrom(uiBlocks);
    if (pass) writePassSummary(pass);

    var index = messages.indexOf(m);
    if (index !== -1) messages.splice(index, 1);

    if (uiBlocks.length) {
      push({
        role: 'assistant',
        kind: 'ui',
        blocks: uiBlocks,
        text: typeof data.reply === 'string' ? data.reply.trim() : '',
      });
      return;
    }

    // Ответ без UI (старый сервер/сбой pass): показываем legacy-карточку.
    if (data && data.type === 'booking_card' && data.appointment && typeof data.appointment === 'object') {
      var appointment = data.appointment;
      messages.push({
        role: 'assistant',
        kind: 'booking_card',
        text: typeof data.reply === 'string' && data.reply.trim() ? data.reply.trim() : t('bookingCardTitle'),
        appointment: {
          name: typeof appointment.name === 'string' ? appointment.name : '',
          phone: typeof appointment.phone === 'string' ? appointment.phone : '',
          date: typeof appointment.date === 'string' ? appointment.date : '',
          service: typeof appointment.service === 'string' ? appointment.service : '',
        },
      });
      saveHistory();
      renderMessages();
      return;
    }

    push({
      role: 'assistant',
      text: typeof data.reply === 'string' && data.reply.trim() ? data.reply.trim() : t('noReply'),
    });
  }

  function handleCanvasResult(m, result, code) {
    var data = result && result.data && typeof result.data === 'object' ? result.data : {};
    var uiBlocks = readUiPayload(data);

    if (result.status === 200) {
      // Успех canvas — это pass/booking_card. Текстовый ответ (например,
      // исчерпанный лимит) не должен молча стирать выбранный слот.
      if (!uiBlocks.length && data.type !== 'booking_card') {
        if (m.canvasState) {
          m.canvasState.submitting = false;
          m.canvasState.error =
            typeof data.reply === 'string' && data.reply.trim()
              ? data.reply.trim()
              : tFor(code, 'netError');
        }
        renderMessages();
        return;
      }
      handleCanvasSuccess(m, data, uiBlocks);
      return;
    }

    if (result.status === 409 && m.canvasState) {
      if (uiBlocks.length) m.blocks = uiBlocks;
      m.canvasState.error =
        typeof data.reply === 'string' && data.reply.trim()
          ? data.reply.trim()
          : tFor(code, 'canvasConflict');
      m.canvasState.idempotencyKey = '';
      m.canvasState.time = '';
      m.canvasState.submitting = false;
      renderMessages();
      return;
    }

    if (m.canvasState) {
      m.canvasState.submitting = false;
      m.canvasState.error =
        typeof data.error === 'string' && data.error.trim()
          ? data.error.trim()
          : tFor(code, 'netError');
    }
    renderMessages();
  }

  function submitCanvas(m, state, props, code, confirmBtn) {
    var service = String(state.service || '').trim();
    var name = String(state.name || '').trim();
    var phone = String(state.phone || '').trim();

    if (!service) {
      state.error = tFor(code, 'canvasErrorService');
      renderMessages();
      return;
    }
    if (!state.date) {
      state.error = tFor(code, 'canvasErrorDate');
      renderMessages();
      return;
    }
    if (!state.time) {
      state.error = tFor(code, 'canvasErrorTime');
      renderMessages();
      return;
    }
    if (name.length < 2) {
      state.error = tFor(code, 'canvasErrorName');
      renderMessages();
      return;
    }
    if (phone.replace(/\D/g, '').length < 6) {
      state.error = tFor(code, 'canvasErrorPhone');
      renderMessages();
      return;
    }

    state.error = '';
    state.submitting = true;
    if (!state.idempotencyKey) state.idempotencyKey = newIdempotencyKey();
    if (confirmBtn) {
      confirmBtn.disabled = true;
      confirmBtn.textContent = tFor(code, 'canvasSending');
    }
    setLoading(true);

    withTimeout(
      fetch(apiBase + '/api/widget/chat/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          api_key: apiKey,
          dialog_id: dialogId,
          action: {
            type: 'booking_confirm',
            service: service,
            date: state.date,
            time: state.time,
            name: name,
            phone: phone,
            idempotency_key: state.idempotencyKey,
            lang: code,
          },
        }),
        credentials: 'omit',
      }),
      REQUEST_TIMEOUT,
    )
      .then(function (res) {
        return res
          .json()
          .catch(function () {
            return {};
          })
          .then(function (data) {
            return { status: res.status, data: data };
          });
      })
      .then(function (result) {
        setLoading(false);
        if (m.canvasState) m.canvasState.submitting = false;
        handleCanvasResult(m, result, code);
      })
      .catch(function () {
        setLoading(false);
        if (m.canvasState) {
          m.canvasState.submitting = false;
          m.canvasState.error = tFor(code, 'netError');
        }
        renderMessages();
      });
  }

  function buildCanvasServiceField(state, code) {
    var field = document.createElement('div');
    field.className = 'canvas-field';
    var label = document.createElement('label');
    label.className = 'canvas-label';
    label.textContent = tFor(code, 'canvasService');
    var input = document.createElement('input');
    input.className = 'canvas-input';
    input.type = 'text';
    input.value = state.service || '';
    input.placeholder = tFor(code, 'canvasServicePlaceholder');
    input.autocomplete = 'off';
    input.addEventListener('input', function () {
      state.service = input.value;
      state.error = '';
    });
    field.appendChild(label);
    field.appendChild(input);
    return field;
  }

  function buildCanvasDayStrip(props, state, code) {
    var days = canvasDays(props);
    if (!days.length) {
      var empty = document.createElement('div');
      empty.className = 'canvas-hint';
      empty.textContent = tFor(code, 'canvasNoSlots');
      return empty;
    }

    var strip = document.createElement('div');
    strip.className = 'canvas-days';
    days.forEach(function (day) {
      if (!day || typeof day.date !== 'string') return;
      var button = document.createElement('button');
      button.type = 'button';
      button.className = 'canvas-day' + (state.date === day.date ? ' is-selected' : '');
      button.textContent = typeof day.label === 'string' && day.label ? day.label : day.date;
      button.setAttribute('aria-pressed', state.date === day.date ? 'true' : 'false');
      button.addEventListener('click', function () {
        if (state.date === day.date) return;
        state.date = day.date;
        state.time = '';
        state.error = '';
        state.idempotencyKey = '';
        renderMessages();
      });
      strip.appendChild(button);
    });
    return strip;
  }

  function buildCanvasTimeGrid(props, state, code) {
    var day = canvasFindDay(props, state.date);
    var grid = document.createElement('div');
    grid.className = 'canvas-times';

    if (!day || !Array.isArray(day.slots) || day.slots.length === 0) {
      var empty = document.createElement('div');
      empty.className = 'canvas-hint';
      empty.textContent = tFor(code, 'canvasNoSlots');
      return empty;
    }

    day.slots.forEach(function (slot) {
      if (!slot || typeof slot.time !== 'string') return;
      var button = document.createElement('button');
      button.type = 'button';
      button.className = 'canvas-time' + (state.time === slot.time ? ' is-selected' : '');
      button.textContent = slot.time;
      button.disabled = Boolean(slot.disabled);
      button.setAttribute('aria-pressed', state.time === slot.time ? 'true' : 'false');
      button.addEventListener('click', function () {
        if (button.disabled) return;
        state.time = slot.time;
        state.error = '';
        state.idempotencyKey = '';
        reportEvent('slot_selected', { date: state.date, time: slot.time });
        renderMessages();
      });
      grid.appendChild(button);
    });
    return grid;
  }

  function buildCanvasContact(state, code) {
    var wrap = document.createElement('div');
    wrap.className = 'canvas-field';
    var label = document.createElement('div');
    label.className = 'canvas-label';
    label.textContent = tFor(code, 'canvasContact');
    wrap.appendChild(label);

    var row = document.createElement('div');
    row.className = 'canvas-contact';

    function field(labelText, key, type, autocomplete, placeholder) {
      var fieldWrap = document.createElement('div');
      fieldWrap.className = 'canvas-field';
      var fieldLabel = document.createElement('label');
      fieldLabel.className = 'canvas-label';
      fieldLabel.textContent = labelText;
      var input = document.createElement('input');
      input.className = 'canvas-input';
      input.type = type;
      input.value = state[key] || '';
      input.placeholder = placeholder;
      input.autocomplete = autocomplete;
      input.addEventListener('input', function () {
        state[key] = input.value;
        state.error = '';
      });
      fieldWrap.appendChild(fieldLabel);
      fieldWrap.appendChild(input);
      row.appendChild(fieldWrap);
    }

    field(tFor(code, 'labelName'), 'name', 'text', 'name', tFor(code, 'placeholderName'));
    field(tFor(code, 'labelPhone'), 'phone', 'tel', 'tel', tFor(code, 'placeholderPhone'));
    wrap.appendChild(row);
    return wrap;
  }

  /**
   * Canvas: услуга → дата → время → контакты. Состояние живёт на сообщении
   * (`m.canvasState`), поэтому перерисовка чата не теряет выбор. Подтверждение
   * уходит в /api/widget/chat как action, без вызова модели.
   */
  function buildBookingCanvasCard(block, m) {
    var props = block.props && typeof block.props === 'object' ? block.props : {};
    var code = props.lang === 'ka' || props.lang === 'en' ? props.lang : 'ru';
    var state = canvasStateFor(m, props);

    var card = document.createElement('div');
    card.className = 'canvas';
    card.setAttribute('role', 'group');
    card.setAttribute('aria-label', tFor(code, 'canvasTitle'));

    var head = document.createElement('div');
    head.className = 'canvas-head';
    var title = document.createElement('div');
    title.className = 'canvas-title';
    title.textContent =
      props.copy && typeof props.copy.title === 'string' && props.copy.title.trim()
        ? props.copy.title.trim()
        : tFor(code, 'canvasTitle');
    var sub = document.createElement('div');
    sub.className = 'canvas-sub';
    sub.textContent =
      props.copy && typeof props.copy.subtitle === 'string' && props.copy.subtitle.trim()
        ? props.copy.subtitle.trim()
        : state.service || tFor(code, 'canvasServicePlaceholder');
    head.appendChild(title);
    head.appendChild(sub);
    card.appendChild(head);

    card.appendChild(buildCanvasServiceField(state, code));

    var dateLabel = document.createElement('div');
    dateLabel.className = 'canvas-label';
    dateLabel.textContent = tFor(code, 'canvasDate');
    card.appendChild(dateLabel);
    card.appendChild(buildCanvasDayStrip(props, state, code));

    if (state.date) {
      var timeLabel = document.createElement('div');
      timeLabel.className = 'canvas-label';
      timeLabel.textContent = tFor(code, 'canvasTime');
      card.appendChild(timeLabel);
      card.appendChild(buildCanvasTimeGrid(props, state, code));
      reportCanvasSlotsViewed(m, props, state);
    }

    if (state.date && state.time) {
      card.appendChild(buildCanvasContact(state, code));

      var day = canvasFindDay(props, state.date);
      var summary = document.createElement('div');
      summary.className = 'canvas-summary';
      var serviceSpan = document.createElement('span');
      serviceSpan.textContent = state.service;
      var whenSpan = document.createElement('span');
      whenSpan.textContent = [day ? day.label : state.date, state.time].filter(Boolean).join(' · ');
      summary.appendChild(serviceSpan);
      summary.appendChild(whenSpan);
      card.appendChild(summary);

      var actions = document.createElement('div');
      actions.className = 'canvas-actions';
      var submit = document.createElement('button');
      submit.type = 'button';
      submit.className = 'canvas-submit';
      submit.textContent = state.submitting ? tFor(code, 'canvasSending') : tFor(code, 'canvasConfirm');
      submit.disabled = Boolean(state.submitting);
      submit.addEventListener('click', function () {
        submitCanvas(m, state, props, code, submit);
      });
      var back = document.createElement('button');
      back.type = 'button';
      back.className = 'canvas-back';
      back.textContent = tFor(code, 'canvasChange');
      back.addEventListener('click', function () {
        state.time = '';
        state.error = '';
        state.idempotencyKey = '';
        renderMessages();
      });
      actions.appendChild(submit);
      actions.appendChild(back);
      card.appendChild(actions);
    }

    if (state.error) {
      var error = document.createElement('div');
      error.className = 'canvas-error';
      error.setAttribute('role', 'alert');
      error.textContent = state.error;
      card.appendChild(error);
    }

    return card;
  }

  UI_BLOCK_RENDERERS.booking_canvas = buildBookingCanvasCard;

  function renderMessages() {
    messagesEl.textContent = '';
    var assistantCount = 0;

    messages.forEach(function (m) {
      if (m.kind === 'ui') {
        if (renderUiMessage(m)) return;
        // Рендерер для этого блока ещё не зарегистрирован (шаги 3/5/6):
        // показываем текстовый fallback, а не пустоту.
        if (!m.text) return;
      }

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
        assistantCount += 1;
        // Оценка нужна после второго ответа, а не под приветствием: на первом
        // экране две иконки выглядят как случайный мусор.
        if (assistantCount >= 2) messagesEl.appendChild(buildFeedback(m));
      }
    });

    if (messages.length <= 1 && !isLoading) {
      messagesEl.appendChild(quickReplies);
    }

    if (waitingManager) ensureHandoffTimer();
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
  var managerConnected = false;
  var handoffStartedAt = 0;
  var handoffTimer = null;
  var managerPollTimer = null;
  var managerPollBusy = false;
  /** id уже показанных ответов менеджера — polling не должен дублировать строки. */
  var seenManagerIds = {};
  var waitingStorageKey = 'mono-widget-waiting:' + apiKey;
  var handoffStorageKey = 'mono-widget-handoff:' + apiKey;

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
  function setWaitingManager(value, startedAt) {
    var wasWaiting = waitingManager;
    waitingManager = !!value;

    if (waitingManager) {
      if (!wasWaiting) managerConnected = false;
      var parsedStart = parseTimestamp(startedAt);
      handoffStartedAt = parsedStart > 0 ? parsedStart : handoffStartedAt > 0 ? handoffStartedAt : Date.now();
      try {
        window.sessionStorage.setItem(waitingStorageKey, '1');
        window.sessionStorage.setItem(handoffStorageKey, new Date(handoffStartedAt).toISOString());
      } catch (e) {
        /* приватный режим — режим живёт только в памяти */
      }
    } else {
      managerConnected = false;
      handoffStartedAt = 0;
      try {
        window.sessionStorage.removeItem(waitingStorageKey);
        window.sessionStorage.removeItem(handoffStorageKey);
      } catch (e) {
        /* приватный режим — режим живёт только в памяти */
      }
    }

    subtitle.textContent = waitingManager
      ? managerConnected
        ? t('managerJoined')
        : t('waitingManager')
      : t('helperStatus');
    head.setAttribute('data-state', waitingManager ? (managerConnected ? 'connected' : 'waiting') : 'online');

    input.placeholder = voiceListening
      ? t('voicePlaceholder')
      : waitingManager
        ? t('waitingPlaceholder')
        : t('message');

    if (waitingManager) {
      startManagerPolling();
      ensureHandoffTimer();
    } else {
      stopManagerPolling();
      stopHandoffTimer();
    }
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
          managerConnected = true;
          subtitle.textContent = t('managerJoined');
          head.setAttribute('data-state', 'connected');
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

  var teaserStorageKey = 'mono-widget-teaser:' + apiKey;
  /**
   * Подсказка «Есть вопросы? Я онлайн!» — проявленная, а не навязчивая:
   * показываем её не раньше, чем посетитель прочитал половину страницы, и
   * ровно один раз за сессию. Раньше она всплывала по таймеру поверх первого
   * экрана и могла появляться снова после каждого перемонтирования виджета —
   * на длинном лендинге это выглядело как спам.
   */
  var TEASER_SCROLL_DEPTH = 0.5;
  /**
   * Владелец единственного пузыря. Флаг живёт на window, а не в замыкании:
   * загрузчик снимает и пересоздаёт widget.js при смене контекста, и без общего
   * флага каждый экземпляр показал бы свой тизер — в углу оказывалось несколько
   * одинаковых «Есть вопросы? Я онлайн!».
   */
  var TEASER_OWNER_KEY = '__monoWidgetTeaserHost';
  /** In-memory дубль sessionStorage: в приватном режиме он тоже не даст повтора. */
  var teaserShown = false;
  var teaserScrollBound = false;

  /**
   * Футер сайта — зона подписки и юридических ссылок. Если он вошёл в кадр,
   * тизер поднимаем ровно над ним (а не прячем): так остаётся один пузырь и он
   * не накрывает кнопку «Подписаться». Если футер занял больше половины экрана,
   * места над ним нет — тизер уступает и скрывается.
   */
  function footerRect() {
    var footer = document.querySelector('footer');
    return footer ? footer.getBoundingClientRect() : null;
  }

  function syncTeaserWithFooter() {
    if (teaser.hidden) {
      teaser.style.bottom = '';
      return;
    }
    var rect = footerRect();
    var viewport = window.innerHeight || (document.documentElement ? document.documentElement.clientHeight : 0) || 0;
    if (!rect || rect.top >= viewport) {
      teaser.style.bottom = '';
      return;
    }
    var inset = Math.max(24, Math.round(viewport - rect.top + 12));
    if (inset > viewport * 0.5) {
      hideTeaser();
      return;
    }
    teaser.style.bottom = inset + 'px';
  }

  /**
   * Один хост на страницу. Штатно его убирает mount(), но если в поле
   * оказались два экземпляра скрипта (смена языка/тизера, кэш), перед показом
   * тизера оставляем только текущий — второй пузырь физически не появится.
   */
  function pruneOtherHosts() {
    var hosts = document.querySelectorAll('[data-mono-widget]');
    for (var i = 0; i < hosts.length; i += 1) {
      if (hosts[i] !== host) hosts[i].remove();
    }
  }

  /** У другого экземпляра уже показан пузырь — этот молчит. */
  function otherTeaserOwner() {
    var owner = window[TEASER_OWNER_KEY];
    return Boolean(owner && owner !== host && document.documentElement.contains(owner));
  }

  function teaserSeen() {
    if (teaserShown) return true;
    try {
      return window.sessionStorage.getItem(teaserStorageKey) === '1';
    } catch (e) {
      return false;
    }
  }

  function markTeaserSeen() {
    teaserShown = true;
    try {
      window.sessionStorage.setItem(teaserStorageKey, '1');
    } catch (e) {
      /* приватный режим — memory-флажок не даст подсказке повториться на странице */
    }
  }

  /**
   * Доля прочитанной страницы: 0 — начало, 1 — низ.
   * Если прокручивать нечего, возвращаем 0: на короткой странице подсказка
   * не должна закрывать первый экран и CTA.
   */
  function teaserScrollDepth() {
    var doc = document.documentElement;
    var body = document.body;
    var height = Math.max(doc ? doc.scrollHeight : 0, body ? body.scrollHeight : 0);
    var viewport = window.innerHeight || (doc ? doc.clientHeight : 0) || 0;
    var scrollable = height - viewport;
    if (scrollable <= 0 || viewport <= 0) return 0;
    var top = window.pageYOffset || (doc ? doc.scrollTop : 0) || 0;
    return Math.min(1, Math.max(0, top / scrollable));
  }

  function detachTeaserScroll() {
    if (!teaserScrollBound) return;
    window.removeEventListener('scroll', onTeaserScroll);
    teaserScrollBound = false;
  }

  function onTeaserScroll() {
    if (teaserShown || isOpen || teaserSeen()) {
      detachTeaserScroll();
      return;
    }
    if (teaserScrollDepth() < TEASER_SCROLL_DEPTH) return;
    detachTeaserScroll();
    showTeaser();
  }

  function hideTeaser() {
    detachTeaserScroll();
    teaser.hidden = true;
    teaser.style.bottom = '';
    if (window[TEASER_OWNER_KEY] === host) window[TEASER_OWNER_KEY] = null;
  }

  function showTeaser() {
    // Один DOM-узел и один показ: повторный вызов (скролл, ремоунт, второй
    // виджет) не создаёт дубль — ни в памяти, ни в sessionStorage.
    if (!teaserEnabled || teaserShown || isOpen || teaserSeen()) return;
    if (otherTeaserOwner()) {
      hideTeaser();
      return;
    }
    var rect = footerRect();
    var viewport = window.innerHeight || (document.documentElement ? document.documentElement.clientHeight : 0) || 0;
    // Футер занял половину экрана — места над ним нет, уступаем подписке.
    if (rect && viewport > 0 && rect.top < viewport * 0.5) return;
    pruneOtherHosts();
    teaser.hidden = false;
    syncTeaserWithFooter();
    if (teaser.hidden) return;
    window[TEASER_OWNER_KEY] = host;
    markTeaserSeen();
  }

  function scheduleTeaser() {
    if (!teaserEnabled) return;
    if (teaserShown || isOpen || teaserSeen()) return;
    if (teaserScrollBound) return;
    // Слушатель вешается один раз и снимается после показа или открытия чата:
    // 50% глубины — подсказка появляется после первого экрана, а не при загрузке.
    teaserScrollBound = true;
    window.addEventListener('scroll', onTeaserScroll, { passive: true });
    onTeaserScroll();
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
    syncViewport();
    input.focus();
    window.setTimeout(syncViewport, 300);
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

  /**
   * Высота окна по visualViewport, а не по 100vh: на мобильном клавиатура
   * уменьшает именно visualViewport, и фиксированный 100vh оставляет композер
   * под ней. Функция вызывается на resize/scroll и после focus.
   */
  function syncViewport() {
    var viewport = window.visualViewport;
    var height = viewport && viewport.height ? viewport.height : window.innerHeight;
    if (height > 0) root.style.setProperty('--mw-vv-height', Math.round(height) + 'px');

    var offset = 0;
    if (viewport && typeof viewport.offsetTop === 'number') {
      offset = Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop);
    }
    root.style.setProperty('--mw-vv-offset', Math.round(offset) + 'px');
  }

  /**
   * Статус последнего неудачного запроса конфига. Нужен, чтобы отличить «нет
   * сети» от 403 «домен не разрешён»: во втором случае показываем честную
   * ошибку с контактом, а не приветствие, после которого чат всё равно не работает.
   */
  var configFailure = null;

  function fetchConfig() {
    // keepalive не нужен: запрос короткий, а AbortController мог бы помешать
    // повторному открытию виджета на медленной сети.
    //
    // Слэш в конце пути обязателен: у сайта trailingSlash: true, и Next на
    // /api/widget/config без слэша отвечает 308-редиректом. Для кросс-доменного
    // POST редирект в preflight означает CORS-ошибку, поэтому оба запроса идут
    // на «канонический» адрес со слэшем и редиректа не получают.
    configFailure = null;
    return withTimeout(
      fetch(
        apiBase +
          '/api/widget/config/?api_key=' +
          encodeURIComponent(apiKey) +
          '&lang=' +
          encodeURIComponent(lang),
        {
          method: 'GET',
          headers: { Accept: 'application/json' },
          credentials: 'omit',
        },
      ),
      REQUEST_TIMEOUT,
    )
      .then(function (res) {
        if (!res.ok) {
          configFailure = res.status;
          throw new Error('config ' + res.status);
        }
        return res.json();
      })
      .catch(function (error) {
        if (configFailure === null && error && typeof error.status === 'number') {
          configFailure = error.status;
        }
        return null;
      });
  }

  /**
   * Порядковый номер запроса конфига. Быстрое переключение RU → KA → EN не
   * должно оставлять приветствие от предыдущего языка: применяем только ответ
   * последнего запроса.
   */
  var configRequestSeq = 0;

  /** Текст приветствия, который виджет поставил сам: его можно заменить. */
  var currentGreeting = '';

  /**
   * Компактная карточка записи после перезагрузки. Читаем один раз при
   * инициализации, а вставляем в любой проход applyConfig: если первый ответ
   * config обогнали переключением языка, карточка не должна потеряться.
   */
  var passSummary = null;

  /**
   * Применить ответ /api/widget/config. Один проход и для первого открытия, и
   * для смены языка: цвета, CTA, менеджер, быстрые кнопки и приветствие не
   * должны расходиться между сценариями.
   *
   * replaceGreeting=true — посетитель переключил язык. Заменяем приветствие
   * только если диалог ещё не начат: переписывать историю после вопроса
   * пациента было бы странно, новые ответы и так пойдут на выбранном языке.
   */
  function applyConfig(config, replaceGreeting) {
    applyAppearance(config);
    applyLeadConfig(config);
    applyManagerConfig(config);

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

    if (replaceGreeting) {
      // Пустой чат — это переключение языка до первого ответа config: greeting
      // ещё не показан, поэтому не «заменяем», а вставляем его.
      if (!messages.length) {
        push({ role: 'assistant', text: greeting });
      } else {
        replaceGreetingIfUntouched(greeting);
      }
    } else if (!messages.length) {
      push({ role: 'assistant', text: greeting });
    }

    // Приветствие из config — якорь для следующей замены. Если в истории уже
    // лежит сохранённое приветствие на другом языке, якорем становится оно:
    // иначе переключение откажется обновлять единственную реплику бота.
    if (!messages.length) {
      currentGreeting = greeting;
    } else if (messages.length === 1 && messages[0].role === 'assistant' && !messages[0].kind && !messages[0].error) {
      currentGreeting = messages[0].text;
    }

    restorePassSummary();
    applyLocale();
    // WebMCP: дескриптор инструмента пришёл в конфиге — регистрируем. Без
    // `document.modelContext` функция молча выходит, поэтому старые браузеры
    // и сборки без флага ничего не замечают.
    registerWebmcpTools(config);
  }

  /** Вернуть компактный pass после перезагрузки ровно один раз. */
  function restorePassSummary() {
    if (!passSummary || messages.some(function (m) { return m.kind === 'ui'; })) return;

    messages.push({
      role: 'assistant',
      kind: 'ui',
      blocks: [buildPassSummaryBlock(passSummary)],
      text: '',
    });
    renderMessages();
  }

  /**
   * Заменить приветствие, если диалог ещё не начался. Одинокая реплика бота —
   * это и есть приветствие из config; как только появился вопрос посетителя,
   * историю не переписываем, иначе ответы «съедут» по смыслу.
   */
  function replaceGreetingIfUntouched(text) {
    var onlyGreeting =
      messages.length === 1 &&
      messages[0].role === 'assistant' &&
      !messages[0].kind &&
      !messages[0].error &&
      (!currentGreeting || messages[0].text === currentGreeting);
    if (!onlyGreeting) return false;

    messages[0].text = text;
    currentGreeting = text;
    saveHistory();
    renderMessages();
    return true;
  }

  /**
   * Перезапросить конфиг под текущий язык. Ошибку не показываем: подписи шапки
   * и поля ввода уже переключены мгновенно, а чат продолжит работать на
   * выбранном языке даже если /config временно недоступен. Если он всё-таки
   * недоступен, приветствие заменяем нейтральным на выбранном языке, чтобы
   * не оставлять грузинский текст под английскими кнопками.
   */
  function refreshConfig(replaceGreeting) {
    var seq = ++configRequestSeq;
    var requested = lang;
    fetchConfig().then(function (config) {
      if (seq !== configRequestSeq || requested !== lang) return;
      if (!config) {
        // Конфиг не пришёл: интерфейс уже на новом языке, поэтому не оставляем
        // приветствие на старом. В пустом чате его ещё нет — вставляем.
        if (replaceGreeting) {
          if (!messages.length) {
            push({ role: 'assistant', text: t('fallbackGreeting') });
          } else {
            replaceGreetingIfUntouched(t('fallbackGreeting'));
          }
        }
        return;
      }
      applyConfig(config, replaceGreeting);
    });
  }

  /**
   * Переключить язык. Выбор сохраняется до следующего визита, интерфейс
   * обновляется сразу, а приветствие и быстрые кнопки приходят с сервера
   * на выбранном языке после ответа сети.
   */
  function setLanguage(code) {
    if (code !== 'ru' && code !== 'ka' && code !== 'en') return;

    var changed = code !== lang;
    lang = code;
    // Клик по языку — это явный выбор, даже если он совпал с языком страницы:
    // с этого момента консьерж обязан отвечать на нём, а не на языке вопроса.
    explicitLang = true;
    persistLanguage(code);

    if (!changed) {
      applyLocale();
      return;
    }

    // Быстрые кнопки приходят с сервера уже переведёнными: старые не должны
    // висеть под новым языком, пока летит запрос config.
    quickReplyTexts = [];
    applyLocale();
    refreshConfig(true);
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
      .slice(-10)
      .map(function (m) {
        return { role: m.role, text: m.text.slice(0, 1000) };
      });
  }

  function requestReply(text, history) {
    var payload = {
      api_key: apiKey,
      message: text,
      dialog_id: dialogId,
      history: history || [],
    };
    // Язык передаём только после явного выбора в шапке. Посетитель, который
    // переключатель не трогал, получает прежнее поведение: консьерж отвечает
    // на языке вопроса. Язык страницы — оформление, а не просьба отвечать на нём.
    if (explicitLang) payload.lang = lang;

    return withTimeout(
      fetch(apiBase + '/api/widget/chat/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(payload),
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

        /**
         * Новый сервер может прислать аддитивные UI-блоки. Старый скрипт
         * это поле не знает, поэтому контракт не ломается: новый рисует
         * блоки, а при отсутствии рендерера падает обратно в `reply`.
         */
        var uiBlocks = readUiPayload(data);
        if (uiBlocks.length) {
          var uiPass = passBlockFrom(uiBlocks);
          if (uiPass) writePassSummary(uiPass);

          if (data && data.type === 'human_escalation') {
            setWaitingManager(true, handoffStartFromBlocks(uiBlocks));
          }

          // Новый pass заменяет legacy-карточку, но метрика брони остаётся.
          if (data && data.type === 'booking_card') {
            var uiAppointment =
              data.appointment && typeof data.appointment === 'object' ? data.appointment : {};
            reportEvent('booking_completed', {
              kind: 'booking_card',
              service: typeof uiAppointment.service === 'string' ? uiAppointment.service : '',
            });
          }

          push({
            role: 'assistant',
            kind: 'ui',
            blocks: uiBlocks,
            text: typeof data.reply === 'string' ? data.reply.trim() : '',
          });
          return;
        }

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
    // Язык для скринридера: иначе грузинский текст на русской странице
    // произносится русским голосом.
    root.setAttribute('lang', lang);
    langSwitch.setAttribute('aria-label', t('langLabel'));
    // Активный язык — единственный с aria-pressed="true": состояние читается
    // скринридером, а CSS рисует светлую пилюлю без отдельного класса.
    Object.keys(langButtons).forEach(function (code) {
      var labelKey = LANG_LABEL_KEYS[code];
      langButtons[code].setAttribute('aria-pressed', code === lang ? 'true' : 'false');
      langButtons[code].setAttribute('aria-label', t(labelKey));
      langButtons[code].title = t(labelKey);
    });
    typing.setAttribute('aria-label', t('typing'));
    typingLabel.textContent = t('thinking');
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
    subtitle.textContent = waitingManager
      ? managerConnected
        ? t('managerJoined')
        : t('waitingManager')
      : t('helperStatus');
    head.setAttribute('data-state', waitingManager ? (managerConnected ? 'connected' : 'waiting') : 'online');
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
  function applyLeadConfig(config) {    var incoming = config && config.leadButton;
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

  /** Контакт менеджера из config: только непустые строки, иначе null. */
  function applyManagerConfig(config) {
    var incoming = config && config.manager;
    if (!incoming || typeof incoming !== 'object') {
      widgetManager = null;
      return;
    }

    var manager = {};
    if (typeof incoming.name === 'string' && incoming.name.trim()) {
      manager.name = incoming.name.trim().slice(0, 60);
    }
    if (typeof incoming.role === 'string' && incoming.role.trim()) {
      manager.role = incoming.role.trim().slice(0, 60);
    }
    if (typeof incoming.responseTimeText === 'string' && incoming.responseTimeText.trim()) {
      manager.responseTimeText = incoming.responseTimeText.trim().slice(0, 60);
    }
    widgetManager = Object.keys(manager).length > 0 ? manager : null;
  }

  function mount() {
    // Кнопку-заглушку отрисовал сервер (components/widget/widget-launcher.tsx),
    // чтобы лаунчер был виден с первого кадра. Прячем все такие кнопки в том же
    // синхронном кадре, где появляется настоящий лаунчер из Shadow DOM, — без
    // мигания и без двух пузырей в углу, если заглушек оказалось больше одной.
    var staticLaunchers = document.querySelectorAll('[data-mono-launcher]');
    for (var i = 0; i < staticLaunchers.length; i += 1) {
      staticLaunchers[i].style.display = 'none';
    }

    // Один экземпляр на страницу: повторная вставка script или ремоунт не
    // должны оставить второй хост с вторым пузырём и второй подсказкой.
    var previousHosts = document.querySelectorAll('[data-mono-widget]');
    for (var j = 0; j < previousHosts.length; j += 1) previousHosts[j].remove();

    document.body.appendChild(host);

    // Футер попал в кадр — поднимаем подсказку над ним, чтобы не накрывать
    // «Подписаться» и нижнюю панель. Слушатель живёт вместе с экземпляром: у
    // снятого хоста teaser уже detached, поэтому обработчик безопасно молчит.
    window.addEventListener('scroll', syncTeaserWithFooter, { passive: true });
    window.addEventListener('resize', syncTeaserWithFooter);

    // Клавиатура и адресная строка мобильного браузера меняют visualViewport,
    // а не 100vh. Подписываемся до первого открытия, чтобы панель сразу знала
    // реальную высоту.
    syncViewport();
    window.addEventListener('resize', syncViewport);
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', syncViewport);
      window.visualViewport.addEventListener('scroll', syncViewport);
    }

    var stored = loadHistory();
    passSummary = readPassSummary();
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
    var storedHandoffStartedAt = '';
    try {
      waitingStored = window.sessionStorage.getItem(waitingStorageKey) === '1';
      storedHandoffStartedAt = window.sessionStorage.getItem(handoffStorageKey) || '';
    } catch (e) {
      /* приватный режим — режим не переживает перезагрузку */
    }
    if (waitingStored) setWaitingManager(true, storedHandoffStartedAt);
    if (waitingStored && messages.some(function (m) { return m.role === 'manager'; })) {
      managerConnected = true;
      subtitle.textContent = t('managerJoined');
      head.setAttribute('data-state', 'connected');
      renderMessages();
    }

    // Язык интерфейса мог быть выбран в прошлый визит: до сети виджет уже
    // говорит на нём, а config принесёт приветствие и кнопки на этом языке.
    applyLocale();

    var initialConfigSeq = ++configRequestSeq;
    fetchConfig().then(function (config) {
      // Пока запрос летел, посетитель мог переключить язык: его ответ уже
      // неактуален, свежий запрос делает refreshConfig.
      if (initialConfigSeq !== configRequestSeq) return;
      if (!config) {
        // API недоступен (сеть, CORS или 403 «домен не разрешён»). Честно
        // говорим, что виджет не подключился: при 403 любое сообщение тоже
        // получит 403, поэтому нейтральное приветствие было бы обманом.
        if (!stored.length) {
          var failureText = configFailure === 403 ? t('configError') : t('netError');
          push({ role: 'assistant', text: failureText, error: true });
        }
        return;
      }

      /**
       * White-label: цвета, логотип, приветствие и кнопки из конфига клиента.
       *
       * Одинокая сохранённая реплика бота — это приветствие прошлого языка.
       * У / и /ka общий api_key, поэтому при мягкой навигации RU → KA история
       * загружается та же, и без замены на грузинской странице оставалось
       * русское приветствие. Реальный диалог (две реплики и больше) не
       * переписываем: история важнее языка приветствия. На сторонних вставках
       * без data-lang поведение прежнее.
       */
      var storedGreetingOnly =
        stored.length === 1 &&
        stored[0].role === 'assistant' &&
        !stored[0].kind &&
        !stored[0].error;
      applyConfig(config, Boolean(routeLanguage) && storedGreetingOnly);
    });

    syncSendState();
    scheduleTeaser();

    // Клик по серверной кнопке до загрузки скрипта: виджет открывает чат сразу
    // после монтирования, чтобы посетителю не пришлось кликать второй раз.
    if (window.__monoWidgetOpenPending) {
      window.__monoWidgetOpenPending = false;
      open();
    }
  }

  // Монтируемся сразу, как только есть body: ждать DOMContentLoaded незачем.
  // На тяжёлой странице парсинг задерживает событие на секунды, а лаунчер
  // самодостаточен и не зависит от остальной разметки.
  if (document.body) {
    mount();
  } else {
    document.addEventListener('DOMContentLoaded', mount, { once: true });
  }

  // Небольшой публичный API — пригодится для кнопок «открыть чат» на сайте.
  window.MonoWidget = {
    /** Версия скрипта: новый сервер может проверить поддержку UI-блоков. */
    version: 3,
    /** Версия протокола блоков, которую понимает этот скрипт. */
    uiVersion: 1,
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
      clearPassSummary();
      try {
        window.localStorage.removeItem(storageKey);
      } catch (e) {
        /* noop */
      }
      renderMessages();
    },
  };
})();
