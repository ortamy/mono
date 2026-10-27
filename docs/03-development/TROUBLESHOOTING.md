# Troubleshooting

## Быстрая диагностика

```bash
npm run typecheck
npm run test
npm run build
curl "http://localhost:3000/api/widget/config/?api_key=sk_demo_dental"
```

Смотрите логи процесса (`[widget/chat]`, `[widget/lead]`, `[jev]`,
`[widget/config]`) и статус-коды. Большинство «виджет молчит» — это 403 домена,
отсутствующий ключ LLM или CORS, а не модель.

---

## 1. EPERM при `npm run build:static`

**Симптом:**

```text
[build:static] Не удалось временно убрать app/api/widget из сборки (EPERM).
Остановите запущенные next dev / next build на этом проекте и повторите команду.
```

**Причина:** Windows не позволяет переименовать каталог, который держит
запущенный `next dev`/`next build` (или антивирус/редактор). Скрипт уводит
серверные роуты в `_skip_static_export` через `renameSync` — это и падает.

**Что делать:**

1. Остановить все `next dev`, `next build` и `npm run dev` на проекте.
2. Проверить, не остался ли процесс Node:
   ```powershell
   Get-Process node -ErrorAction SilentlyContinue
   ```
3. Убедиться, что `app/api/widget`, `app/api/account`, `app/api/admin` на месте:
   ```powershell
   Test-Path app/api/widget
   ```
4. Повторить `npm run build:static`. Скрипт идемпотентно восстанавливает роуты в
   начале и в `finally`.

Не удаляйте `_skip_static_export` вручную, пока не проверили, что копия роутов
уже есть в `app/api/`.

---

## 2. 502 / «Не удалось получить ответ» (баланс OpenRouter)

**Симптом:** `POST /api/widget/chat` → `502`, в логах
`[widget/chat] LLM request failed` или `402`/`502` от OpenRouter.

**Причина:** на балансе OpenRouter закончились деньги (402) или сбой апстрима
(502). Виджет без резерва молчит — для клиники это потерянный пациент.

**Что делать:**

1. Проверить баланс OpenRouter и ключ `OPENROUTER_API_KEY`.
2. Если задан `DEEPSEEK_API_KEY`, код сам повторяет запрос напрямую в DeepSeek.
   В логах ищите провайдера `deepseek`; подробности —
   [002-why-deepseek-fallback.md](../05-archive/002-why-deepseek-fallback.md).
3. Если резерва нет — добавить ключ и перезапустить/передеплоить.
4. Не считать 502 «сбоем виджета»: сначала проверьте биллинг LLM.

Проверка ключа:

```bash
curl -s https://openrouter.ai/api/v1/auth/key \
  -H "Authorization: Bearer $OPENROUTER_API_KEY"
```

---

## 3. `_skip_static_export`: пропали или задвоились роуты

**Симптомы:**

- после `build:static` нет `app/api/widget` (или `account`/`admin`);
- в `app/api/_skip_static_export/` лежит копия;
- предупреждение:
  `app/api/<name> уже существует, а в _skip_static_export осталась копия`.

**Причина:** сборка была убита между `rename` туда и обратно, либо две сборки
шли одновременно и подрались за каталог.

**Что делать:**

1. Остановить все сборки/дев-серверы.
2. `git status --short app/api` — понять, какие файлы есть, а каких нет.
3. Если `app/api/widget` отсутствует, а копия в `_skip_static_export/widget`
   есть — перенести её обратно (или запустить `npm run build:static` ещё раз:
   `restoreServerOnlyRoutes()` срабатывает в начале).
4. Если каталог существует **и** копия существует — сравнить содержимое
   (`git diff --no-index`) и оставить актуальную версию, лишнее удалить.
5. Удалять `_skip_static_export` можно только когда он пуст. Скрипт делает это
   сам; слепое `rm -rf` уже приводило к потере файлов роутов.

---

## 4. Виджет не появляется / не открывается

| Проверка | Что искать |
|---|---|
| Скрипт на странице | `<script src="/widget.js" data-api-key="...">` до `</body>` |
| Сеть | `GET /widget.js` → 200, `GET /api/widget/config/` → 200 |
| Консоль | CORS-ошибка, 403, 404 |
| Домен | `Origin` сайта совпадает с `domain` клиента (поддомены разрешены) |
| Ключ | `sk_demo_dental`, `sk_live_mono_main` или `sk_live_<32 base36>` |
| Флаг | `widgetEnabled: false` в аккаунте → 403 |
| Подписка | `status !== 'active'` или истёк `subscription_ends_at` → 403 |

`origin: null` (file://, sandbox-iframe) считается чужим — для локальных
проверок используйте `localhost` и добавьте его в `domains`.

---

## 5. 403 «Домен не разрешён для этого API-ключа»

- В `clients.domain` / JSON клиента записан домен без схемы и `www` — это ок,
  `hostOf` нормализует.
- Проверьте, что сайт открыт по тому же хосту (не `www.` vs без, не staging).
- Добавьте `localhost`/`127.0.0.1` в `domains` для локальных тестов.
- Пустой домен отключает проверку — так сделано для демо; для боевого клиента
  домен обязателен.

---

## 6. 404 «Client not found»

- Ключ не найден ни среди пилотов, ни среди self-serve, ни в Supabase.
- Проверьте `lib/pilot-clients.ts`, `data/accounts.json`, таблицу `clients`.
- После добавления пилота нужен деплой/перезапуск: JSON читается на старте.
- Для Supabase — проверьте `SUPABASE_URL`/`SUPABASE_SERVICE_KEY` и что ключ
  записан без пробелов.

---

## 7. 429 «Слишком много сообщений»

- Чат: 10 запросов/минуту на `api_key + IP`.
- Заявки: 5 за 10 минут.
- Метрики: 60 открытий/час.
- Лимиты в памяти процесса: при нескольких инстансах они не общие.
- Для тестов делайте паузу или меняйте IP/ключ; в прод не отключайте.

---

## 8. Telegram не присылает заявки

1. Проверить `TELEGRAM_BOT_TOKEN` и `TELEGRAM_CHAT_ID` (бот добавлен в чат,
   chat_id отрицательный для групп).
2. Открыть `tmp-demo-leads/leads.jsonl`: если заявка там, Telegram не настроен
   или недоступен; клинике в таком виде отдавать нельзя.
3. `GET /api/widget/metrics/daily/` — если 502, Telegram точно не принимает.
4. Ответ менеджера: нужен webhook (`POST /api/widget/messages/` +
   `TELEGRAM_WEBHOOK_SECRET`) или запущенный `scripts/telegram-manager.mjs`.
5. Не отправляйте в Telegram сырой HTML: `lib/telegram.ts` экранирует ввод;
   свои сообщения тоже экранируйте.

---

## 9. Jev отсекает нормальные вопросы

- Симптом: клиент получает «расскажите, что нужно, или оставьте контакт» на
  вопрос, который бот должен был понять, или диалог обрывается отказом.
- Порог `0.5`; формулировка вопроса в `lib/jev.ts` уже расширена под клиники,
  магазины и общие бизнес-темы.
- Деловое намерение («задача», «проект», «нужно», «сделать», «сколько стоит»)
  обходит фильтр детерминированно (`isLeadIntent` в `lib/widget-agent.ts`).
  Если режет новую формулировку — добавьте её туда, а не в промпт Jev.
- Офтоп больше не получает грубый отказ: ответ — квалификация лида
  (`qualificationReply`), без вызова LLM.
- Без `TYPESAFE_API_KEY` фильтр выключен (fail-open), сообщения идут в LLM.
- Ошибка/таймаут Jev тоже пропускает сообщение.
- Явная просьба позвать человека обходит фильтр.
- Если режет систематически — смотрите лог `[widget/chat] message filtered by
  Jev` и правьте инструкцию, а не отключайте фильтр навсегда.

---

## 10. Бесплатный лимит: «консьерж временно недоступен»

- 200 **уникальных диалогов** на self-serve аккаунт. Одна беседа = один диалог.
- Счётчик — по `dialogId` в журнале `data/accounts.json`.
- `config` продолжает отдаваться с `limit_exhausted: true`, чтобы окно чата
  открывалось.
- Сброс лимита = очистка журнала/аккаунта (только вручную и осознанно); в
  проде так делать нельзя без согласования.
- Тариф подключается вручную: счёт в GEL и активация в админке. Автоматического
  вебхука оплаты нет — проверяйте статус аккаунта после платежа.

---

## 11. Supabase недоступен

- На Render Supabase — основной стор: `accounts`, `account_sessions`,
  `account_chat_logs`, `leads`, `payments`, `admin_actions`. Проверка:
  `GET $SUPABASE_URL/rest/v1/accounts?select=id&limit=1` с service-ключом.
- Ошибки `42P01`/`PGRST205` означают, что схема не создана: выполните
  `supabase/migrations/003_admin_core.sql`, затем `004_security_rls.sql`.
- Пока схема не готова, приложение уходит в файловый fallback
  (`data/accounts.json`), а админка показывает режим «Файл».
- `503` — не заданы `SUPABASE_URL`/`SUPABASE_SERVICE_KEY` или не создался клиент.
- Порядок миграций — в [DATA_MODEL.md](../02-architecture/DATA_MODEL.md).

---

## 12. Render «спит», первый ответ ~30 секунд

- Бесплатный инстанс засыпает после ~15 минут.
- `.github/workflows/keep-alive.yml` пингует каждые 10 минут и раз в день шлёт
  сводку.
- Для боевой клиники нужен платный инстанс или другой хостинг.

---

## 13. Сборка падает на типах / статике

- `npm run typecheck` показывает файл и строку; CI гоняет его до экспорта.
- `output: 'export'` падает на GET-роутах без `force-static` — серверные роуты
  уводятся скриптом; не добавляйте новые GET-роуты с query без пометки.
- `redirects()` в static export отключены — иначе падает статический экспорт.
- `app/robots.ts`, `app/sitemap.ts`, `/api/og` помечены `force-static`; не
  убирайте это без проверки `build:static`.

---

## 14. Где смотреть логи

| Что | Где |
|---|---|
| Render | Logs сервиса; ищите `[widget/*]`, `[jev]` |
| Локально | Терминал `npm run dev` |
| Метрики | `tmp-metrics/state.json` |
| Заявки-резерв | `tmp-demo-leads/leads.jsonl` |
| Сессии HITL | `tmp-chat/sessions.json` |
| Диалоги Supabase | таблица `chat_logs` |
| Self-serve | `data/accounts.json` |

## Связанные документы

- [SETUP](SETUP.md)
- [DEPLOYMENT](DEPLOYMENT.md)
- [API](../02-architecture/API_REFERENCE.md)
