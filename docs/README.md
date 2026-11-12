# Документация `mono.`

> **Начинать здесь:** [02-architecture/CURRENT_ARCHITECTURE.md](02-architecture/CURRENT_ARCHITECTURE.md) —
> единственный канон текущей архитектуры (сверен 12.11.2026). Остальные
> архитектурные документы подчинены ему и помечены датой сверки.

`mono.` — студия агентного ИИ для high-ticket B2B. Мы продаём не «ассистентов»,
а автономных AI-сотрудников: агент выполняет процесс до результата — бронирует,
отвечает гостю, собирает и синхронизирует заявку с CRM. Критичные действия
выполняет детерминированный код, а не догадка модели.

Полное позиционирование, ICP, моат и питчи — в
[AGENTIC_POSITIONING.md](AGENTIC_POSITIONING.md). Коммерчески оно реализуется
через два направления:

1. **Внедрение AI-агентов и сайтов под ключ** — лендинги, сайты для гестхаусов,
   автономные агенты записи, поддержки и квалификации лидов.
2. **AI-консьерж (mini-SaaS)** — встраиваемый виджет для сайта клиники, отеля или
   B2B-компании: отвечает по базе знаний 24/7, записывает на приём или собирает
   заявку, отправляет её в Telegram, поддерживает white-label и аналитику.

Продукт работает на Next.js 16 (App Router). Канонический и единственный
прод-хост — Render (`https://mono-79im.onrender.com`); GitHub Pages и
статическое зеркало не используются. Self-serve аккаунты на Render
живут в Supabase (`accounts`, `account_sessions`, `account_chat_logs`);
файловый стор `data/accounts.json` — fallback для локальной разработки и mock.

## С чего начать

| Задача | Читать |
|---|---|
| Понять позиционирование, ICP и оффер | [AGENTIC_POSITIONING.md](AGENTIC_POSITIONING.md) |
| Понять, что продаём и кому | [01-product/OVERVIEW.md](01-product/OVERVIEW.md) |
| Понять, кому мы продаём и чьими словами говорить | [01-product/TARGET_AUDIENCE.md](01-product/TARGET_AUDIENCE.md) |
| Понять бренд, визуальный язык и голос | [BRAND_GUIDELINES.md](BRAND_GUIDELINES.md) |
| Назвать цену или проверить лимиты | [01-product/PRICING.md](01-product/PRICING.md) |
| Понять, как агент отвечает и записывает | [01-product/AI_AGENT_SPEC.md](01-product/AI_AGENT_SPEC.md) |
| Запустить проект локально | [03-development/SETUP.md](03-development/SETUP.md) |
| Верстать страницу или править UI | [ui/RULES.md](ui/RULES.md) — обязательно, затем [ui/COMPONENTS.md](ui/COMPONENTS.md) |
| Найти цвет, кегль, отступ или радиус | [ui/TOKENS.md](ui/TOKENS.md) |
| Управлять задачами агентов | [03-development/AGENTS.md](03-development/AGENTS.md) |
| Задеплоить на Render | [03-development/DEPLOYMENT.md](03-development/DEPLOYMENT.md) |
| Переехать на свой домен | [03-development/DOMAIN.md](03-development/DOMAIN.md) |
| Починить сборку, 502 или виджет | [03-development/TROUBLESHOOTING.md](03-development/TROUBLESHOOTING.md) |
| Посмотреть контракты эндпоинтов | [02-architecture/API_REFERENCE.md](02-architecture/API_REFERENCE.md) |
| Понять таблицы и файловые сторы | [02-architecture/DATA_MODEL.md](02-architecture/DATA_MODEL.md) |
| Написать клинике в WhatsApp | [04-marketing/SALES_SCRIPTS.md](04-marketing/SALES_SCRIPTS.md) |
| Сравнить с VJUH, Tilda и другими | [04-marketing/COMPETITORS.md](04-marketing/COMPETITORS.md) |
| Разобрать UI/UX Crisp, Tidio, Tawk.to, Chatbase | [competitors/ANALYSIS.md](competitors/ANALYSIS.md) |
| Править `/developer`, `/demo`, `/ai-agents` | [04-marketing/LANDING_PAGES.md](04-marketing/LANDING_PAGES.md) |
| Узнать, почему отказались от Caveman | [05-archive/001-why-caveman-rejected.md](05-archive/001-why-caveman-rejected.md) |
| Понять резерв OpenRouter → DeepSeek | [05-archive/002-why-deepseek-fallback.md](05-archive/002-why-deepseek-fallback.md) |

## Оглавление

### 01. Продукт

- [AGENTIC_POSITIONING.md](AGENTIC_POSITIONING.md) — позиционирование и продуктовый
  манифест: 95% провалов AI-пилотов, автономные AI-сотрудники, ICP, моат и
  готовые питчи.
- [OVERVIEW.md](01-product/OVERVIEW.md) — что такое mono., AI-консьерж, freemium,
  white-label, сегменты и границы продукта.
- [TARGET_AUDIENCE.md](01-product/TARGET_AUDIENCE.md) — ICP: кому продаём и кому
  нет, три персоны (CTO, CEO, администратор), anti-persona, messaging matrix и
  чек-лист квалификации лида.
- [PRICING.md](01-product/PRICING.md) — тарифы, лимиты, что входит, оплата,
  отдельные пакеты внедрения.
- [AI_AGENT_SPEC.md](01-product/AI_AGENT_SPEC.md) — конвейер ответа, RAG по базе
  знаний, Tool Calling, HITL, провайдеры и деградация.

### 02. Архитектура

- [SYSTEM_MAP.md](02-architecture/SYSTEM_MAP.md) — схема Next.js → API → Supabase /
  OpenRouter / DeepSeek / Telegram.
- [DATA_MODEL.md](02-architecture/DATA_MODEL.md) — `clients`, `knowledge_base`,
  `chat_logs`, `landing_leads`, файловые сторы и миграции.
- [API_REFERENCE.md](02-architecture/API_REFERENCE.md) — `/api/widget/chat`,
  `/api/widget/config`, `/api/widget/lead`, сообщения менеджера и метрики.
- [WIDGET_WAVE1_SPEC.md](02-architecture/WIDGET_WAVE1_SPEC.md) — утверждённый
  технический спек первой волны премиального виджета: UI-блоки, Booking Canvas,
  Appointment Pass, Handoff, контракты, миграция и план тестов.
- [WIDGET_WAVE1_QA.md](02-architecture/WIDGET_WAVE1_QA.md) — результаты QA,
  браузерный E2E, размеры, миграция 023, rollout и rollback первой волны.
- [INTEGRATIONS_ROADMAP.md](02-architecture/INTEGRATIONS_ROADMAP.md) — аудит
  рынка и приоритеты интеграций: матрица P0/P1/P2, топ-2 P0 (календарь и
  WhatsApp) в деталях, что не делаем и как проверить без клиента.
- [EMAIL_RESEND.md](EMAIL_RESEND.md) — письма «оплата получена»: поток
  вебхук → `after()` → cron-свип, миграция 096, идемпотентность, DNS Resend и
  разбор сбоев доставки.

### 03. Разработка

- [SETUP.md](03-development/SETUP.md) — `npm install`, `.env.local`, `npm run dev`,
  тесты и типовые команды.
- [DEPLOYMENT.md](03-development/DEPLOYMENT.md) — Render (Node), переменные
  окружения, чек-лист выкладки.
- [DOMAIN.md](03-development/DOMAIN.md) — переезд на свой домен и платный
  Render: DNS, canonical, Telegram webhook, keep-alive.
- [TROUBLESHOOTING.md](03-development/TROUBLESHOOTING.md) — EPERM при
  `build:static`, 402/502 от OpenRouter, `_skip_static_export`, домены, Telegram.
- [AGENTS.md](03-development/AGENTS.md) — `/admin/tasks` и `/admin/ai-agents`:
  модель задач, планировщик, как добавить тип задачи.

### UI-система

- [ui/README.md](ui/README.md) — обзор дизайн-системы: подход shadcn/ui на
  собственных токенах, слои, карта компонентов, состояние внедрения и проверки.
- [ui/TOKENS.md](ui/TOKENS.md) — палитра `agentos.*` с HEX для светлой и тёмной
  темы, типографика Inter и DM Mono, радиусы, отступы, сетка и правила темы.
- [ui/COMPONENTS.md](ui/COMPONENTS.md) — каталог компонентов: `Button`, `Card`,
  `Input`, хром сайта и базовые компоненты лендинга — пути, пропсы и примеры.
- [ui/RULES.md](ui/RULES.md) — строгие правила UI/UX: кнопки (≤ 2 слов), цвета
  только из токенов, обе темы, `cn()`, иконки `lucide-react`, чек-лист PR.

### 04. Маркетинг

- [SALES_SCRIPTS.md](04-marketing/SALES_SCRIPTS.md) — готовые сообщения для
  WhatsApp: Dental House, гестхаусы, возражения и follow-up.
- [COMPETITORS.md](04-marketing/COMPETITORS.md) — VJUH, Tilda, Bitwarden/Bitrix24,
  статус-кво «администратор в WhatsApp», где мы проигрываем.
- [LANDING_PAGES.md](04-marketing/LANDING_PAGES.md) — `/developer`, `/demo`,
  `/ai-agents`: аудитория, секции, CTA, файлы и правила правок.

### Конкурентный анализ UI/UX

- [competitors/ANALYSIS.md](competitors/ANALYSIS.md) — Crisp, Tidio, Tawk.to,
  Chatbase: скриншоты виджетов и тарифов, что забираем в UI и функционал, чего
  не повторяем.

### 05. Архив решений

- [001-why-caveman-rejected.md](05-archive/001-why-caveman-rejected.md) — почему
  стиль Caveman не экономит токены и ломает DSH.
- [002-why-deepseek-fallback.md](05-archive/002-why-deepseek-fallback.md) — почему
  при 402/502 OpenRouter запрос уходит напрямую в DeepSeek.

### Смежные документы

- [BRAND_GUIDELINES.md](BRAND_GUIDELINES.md) — философия знака, логотип, цвет,
  типографика, голос и токены: единый источник правды для дизайна и UI.
- [ENGINEERING_RULES.md](ENGINEERING_RULES.md) — обязательные правила работы
  ИИ-агентов: экономия токенов, стиль, качество, безопасность.
- [SECURITY_AUDIT.md](SECURITY_AUDIT.md) — аудит безопасности 2026-10-25:
  находки по severity, что исправлено, что осталось, baseline для CI.
- [onboarding-client.md](onboarding-client.md) — как подключить клинику за 15
  минут: база знаний, JSON клиента, проверки, сниппет.

## Правила для ИИ-агентов (DSH, Cline)

1. **Читай только нужное.** Не загружай всю папку `docs/`. Открой индекс, выбери
   один-два файла по задаче. Про UI — сначала `ui/RULES.md`, затем
   `ui/COMPONENTS.md`; про страницы и офферы — `04-marketing/LANDING_PAGES.md`;
   про баг с базой — `03-development/TROUBLESHOOTING.md` и
   `02-architecture/DATA_MODEL.md`.
2. **Обновляй документацию в том же коммите.** Меняешь цену, лимит, эндпоинт,
   поле конфига или переменную окружения — правь соответствующий `.md` здесь.
   Документация, отставшая от кода, хуже отсутствующей.
3. **Держи ссылки живыми.** Новый файл — добавь его в это оглавление и в
   подходящий раздел. Переименовал — обнови все ссылки.

Перед началом работы прочитай [ENGINEERING_RULES.md](ENGINEERING_RULES.md).

## Источники истины

Если документ и код расходятся, **прав код**, а документ нужно обновить.

| Что | Где на самом деле |
|---|---|
| Цены и лимиты тарифов | `data/agent-packages.ts` (`WIDGET_PLANS`, `FREE_TRIAL_MESSAGES`) |
| Пакеты внедрения ИИ-агентов | `data/agent-packages.ts` (`AGENT_PACKAGES`) |
| Пилотные клиенты и их база знаний | `content/clients/*.json`, `lib/pilot-clients.ts` |
| Self-serve аккаунты | Supabase `accounts`; fallback — `data/accounts.json`, `lib/accounts/*` |
| Контракты виджета | `app/api/widget/*/route.ts` |
| Агент, tools и промпты | `lib/widget-agent.ts` |
| Схема Supabase | `supabase/*.sql`, `lib/supabase-types.ts` |
| Переменные окружения | `.env.example` |
| Компоненты, токены и правила UI | `components/ui/*`, `tailwind.config.ts`, `docs/ui/*` |
| Правила проекта | `docs/ENGINEERING_RULES.md`, `docs/ui/RULES.md`, `.clinerules` |
| Бренд, цвет, типографика, голос | `docs/BRAND_GUIDELINES.md` |

## Структура папки

```text
docs/
├── README.md
├── AGENTIC_POSITIONING.md
├── BRAND_GUIDELINES.md
├── ENGINEERING_RULES.md
├── SECURITY_AUDIT.md
├── onboarding-client.md
├── ui/               # токены, каталог компонентов и правила UI
├── 01-product/       # зачем продукт, сколько стоит, как думает агент
├── 02-architecture/  # схема, данные, API
├── 03-development/   # запуск, деплой, починка
├── 04-content/       # контент-планы и черновики блога
├── 04-marketing/     # продажи, конкуренты, страницы
├── 05-archive/       # решения, которые уже приняты
├── competitors/      # скриншоты и анализ Crisp, Tidio, Tawk.to, Chatbase
├── night-shift/      # отчёты и материалы ночных смен агентов
└── ux-audit/         # скриншоты и отчёт UX-аудита
```

## Чек-лист обновления документации

- [ ] Изменилась цена или лимит → `01-product/PRICING.md` + `data/agent-packages.ts`.
- [ ] Изменился контракт API → `02-architecture/API_REFERENCE.md`.
- [ ] Изменилась схема или файловый стор → `02-architecture/DATA_MODEL.md`.
- [ ] Новая env-переменная → `03-development/SETUP.md`, `DEPLOYMENT.md`, `.env.example`.
- [ ] Новая страница или оффер → `04-marketing/LANDING_PAGES.md`.
- [ ] Изменился цвет, кегль, логотип или тон → `BRAND_GUIDELINES.md`; цвет,
      радиус или отступ в коде → `ui/TOKENS.md`.
- [ ] Новый или изменённый компонент → `ui/COMPONENTS.md`.
- [ ] Изменилось правило UI или добавилось исключение → `ui/RULES.md`.
- [ ] Изменилось позиционирование, ICP или оффер → `AGENTIC_POSITIONING.md`,
      `01-product/TARGET_AUDIENCE.md` и затронутые страницы в
      `04-marketing/LANDING_PAGES.md`.
- [ ] Новое архитектурное решение → новый файл в `05-archive/`.
- [ ] Проверь ссылки в этом README.
