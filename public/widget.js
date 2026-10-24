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
 *   GET  /api/widget/config?api_key=…  -> { name, greeting, knowledge_base }
 *   POST /api/widget/chat              -> { reply }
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

  var STRINGS = {
    ru: {
      widgetTitle: 'AI Консьерж',
      fallbackGreeting: 'Привет! Я AI-консьерж. Задавайте вопросы, и я помогу вам.',
      openChat: 'Открыть AI-консьержа',
      closeChat: 'Закрыть чат',
      typing: 'Консьерж печатает',
      message: 'Сообщение',
      send: 'Отправить',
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
      message: 'შეტყობინება',
      send: 'გაგზავნა',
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
   * @typedef {{ role: 'user'|'assistant', text: string, error?: boolean }} Message
   */

  /** @type {Message[]} */
  var messages = [];

  /** @returns {Message[]} */
  function loadHistory() {
    try {
      var raw = window.localStorage.getItem(storageKey);
      if (!raw) return [];
      var parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed
        .filter(function (m) {
          return m && typeof m.text === 'string' && (m.role === 'user' || m.role === 'assistant');
        })
        .map(function (m) {
          return { role: m.role, text: m.text };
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
          return !m.error && m.kind !== 'form';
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
    // Атрибут hidden должен побеждать display:flex у кнопки и панели.
    '.launcher[hidden],.panel[hidden]{display:none!important}',
    '.root{position:absolute;inset:0;pointer-events:none;',
    "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif;}",
    '.launcher,.panel{pointer-events:auto}',

    '.launcher{position:absolute;right:24px;bottom:24px;width:48px;height:48px;',
    'border-radius:9999px;border:1px solid rgba(255,255,255,.1);',
    'background:rgba(10,10,10,.9);backdrop-filter:blur(24px);-webkit-backdrop-filter:blur(24px);',
    'color:#fff;display:flex;align-items:center;justify-content:center;cursor:pointer;',
    'box-shadow:0 10px 30px rgba(0,0,0,.35);transition:background .25s ease,transform .25s ease}',
    '.launcher:hover{background:rgba(0,0,0,.8);transform:translateY(-1px)}',
    '.launcher:focus-visible,.close:focus-visible,.send:focus-visible,.quick:focus-visible{',
    'outline:2px solid rgba(255,255,255,.7);outline-offset:2px}',

    '.panel{position:absolute;right:24px;bottom:96px;width:340px;height:450px;',
    'display:flex;flex-direction:column;overflow:hidden;border-radius:16px;',
    'background:rgba(10,10,10,.95);backdrop-filter:blur(40px);-webkit-backdrop-filter:blur(40px);',
    'border:1px solid rgba(255,255,255,.2);box-shadow:0 24px 60px rgba(0,0,0,.55);',
    'color:#fff;transform-origin:bottom right;animation:mw-in .18s ease-out}',
    '@keyframes mw-in{from{opacity:0;transform:scale(.96) translateY(6px)}to{opacity:1;transform:none}}',

    '.head{display:flex;align-items:center;justify-content:space-between;',
    'padding:12px 16px;border-bottom:1px solid rgba(255,255,255,.1);flex:none}',
    '.status{display:flex;align-items:center;gap:8px;min-width:0}',
    '.dot{width:8px;height:8px;border-radius:9999px;background:#22c55e;flex:none;',
    'animation:mw-pulse 2s ease-in-out infinite}',
    '@keyframes mw-pulse{0%,100%{opacity:1}50%{opacity:.45}}',
    '.title{font-size:14px;font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.close{background:none;border:0;cursor:pointer;color:#a3a3a3;padding:4px;',
    'display:flex;align-items:center;justify-content:center;border-radius:6px;transition:color .2s}',
    '.close:hover{color:#fff}',

    '.messages{flex:1;overflow-y:auto;padding:16px;display:flex;flex-direction:column;gap:12px;',
    'scrollbar-width:thin;scrollbar-color:rgba(255,255,255,.25) transparent}',
    '.messages::-webkit-scrollbar{width:6px}',
    '.messages::-webkit-scrollbar-thumb{background:rgba(255,255,255,.2);border-radius:3px}',

    '.msg{max-width:85%;padding:10px 16px;font-size:14px;line-height:1.45;',
    'white-space:pre-wrap;overflow-wrap:anywhere;border-radius:16px}',
    '.msg.user{margin-left:auto;background:#fff;color:#000;border-top-right-radius:4px}',
    '.msg.assistant{margin-right:auto;background:rgba(255,255,255,.1);color:#fff;border-top-left-radius:4px}',
    '.msg.error{background:rgba(239,68,68,.15);border:1px solid rgba(239,68,68,.35);color:#fecaca}',

    '.typing{display:flex;align-items:center;gap:4px;margin-right:auto;',
    'background:rgba(255,255,255,.1);padding:14px 16px;border-radius:16px;border-top-left-radius:4px}',
    '.typing i{width:6px;height:6px;border-radius:9999px;background:#a3a3a3;display:block}',
    '.typing i:nth-child(2){animation-delay:.2s}',
    '.typing i:nth-child(3){animation-delay:.4s}',
    '.typing i{animation:mw-blink 1.2s infinite ease-in-out}',
    '@keyframes mw-blink{0%,80%,100%{opacity:.25}40%{opacity:1}}',

    '.quick{display:flex;flex-wrap:wrap;gap:8px;padding:0 0 4px}',
    '.quick button{border:1px solid rgba(255,255,255,.2);background:none;color:#fff;',
    'border-radius:9999px;padding:4px 12px;font-size:12px;cursor:pointer;font-family:inherit;',
    'transition:background .2s ease;text-align:left}',
    '.quick button:hover{background:rgba(255,255,255,.1)}',

    '.composer{flex:none;padding:12px;border-top:1px solid rgba(255,255,255,.1);',
    'background:rgba(0,0,0,.2)}',
    '.field{display:flex;align-items:center;gap:8px;padding:8px 12px;border-radius:12px;',
    'background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.1)}',
    '.input{flex:1;min-width:0;background:transparent;border:0;outline:none;color:#fff;',
    'font-size:14px;font-family:inherit;padding:4px 0}',
    '.input::placeholder{color:#737373}',
    '.send{width:32px;height:32px;flex:none;border-radius:9999px;border:0;cursor:pointer;',
    'background:#fff;color:#000;display:flex;align-items:center;justify-content:center;',
    'transition:background .2s ease,opacity .2s ease}',
    '.send:hover:not(:disabled){background:#e5e5e5}',
    '.send:disabled{opacity:.45;cursor:not-allowed}',

    /* Rich UI: форма записи, которую API просит показать вместо текста */
    '.form{width:100%;max-width:100%;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.14);',
    'border-radius:14px;padding:12px;display:flex;flex-direction:column;gap:10px}',
    '.form-head{font-size:12px;color:#a3a3a3;line-height:1.3}',
    '.form-row{display:flex;flex-direction:column;gap:4px}',
    '.form-label{font-size:11px;color:#8f8f8f}',
    '.form-input{width:100%;box-sizing:border-box;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.14);',
    'border-radius:8px;padding:8px 10px;font-size:13px;color:#fff;font-family:inherit;outline:none;color-scheme:dark}',
    '.form-input:focus{border-color:rgba(255,255,255,.55)}',
    '.form-input::placeholder{color:#6f6f6f}',
    '.form-submit{height:36px;border:0;border-radius:8px;background:#fff;color:#000;font-weight:600;font-size:13px;',
    'cursor:pointer;font-family:inherit;transition:background .2s ease}',
    '.form-submit:hover:not(:disabled){background:#e5e5e5}',
    '.form-submit:disabled{opacity:.55;cursor:not-allowed}',
    '.form-error{font-size:11px;color:#fecaca;line-height:1.35}',

    '@media (max-width:420px){',
    '.launcher{right:16px;bottom:16px}',
    '.panel{right:16px;left:16px;bottom:80px;width:auto;height:min(450px,calc(100vh - 120px))}',
    '}',
    '@media (prefers-reduced-motion:reduce){',
    '.panel,.dot,.typing i{animation:none}',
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
  };

  /* ------------------------------------------------------------------ */
  /* 4. Элементы интерфейса                                             */
  /* ------------------------------------------------------------------ */

  var launcher = document.createElement('button');
  launcher.className = 'launcher';
  launcher.type = 'button';
  launcher.setAttribute('aria-label', t('openChat'));
  launcher.appendChild(ICONS.sparkles(20));

  var panel = document.createElement('div');
  panel.className = 'panel';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', 'AI-консьерж');
  panel.setAttribute('aria-modal', 'false');
  panel.hidden = true;

  var head = document.createElement('div');
  head.className = 'head';

  var status = document.createElement('div');
  status.className = 'status';
  var dot = document.createElement('span');
  dot.className = 'dot';
  var title = document.createElement('span');
  title.className = 'title';
  title.textContent = t('widgetTitle');
  status.appendChild(dot);
  status.appendChild(title);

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
   * Быстрые кнопки приходят из настроек клиента (config.quick_replies).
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
  typing.appendChild(document.createElement('i'));
  typing.appendChild(document.createElement('i'));
  typing.appendChild(document.createElement('i'));

  var composer = document.createElement('div');
  composer.className = 'composer';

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

  field.appendChild(input);
  field.appendChild(sendBtn);
  composer.appendChild(field);

  panel.appendChild(head);
  panel.appendChild(messagesEl);
  panel.appendChild(composer);
  root.appendChild(launcher);
  root.appendChild(panel);
  shadow.appendChild(style);
  shadow.appendChild(root);

  var isOpen = false;
  var isLoading = false;

  /* ------------------------------------------------------------------ */
  /* 5. Рендер                                                          */
  /* ------------------------------------------------------------------ */

  function renderMessages() {
    messagesEl.textContent = '';

    messages.forEach(function (m) {
      if (m.kind === 'form') {
        messagesEl.appendChild(buildBookingForm(m));
        return;
      }

      var bubble = document.createElement('div');
      bubble.className = 'msg ' + m.role + (m.error ? ' error' : '');
      bubble.textContent = m.text;
      messagesEl.appendChild(bubble);
    });

    if (messages.length <= 1 && !isLoading) {
      messagesEl.appendChild(quickReplies);
    }

    scrollToBottom();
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

  function scrollToBottom() {
    // requestAnimationFrame — чтобы дождаться раскладки только что добавленных узлов.
    window.requestAnimationFrame(function () {
      messagesEl.scrollTop = messagesEl.scrollHeight;
    });
  }

  function syncSendState() {
    sendBtn.disabled = isLoading || !input.value.trim();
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
    messages.push(message);
    saveHistory();
    renderMessages();
  }

  /* ------------------------------------------------------------------ */
  /* 6. Открытие / закрытие                                             */
  /* ------------------------------------------------------------------ */

  function open() {
    if (isOpen) return;
    isOpen = true;
    panel.hidden = false;
    launcher.hidden = true;
    input.focus();
    reportOpen();
  }

  /**
   * Один раз за загрузку страницы сообщаем, что виджет открыли.
   *
   * Это единственное событие, которое нельзя посчитать на сервере: «открыл и
   * ничего не спросил» нигде больше не видно, а именно оно показывает, цепляет
   * ли приветствие. Запрос намеренно без await и без обработки ошибок —
   * статистика не должна влиять на чат.
   */
  var openReported = false;

  function reportOpen() {
    if (openReported) return;
    openReported = true;

    try {
      fetch(apiBase + '/api/widget/metrics/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ api_key: apiKey, event: 'open' }),
        credentials: 'omit',
        keepalive: true,
      }).catch(function () {
        /* статистика не критична */
      });
    } catch (e) {
      /* fetch может быть недоступен в очень старых браузерах */
    }
  }

  function close() {
    if (!isOpen) return;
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

  function requestReply(text) {
    return withTimeout(
      fetch(apiBase + '/api/widget/chat/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ api_key: apiKey, message: text, dialog_id: dialogId }),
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

    input.value = '';
    syncSendState();

    push({ role: 'user', text: text });
    setLoading(true);

    requestReply(text)
      .then(function (data) {
        setLoading(false);

        // API попросил показать форму записи — рисуем Rich UI вместо текста.
        if (data && data.type === 'booking_form') {
          var service = typeof data.service === 'string' ? data.service.trim().slice(0, 120) : '';
          messages.push({ role: 'assistant', kind: 'form', service: service, values: {} });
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
    input.placeholder = t('message');
    input.setAttribute('aria-label', t('message'));
    sendBtn.setAttribute('aria-label', t('send'));
    title.textContent = t('widgetTitle');
    panel.setAttribute('aria-label', t('widgetTitle'));
    renderQuickReplies();
  }

  function mount() {
    document.body.appendChild(host);

    var stored = loadHistory();
    if (stored.length) {
      messages = stored;
      renderMessages();
    } else {
      // Приветствие приходит из config; до ответа сети держим нейтральный текст.
      renderMessages();
    }

    fetchConfig().then(function (config) {
      if (!config) {
        // API недоступен (сеть, CORS, 403) — чат должен остаться рабочим,
        // поэтому показываем нейтральное приветствие вместо пустого окна.
        if (!stored.length) push({ role: 'assistant', text: t('fallbackGreeting') });
        return;
      }

      // Язык интерфейса задаёт клиент в конфиге (pilot-clients.ts).
      if (config.lang === 'ka' || config.lang === 'ru') {
        lang = config.lang;
        applyLocale();
      }

      if (Array.isArray(config.quick_replies)) {
        quickReplyTexts = config.quick_replies.filter(function (item) {
          return typeof item === 'string' && item.trim();
        });
        renderQuickReplies();
      }

      if (config.name) {
        title.textContent = config.name;
        panel.setAttribute('aria-label', t('widgetTitle') + ' ' + config.name);
      }

      var greeting =
        typeof config.greeting === 'string' && config.greeting.trim()
          ? config.greeting
          : t('fallbackGreeting');

      if (!stored.length) {
        messages = [];
        push({ role: 'assistant', text: greeting });
      }
    });

    syncSendState();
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
    reset: function () {
      messages = [];
      try {
        window.localStorage.removeItem(storageKey);
      } catch (e) {
        /* noop */
      }
      renderMessages();
    },
  };
})();
