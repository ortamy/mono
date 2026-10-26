# Конкурентный анализ UI/UX: Crisp, Tidio, Tawk.to, Chatbase

> Срез: **27 октября 2026**, 1440×900, Chromium (Chrome 141), en-US, без авторизации.
> Скриншоты и извлечённый текст — в [`screenshots/`](screenshots/) и [`data/`](data/).
> Все цифры ниже проверяемы: их либо видно на скриншоте, либо они лежат в
> [`data/<id>.json`](data/) (там же — computed styles виджета).

## TL;DR

| | Что забираем | Почему именно это |
|---|---|---|
| **1. Функционал** | **Проактивные триггеры + teaser-бабл** | Есть у всех четырёх (Tidio Flows, Crisp chat triggers, Chatbase outbound, Tawk proactive greeting). У нас — ноль: `public/widget.js` не знает слов `trigger`/`proactive`. Даёт первый диалог без клика. |
| **2. Функционал** | **Песочница базы знаний перед публикацией** | Chatbase (test credits + playground), Crisp (шаг «Test & Deploy»), Tidio (AI Playground). У нас клиент узнаёт качество ответов только в проде — и это главный страх на демо у клиник. |
| **3. Функционал** | **Оценка диалога (👍/👎) + лог «не ответил»** | Tidio CSAT-опрос, Chatbase feedback/sentiment, Tawk 👍 в композере. У нас `widget_events` пишет open/message/booking, но мнения посетителя нет. |
| **UI** | Лаунчер 56 px с мягкой тенью, панель выше (450 → 620 px), бейдж нового сообщения, композер-пилюля, полоса согласия | Конкуренты дают 53–58 px и панели 588–765 px; у нас 48 px и 450 px — короче всех, скролл начинается после второго ответа. |

---

## 1. Кто есть кто

| | Позиционирование (их слова) | Ставка в продукте |
|---|---|---|
| **Crisp** | «The AI Customer Support platform», «Augment your customer experience» | Омниканальный общий inbox + AI-агент Hugo + CRM + база знаний + white-label на Plus |
| **Tidio** | «AI Customer Service That Turns Chats Into Revenue» | Lyro AI-агент + help desk + Flows (проактивные сценарии) + Shopify-уклон |
| **Tawk.to** | «Free Live Chat Software», «100% Free — Read why» | Бесплатный виджет + inbox/CRM/pipeline/тикеты; монетизация — брендинг, AI Assist, люди за $1/час |
| **Chatbase** | «Conversational agents for customer experience» | AI-first: procedures (сценарии), actions, helpdesk, voice, playground, backstage |

Мы конкурируем не с их «платформой», а с их **виджетом + тарифами**: именно эти два
экрана клиент сравнивает, когда смотрит на `mono.`.

---

## 2. Визуальный разбор

### 2.1 Лаунчер в закрытом состоянии

![Лаунчеры конкурентов крупным планом: Crisp, Tidio, Tawk.to (с бейджем), Chatbase](screenshots/_detail/launchers-comparison.png)

Замеры по DOM (`data/*.json` → `widgetHome`) и по пикселям hero-скриншотов:

| | Crisp | Tidio | Tawk.to | Chatbase | **mono. сейчас** |
|---|---|---|---|---|---|
| Форма | круг | круг | круг | круг | круг |
| Диаметр | ≈52 px | ≈53 px | ≈58 px | **55 px** (DOM) | **48 px** |
| Цвет | `#1970F0` | `#7EB0FF` | `#05A84E` | `#000000` | `var(--mw-primary)` = `#0D9488` |
| Иконка | белый «объёмный» пузырь | белый пузырь | белый пузырь | белая минимальная «улыбка-пузырь» | `sparkles` (искры) |
| Бейдж | — | — | **красный «1»** | — | — |
| Отступ от краёв | 26 px | 23 px | 26 px | **16 px** | 24 px |
| Тень | мягкая | почти нет | мягкая | `0 4px 8px rgba(0,0,0,.2)` | `0 10px 30px rgba(0,0,0,.55)` |
| Доступное имя | нет (`aria-label` отсутствует) | нет | нет (iframe без `title`) | **есть**: `Open Chatbase AI Agent` | есть: `aria-label="AI Консьерж"` |

Наблюдения:

- **Никто не рисует «ИИ»**: у всех иконка — пузырь сообщения. Единственный, кто
  позволяет себе человеческий жест, — Chatbase (улыбка внутри пузыря). Наш
  `sparkles` — самое «ИИ-шное» решение из пяти, и это расходится с бренд-кодом
  («Мы не рисуем ИИ», `docs/BRAND_GUIDELINES.md`).
- **Наша тень — самая тяжёлая из пяти**. У Chatbase замерено
  `0 4px 8px rgba(0,0,0,.2)`, у Tawk и Tidio визуально ещё легче; у нас
  `0 10px 30px rgba(0,0,0,.55)` — на светлом фоне кнопка выглядит «приклеенной».
- **Бейдж есть только у Tawk.to** — и он единственный, кто показывает, что «там
  что-то произошло». У Crisp/Tidio/Chatbase клик по кнопке — единственный сигнал.
- **Доступность**: три из четырёх лаунчеров не имеют доступного имени (Tawk живёт в
  iframe без `title`, Crisp — в span без подписи). Наш `aria-label` — конкурентное
  преимущество, его нельзя терять при редизайне.

### 2.2 Виджет в открытом состоянии

| | Панель | Шапка | Первый экран | Композер | Брендинг вендора |
|---|---|---|---|---|---|
| **Crisp** | 400×730, у правого края | белая: лого, «Questions? Chat with us.», серая подпись «Our team can also help»; табы Home / Messages / Articles / Search | приветствие + 4 быстрых ответа (2 ряда) | строка «Compose your message…», emoji / attach / mic / send | «Answers by hugo» |
| **Tidio** | ≈373×588 | синее фото-хедер с людьми, «Hi there! 👋» | заголовок + 3 пункта-меню с шевронами + primary-строка «Chat with Lyro» | скрыт за меню (таб-бар Home / Chat) | «POWERED BY LYRO AI AGENT» |
| **Tawk.to** | 400×700, radius 18 px | зелёная: «‹ Apollo» + гамбургер | приветствие + 4 быстрых ответа, ~2/3 панели пустые | «Type and press [enter]...» + 👍 📎 😊 | «Powered by tawk.to» |
| **Chatbase** | 406×765, radius 20 px | чёрная: лого + «Chatbase AI Agent» + ⋯ + × | приветствие + 4 chip-ответа справа | 📎 + mic + чёрная круглая send | «Powered by Chatbase» |
| **mono.** | **380×450, radius 16 px** | primary: аватар 26 px + имя + подпись (скрыта `display:none`) + × | приветствие + до 6 быстрых ответов | input + mic + send | нет (white-label) |

![Открытый виджет Crisp](screenshots/crisp-widget-open-crop.png)

![Открытый виджет Tawk.to](screenshots/tawkto-widget-open-crop.png)

![Открытый виджет Chatbase](screenshots/chatbase-widget-open-crop.png)

![Открытый виджет Tidio](screenshots/tidio-widget-open.png)

Что видно из сравнения:

1. **Все четыре панели выше нашей** (588–765 px против 450). При нашей высоте после
   двух ответов и карточки заявки появляется скролл — а скролл в первом экране чата
   снижает конверсию в диалог.
2. **Скругление ушло в 18–20 px** (Tawk, Chatbase), у нас 16 px. Мелочь, но вместе с
   лёгкой тенью именно она даёт «современный» вид.
3. **Первый экран у сильных — это выбор, а не поле ввода**: Tidio даёт 3 меню +
   primary-строку, Crisp/Chatbase — 4 быстрых ответа. У нас 6 кнопок в конфиге
   (`MAX_QUICK_REPLIES = 6`) — это хорошо для конфигурации, но на первом экране
   лучше показывать 3–4 и «Ещё».
4. **Только Chatbase закрывает вопрос согласия**: полоса «By chatting, you agree to
   our privacy policy» с крестиком прямо над полем ввода. Для клиник это
   обязательный элемент, и он стоит одну строку.
5. **Только Tawk.to режется пустотой** — приветствие висит на дне, а верх панели
   пустой. Это ровно та ошибка, которую легко повторить, если просто увеличить
   высоту панели, не меняя первый экран.

### 2.3 Главная: заголовки и цифры

| | H1 | Доверие и цифры |
|---|---|---|
| **Crisp** | «Augment your customer experience. AI made to support your team & customers.» + три чипа-ценности (All-in-one / AI Agents / Flat pricing) | «14 days free trial — All Crisp features — No card required», «Automate **50%** of your inquiries with AI», «**10 000** companies», рейтинг 4.5 |
| **Tidio** | «What did your last **100 conversations** earn you?» + подзаголовок «75% resolution rate with Lyro» | G2 **4.6** (1 900+ отзывов), Shopify 4.8, «**300 000+** businesses», «Paid plans from **$29/mo**», полоса метрик **$66K+ / 75% / 300K+**, логотипы Dermalogica, Stanley, Jaguar |
| **Tawk.to** | «How millions of companies **empower** billions of customers.» (в DOM `empower`, на рендере — вращающееся `delight`) | «**100% Free** — Read why», «Over **3 billion** people interact via tawk.to every month», живой счётчик «**1 590 095** people reached today», кликабельная демо-панель: «It's the real product. Open any tab and have a play» |
| **Chatbase** | «Conversational agents for customer experience» (serif-курсив на `customer experience`) | G2 **4.8** «The leading AI agent for CX», «**10 000+** brands», кейсы: **93%** resolution accuracy, **7M** students, **1 000+** вопросов в неделю |

![Главная Tawk.to: метрики и нумерованные секции](screenshots/_detail/tawkto-section-1.png)

![Главная Tidio: три метрики на тёмной полосе](screenshots/_detail/tidio-section-1.png)

![Тарифы Crisp](screenshots/crisp-pricing.png)

![Тарифы Chatbase](screenshots/chatbase-pricing.png)

Выводы по копирайтингу и структуре:

- **Все продают результат, а не модель**: «50% обращений», «75% решённых»,
  «разрешает миллионы диалогов». Никто не пишет «GPT-5.6» в H1 (Chatbase — только
  внутри playground, мелким).
- **Все четыре начинают с одного числа**: 50% / 75% / 3 billion / 93%. У нас на
  главной цифра есть («200 диалогов бесплатно»), но она про лимит, а не про эффект.
- **Tidio и Chatbase дают полосу из 3 метрик отдельным блоком** — это самый
  копируемый элемент: три крупных числа + подпись. Нам подойдёт в варианте
  «≤ 10 сек ответ», «24/7», «3 языка» — только если цифры наши и проверяемые.
- **Tawk.to нумерует секции** («· 01 / THE PROBLEM», «· 02 / WHO IT'S FOR» … «· 10 /
  START») — дешёвый способ превратить длинный лендинг в читаемый текст.
- **Chatbase показывает жизненный цикл** «01 Build → 02 Test → 03 Deploy → 04
  Optimize» — это готовая структура для нашей страницы `/product`.

### 2.4 Тарифы: как устроены

| | Планов | Freemium | Вход | Годовая оплата | Калькулятор | Таблица сравнения | Квиз подбора | Аддоны |
|---|---|---|---|---|---|---|---|---|
| **Crisp** | 4 + Enterprise | да (Free) | 45 €/мес за workspace | нет | нет | **да** (17 строк) | **да** («Find my plan», 5 вопросов) | нет, AI-кредиты внутри |
| **Tidio** | 5 (Free → Premium) | да | $24.17/мес | «2 месяца бесплатно» | **да** (3 слайдера: диалоги / Lyro / Flows) | **да** (~80 строк) | нет | **да**: Lyro $32.50, Flows $24.17, no-branding $16.67 |
| **Tawk.to** | **нет таблицы** | «100% free» | $29/мес снять брендинг; $1/час человек | — | — | — | — | да |
| **Chatbase** | 4 | нет (7 дней триала) | $32/мес | **−20%** + чипы «Save $96 yearly» | нет | **да** (кредиты / actions / procedures) | нет | **да**: auto-recharge, брендинг $1 188/год, агенты, storage |

![Тарифы Tidio: калькулятор и переключатель «AI + help desk / только AI»](screenshots/tidio-pricing.png)

![Страница «тарифов» Tawk.to — на самом деле манифест «Why is tawk.to free?»](screenshots/tawkto-pricing.png)

- **Freemium есть у трёх из четырёх** (Tawk бесплатен целиком). Наш freemium — 200
  уникальных диалогов — конкурентоспособен, но помнить надо: «бесплатно» у Tawk
  сильнее, и спорить с ним ценой нельзя (см. `docs/04-marketing/COMPETITORS.md`).
- **Единица биллинга — главный источник споров**: Crisp считает seats + AI-кредиты,
  Tidio — «billable conversations» (только там, где ответил человек), Chatbase —
  message credits + add-ons. У нас одна единица — «диалог», и это **проще всех**.
  Преимущество надо удержать и объяснить на `/pricing`.
- **Crisp и Chatbase дают «Best value» / «Popular»** — у нас уже есть бейдж
  «Рекомендуем» (`WIDGET_PLANS`, `popular: true`). Совпали.
- **Чего у нас нет:** годового переключателя со «Save», таблицы сравнения, квиза
  подбора, объяснения единицы биллинга в FAQ на самой странице.

---

## 3. Что мы заберём в UI

Приоритеты: **P0** — визуальные правки без нового бэкенда, **P1** — небольшие
компоненты, **P2** — структура лендинга.

### P0 — виджет

**1. Лаунчер 56 px и лёгкая тень.**
Сейчас 48 px, `box-shadow: 0 10px 30px rgba(0,0,0,.55)`. Рынок: 53–58 px, тень
`0 4px 8px rgba(0,0,0,.2)` (Chatbase, замерено в DOM).
Куда: `public/widget.js:471–479`. Предлагается `width/height: 56px`, тень
`0 6px 24px rgba(0,0,0,.18)` + hairline `1px var(--mw-line)`, halo-анимацию
оставить только на первом появлении (сейчас она пульсирует бесконечно и добавляет
«дешёвого» движения). Референс:
[chatbase-launcher-detail.png](screenshots/_detail/chatbase-launcher-detail.png).

**2. Бейдж нового сообщения.**
Как у Tawk.to
([tawkto-launcher-detail.png](screenshots/_detail/tawkto-launcher-detail.png)): счётчик
в правом верхнем углу, показывать, когда ответ пришёл при закрытой панели; цвет —
`primary` (`mono.` не вводит второй цвет), текст — `aria-label` «1 новое сообщение».
Куда: `public/widget.js` — `launcher.appendChild(badge)`, сброс при `open()`.

**3. Панель выше и мягче.**
`height: 450px` → `min(620px, calc(100vh - 120px))`, `border-radius: 16px → 20px`,
тень `0 24px 60px rgba(0,0,0,.55)` → `0 24px 80px rgba(0,0,0,.28)`.
Мобильный (`@media (max-width: 420px)`): bottom-sheet с радиусом `20px 20px 0 0` и
высотой `calc(100vh - 24px)`, как Chatbase (radius 20) и Tawk (radius 18).
Куда: `public/widget.js:488–493`, `643–646`.

**4. Шапка в две строки всегда.**
У Crisp шапка — лого + «Questions? Chat with us.» + подпись «Our team can also
help». У нас `.sub` есть, но скрыт (`display:none`, включается только при
`data-visible="1"`). Включать по умолчанию: `Имя · онлайн` / `обычно отвечаем за
минуту`. Это снимает главный вопрос «живой человек или робот».
Куда: `public/widget.js:505–507` + тексты в словаре `t('status')`.

**5. Быстрые ответы: 4 видимых, пилюли, выравнивание слева.**
Сейчас до 6 кнопок (`MAX_QUICK_REPLIES = 6`) — на 380 px это 3 ряда и «стена».
Оставить 6 в конфиге, но показывать 4 + «Ещё …»; стиль — как у Chatbase (chip с
бордером) или Tawk (outlined-пилюля), но выровнять по левому краю, как сообщение
бота, а не по центру.
Референс: [chatbase-widget-open-crop.png](screenshots/chatbase-widget-open-crop.png).

### P1 — виджет и страница тарифов

**6. Композер-пилюля с иконками.**
Crisp и Chatbase собирают всё в один контейнер: слева/справа иконки, справа круглая
send 36 px в primary. У нас input + mic + send стоят отдельными блоками.
Куда: `public/widget.js`, блок `.composer`.

**7. Полоса согласия над композером.**
Одна строка + крестик, как у Chatbase: «Отправляя сообщение, вы соглашаетесь с
[политикой конфиденциальности](/privacy)». Для клиник (персональные данные) это
обязательный элемент; ссылка уже есть — `/privacy`.
Референс: [chatbase-widget-open-crop.png](screenshots/chatbase-widget-open-crop.png).

**8. Teaser-бабл над лаунчером.**
Tawk.to показывает проактивное сообщение над кнопкой — это единственный способ
начать диалог без клика. Наш вариант: одно предложение, крестик, не чаще 1 раза за
сессию и через 8–12 секунд, **без автооткрытия панели** (почему — см. раздел 5).
Текст в бренд-голосе: «Подскажу цены и свободное время — спросите.»

**9. Тарифы: три лимита крупно + годовой переключатель.**
Над карточками — сегмент «Месяц / Год −20%» (Chatbase), внутри карточки — 3 цифры
(диалогов, сайтов, страниц БЗ) до списка фич. У нас `WIDGET_PLANS` уже содержит
`features`, но лимиты спрятаны в тексте.
Куда: `app/pricing/page.tsx`, `data/agent-packages.ts`.

**10. Таблица сравнения тарифов.**
Как у Crisp (17 строк) — не как у Tidio (80+). Ровно 10–12 строк: диалоги, сайты,
страницы БЗ, заявки в Telegram, запись/бронь, white-label, аналитика, API, SLA.
На мобильном — аккордеон по тарифам.
Куда: новый компонент на `app/pricing/page.tsx`.

**11. Квиз «Какой тариф нужен» (3 вопроса).**
Crisp: «Find my plan» → «How many team members…». Наш вариант: сайтов / диалогов в
месяц / нужна ли запись → рекомендация тарифа + CTA в Telegram. Дёшево и снимает
«дорого / непонятно».
Куда: `/pricing`, клиентский компонент, без нового API.

### P2 — лендинг

**12. Блок «жизненный цикл» из 4 шагов** (Chatbase: Build → Test → Deploy →
Optimize) на `/product`: «Обучите → Проверьте → Поставьте → Смотрите цифры». Хорошо
ложится на наши режимы `booking / lead / hotel / restaurant`.

**13. Полоса из 3 метрик** (Tidio: $66K+ / 75% / 300K+) — но только с нашими и
проверяемыми числами: «200 диалогов бесплатно», «ответ ≤ 10 сек», «24/7».

**14. Нумерованные секции** («01 / Проблема») — тонко, без крика; допустимо в
швейцарской сетке.

**15. Кликабельное демо в герое** (Tawk: «It's the real product»). У нас для этого
уже есть демо-страницы (`app/demo/*`) — стоит вынести один живой виджет с готовой
базой клиники прямо на главную.

---

## 4. Что мы заберём в функционал (топ-3)

### 1) Проактивные триггеры + teaser — «первый диалог без клика»

**У конкурентов:** Tidio Flows («increase conversions by 26% with contextual Flows»,
правила + «Visitors reached with Flows» в тарифах), Crisp «Chat triggers» (с тарифа
Mini), Chatbase «Outbound campaigns» (с Basic), Tawk «proactive greeting» (включён
на их же сайте).
**У нас:** нет. В `public/widget.js` нет ни `trigger`, ни `proactive`; виджет
реагирует только на клик.
**Как внедрить (минимальная версия):**

- конфиг: `triggers: [{ id, when: 'url' | 'delay' | 'scroll' | 'exit', value, message, quickReplies, once: 'session' | 'day' }]`
  в ответе `/api/widget/config` (рядом с `appearance`, `lib/widget-config.ts`);
- движок в `widget.js`: один `MutationObserver`-независимый таймер, дедуп по
  `sessionStorage` + `once`;
- события: `trigger_shown`, `trigger_clicked` в `widget_events` (`lib/widget-events.ts`);
- кабинет: таблица правил + превью (не больше 3 правил на тариф «Старт»);
- ограничение: **не более 1 проактивного сообщения за сессию, панель не
  открывается сама**.

**Эффект:** диалог начинается без клика — для клиники это «есть ли свободное время
завтра», для отеля — «нужен ли трансфер». Это тот рычаг, который у конкурентов уже
в тарифах, а у нас отсутствует как класс.

### 2) Песочница базы знаний — «проверить до публикации»

**У конкурентов:** Chatbase (playground + **test credits**: 200/500/1 000 в месяц,
шаг «02 Test: Run real customer scenarios before going live»), Crisp (шаг 3 «Test &
Deploy Workflow»), Tidio (AI Playground в футере и `Advanced Copilot` на Premium).
**У нас:** нет — клиент видит качество только в проде.

**Как внедрить:**

- кабинет, вкладка «Проверка»: 20 своих вопросов + 10 автосгенерированных из базы;
- ответы с цитатой источника; метка «не нашёл ответ» → кнопка «добавить страницу»;
- отчёт-ссылка для клиента: «консьерж ответил на 18 из 20, 2 пробела в БЗ»;
- лимит 20 прогонов в месяц на тариф «Старт», хранение результатов 30 дней;
- прогоны **не** пишутся в `widget_events` и не расходуют диалоги.

**Эффект:** снимает главный страх («он скажет неправильную цену») и даёт продающий
артефакт на демо. Технически переиспользует существующий маршрут
`/api/widget/chat` с флагом `test: true` и отдельным rate-limit.

### 3) Оценка диалога + лог «не ответил»

**У конкурентов:** Tidio («Automated satisfaction survey», «AI insights & CSAT»),
Chatbase (User feedback: positive/neutral/negative, conversation rating),
Tawk (👍 в композере).
**У нас:** `widget_events` пишет `open / message / booking`, оценки посетителя нет —
качество видно только по числу заявок.

**Как внедрить:**

- после 2-го ответа и/или при закрытии — одна строка: «Ответил по делу?» 👍 / 👎;
- 👎 → один необязательный вопрос «Что не хватило?» (3 варианта + текст);
- `POST /api/widget/feedback` (dialog_id, rating, reason, rate-limit + honeypot);
- в кабинете: «Доля 👎 < 10%», топ-5 причин, разрез по страницам/вопросам;
- алерт в Telegram при 👎 и при «не нашёл ответ» (`lib/telegram.ts` уже есть).

**Эффект:** доказуемое качество (для продления подписки), раннее обнаружение дрейфа
базы знаний, материал для кейсов — при стоимости «одна строка в виджете».

**Не сейчас (осознанно отложено):** WhatsApp/Instagram/Messenger-каналы, голос и
телефония, тикеты/helpdesk, credit-based billing, A/B тесты промптов. Причина — это
либо другой продукт, либо требует команды поддержки, которой у клиники нет; наш
дифференциатор — ниша и запись, а не «ещё один омниканальный inbox».

---

## 5. Чего делать не надо

1. **Прятать цену за манифестом.** `/pricing` у Tawk.to редиректит на `/why-free`:
   17 687 символов текста, ноль тарифов; вместо цены — «$29/мес убрать брендинг» и
   «$1/час человек». Клиент уходит без цифры. У нас `/pricing` — всегда таблица.
   Скриншот: [`screenshots/tawkto-pricing.png`](screenshots/tawkto-pricing.png).
2. **Пустой первый экран чата.** Tawk.to: приветствие на дне 400×700 панели, ~2/3
   высоты пустые; конкуренты заполняют этот блок быстрыми ответами или меню.
   Скриншот: [`screenshots/tawkto-widget-open-crop.png`](screenshots/tawkto-widget-open-crop.png).
3. **Автооткрытие панели и агрессивный проактив.** У Tawk.to проактивные баблы и
   открытая панель перекрывают H1 и первый абзац, в том числе на странице тарифов,
   а поверх интерактивного демо висит подсказка «Psst, this is clickable…» с кнопкой
   «Got it». Мы берём teaser, но не автооткрытие: панель открывается только по клику.
4. **Cookie-баннер поверх контента.** Chatbase: карточка «This site uses cookies…»
   накрывает левый нижний угол страницы, а на `/pricing` — фичи первого тарифа.
   Если баннер есть, он не должен попадать в зону лаунчера (`bottom: 96px` +
   safe-area).
   Скриншоты: [`chatbase-pricing.png`](screenshots/chatbase-pricing.png),
   [`chatbase-widget-open.png`](screenshots/chatbase-widget-open.png).
5. **Пустая панель на старте.** Chatbase открывает iframe, который успевает
   отрисоваться позже клика: первый кадр — белое окно 400×765. У нас панель
   рисуется сразу (Shadow DOM) — это надо сохранить и не переезжать на тяжёлый iframe.
6. **Фото-хедеры, градиенты, маскоты, эмодзи в приветствии.** Tidio — синее фото
   людей в шапке и «Hi there! 👋»; Chatbase — синяя текстура на пол-экрана; Crisp —
   мультяшный пейзаж; Tawk — попугай в логотипе. Это работает на их аудиторию, но
   прямо противоречит `docs/BRAND_GUIDELINES.md` («один цвет», «если сомневаетесь —
   уберите», «Точка не восклицательный знак»).
7. **Матрица сравнения на 80+ строк и 5 тарифов,** где два — «Contact sales»
   (Tidio). На мобильном это нечитаемо. У нас 4 тарифа → максимум 12 строк, всё
   остальное — в FAQ.
8. **Кредиты и аддоны вместо понятной цены.** Chatbase: auto-recharge $40/1 000
   кредитов, storage $300 за 10 MB/год, снятие брендинга $1 188/год; Tidio:
   no-branding $16.67/мес. Наш оффер — GEL и одна единица «диалог»; не размывать
   его кредитами.
9. **Брендинг вендора в чужом виджете.** «POWERED BY LYRO AI AGENT», «Powered by
   tawk.to», «Powered by Chatbase», «Answers by hugo» — у Crisp это платная опция,
   у остальных это дефолт. У нас white-label уже есть — не добавлять никогда.
10. **Вращать ключевой глагол в H1** (Tawk: в DOM `empower`, на рендере `delight`).
    Это ломает SEO-сниппет и выглядит как крик. Мы не кричим.

---

## 6. Что у нас уже лучше — не потерять при редизайне

| | У нас | У них |
|---|---|---|
| Доступность | `aria-label` у лаунчера, close, send, mic; `:focus-visible` у всех интерактивных элементов (`widget.js:480–483`) | Tawk и Crisp — лаунчеры без доступного имени |
| Языки | RU / KA / EN в одном виджете, включая грузинский | грузинский не заявлен ни на одном из четырёх сайтов (Tawk — 10 языков без него, остальные en-first) |
| Ниша | 4 режима: `booking`, `lead`, `hotel`, `restaurant` | универсальный чат, ниша — контентом |
| White-label | бесплатно, без «Powered by» | платно (Crisp Plus, Chatbase $1 188/год) |
| Единица биллинга | один «диалог», определено в `docs/01-product/PRICING.md` | seats + кредиты + billable conversations + visitors |
| Исчерпание лимита | окно открывается, отвечает телефоном (`limit_exhausted`) | поведение виджета при исчерпании квоты не проверяли — у них это закрыто биллинговым кабинетом |
| Голос | micro-ввод есть | только Crisp и Chatbase |

---

## 7. Порядок внедрения

| # | Что | Тип | Эффект | Сложность | Когда |
|---|---|---|---|---|---|
| 1 | Лаунчер 56 px, тень, бейдж | UI | средний | S | 1 спринт |
| 2 | Панель 620 px, radius 20, мобайл-шит | UI | высокий | S | 1 спринт |
| 3 | Шапка в 2 строки, 4 быстрых ответа | UI | высокий | S | 1 спринт |
| 4 | Полоса согласия + композер-пилюля | UI | средний | S | 1–2 спринта |
| 5 | Триггеры + teaser | функционал | **высокий** | M | 2–3 спринта |
| 6 | Оценка диалога + лог «не ответил» | функционал | высокий | M | 2 спринта |
| 7 | Песочница БЗ | функционал | **высокий** | L | 3–4 спринта |
| 8 | Тарифы: переключатель, 3 лимита, таблица, квиз | UI | высокий | M | 2 спринта |
| 9 | Лендинг: жизненный цикл, 3 метрики, нумерация | UI | средний | M | по мере правок |

Правило: **P0-пункты 1–3 не требуют бэкенда** — их можно выпустить одной правкой
`public/widget.js` и проверить на `/demo/restaurant` и `/demo/hotel`.

---

## 8. Как пересобрать

```bash
npm run shots:competitors              # все четыре конкурента (~3 мин)
node scripts/competitor-shots.mjs crisp  # только Crisp (быстрая проверка)
```

Скрипт использует системный Chrome (`channel: 'chrome'`), поэтому `npx playwright
install` не нужен. Для каждой площадки он:

1. снимает главную (viewport + full page) и тарифы (viewport + full page);
2. ищет виджет по известным селекторам, а если не находит — кликает по координатам
   правого нижнего угла (так открывается Crisp, чей лаунчер живёт в iframe);
3. выгружает в `data/<id>.json` геометрию, computed styles, `box-shadow`, заголовки,
   метрики, карточки цен и текст страницы.

Особенности, которые стоит знать при повторном запуске:

- Tawk.to и Chatbase отдают панель в iframe — скриншот делается с задержкой 4 с,
  иначе в кадре пустое белое окно;
- размеры/цвета лаунчеров измерены по пикселям hero-скриншотов (`_detail/*launcher*`),
  потому что Tawk и Crisp прячут кнопку в iframe и не отдают computed style;
- сайты могут показывать A/B-варианты: у Tawk.to H1 отличается в DOM и на рендере.

---

## Приложение: файлы

| Площадка | Главная | Тарифы | Открытый виджет |
|---|---|---|---|
| Crisp | [`crisp-home-hero.png`](screenshots/crisp-home-hero.png), [`crisp-home-full.png`](screenshots/crisp-home-full.png) | [`crisp-pricing.png`](screenshots/crisp-pricing.png), [`crisp-pricing-full.png`](screenshots/crisp-pricing-full.png) | [`crisp-widget-open.png`](screenshots/crisp-widget-open.png), [`crisp-widget-open-crop.png`](screenshots/crisp-widget-open-crop.png) |
| Tidio | [`tidio-home-hero.png`](screenshots/tidio-home-hero.png), [`tidio-home-full.png`](screenshots/tidio-home-full.png) | [`tidio-pricing.png`](screenshots/tidio-pricing.png), [`tidio-pricing-full.png`](screenshots/tidio-pricing-full.png) | [`tidio-widget-open.png`](screenshots/tidio-widget-open.png) |
| Tawk.to | [`tawkto-home-hero.png`](screenshots/tawkto-home-hero.png), [`tawkto-home-full.png`](screenshots/tawkto-home-full.png) | [`tawkto-pricing.png`](screenshots/tawkto-pricing.png), [`tawkto-pricing-full.png`](screenshots/tawkto-pricing-full.png) | [`tawkto-widget-open.png`](screenshots/tawkto-widget-open.png), [`tawkto-widget-open-crop.png`](screenshots/tawkto-widget-open-crop.png) |
| Chatbase | [`chatbase-home-hero.png`](screenshots/chatbase-home-hero.png), [`chatbase-home-full.png`](screenshots/chatbase-home-full.png) | [`chatbase-pricing.png`](screenshots/chatbase-pricing.png), [`chatbase-pricing-full.png`](screenshots/chatbase-pricing-full.png) | [`chatbase-widget-open.png`](screenshots/chatbase-widget-open.png), [`chatbase-widget-open-crop.png`](screenshots/chatbase-widget-open-crop.png) |

Крупные планы: [`screenshots/_detail/`](screenshots/_detail/) — лаунчеры (×4) и
секции лендингов (по 2 на площадку). Текст страниц: `data/<id>-home.txt`,
`data/<id>-pricing.txt`. Сырые данные: `data/<id>.json`, `data/summary.json`.

## Связанные документы

- [Тарифы и лимиты](../01-product/PRICING.md)
- [Конкуренты и альтернативы](../04-marketing/COMPETITORS.md)
- [Бренд-система](../BRAND_GUIDELINES.md)
- [Обзор продукта](../01-product/OVERVIEW.md)
