# Контент-план блога · октябрь–ноябрь 2026

**Статус:** 10 статей этого плана опубликованы (`active`) плюс 5 статей AEO-кластера; всего в блоге 22; страницы и перелинковка проверены на живом сервере.
**Машиночитаемый источник:** [`lib/blog-plan.ts`](../../lib/blog-plan.ts).
**Генератор:** [`scripts/generate-blog-plan.mts`](../../scripts/generate-blog-plan.mts).
**Quality gate:** [`lib/blog-quality.ts`](../../lib/blog-quality.ts).
**Проверка плана:** `npx tsx scripts/check-blog-plan.mts`.

## Текущее состояние блога

На момент планирования — 7 статей: 1 RU (344 слова) и 6 EN (1 075–1 312 слов).
Три EN-статьи добавлены параллельной сессией уже после первого аудита:

- `ai-concierge-cost-2026` — общая цена AI-консьержа;
- `ai-receptionist-vs-answering-service` — сравнение с answering service;
- `ai-concierge-guardrails-clinics-hotels` — guardrails и compliance.

Из-за этого две темы из первой версии плана сняты, чтобы не каннибализировать
запросы: «AI Receptionist Cost for Dental Clinics» (дубль общего материала о
цене) и «After-Hours Patient Inquiries» (пересечение с answering service).
Их роль закрывают уже опубликованные статьи — новые материалы на них ссылаются.

## Состав плана

**10 новых статей** (6 RU + 4 EN) и **4 апгрейда** существующих. После
генерации и публикации в блоге будет 17 статей из этого плана; вместе с
AEO-кластером — 22.

| # | Яз | Ниша | Slug | Главный запрос | Тип | Слов |
|---|---|---|---|---|---|---|
| 1 | RU | cross | `ai-concierge-price-georgia` | сколько стоит ai консьерж | new | 1200–1600 |
| 2 | RU | dental | `klinika-teryayet-zayavki` | клиника теряет пациентов | new | 1200–1600 |
| 3 | RU | hotel | `otel-pryamye-broni` | как вернуть гостей с booking com | new | 1200–1600 |
| 4 | RU | cross | `kak-vybrat-ai-chat` | вопросы подрядчику перед покупкой ai чата | new | 1200–1600 |
| 5 | RU | saas | `saas-kvalifikaciya-lidov` | квалификация лидов saas | new | 1200–1600 |
| 6 | RU | cross | `zayavki-nochyu` | как не терять клиентов в нерабочее время | new | 1000–1400 |
| 7 | EN | hotel | `hotel-ai-concierge-upsell` | hotel ai concierge | new | 1100–1500 |
| 8 | EN | saas | `saas-ai-concierge-roi` | ai concierge roi saas | new | 1200–1600 |
| 9 | EN | cross | `ai-chatbot-vs-contact-form-vs-phone` | ai chatbot vs contact form | new | 1100–1500 |
| 10 | EN | cross | `how-to-choose-ai-concierge-vendor` | how to choose ai concierge | new | 1200–1600 |
| 11 | RU | cross | `how-much-does-website-cost-tbilisi` | сайт тбилиси | upgrade | 1100–1400 |
| 12 | EN | dental | `missed-calls-dental-clinic-ai-receptionist` | missed calls dental clinic | upgrade | 1200–1500 |
| 13 | EN | hotel | `direct-bookings-vs-booking-com-hotel-commission-ai` | booking com commission | upgrade | 1200–1500 |
| 14 | EN | saas | `ai-concierge-saas-vs-chatbot` | ai concierge saas | upgrade | 1200–1500 |

Апгрейды не перезаписываются генератором автоматически: slug занят активной
статьёй, и запись черновика сняла бы её с сайта. Их обновляем отдельно, после
вычитки, сохраняя `active`.

## Результат: опубликовано (27.10.2026)

Все 10 статей опубликованы (`active`) и прошли quality gate. В блоге 17
`active`, черновиков нет. Страницы открываются, H1 совпадает с title, индексы
`/blog/` и `/en/blog/` содержат все статьи, внутренние ссылки отвечают 200.

| Slug | Яз | Слов | H2 | Источники | Внутр. ссылки | Демо | Keyword H1/абзац/H2 |
|---|---|---|---|---|---|---|---|
| `ai-concierge-price-georgia` | ru | 1 346 | 8 | 3 | 3 | ✓ | ✓/✓/✓ |
| `klinika-teryayet-zayavki` | ru | 1 022 | 10 | 4 | 3 | ✓ | ✓/✓/✓ |
| `otel-pryamye-broni` | ru | 1 242 | 9 | 3 | 2 | ✓ | ✓/✓/✓ |
| `kak-vybrat-ai-chat` | ru | 1 298 | 8 | 3 | 3 | ✓ | ✓/✓/✓ |
| `saas-kvalifikaciya-lidov` | ru | 1 155 | 8 | 4 | 2 | ✓ | ✓/✓/✓ |
| `zayavki-nochyu` | ru | 1 084 | 8 | 3 | 3 | ✓ | ✓/✓/✓ |
| `hotel-ai-concierge-upsell` | en | 1 254 | 7 | 3 | 4 | ✓ | ✓/✓/✓ |
| `saas-ai-concierge-roi` | en | 1 177 | 7 | 4 | 4 | ✓ | ✓/✓/✓ |
| `ai-chatbot-vs-contact-form-vs-phone` | en | 1 359 | 8 | 3 | 4 | ✓ | ✓/✓/✓ |
| `how-to-choose-ai-concierge-vendor` | en | 1 405 | 8 | 3 | 4 | ✓ | ✓/✓/✓ |

Проверка: `npx tsx scripts/verify-blog-drafts.mts` (до публикации) и
`tmp-verify-public.mjs` (после). Отчёт генерации: `tmp-blog-generation-report.json`.
Единственное предупреждение — у `klinika-teryayet-zayavki` 10 H2 вместо 8.

На проде `mono-79im.onrender.com` проверено: все 10 статей отвечают 200, H1
совпадает, `/blog/` и `/en/blog/` содержат ссылки на новые материалы.
Sitemap на проде пока без новых URL: он объявлен `force-static` и обновится
после ближайшего деплоя; сами страницы уже доступны через ISR (60 с).

Внутренние ссылки нормализованы к trailingSlash-форме (`/pricing/`, `/audit/`),
поэтому 308-редиректов в текстах нет. Sitemap в проде объявлен `force-static`:
новые URL попадут в него после ближайшей сборки/деплоя, страницы при этом уже
доступны через ISR (60 с).

## Факт-пак

Правило: каждый внешний факт — со ссылкой; вендорские исследования помечаются
как вендорские; оценки — как оценки. Выдуманные цифры, исследования и клиенты
запрещены. Генератор проверяет, что минимум два факта из пакета реально
процитированы ссылками.

| Факт | Источник | Тип |
|---|---|---|
| 42 часа средний ответ на веб-лид; 23% не ответили; ответ в час ≈ 7x шанс квалификации | [HBR, 2011](https://hbr.org/2011/03/the-short-life-of-online-sales-leads) | study |
| 100x шанс дозвониться и 21x шанс квалификации при звонке за 5 минут вместо 30 | [Oldroyd / InsideSales, 2007](https://www.onecavo.com/wp-content/uploads/2015/11/MIT-InsideSales.com_Lead-Response-Management.pdf) | study |
| 8x конверсия за 5 минут; 77% лидов без ответа; <1% звонков в первые 5 минут | [XANT, 2021](https://www.insidesales.com/wp-content/uploads/2021/02/infographic_LeadRespMgmt2021.pdf) | vendor |
| 7% из 433 B2B SaaS ответили за 5 минут; 55% — за 5 рабочих дней | [Drift, 2017](https://www.salesloft.com/resources/blog/lead-response-survey) | vendor |
| 82% ждут «мгновенного» ответа, а мгновенно — это ≤10 минут | [HubSpot, 2018](https://blog.hubspot.com/sales/live-chat-go-to-market-flaw) | vendor |
| 31% записей на приём в стоматологии пропускаются (14 066 карт) | [Cureus, 2023](https://doi.org/10.7759/cureus.47304) | study |
| Комиссия Booking.com зависит от договора; бенчмарк ~15% | [Booking Partner Help](https://partner.booking.com/en-gb/help/payments-payouts-invoices/invoices/understanding-your-commission) | official |
| 39% диалогов на сайте — вне рабочих часов | [Drift (цитата в Gartner)](https://gcom.pdo.aws.gartner.com/peer-community/post/some-really-interesting-insights-came-recent-drift-conversational-ai-research-month-statistic-stood-after-analysed-30million) | vendor |
| 45% лидов приходят вне рабочих часов | [Verse.ai](https://verse.ai/blog/what-is-speed-to-lead-improve-response-time/) | vendor |
| Тарифы $49/$99/$199, 200 бесплатных сообщений | [`data/agent-packages.ts`](../../data/agent-packages.ts) · [/pricing](/pricing) | official |

Осторожно: «78% покупают у первого ответившего» — нет первоисточника, в
статьях не используем (вместо него HBR 7x и XANT 8x).

## Кейсы и доказательства

1. **Демо** — `/demo/dental-house/` и `/demo/hotel/`: реальный сценарий
   «вопрос → цена → слот → заявка».
2. **Портфолио** — `/agents/work/sales-agent-b2b/` (квалификация B2B-лида),
   `/agents/work/support-furniture/` (поддержка).
3. **Разбор на цифрах** — прозрачные допущения (2 кресла, 60 звонков/нед,
   средний чек; 30 номеров, ADR 200 GEL, загрузка 60%) и пометка «пример
   расчёта, не данные клиента».
4. **Реальный кейс** — только если владелец даёт цифры и разрешение. Место под
   него в плане есть (`caseNote`), выдуманных названий и метрик нет.

Ссылки на демо ведут на канонический Render-домен
(`https://mono-79im.onrender.com`), а не на GitHub-зеркало.

## Кластер AEO (ноябрь 2026)

Пять статей, которые продают бесплатный скан `/ai-search/` и подписку на
AEO-агента `/agents/aeo-auditor/`. Написаны вручную, опубликованы из
`content/blog/*.mdx`; в `lib/blog-plan.ts` лежит массив `AEO_NEW`, поэтому
`check-blog-plan` проверяет и их. Генератор их не перезаписывает: slug'и
перечислены в `BLOG_PUBLISHED_SLUGS`, `BLOG_PLAN_NEW` их отфильтровывает.

| # | Slug | Запрос | Слов | CTA |
|---|---|---|---|---|
| 1 | `kak-popast-v-otvety-chatgpt` | как попасть в ответы chatgpt | 1170 | `/ai-search/` |
| 2 | `chto-takoe-aeo` | что такое aeo | 1187 | `/ai-search/` |
| 3 | `llms-txt-dlya-sajta` | зачем сайту llms.txt | 1163 | `/ai-search/` |
| 4 | `pochemu-ii-ne-vidit-sajt` | почему ии не видит сайт | 1168 | `/agents/aeo-auditor/` |
| 5 | `skolko-stoit-aeo-prodvizhenie` | сколько стоит aeo продвижение | 1243 | `/agents/aeo-auditor/` |

Требования к контенту закреплены тестом `tests/aeo-articles.test.mts`:
объём 1000–1500 слов, H2 ровно по плану и в том же порядке, главный запрос в
H1 / первом H2 / первом абзаце, минимум две внутренние ссылки из плана, CTA на
продуктовую страницу, таблица, списки, жирный текст, отсутствие внешних ссылок,
восклицательных знаков и запрещённых клише. Код-примеры из подсчёта слов и
проверки H1 исключены.

Цифры в статьях — только из рубрики продукта: 24 параметра, 7 категорий, веса
18/20/18/14/14/8/8, `robots_ai_access` 6 краулеров и вес 9, `llms_txt` вес 8 и
порог 50 символов, Agent OS $29/мес с 1000 кредитов, AEO-агент $49/мес.
Гарантий цитирований нет ни в одной статье: это прямо оговорено.

## Перелинковка

Каждая новая статья ссылается на 2–4 соседа по кластеру и на денежную
страницу. Карта связей задана в `internalLinks` каждой позиции; цели включают
как статьи плана, так и уже опубликованные материалы. Генератор проверяет, что
минимум две ссылки реально вставлены; если модель их пропустила — добавляет
короткий раздел «Что почитать дальше».

## Quality gate

Статья не сохраняется, если:

- меньше 85% целевого объёма слов; меньше 4 H2; текст начинается с H1;
- главный запрос не вошёл в заголовок, первый абзац или хотя бы один H2;
- меньше двух фактов пакета процитированы ссылками;
- меньше двух внутренних ссылок или нет ссылки на демо/кейс;
- в тексте есть внешняя ссылка, которой нет в факт-паке (после попытки
  починить почти совпавший URL).

Метатеги берутся из плана (title ≤60, description 140–160), а не из ответа
модели — так они не разъезжаются между статьями.

## Порядок работы

1. Сгенерировать 6 RU + 4 EN в черновики — **выполнено**.
2. Проверить отчёт `tmp-blog-generation-report.json`, вычитать тексты — **выполнено для черновиков**.
3. Опубликовать партиями (сначала 6 RU, затем 4 EN) — **выполнено**.
4. Обновить 4 существующие статьи, сохраняя `active` — следующая итерация.
5. hreflang — проверено: на статьях альтернативы не выводятся, ложных пар RU↔EN нет.
6. Проверить `/blog`, `/en/blog`, sitemap, битые ссылки — **выполнено**.

## Открытые решения

- Публиковать сразу `active` или после вычитки (сейчас — черновики).
- Есть ли реальные клиентские цифры для кейсов.
