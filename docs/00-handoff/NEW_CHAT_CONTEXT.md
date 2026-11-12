# NEW CHAT CONTEXT — вход в проект `mono.`

> **Частично устарело** (сверено 12.11.2026). Канон текущей архитектуры —
> [../02-architecture/CURRENT_ARCHITECTURE.md](../02-architecture/CURRENT_ARCHITECTURE.md).
> Числа ниже (46 миграций, 71 роут) устарели: сейчас 122 миграции и 137 роутов.

> `mono.` — студия + SaaS: лендинг (RU/KA/EN), AI-консьерж в виджете, кабинет
> клиента и админка с «Agent OS». Один репозиторий: Next.js App Router +
> Supabase. Прод — `https://getmono.site`, единственный хост на Render.
> Этот файл — точка входа; детали: `ARCHITECTURE.md`, `HANDOFF.md`,
> `docs/02-architecture/SYSTEM_MAP.md`. Дата: 2026-11-01, ветка `main`.

## 1. Стек и директории

| Слой | Что стоит |
|---|---|
| Next.js | `16.3.4`, App Router, React `19`, TypeScript `5.5.4` (`npm run typecheck` = `tsc --noEmit`), Tailwind `3.4.7` |
| Supabase | `@supabase/supabase-js 2.117` — Postgres + RLS; 46 миграций в `supabase/migrations/000…046` |
| LLM | `lib/agents/llm.ts`: лестница OpenRouter → DeepSeek → Vibecode (`AGENTS_EXEC_MODEL`, по умолчанию `deepseek/deepseek-chat`; vision — `openai/gpt-4o`) |
| Ключи | `OPENROUTER_API_KEY` / `DEEPSEEK_API_KEY` / `VIBECODE_API_KEY`, `SUPABASE_URL` + `SUPABASE_SERVICE_KEY`, `TELEGRAM_BOT_TOKEN` + `TELEGRAM_CHAT_ID` |

Главные папки:

- `app/api/` — 71 Route Handler; админка `app/api/admin/*` под HttpOnly-кукой `admin_token` (37 роутов; публичных ровно три: `login`, `logout`, `session`).
- `lib/agents/` — Agent OS: `executive.ts` (промпт + LLM), `tools/*` (данные), `store.ts` (Supabase или файловый fallback), `orchestrator.ts`, `action-types.ts`, `tenant.ts`, `schedule.ts`.
- `lib/outreach/` — Hunter: проспекты, обогащение, `draftBatch()`.
- `components/admin/` — админ-UI: `agents-panel.tsx`, `action-queue.tsx`, `product-pulse.tsx`, `admin-dashboard.tsx`.
- `lib/admin/` — метрики и Product Pulse (`metrics.ts`, `pulse-actions.ts`), аудит (`audit.ts`).
- `content/` + `data/` — MDX-контент и JSON; `docs/` — внутренние доки, сборка дерева в `lib/docs.ts`.

Команды: `npm run dev`, `npm run typecheck`, `npm test`, `npm run outreach:import|outreach:seed`. Прод — `next build --webpack` + `next start` на Render.

## 2. Agent OS и Action Layer

Агент — строка в `agents`: `slug`, `agent_type` (`worker|orchestrator`), `category` (`internal|client`), `priority`, `frequency`. Задача — `tasks`, прогон — `agent_runs` (текст отчёта), уроки — `agent_lessons`. В сиде `lib/agents/store.ts` 27 агентов.

Как идёт запуск:

1. Карточка в админке → `POST /api/admin/agents/run` (`maxDuration = 300`) → `runAgentReport()` из `lib/agents/executive.ts`.
2. `executive.ts` собирает промпт: роль (`buildExecutivePrompt` / `buildLifecyclePrompt` / `buildVisualAuditPrompt`) + блок тенанта (`tenant.ts`) + последние 5 уроков (`buildLessonsBlock`) + живые данные из `lib/agents/tools/`: `seo-fetcher`, `link-fetcher`, `leads-fetcher`, `business-fetcher`, `blog-fetcher`, `screenshot-fetcher`, `lifecycle-fetcher`, `migration-checker`. Инструменты — серверные фетчеры, а не function-calling модели.
3. `callAgentText()` проходит лестницу провайдеров, отчёт пишется в `agent_runs`.
4. Действия модели не отдаются. Сервер после ответа создаёт черновик через `draftAction()` (`lib/agents/tools/action-tools.ts`): payload валидируется zod (`action-types.ts`), строка ложится в `action_queue` со статусом `pending`. Dedupe: `(agent_id, account_id, action_type)` для агентов жизненного цикла, `dedupe_key` — для аутрича.
5. Человек открывает вкладку «Очередь действий» (`components/admin/action-queue.tsx`) → `POST /api/admin/action-queue` `{id, decision}` → `executeAction()` (`send_telegram` / `send_email` / `save_knowledge`) или `rejectAction()`. `approved` означает «исполнено»; неудачная отправка оставляет `pending` и пишет причину в `error`, поэтому действие можно повторить. Каждый шаг — запись в `admin_actions`.

Важно: `draftAction` вызывают только `app/api/admin/agents/run/route.ts` (агенты жизненного цикла: `client-onboarder`, `revenue-guardian`, `support-concierge`) и `lib/outreach/hunter.ts`; внутри `executive.ts` его нет.

Оркестратор: `lib/agents/orchestrator.ts` + `/api/admin/agents/orchestrate[/approve|/status]` — строит план из worker-агентов, ждёт одобрения плана человеком. `outreach-hunter` в оркестрации запрещён (`NON_ORCHESTRATABLE_AGENT_SLUGS`).

`internal` vs `client` (миграция 041):

- `internal` — агенты студии: сайт, контент, лиды, деньги `mono.`. Видны только в админке.
- `client` — агенты бизнеса клиента (клиника, отель, enterprise). Видны в кабинете клиента и обязаны читать данные своего `account_id` (`website_url`, база знаний), а не `getmono.site`.
- Решает `isClientAgent()` из `lib/agents/types.ts`; неизвестная категория трактуется как `internal`, иначе ростер студии утёк бы в кабинет клиента.

## 3. Автономный аутрич (Hunter)

`lib/outreach/`: `types.ts` (zod-схемы), `prospects.ts` (стор проспектов, нормализация, dedupe), `enrich.ts` (факты с сайта), `prompt.ts` (промпт + валидатор текста), `hunter.ts` (`draftBatch()`), `admin-run.ts` (запуск из админки), `overpass.ts` (источник OSM), `readiness.ts` (проверка схемы БД).

Таблица `outreach_prospects`: `campaign` (`mvp`), `company_name`, `city` (`Tbilisi`), `category` (`dental`), `website` / `email` / `phone` / `instagram`, `locale` (`ru|en|ka`), факты `site_title` / `site_description`, `status` (`new|drafted|skipped|replied|suppressed`), уникальный `dedupe_key`, `enriched_at`.

- Импорт: `npm run outreach:import` (`scripts/outreach-import.mts`, CSV) и `npm run outreach:seed`.
- Обогащение (`enrich.ts`): один GET домашней страницы → `title` + `description`. Только http/https, без логина в URL, локальные и приватные адреса запрещены (SSRF), тело ≤ 400 КБ, редиректов ≤ 5, DNS-rebinding не проверяется — принятый риск MVP.
- `draftBatch()`: берёт `new`-проспекты с контактом → пропускает без контакта → обогащает → `buildHunterPrompt` → `callAgentText` (`temperature 0.7`, `maxTokens 2600`) → `parseHunterOutput` + `validateOutreachMessages` + `validateBattleNotes` (четыре заметки: проблема, потеря выручки, решение, лояльность) и одна повторная попытка со списком ошибок → ключ `outreach:<campaign>:<prospectId>:stepN` → `draftAction(send_telegram)` без `chatId` (текст уходит в наш `TELEGRAM_CHAT_ID`) → проспект становится `drafted`. Отправки нет: человек копирует текст и пишет сам. Возвращает счётчики `created` / `existing` / `preview` / `failed` / `skipped`, `partial` и `stoppedReason` (дедлайн 240 с).
- Письмо — три языковых блока (`messages.ru/en/ka`), пять шагов CRO и одна ссылка из белого списка (`getmono.site/lead-gen` или `getmono.site`); KA — нативный грузинский или `[GEORGIAN_TRANSLATION_NEEDED]`. Валидатор отклоняет смешение языков, чужие ссылки, цены и маркеры промпта; релей собирает блоки `RU: / EN: / KA:`.
- UI: в `components/admin/agents-panel.tsx` кнопка «Запустить» на карточке Hunter вызывает тот же `/api/admin/agents/run`; сервер по `slug === 'outreach-hunter'` уходит в `lib/outreach/admin-run.ts` (`checkOutreachSchema` → `runOutreachAgent`), а ответ дополняется `outreach`-статистикой. Панель показывает строку «Черновиков создано N, пропущено N, ошибок N» и кнопку «Открыть очередь», которая переключает админку на вкладку `actions` (проп `onOpenActions`). Параметры запуска — env: `OUTREACH_BATCH_LIMIT` (по умолчанию 5, максимум 10), `OUTREACH_ENRICH`.

## 4. Состояние базы

| Миграция | Что делает |
|---|---|
| `043_action_queue.sql` | Создаёт `action_queue` — очередь черновиков агентов со статусами `pending|approved|rejected`, RLS без политик: пишет только сервер через service_role. |
| `044_outreach_mvp.sql` | Создаёт `outreach_prospects`, добавляет в `action_queue` поля `dedupe_key` и `prospect_id` и сеет агента `outreach-hunter` с задачей. |
| `045_growth_advisor.sql` | Сеет агента `growth-advisor` (`internal`, Phase 1: рекомендации считаются детерминированно в `lib/admin/metrics.ts` + `pulse-actions.ts`, LLM выключен) и фиксирует в `applied_migrations` версии `043` и `045`. |
| `046_outreach_admin_run.sql` | Перезаписывает инструкцию задачи Hunter на «запускай карточку агента», потому что черновики теперь создаёт роут, а не CLI. |

`applied_migrations` — источник правды о применённом; стража — `/api/admin/migrations-status`, баннер `components/admin/migrations-banner.tsx` и агент `migration-guardian`. Скрипты идемпотентны, 044 на проде уже применена.

## 5. Текущий WIP и незакрытые задачи

- **`/contact` — сжатие до двух колонок (не сделано).** Сейчас `app/contact/page.tsx` (57 строк) — одноколоночный стек: `.page-hero`, затем `.contact-info` и `.contact-form-block` друг под другом в контейнере `max-w-[1100px]`. Согласованное направление: grid `1fr 1fr` от 1024px (слева eyebrow + h1 + подзаголовок + ссылки Telegram/WhatsApp, справа блок формы), ниже — одна колонка; паритет с `app/en/contact/page.tsx`. Прототип уже просчитан без правок репозитория: `.arch-notes/contact-preflight/` (`prototype.mjs`, замеры Playwright: при 1440px колонки `494px 494px`, при 390px — `326px` одна колонка). Следующий шаг — перенести прототип в код и перемерить.
- **Незакоммиченный WIP в рабочем дереве:** `lib/agents/tools/seo-fetcher.ts` + новый `tests/seo-fetcher.test.mts` (+ правка цепочки в `package.json`), переписанные `ARCHITECTURE.md` и `HANDOFF.md`, `skills-lock.json`, новые скиллы в `.agents/skills/`, черновики в `.arch-notes/` и `tmp-*` (на прод не деплоятся).
- **Тесты:** `npm test` — 48 файлов на `tsx`, все зелёные, известных падений нет. `npm run typecheck` чистый.
- **Остаточные риски:** CSP nonce не внедрён (принято), ключи не ротировались, `next build` не входит в `npm test` — билд проверяется отдельно.
