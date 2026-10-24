# Карта системы

## Верхний уровень

```mermaid
flowchart LR
  subgraph Browser["Браузер посетителя"]
    W["public/widget.js<br/>Shadow DOM"]
    P["Страницы Next.js<br/>/ /demo /developer /agents"]
    D["Кабинет /dashboard"]
    A["Админка /admin"]
  end

  subgraph Next["Next.js 16 App Router"]
    R["Route Handlers<br/>app/api/*"]
    L["lib/*<br/>агент, конфиг, аккаунты, Jev"]
    S["Server Components<br/>контент из JSON"]
  end

  subgraph Data["Данные"]
    J["content/clients/*.json<br/>пилоты"]
    F["data/accounts.json<br/>self-serve"]
    T["tmp-*<br/>сессии, метрики, лиды"]
    DB["Supabase<br/>clients, knowledge_base,<br/>chat_logs, landing_leads"]
  end

  subgraph Ext["Внешние сервисы"]
    OR["OpenRouter<br/>deepseek-chat"]
    DS["DeepSeek direct<br/>резерв 402/502"]
    JV["TypeSafe Jev<br/>фильтр релевантности"]
    TG["Telegram Bot API"]
    LS["Lemon Squeezy<br/>checkout"]
  end

  W -->|GET config, POST chat/lead| R
  P --> S
  D --> R
  A --> R

  R --> L
  L --> J
  L --> F
  L --> T
  R --> DB
  L -->|Jev| JV
  L -->|основной| OR
  L -->|резерв| DS
  R -->|заявки, HITL| TG
  D -.->|оплата| LS
```

## Два режима работы

| Режим | Где | Что работает | Чего нет |
|---|---|---|---|
| **Node-сервер** (канон) | Render, `npm run dev` | Pages, API, Supabase/файлы, Telegram, LLM | — |
| **Статический экспорт** | GitHub Pages, `out/` | Только страницы и клиентский JS | API нет: формы показывают Telegram-fallback, админка/кабинет — мок |

Это ключевое ограничение: один и тот же код собирается по-разному.
`scripts/build-static.mjs` временно уводит серверные роуты в
`app/api/_skip_static_export`, иначе `output: 'export'` падает.

## Путь запроса виджета

```text
1. public/widget.js читает data-api-key и рисует окно в Shadow DOM
2. GET /api/widget/config?api_key=...          → имя, тема, приветствие, база
3. POST /api/widget/chat                        → ответ агента
4. POST /api/widget/lead (форма)                → заявка
5. GET /api/widget/messages?session_id=...      → ответы менеджера (polling)
6. POST /api/widget/metrics {event:"open"}      → счётчик открытий
```

## Резолвинг клиента

Один `api_key` может принадлежать одному из трёх источников. Порядок важен:

```text
getPilotClient(api_key)            → content/clients/*.json, lib/pilot-clients.ts
isSelfServeKey(api_key)            → data/accounts.json, lib/accounts/server.ts
createServiceClient() → clients    → Supabase (сейчас недоступен)
```

1. **Пилоты.** JSON в репозитории: `api_key`, `name`, `domain`, `knowledge`,
   `telegram_chat_id`, white-label поля. Добавление клиента = файл + строка в
   `PILOT_CLIENTS` + деплой. Ноль запросов в базу.
2. **Self-serve.** Ключ `sk_live_<32 base36>`. Аккаунт в `data/accounts.json`,
   лимит 200 уникальных диалогов, журнал диалогов там же. На Pages — `mock` в
   localStorage.
3. **Supabase.** Историческая схема: `clients` + `knowledge_base` +
   `chat_logs` + `landing_leads`. Проект недоступен, поэтому этот путь сейчас
   резервный.

Форма ответа `/api/widget/*` одинаковая для всех трёх — виджет не знает, откуда
клиент. Это позволяет переехать на базу без правок фронтенда.

## Слои кода

| Слой | Файлы | Ответственность |
|---|---|---|
| Страницы | `app/**/page.tsx` | Server Components, контент из `content/` |
| Виджет-клиент | `public/widget.js` | Shadow DOM, CORS-fetch, polling, формы |
| API | `app/api/widget/*` | Валидация, доступ, побочные эффекты |
| Агент | `lib/widget-agent.ts` | Промпт, tools, цикл LLM, провайдеры |
| Конфиг/лейбл | `lib/widget-config.ts` | Типы, дефолты, нормализация |
| Доступ | `lib/widget-guard.ts` | Домен, подписка |
| Клиенты | `lib/pilot-clients.ts`, `lib/accounts/*` | Резолвинг и хранение |
| Фильтр | `lib/jev.ts` | Дешёвый классификатор до LLM |
| Сессии | `lib/widget-sessions.ts` | HITL-статус и сообщения менеджера |
| Метрики | `lib/widget-metrics.ts` | open/message/lead, дневная сводка |
| Уведомления | `lib/telegram.ts` | Экранирование, sendMessage |

## Внешние зависимости

| Сервис | Переменные | Если недоступен |
|---|---|---|
| OpenRouter | `OPENROUTER_API_KEY` | DeepSeek direct, иначе 502 |
| DeepSeek | `DEEPSEEK_API_KEY`, `DEEPSEEK_BASE_URL` | Резерв выключен |
| TypeSafe Jev | `TYPESAFE_API_KEY`, `TYPESAFE_API_URL` | Фильтр выключен (fail-open) |
| Telegram | `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | Заявка в файл, 502 если и файл не сработал |
| Supabase | `SUPABASE_URL`, `SUPABASE_SERVICE_KEY` | Пилоты работают, боевые Supabase-клиенты нет |
| Lemon Squeezy | внешние ссылки | Оплата не проходит, подключение вручную |

## Хостинг и домены

- **Канон:** `https://mono-79im.onrender.com` (`CANONICAL_HOST` в `lib/site.ts`).
- **Зеркало:** `https://ortamy.github.io/mono/` — `noindex, nofollow`, закрыто в
  `robots.txt`, не должно попадать в sitemap.
- `NEXT_PUBLIC_SITE_URL` — публичный корень конкретной сборки (с подкаталогом).
- `NEXT_PUBLIC_BASE_PATH` — только маршрутизация Next, в metadata не подмешивать.

## Наблюдаемость

- **Логи Render:** `[widget/chat]`, `[widget/lead]`, `[jev]`, `[widget/config]`.
  По ним видно, сработал ли DeepSeek-резерв и почему отказ.
- **Метрики:** `tmp-metrics/state.json` — open/message/lead по ключам.
- **Сводка:** `GET /api/widget/metrics/daily` → Telegram, идемпотентно раз в день
  по Тбилиси.
- **Логи диалогов:** `console` у пилотов, `chat_logs` у Supabase-клиентов,
  `data/accounts.json` у self-serve.

## Что важно не сломать

1. CORS-заголовки на всех `/api/widget/*` — иначе виджет молча не работает.
2. Проверку домена до чтения базы знаний — иначе база утекает на чужой сайт.
3. `runtime = 'nodejs'` там, где используется `node:fs`.
4. Форму ответа `config`/`chat` — `public/widget.js` закэширован в браузерах.
5. Разделение `booking`/`lead` — иначе B2B-клиент начнёт спрашивать дату.

## Связанные документы

- [Модель данных](DATA_MODEL.md)
- [API](API_REFERENCE.md)
- [Деплой](../03-development/DEPLOYMENT.md)
- [Спецификация агента](../01-product/AI_AGENT_SPEC.md)
