# Pre-Flight — Checkout-модал маркетплейса (Liquid Glass)

**Дата:** 2026-11-05
**Роль:** Lead FinTech UI/UX & Payment Architect
**Фаза:** 0 — архитектура и UI-структура. **Код не писался, миграции не создавались, ничего не закоммичено.**
**Метод:** чтение `components/marketplace/*`, `app/api/marketplace/orders/route.ts`, `app/api/payments/blockbee/create/route.ts`, `lib/marketplace/*`, `lib/payments/*`, миграций `017/080/082/086`, `components/dashboard/crypto-checkout.tsx`, `docs/ui/GLASS.md`, `docs/ui/RULES.md`, тестов `marketplace*.test.mts`, `blockbee.test.mts`.

---

## 0. Вердикт в шесть строк

1. **Одна модалка, а не две.** Сейчас после «Купить» открывается второй диалог (`product-modal.tsx:253-288`). Для checkout это запрещено: два фокус-трапа конфликтуют (комментарий в самом файле, строки 26–34). Нужна одна поверхность со шагами `overview → checkout → invoice → done`.
2. **Две колонки на десктопе, один столбец на мобиле** со «липким» CTA. 960 px (`size="wide"`) уже есть.
3. **Крипта — не «перекинуть на BlockBee»**: hosted-checkout у BlockBee нет (`docs/BLOCKBEE_PAYMENTS.md:188`), адрес и QR рисуем сами. Текущий `/api/payments/blockbee/create` **не умеет агента** (SKU `agent` отклоняется, `lib/payments/sku.ts:69-70`). Нужен новый `POST /api/marketplace/orders/[id]/pay`.
4. **Карта — не рисуем форму.** Сейчас: ручной счёт/реквизиты (`provider='manual'`, выдача через админку — уже работает). Потом: Stripe Checkout (hosted). Paddle — если нужен MoR/VAT. СБП — не в этом продукте.
5. **Промокод — только серверный.** Фронтовый стаб допустим как превью, но сумму считает сервер. Минимум: allowlist в коде + миграция на 2 колонки. Полная таблица — когда кампаний станет больше одной.
6. **«2 клика» честно работают только для залогиненного**: каталог/заказ требуют сессию (`orders/route.ts:37-40`). Гест-чеккаут — отдельное решение (см. §8).

---

## 1. Что уже есть (факты, на которые опирается план)

| Слой | Что готово | Где |
|---|---|---|
| Заказ | `POST /api/marketplace/orders` — сессия, `productSlug` + `tier` (zod), цена из каталога, идемпотентность «открытый заказ» | `app/api/marketplace/orders/route.ts` |
| Журнал заказов | `marketplace_orders`: статусы `requested…granted`, `provider manual/blockbee/stripe`, `amount_usd`/`term_days` снапшот, `note` UNIQUE, партиальный UNIQUE на открытый заказ | `supabase/migrations/080_marketplace_entitlements.sql` |
| Книга выручки | `payments.plan='agent'` + `product_id`/`tier`, CHECK-и, индексы | `supabase/migrations/082_marketplace_billing.sql` |
| SKU агента | `resolveAgentPaymentSku`: live + active + `priceUsd>0` + `termDays>=1`, `allowUnavailable` для вебхука | `lib/marketplace/payments.ts` |
| Счёт | `payment_intents.product_id/tier` уже есть; токен счёта поддерживает `productId`, `tier`, **`orderId`**, `amountUsd` | `lib/payments/intents.ts`, `lib/payments/blockbee.ts:165-301` |
| Исполнение | `fulfillPaidSku` → `activateAgentPayment` → `grantMarketplaceOrder`: доступ, срок, книга, аудит, идемпотентность | `lib/payments/fulfill.ts:44-99`, `lib/marketplace/activate.ts:256-350` |
| Экран криптосчёта | QR/адрес/сумма/таймер/поллинг уже нарисованы (для тарифов) | `components/dashboard/crypto-checkout.tsx` |
| Витрина | карточка, модалка с 3 тарифами, `formatUsd`, `tierLimitRows`, `lowestPrice` | `components/marketplace/*`, `lib/marketplace/catalog-ui.ts` |

**Чего нет:**
- эндпоинта, который выставит счёт **на агента** (текущий create принимает только `planId` статического каталога);
- связи `marketplace_orders` ↔ `payment_intents` в момент выставления счёта (поле есть, но никто не пишет);
- метода `note` в `UpdateOrderPatch` (`lib/marketplace/orders.ts:419-432`) — заказ нельзя «переподписать» на note BlockBee;
- переиспользования счёта **на заказ**: `findReusableIntent` для `agent` всегда возвращает `null` (`intents.ts:268-274`), то есть каждый клик — новый forwarder-адрес и риск упереться в rate-limit 8/10 мин;
- промокодов (в репозитории нет ни строки `promo`);
- Stripe/Paddle (в коде только enum `provider='stripe'`).

---

## 2. UI/UX структура (Liquid Glass Checkout)

### 2.1. Точка входа и «2 клика»

Сегодня вся карточка — одна растянутая кнопка, открывающая превью (`product-card.tsx:122-127`). Превью → выбор тарифа → заявка = 3 клика до оплаты.

Предлагаю разделить интент:

- **тело карточки** (название, описание) — открывает `overview` (прежнее превью: описание, фичи, сравнение трёх тарифов);
- **CTA в футере карточки** — реальная кнопка `Купить`, открывает **сразу `checkout`** с преднастроенным тарифом (рекомендуемый = самый дешёвый назначенный; правило уже есть — `lowestPrice`, ноль не считается ценой).

Технически: overlay-кнопка на теле карточки + отдельная CTA с `relative z-10` (вложенная кнопка в кнопку невалидна; правило stretched target сохраняется). Выравнивание действия по нижнему краю уже соблюдено (`mt-auto pt-4`).

Итог: **клик 1** — `Купить` на карточке; **клик 2** — `Оплатить` в модалке → экран счёта. Выбор метода и промокод доступны на шаге checkout, не удлиняя путь.

### 2.2. Компоновка

```
┌──────────────────────────────────────────────────────────────────────┐
│  AX-дизайнер · Подключение                                     [×]   │
├──────────────────────────────────┬───────────────────────────────────┤
│ ЧТО ВЫ ПОКУПАЕТЕ                 │ СПОСОБ ОПЛАТЫ                     │
│                                  │  (•) USDT TRC20   ~1–3 мин        │
│ [icon] AX-дизайнер               │  ( ) Банковский перевод  ~1 день  │
│ Проверит, сможет ли агент…       │                                   │
│                                  │ Есть промокод? (свёрнуто)         │
│ Тариф (radio):                   │                                   │
│ [Standard $99][Mindful $249][SS] │ ───────────────────────────────── │
│ Доступ 30 дней                   │ Подытог                 $249      │
│                                  │ Скидка 50%             −$124.50   │
│ Что входит:                      │ К оплате                $124.50   │
│ Запусков в месяц: 5              │                                   │
│ Страниц за запуск: 20            │ [          Оплатить           ]   │
│ Артефакты: …                     │                                   │
│ Ещё 3 пункта ▾                   │ Активация автоматическая после    │
│                                  │ подтверждения сети. Чек — в кабинете│
└──────────────────────────────────┴───────────────────────────────────┘
```

- Контейнер — существующий `DevModeSurface` (`size="wide"`, `tone="glass"`, bottom-sheet на мобиле). Новый диалог не создаём.
- Левая колонка ≈ 55 %, правая ≈ 45 %. Правая — `flex flex-col`, CTA прижат `mt-auto pt-4` (правило Card Action Alignment, `RULES.md` §6.1).
- На `sm` (≥640) — одна колонка; CTA выносится в липкий футер внутри диалога (`sticky bottom-0` + `border-t`), чтобы кнопка не уезжала за `80vh`.
- Скроллится только тело диалога; шапка и футер с CTA — `shrink-0`.

**Почему две колонки, а не один столбец:** «что покупаю» и «сколько плачу» должны быть в одном кадре на десктопе (иначе возврат к деталям = скролл и потеря конверсии); при этом мобильный режим не должен показывать двухколоночную сетку — там одна колонка и sticky CTA. Один столбец 480 px (как `crypto-checkout.tsx`) подошёл бы для подписки на тариф, но для товара с лимитами и тремя тарифами он длиннее экрана.

### 2.3. Блоки и порядок

| Зона | Блок | Содержимое | Почему здесь |
|---|---|---|---|
| Шапка | Заголовок | `{agent} · Подключение` | контекст покупки |
| Левая | **Что покупаете** | иконка/название, 1–2 строки описания, переключатель тарифа, срок, 3 ключевых лимита, фичи (3 + «Ещё N») | клиент отвечает на «за что плачу» |
| Правая | **Способ оплаты** | радио-карточки: USDT TRC20, банковский перевод; подпись сети и скорость | метод первым — он определяет остальной сценарий |
| Правая | **Промокод** | ссылка «Есть промокод?» → поле + `Применить`; после успеха — чип `DENTAL50 · −50%` с `×` | свёрнуто, чтобы не удлинять форму |
| Правая | **Итоги** | Подытог / Скидка / К оплате; срок и лимиты не дублируются | цена рядом с CTA |
| Правая | **CTA** | `Оплатить` + микротекст активации | одно действие |
| Подвал | Доверие | «Оплата в USDT TRC20», «Доступ активируется автоматически», ссылка на возврат/оферту (нужно решение) | снимает страх |

Правило: в блоке «Что покупаете» **нет** цены — цена только в итогах, чтобы не было двух разных чисел.

### 2.4. «Что именно я покупаю»

Минимальный набор, который снимает вопросы до оплаты:

1. **Название товара** (RU/EN из `copy[lang]`), не slug.
2. **Тариф** — чипы `Standard / Mindful / Super Smart` с ценой; переключение допустимо только **до** выставления счёта (см. §3.6).
3. **Срок** — «Доступ 30 дней» (из `termDays`; `null` — «Бессрочный доступ»).
4. **Лимиты** — 2–3 строки из `tierLimitRows` (`Запусков в месяц`, `Страниц за запуск`, `Артефакты`), остальные — под раскрывашкой. Формулировки уже есть в `copy.ts` (`limits.*`).
5. **Фичи тарифа** — 3 + «Ещё N».
6. **Что произойдёт после оплаты** — «Доступ появится в „Мои агенты“ автоматически после подтверждения сети; обычно 1–3 минуты».

Чего в блоке быть не должно: «цена от» (это карточка каталога), версия продукта, технические поля (`agentId`), эмодзи.

### 2.5. Способы оплаты

Показываем **только реально доступные** методы (fail-closed, как в `create`):

| Метод | Статус | Как выглядит в модалке |
|---|---|---|
| **USDT TRC20 / USDC** (BlockBee) | есть инфраструктура, нужен новый эндпоинт | адрес, QR, точная сумма, сеть, таймер 30 мин, поллинг |
| **Банковский перевод** (ручной счёт) | работает через `provider='manual'` + админскую выдачу | реквизиты, номер заказа `MKT-…`, «оплатил» → статус «ждём подтверждения», SLA |
| **Карта** | нет интеграции | сейчас не показываем; после Stripe — hosted-redirect |
| **СБП** | требует РФ-эквайринга/юрлица | не показываем (и не рисуем серым «скоро») |

Доступность методов определяет сервер (`crypto: blockbeeConfigured()`, `bank: true`, `card: false`), а не хардкод в JSX: иначе модалка пообещает оплату, которой нет.

### 2.6. Шаги/состояния (машина)

```
overview ──Купить──► checkout ──Оплатить──► invoice ──вебхук/админ──► done
   ▲                    │  ▲                  │
   └──«Изменить»────────┘  └──смена тарифа────┘ (только с подтверждением)
```

| Состояние | Что на экране | Выход |
|---|---|---|
| `checkout` | сводка + метод + промо + итог + CTA | `Оплатить` |
| `submitting` | CTA `aria-busy`, поля disabled, спиннер | ответ API |
| `invoice` (crypto) | QR, адрес, `Копировать`, сумма, сеть, таймер, «Я оплатил» (ускоряет проверку) | поллинг → `done` |
| `invoice` (bank) | реквизиты, номер, срок подтверждения, «Я оплатил» | админская выдача → `done` |
| `done` | «Доступ активирован», срок, кнопка `Мои агенты` | закрыть |
| `auth` | «Войдите, чтобы оплатить» + `Войти` с `next` обратно в модалку | логин |
| `rate` | «Слишком много счетов, попробуйте через N мин» | повтор |
| `unavailable` | «Приём криптоплатежей не настроен» + выбор банка | смена метода |
| `price-changed` | «Цена обновилась: было $X, стало $Y» + `Пересчитать` | новый счёт |
| `error` | текст + `Повторить` (не терять введённый промокод) | повтор |

Важно: **ошибка не должна закрывать модалку**. Иначе клиент теряет промокод и выбор тарифа.

### 2.7. Промокод в UI

- Поле свёрнуто в ссылку «Есть промокод?» — 90 % покупателей его не имеют, а лишнее поле в чек-ауте стоит конверсии.
- Ввод → `Применить` → сервер (`POST /api/marketplace/orders/[id]/promo` или в составе `pay`), **не** локальная проверка.
- Валидно: строка `Подытог / Скидка −$X / К оплате $Y`, чип с кодом и `×`.
- Невалидно/истёк/не для этого тарифа: `role="alert"`, текст без раскрытия списка кодов.
- Если счёт уже выставлен — поле скрыто, скидка видна в итогах. Менять промокод после счёта = новый счёт (см. §3.6).

### 2.8. CTA и копирайт

- **`Оплатить`** (2 слова? — одно; RU) / **`Pay`** (EN). Вариант «Перейти к оплате» — **3 слова**, это нарушает `docs/ui/RULES.md` §1 и тест `tests/marketplace.test.mts:100-119`, который проверяет подписи из словаря. Если хочется сохранить смысл — `К оплате` (2 слова) или `Оплатить` + `sr-only` «агента X».
- Все прочие кнопки: `Применить`, `Изменить`, `Повторить`, `Копировать`/`Скопировано`, `Мои агенты` — ≤2 слов, `whitespace-nowrap`.
- Состояния CTA: `disabled` при `submitting`/невалидном промо; `aria-busy` при запросе.
- Микротекст под CTA: «Активация автоматическая после подтверждения сети. Чек и доступ — в кабинете». Для банка: «Доступ включим после подтверждения перевода, обычно в течение рабочего дня».

### 2.9. Поведение при повторном открытии

- Если у аккаунта есть **открытый заказ** на этот товар/тариф — модалка открывается сразу в `invoice` с тем же адресом/реквизитами (POST `/pay` идемпотентен), а не плодит новый счёт.
- Закрытие модалки на шаге `invoice` не отменяет счёт: адрес жив 30 минут; в «Мои агенты» заказ виден как «ожидает оплаты» (сейчас такого статуса в UI нет — нужно добавить).
- При истечении счёта — `expired`, кнопка `Новый счёт`.

---

## 3. Техническая реализация

### 3.1. Границы: что реально нужно дописать

```
UI: CheckoutModal (новый)          ─┐
API: POST /orders/[id]/pay         ─┤ → это новый код
     GET  /orders/[id]  (поллинг)  ─┘
Lib: lib/marketplace/checkout.ts   ─┐
     lib/marketplace/promos.ts     ─┼ → новый код
     orders.ts: + note/promo поля  ─┘
DB:  миграция 087 (2 колонки)      ─── новый код
Fix: fulfill → activateAgentPayment(orderId), guard cancelled/refunded
```

Всё остальное (токен, интент, вебхук, активация, книга, админка) уже написано и покрыто тестами.

### 3.2. Крипта: ответ на вопрос «просто вызвать текущий эндпоинт?»

**Нет.** Три причины:

1. `POST /api/payments/blockbee/create` принимает `{ planId }` и резолвит SKU синхронно (`resolvePaymentSku`); для `agent` он возвращает `null` → 503 «Оплата этого уровня пока не настроена» (`sku.ts:69-70`, роут `:111-124`). Агент резолвится асинхронно из БД (`resolveAgentPaymentSku`).
2. Нужна проверка владения заказом и его статуса — у `create` нет `orderId`.
3. Нужно связать заказ с счётом (`payment_intent_id`) и применить промокод — это часть транзакции checkout.

**Правильно:** новый `POST /api/marketplace/orders/[id]/pay`, тело `{ method: 'blockbee' | 'manual', promoCode?: string }`.

Последовательность для крипты:

```
1. session → account (401)
2. order = findOrderById(id); order.accountId === account.id (403/404)
3. status ∈ requested | pending_payment, иначе 409
4. sku = resolveAgentPaymentSku(order.productId, order.tier)   ← цена из БД, не из клиента
   null → 409 «товар недоступен» (live/active/price>0/termDays)
5. promo = resolvePromo(promoCode); amount = sku.amount - discount
6. blockbeeConfigured() → иначе 503 fail-closed
7. token = createPaymentToken({ accountId, planId:'agent',
        productId: sku.productId, tier: sku.tier,
        orderId: order.id, amountUsd: amount })
8. address = createBlockbeeAddress({ callbackUrl: pageUrl('/api/payments/blockbee/callback') + '?t=' + token })
9. intent = createPaymentIntent({ token, accountId, planId:'agent', productId, tier, coin, addressIn,
        amountUsd: amount })
10. updateMarketplaceOrder(order.id, { status:'pending_payment', provider:'blockbee',
        amountUsd: amount, paymentIntentId: intent.id, /* promo_code, discount_usd */ })
11. response: { ok, orderId, method:'blockbee', address, qr, asset, network, amountUsd, discountUsd,
        expiresAt, coin }
```

Ответ — как у `create`: `amountUsd` в стейбле 1:1 (`usdToStable`), `asset/network` из `TICKER_LABELS`, `expiresAt` +30 мин, `cache-control: no-store`.

**Вебхук уже умеет агента**: `parsePaymentToken` → `resolveSkuForClaims` → `fulfillPaidSku` → `activateAgentPayment` → `grantMarketplaceOrder`. Деньги доходят до доступа и до книги `payments` (`plan='agent'`, 082). Не хватает только «продавца» счёта.

### 3.3. Карта: три варианта, рекомендация

| Вариант | Что это | Плюс | Минус | Когда |
|---|---|---|---|---|
| **A. Ручной счёт / реквизиты (сейчас)** | заказ `pending_payment`, `provider='manual'`, реквизиты + номер, админ подтверждает и выдаёт | 0 интеграций, работает сегодня (админский grant уже есть) | ручной труд, SLA, конверсия ниже | **сейчас** |
| **B. Stripe Checkout (hosted)** | редирект на страницу Stripe, вебхук `checkout.session.completed` → выдача по `metadata.orderId` | карты, Apple/Google Pay, 3DS, возвраты, без PCI-поля у нас | KYC, аккаунт, ~2–3 дня, 2.9 % + $0.30 | следующий шаг |
| **C. Paddle (MoR)** | Paddle — продавец, сам считает VAT; ~5 % | налоги/чеки на них, проще для EU | дороже, approval, меньше контроля | если пойдём в EU-масс |

**Рекомендация:** A сейчас → B при первом спросе на карту. C — только если появится требование VAT/MoR. **Никогда не рисуем поля карты сами** (это PCI SAQ D, а не A).

Технические правки под Stripe (когда дойдём), чтобы не переделывать: `provider='stripe'` уже в enum; `fulfillPaidSku` расширить с `'blockbee'` до `'blockbee' | 'stripe'`; идемпотентность — `payments.note = 'Stripe payment <session_id>'`; источник истины — `metadata.orderId` (не строка SKU); при `expired`/`cancelled` заказе — не выдавать, уведомить админа.

**СБП** — не подключаем: нужен российский эквайринг и юрлицо; обещать нельзя.

### 3.4. Параметры `productSlug` и `tier`

- Передаются **один раз** — при создании заказа: `POST /api/marketplace/orders { productSlug, tier }` (схема уже есть, `tier` — enum, `.strict()` стоит добавить).
- `amountUsd` клиент **не присылает никогда** — цена берётся из каталога на сервере (уже так).
- На `pay` — только `orderId` (из URL) + `method` + `promoCode`. Никаких `productSlug`/`tier` в теле `pay`: иначе можно подменить товар при оплате.
- Промокод — отдельным полем, не в `note` (у `note` роль ключа идемпотентности).
- Признак «товар недоступен» — 409, а не 400: клиент просит валидный товар, просто он снят с продажи.

### 3.5. Связка «заказ ↔ счёт ↔ вебхук» (главная дырка)

Вебхук ищет заказ **по `note`** (`activateAgentPayment` → `findOrderByNote`, `activate.ts:287`), а ключ идемпотентности в книге — `BlockBee payment <address>` (`paymentNote`). Заказ создаётся раньше адреса, значит его `note` такой быть не может, а `UpdateOrderPatch` **не умеет менять `note`**.

Два способа закрыть:

- **A (предпочтительно):** токен уже несёт `orderId` (`blockbee.ts:176-177,207`), а `fulfillPaidSku` его принимает (`fulfill.ts:23`), но `activateAgentPayment` не использует. Доработать: передать `orderId` в `activateAgentPayment`, найти заказ по id, сверить `accountId/productId/tier` с токеном, при расхождении — в аудит и не выдавать; fallback на `note` для старых токенов.
- **B (вспомогательно):** добавить `note` в `UpdateOrderPatch` и переподписывать заказ на `paymentNote('blockbee', address)` после создания адреса.

Рекомендую A + B как страховку: A даёт точную связку, B — совместимость с уже существующей логикой поиска по note.

### 3.6. Идемпотентность, смена тарифа и защита от двойной оплаты

- **Повторный `pay`** на тот же заказ возвращает тот же счёт: сначала ищем открытый интент по `order.payment_intent_id` (не по `plan='agent'`!), проверяем `status='open'` и остаток >10 мин — иначе создаём новый. `findReusableIntent` для агента специально отключён (`intents.ts:268-274`), поэтому нужен **per-order** reuse. Без этого каждый клик по «Оплатить» плодит адреса и упирается в 8/10 мин.
- **Смена тарифа после выставления счёта** — опасный кейс: старый адрес остаётся оплачиваемым, и клиент может заплатить дважды. Правило: после `invoice` тариф и промокод **заморожены**; «Изменить» = подтверждение → отменить заказ (`cancelled`), закрыть интент (`closeIntent(...,'expired')`), создать новый. Но `activateAgentPayment` сейчас **не проверяет `cancelled`** и выдаст доступ по оплаченному старому адресу. Нужен guard: `cancelled|refunded|expired` → не выдавать, писать в аудит, уведомлять админа (деньги вернуть вручную).
- **Гонка цены**: `pay` резолвит цену заново. Если она отличается от снапшота заказа — обновить заказ и вернуть `409 PRICE_CHANGED` с новой ценой, UI показывает `Пересчитать`. Не списывать молча другую сумму.
- **Rate limit**: на `pay` — как у `create` (8/10 мин), плюс существующий 20/час на заказы. Ответ 429 с `retry-after` в минутах.
- **Промокод** применяется на сервере один раз на заказ и сохраняется в заказе; повторный `pay` не пересчитывает скидку.

### 3.7. Поллинг и восстановление

- `GET /api/marketplace/orders/[id]` (сессия, владелец) → `{ status, tier, amountUsd, termDays, expiresAt, install: {status, expiresAt} | null }`.
- Модалка поллит 5–10 с, пока открыт `invoice`; при `granted` → `done`.
- Нельзя верить браузеру («я оплатил» — только триггер проверки, не факт): образец — `crypto-checkout.tsx` («модалка не доверяет браузеру статус», тест `blockbee.test.mts:482`).
- Таймер истечения — из `expiresAt` сервера, не локальный.

### 3.8. Изменения данных (миграция 087, минимальная)

```sql
alter table public.marketplace_orders
  add column if not exists promo_code text,
  add column if not exists discount_usd numeric(10,2) not null default 0
    check (discount_usd >= 0);
create index if not exists marketplace_orders_promo_idx
  on public.marketplace_orders (promo_code) where promo_code is not null;
```

- `provider='manual'` и `provider_payment_id` уже есть — номер ручного счёта (`MKT-…`) можно писать в `provider_payment_id`, отдельная колонка не нужна.
- Полная таблица `promo_codes` — **не сейчас** (§5).
- `payment_intents` менять не нужно: `product_id`, `tier` есть (082).

---

## 4. Компоненты и стили

### 4.1. Новые компоненты

| Компонент | Файл (предложение) | Ответственность |
|---|---|---|
| `MarketplaceCheckoutModal` | `components/marketplace/checkout-modal.tsx` | шаг-машина, один диалог, загрузка/ошибки, восстановление счёта |
| `CheckoutSummary` | `components/marketplace/checkout-summary.tsx` | «что покупаете»: имя, тариф-чипы, срок, лимиты, фичи |
| `PaymentMethodSelector` | `components/marketplace/payment-method-selector.tsx` | `role="radiogroup"`, список из возможностей сервера |
| `PromoCodeField` | `components/marketplace/promo-code-field.tsx` | ввод, `Применить`, чип, `aria-live`, удаление |
| `OrderTotals` | `components/marketplace/order-totals.tsx` | подытог/скидка/к оплате, `tabular-nums` |
| `CryptoInvoicePanel` | `components/payments/crypto-invoice-panel.tsx` | QR, адрес, `Копировать`, сеть, таймер (presentational; поллинг — в хуке) |
| `BankInvoicePanel` | `components/marketplace/bank-invoice-panel.tsx` | реквизиты, номер, «оплатил», SLA |
| `useMarketplaceCheckout` | `components/marketplace/use-checkout.ts` | клиентская машина состояний + fetch, тестируемая без DOM |

Переиспользуем: `DevModeSurface` (оболочка), `formatUsd`/`tierLimitRows`/`orderedTiers` (`catalog-ui.ts`), `productLocaleCopy`, `CopyButton` (из dashboard-компонентов, если экспортируется; иначе вынести), `paymentQrDataUri` на сервере.

Словарь: новые ключи в `components/marketplace/copy.ts` → `checkout: {…}` для RU и EN **синхронно** (EN-паритет проверяется `tests/en-pages.test.mts`; подписи кнопок — `tests/marketplace.test.mts:100-119`).

### 4.2. Glass: дорого, но без тормозов

- **Одна стеклянная поверхность на экран** — сам диалог. `DevModeSurface` `tone="glass"` уже делает правильно: плотная подложка `--agentos-card` 0.92 + слой `.glass-panel` (иначе текст страницы просвечивал сквозь тарифы). Второй `GlassPanel` внутри — запрещено (`GLASS.md` §3, «одно поле на экран»; диалог — исключение как слой, §6).
- Внутри — **матовая бумага**: `bg-agentos-card/bg/soft`, `border-agentos-line`. Никаких `backdrop-blur-*`, градиентов, цветных теней, «гало».
- **Один `backdrop-filter`** на весь экран. Не ставить blur на скролл-контейнер (`overflow-y-auto`) — это самый дорогой сценарий на мобиле (перерисовка размытия на каждый кадр).
- Анимация только `opacity` 150–220 мс (оболочка уже так умеет); никаких layout/height-анимаций на шагах — контент меняется мгновенно, скролл сбрасывается в начало через `ref`.
- QR — серверный data-URI SVG (`lib/payments/qr.ts` уже рисует белый фон), поэтому контейнеру **не нужен** `bg-white` (в `crypto-checkout.tsx:448` это исторический долг). Обёртка — `rounded-agentos border border-agentos-line bg-agentos-card p-3`, ограничение `w-[min(200px,38dvh)]`.
- Деградация: без `backdrop-filter`/при `prefers-reduced-transparency` панель матовая (уже в CSS); при `prefers-reduced-motion` кромка замирает, переходы 0.
- Тёмная тема: подложка 0.92 от `--agentos-card` даёт читаемость; текст — `ink/muted/subtle`; статус оплаты — `upText` + иконка, **не** зелёная кнопка.

### 4.3. Палитра и масштаб

- Только токены `agentos.*`; никаких HEX/rgb/`text-white` на `bg-agentos-ink` (в тёмной теме ink светлый → `text-agentos-inverseInk`).
- Кегли — ролевые (`text-ui`, `text-small`, `text-meta`, `text-h3`, `text-eyebrow`). **Не копировать** `text-[13px]`/`rounded-[8px]` из `crypto-checkout.tsx`: `check:design` — ратчет, новые arbitrary-значения валят CI.
- Кнопки — `whitespace-nowrap`, hover/focus-visible/disabled, фокус 2 px ring + offset 2.
- Иконки — `lucide-react` 16/20, `strokeWidth 1.8`, декоративные `aria-hidden`; эмодзи запрещены.

### 4.4. Доступность и мобильный режим

- Диалог: `Dialog.Title`/`Description` (есть в `DevModeSurface`), фокус-трап Radix, Esc, возврат фокуса.
- Смена шага: перевод фокуса на заголовок шага, объявление через `aria-live="polite"` (статус оплаты, ошибка промокода).
- Методы — `role="radiogroup"`/`radio` (паттерн уже в `crypto-checkout.tsx:341-374`).
- 375 px: одна колонка, CTA в липком футере, ничего не наезжает, нет горизонтального скролла; проверка в обеих темах.
- `prefers-reduced-motion` — без сдвигов.

---

## 5. Промокоды

### 5.1. Почему «фронтовый стаб» — не решение

Сценарий «ввели DENTAL50 → фронт посчитал 50 % → передал новую сумму» ломается на трёх местах:

1. **Сумма — деньги.** Клиент шлёт `amountUsd`; если сервер её принимает, цену можно подставить любую. Если не принимает — фронтовая скидка ничего не меняет в счёте и в вебхуке (там сверка с `intent.amountUsd`), и клиент заплатит полную цену, думая, что получил скидку. Хуже: он заплатит 50 %, а сверка сочтёт это `underpaid`.
2. **Нет следа.** Нельзя ответить «почему у него $49.50», нельзя посчитать кампанию, нельзя ограничить злоупотребление.
3. **Код утекает.** DENTAL50 разойдётся по чатам за день; без счётчика использований и срока это бесконтрольная скидка.

### 5.2. Рекомендуемая схема (MVP, ~0.5 дня)

- `lib/marketplace/promos.ts` — allowlist в коде: `{ code, percent, tiers?: MarketplaceTier[], validUntil?, maxUsesPerAccount?, label }`, нормализация `trim().toUpperCase()`.
- Применение **только** в `pay`: `resolvePromo(code)` → `discount = round(price * percent / 100)`, `amount = max(0, price - discount)`. Скидка 100 % (бесплатный доступ) — отдельное решение: выдаётся без платежа через админку, а не через крипто-счёт на $0.
- Заказ хранит `promo_code`, `discount_usd` (миграция 087) — этого достаточно для аудита, поддержки и отчёта «сколько дали скидок».
- Лимит: `maxUsesPerAccount` считается по `marketplace_orders` с этим кодом и `status in (paid, granted, pending_payment)`.
- Промокод не влияет на `termDays`, не продлевает срок, не применяется к уже оплаченному заказу.
- Истёкший код → 422 с кодом `PROMO_EXPIRED` (UI: «Код истёк»).

**Почему без таблицы:** одна кампания (DENTAL50), нет партнёрских кодов, нет пулов. Таблица `promo_codes` оправдана, когда появится хотя бы одно из: >3 активных кодов, лимит на общее число использований, разные скидки по тарифам, партнёрская атрибуция, A/B. Тогда — миграция на таблицу + перенос allowlist.

---

## 6. Схема потока данных

```
[Карточка агента]
   │ клик 1: «Купить» (footer CTA) ИЛИ тело карточки → overview
   ▼
[MarketplaceCheckoutModal]  ── шаг overview → «Купить» выбранного тарифа
   │
   │ POST /api/marketplace/orders { productSlug, tier }
   │   └─ 401 → auth-состояние; 429 → retry; 409 «не подключён к исполнению»
   │   └─ ответ: order { id, status:'requested', amountUsd, termDays }
   ▼
[шаг checkout]  сводка + метод + (промокод) + итог
   │ клик 2: «Оплатить»
   │
   ├── method=blockbee:
   │      POST /api/marketplace/orders/[id]/pay { method:'blockbee', promoCode? }
   │        ├─ resolveAgentPaymentSku (live, price, term)
   │        ├─ promo → amount
   │        ├─ createPaymentToken(orderId, productId, tier, amount)
   │        ├─ createBlockbeeAddress → address
   │        ├─ createPaymentIntent(productId, tier, amount)
   │        └─ updateOrder(pending_payment, provider, paymentIntentId, promo)
   │      → ответ { address, qr, amountUsd, asset, network, expiresAt }
   │      → шаг invoice: QR/адрес/сумма/таймер; поллинг GET /orders/[id]
   │            ↳ BlockBee webhook (RSA) → fulfillPaidSku → activateAgentPayment
   │              → grantMarketplaceOrder → install + payments(plan='agent') + audit
   │      → polling видит granted → шаг done
   │
   ├── method=manual:
   │      POST /orders/[id]/pay { method:'manual', promoCode? }
   │        ├─ order pending_payment, provider manual, provider_payment_id = 'MKT-…'
   │        └─ уведомление админу (Telegram/почта)
   │      → шаг invoice: реквизиты + номер + «оплатил»
   │      → админ: POST /api/admin/marketplace/orders/[id]/grant (уже есть)
   │      → polling видит granted → done
   │
   └── method=stripe (позже):
          POST /pay → Checkout Session { metadata.orderId } → redirect
          → Stripe webhook checkout.session.completed → fulfillPaidSku(provider='stripe')
          → return_url с ?checkout=success → модалка спрашивает GET /orders/[id]
```

---

## 7. Оценка, риски, что сломается в тестах

### 7.1. Фазы

| Фаза | Что | Дни |
|---|---|---|
| 0 | Решения из §8 (карта, гость, промо-политика, валюта/срок) | 0.5 |
| 1 | Backend: `pay`, per-order reuse, `orderId` в fulfill, guard `cancelled`, `GET /orders/[id]`, `note` в patch | 1.5–2 |
| 2 | UI: одна модалка со шагами, сводка, методы, промо, итоги, invoice-панели, копирайт RU/EN | 1.5–2 |
| 3 | Ручной счёт (банк): реквизиты, номер, уведомление админу, статус «ожидает оплаты» в «Мои агенты» | 0.5–1 |
| 4 | Промокод: allowlist + миграция 087 + тесты | 0.5 |
| 5 | Stripe Checkout (позже, отдельно) | 2–3 + KYC |

**MVP (крипта + банк + промо):** ~4.5–6.5 инженерных дней. Тесты и обе темы — внутри фаз.

### 7.2. Риски

| Риск | Влияние | Снижение |
|---|---|---|
| **Двойная оплата при смене тарифа/промокода** после выставления счёта | высокое (деньги) | заморозка тарифа/промо на `invoice`; отмена заказа + closeIntent; guard `cancelled/refunded/expired` в `activateAgentPayment`; уведомление админа |
| Вебхук не находит заказ (note ≠ address) | высокое | `orderId` в токене как основной ключ (A) + `note` в patch (B) |
| Каждый клик плодит адрес → 429 | среднее | per-order reuse интента; кнопка `Оплатить` идемпотентна |
| Цена изменилась между заказом и счётом | среднее | пересчёт на `pay` + `409 PRICE_CHANGED` с подтверждением |
| Карта обещана, а её нет | репутация | методы — только реально доступные; `card` появится вместе со Stripe |
| `check:design` / `check:buttons` / EN-паритет | CI красный | ролевые кегли, подписи ≤2 слов, ключи RU+EN в одном коммите |
| Существующие тесты: `blockbee.test.mts` пинит `crypto-checkout.tsx` и `/api/payments/blockbee/create` | среднее | не менять старый компонент/роут; новый код — отдельные файлы; при правке — править тест осознанно |
| `marketplace_orders` с `note` UNIQUE | низкое | не переиспользовать `note` под промокод/реквизиты |

### 7.3. Definition of Done

- Одна модалка, шаги `overview → checkout → invoice → done`, без второго `Dialog`.
- Крипта: адрес/QR/сумма/таймер, повторный `pay` отдаёт тот же счёт, вебхук выдаёт доступ и пишет `payments.plan='agent'`.
- Банк: реквизиты + номер, админская выдача, статус в «Мои агенты».
- Промокод: серверная проверка, скидка в заказе, невалидный код не ломает форму.
- «2 клика» для залогиненного; `auth`-состояние с возвратом.
- Обе темы, 375/1280, reduced motion/transparency; `typecheck`, `check:buttons`, `check:design`, `test` зелёные; EN-копия на месте.
- Документы: этот файл + `ARCHITECTURE.md` (поток оплаты) + `docs/ui/COMPONENTS.md` (новые компоненты).

---

## 8. Открытые вопросы (блокируют код)

1. **Карта сейчас или потом?** A) только крипта + ручной перевод (MVP, 0 интеграций); B) сразу Stripe (KYC, +2–3 дня); C) Paddle (MoR/VAT, ~5 %). Мой выбор — A, Stripe — следующей фазой.
2. **Гость или логин?** «2 клика» честно работают только с сессией. Гест-чеккаут (email + magic-link, владение заказом по подписанной ссылке) — это +2–3 дня и новая модель доступа к заказу. Показываем ли мы цену/CTA гостю с редиректом в логин, или скрываем покупку до входа?
3. **Промокоды:** allowlist + 2 колонки (рекомендую) или сразу таблица с лимитами/партнёрской атрибуцией? Кто владелец кодов и правила кампаний (срок, лимит на аккаунт, исключения по тарифам)?
4. **Деньги и срок:** показываем только USD или для банка ещё и GEL-эквивалент (курс `MONO_GEL_PER_USD` — только отображение; кто несёт курсовой риск)? И «Доступ 30 дней» — разовая покупка на 30 дней или автопродление? Сейчас схема — разовая (`termDays`, без автосписания); модалка не должна намекать на подписку.

---

## 9. Связанные документы

- `docs/BLOCKBEE_PAYMENTS.md` — «нет hosted-checkout, экран рисуем сами».
- `docs/ui/GLASS.md` §3, §6 — бюджет стекла и где можно.
- `docs/ui/RULES.md` §1, §2, §6.1 — кнопки, токены, выравнивание CTA.
- `.arch-notes/2026-11-05-marketplace-scale-preflight.md` — контекст витрины и цен.
- `supabase/migrations/080_marketplace_entitlements.sql`, `082_marketplace_billing.sql`, `086_marketplace_prices.sql`.
