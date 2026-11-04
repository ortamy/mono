---
name: nextjs-appsec-audit
description: Аудит безопасности Next.js App Router + React + TypeScript в mono. Проверяет Route Handlers, авторизацию, injection, open redirect, CSRF/SSRF, CSP и секреты. Использовать при добавлении API-роута, формы или интеграции, а также при регулярном ре-аудите.
---

# Аудит безопасности Next.js (mono.)

Скилл основан на чек-листе [AhmedNnasser11/nextjs-react-security](https://github.com/AhmedNnasser11/nextjs-react-security)
(attack-surface graph → evidence → finding) и на реальной архитектуре проекта.
Не «прочитать и похвалить» — пройти по графу поверхности атаки и выдать находки
с файлом и строкой.

## Контекст проекта (проверять, а не предполагать)

- **Server Actions отсутствуют**: в `app/` нет ни одного `'use server'`. Вся
  серверная логика — Route Handlers в `app/api/**/route.ts`. Значит классический
  CSRF для Server Actions не применим, но применим CSRF/CORS-риск для роутов.
- **Все внешние роуты отдают `Access-Control-Allow-Origin: *`** (виджет живёт на
  чужих доменах). Это не баг само по себе, но означает, что **авторизация не
  может опираться на browser-only факторы**: токен/ключ приходит в теле или
  заголовке, cookie-флаг `SameSite` тут не защищает.
- **Service_role обходит RLS.** Любая проверка владельца обязана быть в
  приложении, а не в политиках Supabase.
- **Нет middleware-аутентификации.** Каждый роут защищает себя сам; забытая
  проверка = открытый роут.

## UI-правила при добавлении формы или страницы

Новая форма, поле или кнопка — это ещё и UI. **Перед версткой прочитайте
[`docs/ui/RULES.md`](../../../docs/ui/RULES.md)** — он обязателен, как и этот
скилл. Кратко:

- подпись кнопки — максимум 2 слова и `whitespace-nowrap`; проверка
  `npm run check:buttons`;
- цвета только из токенов `agentos.*`, без HEX и палитры Tailwind по умолчанию;
- компонент обязан работать в светлой и тёмной теме;
- классы — только через `cn()`; иконки — только `lucide-react`;
- поле — с label, ошибка — текстом (`role="alert"`), а не только цветом.

## Граф поверхности атаки (актуальные входы)

| Роут | Авторизация | Запись в БД | Риск при регрессе |
|---|---|---|---|
| `app/api/lead` | публичный, rate-limit по IP | `landing_leads` | спам заявок |
| `app/api/marketplace/waitlist` | публичный, rate-limit по IP | `marketplace_waitlist` | спам email в лист ожидания |
| `app/api/widget/chat` | `api_key` + домен + подписка | `chat_logs` | сжигание бюджета LLM |
| `app/api/widget/lead` | `api_key` + домен + подписка | `landing_leads` | спам в Telegram клиента |
| `app/api/widget/config` | `api_key` + домен | чтение | утечка базы знаний |
| `app/api/widget/messages` | `TELEGRAM_WEBHOOK_SECRET` (fail-closed) | файл сессии | подделка ответа менеджера |
| `app/api/account/*` | `Authorization: Bearer` | файл/Supabase | доступ к чужому кабинету |
| `app/api/dashboard/knowledge` | admin-cookie или Bearer | `knowledge_base` | prompt poisoning чужого бота |
| `app/api/admin/*` | HttpOnly `admin_token` (HMAC) | несколько | полный доступ |
| `app/api/admin/action-queue` | HttpOnly `admin_token` (HMAC) | `action_queue` | отправка клиенту в обход HITL |
| `app/api/admin/agents/run` | HttpOnly `admin_token` (HMAC) | `agent_runs`, `action_queue`, `outreach_prospects` | платный LLM-пакет и запись черновиков без HITL при регрессе |
| `app/api/admin/outreach/shot/[draftId]/[viewport]` | HttpOnly `admin_token` (HMAC) | чтение Storage `outreach-shots` | чтение произвольного объекта Storage, если путь из payload не проверен шаблоном `SHOT_PATH_PATTERN`; утечка скриншотов чужих сайтов через публичный бакет |
| `app/api/admin/outreach/import` | HttpOnly `admin_token` (HMAC) | `outreach_prospects`, `admin_actions` | заливка произвольных контактов в базу аутрича; обход жизненного цикла при регрессе upsert (статус/`created_at` не в payload) |
| `app/api/admin/outreach/prospects` (+ `[id]`) | HttpOnly `admin_token` (HMAC) | `outreach_prospects`, каскад `action_queue` | чтение всей базы и удаление проспекта вместе с черновиками; правка контактов без пересчёта `dedupe_key` |
| `app/api/admin/promptbooks` (+ `[id]`, `[id]/run`) | HttpOnly `admin_token` (HMAC) | `promptbooks`, `admin_actions` | правка/удаление системных промптов любым, кто знает URL; платный вызов модели в `[id]/run` при регрессе guard |
| `app/api/admin/backlog` | HttpOnly `admin_token` (HMAC) | чтение `docs/01-product/ROADMAP.md` | утечка внутреннего roadmap мимо админки, если проверка сессии пропадёт; путь к файлу фиксирован, query/тело не участвуют |
| `app/api/parser` | `isAdminRequest` | чтение | — |

При добавлении роута — добавить строку в таблицу. Роут, которого нет в таблице,
считать непроверенным.

## Чек-лист (по каждому изменению, затрагивающему сервер)

### 1. Авторизация
- [ ] Роут, который **пишет** данные, вызывает проверку в первой трети тела:
      `isAdminRequest` / `accountByToken` / проверка `api_key` в БД.
- [ ] Хелпер авторизации назван так, чтобы его видел статический анализатор:
      `requireUser*`, `getUser*`, `verifySession*`, `assertAuth*`, `protect()`.
      Имя `requireUserAccount` в `dashboard/knowledge` выбрано именно поэтому —
      проверка A3 из CI ищет авторизацию по имени.
- [ ] Нет `client_id` / `account_id` из тела запроса без сверки с тем, кто
      пришёл: IDOR. Правильно — id берётся из сессии, а не из payload.
- [ ] Сравнение секретов — через `timingSafeEqual` по хешу, не `===`
      (см. `lib/admin/auth.ts`, `app/api/widget/messages/route.ts`).
- [ ] Fail-closed: отсутствие секрета в env → 503/403, а не «пропускаем».

### 2. Валидация входа
- [ ] Zod-схема на тело и query; `.max()` на каждой строке (защита от
      раздувания памяти и от счёта за токены).
- [ ] Телефон/URL/цвет проверяются форматом (`lib/validation.ts`,
      `hexColor` в `api/account/me`).
- [ ] `history`/массивы из клиента ограничены по длине и по количеству
      (`historyFromBody`, `sanitizeHistory`).

### 3. Injection
- [ ] SQL: только через Supabase query builder, ни одного `sql\`…${x}\``.
- [ ] Telegram `parse_mode: 'HTML'` → **всегда** `escapeHtml` из
      `lib/telegram.ts`. Найти все `parse_mode` и проверить каждую подстановку.
- [ ] HTML/JSX: `dangerouslySetInnerHTML` допустим только с литералом или после
      экранирования (`lib/markdown.ts` экранирует `<` до рендера, JSON-LD
      использует `.replace(/</g, '\\u003c')`).
- [ ] LLM: пользовательский текст не склеивается с системным промптом через
      интерполяцию без `wrapUntrusted` (см. скилл `llm-prompt-injection-guard`).

### 4. SSRF и внешние вызовы
- [ ] URL внешнего запроса не собирается из пользовательского ввода.
- [ ] `fetch` на домены, которые задаёт клиент (парсер лидов, `parser`) —
      allowlist по схеме и по host, блок приватных диапазонов.
- [ ] Таймаут на каждый внешний вызов (`lib/jev.ts` — 4 с).

### 5. Редиректы
- [ ] `redirect()` / `NextResponse.redirect` только на относительные пути:
      `target.startsWith('/') && !target.startsWith('//')`.
- [ ] `next`/`redirect`/`return` из query никогда не подставляется напрямую.
      В проекте таких подстановок нет — не добавлять.

### 6. Секреты и заголовки
- [ ] `NEXT_PUBLIC_*` — только публичные значения (URL, id метрики). Ключ
      Supabase/LLM/Telegram в `NEXT_PUBLIC_` — critical.
- [ ] `.env.local` не в git; в `.env.example` только placeholder'ы.
- [ ] Заголовки задаются в `next.config.mjs` (`headers()`), а не в proxy.ts.
- [ ] CSP: `script-src 'unsafe-inline'` — известный долг (Next инлайнит
      bootstrap). Любое ослабление CSP фиксировать в `docs/SECURITY_AUDIT.md`.

## Как запускать проверку

```bash
# автоматический статический скан (то же, что в CI)
npx github:edtrackai/nextjs-supabase-stripe-security-checker . --fail-on=high

# типы и тесты
npm run typecheck
npm run test
```

Сканер — эвристика: находка A3 на `api/widget/lead` — ложное срабатывание
(авторизация по публичному `api_key`), H2 на JSON-LD — тоже. Реальные находки
сканера заносить в `docs/SECURITY_AUDIT.md`, а не «чинить» ради зелёного CI.

## Формат находки

```
SEVERITY | файл:строка | что не так | как эксплуатируется | как исправить
```

Без «возможно» и «потенциально»: либо есть путь эксплуатации, либо это не
находка, а заметка о долге. Уровни: critical (утечка PII/ключа, запись без
авторизации), high (обход авторизации, RCE, prompt poisoning), medium
(fail-open, утечка бизнес-данных, отсутствие заголовков), low (defense in depth).
