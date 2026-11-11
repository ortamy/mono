# Локальный запуск

## Требования

- **Node.js 20 LTS** (в GitHub Actions — 20; Next.js 16 требует современный Node).
- npm (lock-файл `package-lock.json` в репозитории).
- Windows / macOS / Linux. Проект собирается и на Windows, и на ubuntu-раннере.

## 1. Установка

```bash
git clone https://github.com/ortamy/mono.git
cd mono
npm install
```

`npm ci` — для CI и чистой установки по lock-файлу. Для ежедневной разработки
достаточно `npm install`.

## 2. Переменные окружения

```bash
cp .env.example .env.local
```

`.env.local` в `.gitignore` и **никогда** не коммитится. Минимум для запуска:

```env
NEXT_PUBLIC_SITE_URL=http://localhost:3000
```

Этого хватит, чтобы открыть сайт, демо и кабинет в мок-режиме. Чтобы виджет
реально отвечал, нужен ключ LLM:

```env
OPENROUTER_API_KEY=sk-or-v1-...
# необязательно: резерв при 402/502
DEEPSEEK_API_KEY=sk-...
DEEPSEEK_BASE_URL=https://api.deepseek.com
# необязательно: фильтр офтопа
TYPESAFE_API_KEY=
# необязательно: заявки в Telegram
TELEGRAM_BOT_TOKEN=
TELEGRAM_CHAT_ID=
# необязательно: Supabase-ветка
SUPABASE_URL=
SUPABASE_SERVICE_KEY=
# необязательно: /admin
ADMIN_LOGIN=admin
ADMIN_PASSWORD=<длинный случайный пароль>
# необязательно: планировщик задач агентов
CRON_SECRET=
# необязательно: письма «оплата получена» (Resend), см. docs/EMAIL_RESEND.md
RESEND_API_KEY=
EMAIL_FROM=
EMAIL_REPLY_TO=
EMAIL_ENABLED=0
```

Полный список и комментарии — в `.env.example`. После правки `.env.local`
перезапустить `npm run dev`: Next не подхватывает env на лету.

Сканер AEO-аудита (`/api/ai-search/audit/`) не ограничивает администратора: лимит
5/10 минут и суточный снимаются для живой сессии `/admin` и для аккаунта с
`accounts.role = 'admin'` (миграция 022):

```sql
update public.accounts set role = 'admin' where email = '<ваш email>';
```

Шапка показывает такого пользователя по почте, а не по названию тестовой
компании, — иначе вход под собой выглядел бы как чужой кабинет.

## 3. Запуск

```bash
npm run dev
# http://localhost:3000
```

Полезные адреса:

| URL | Что проверить |
|---|---|
| `/` | Главная, виджет `mono.` (ключ `sk_live_mono_main`) |
| `/demo/dental-house/` | Живой виджет Dental House, грузинский/русский |
| `/demo/hotel-support/` | Отель: заезд, парковка, трансфер |
| `/demo/kitchen-shop/` | Магазин: размеры, наличие, заказ |
| `/pricing/` | Тарифы из `data/agent-packages.ts` |
| `/dashboard/` | Кабинет: онбординг, база, настройки, диалоги |
| `/register/` | Self-serve регистрация (server-режим) |
| `/admin/` | Админка (нужны `ADMIN_*`) |

Серверные роуты работают в Node-режиме (Render, `npm run dev`); статический
экспорт `out/` — только для локальных проверок и без API.

## 4. Команды

| Команда | Что делает |
|---|---|
| `npm run dev` | Dev-сервер |
| `npm run build` | Продакшн-сборка Next |
| `npm start` | Запуск собранного приложения |
| `npm run build:static` | Статический экспорт в `out/` (локальная проверка) |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run lint` | ESLint |
| `npm run test` | Все TS-тесты через `tsx` |
| `npm run wbgen` | CLI генератора карточек WB |
| `npm run wbgen:render` | Рендер всех карточек |

Отдельный тест:

```bash
npx tsx tests/widget-config.test.mts
npx tsx tests/pilot-clients.test.mts
```

## 5. Windows: что важно

- Не используйте `VAR=value команда` в cmd/PowerShell — проект рассчитан на
  `.env.local` и кросс-платформенные скрипты.
- Перед `npm run build:static` **остановите** `npm run dev` и другие сборки:
  Windows не даст переименовать каталог с открытыми хэндлами (EPERM).
- Если после прерванной статической сборки остался
  `app/api/_skip_static_export` — см.
  [TROUBLESHOOTING.md](TROUBLESHOOTING.md).
- Пути в проекте — через `path.join`, не через ручные `\`.

## 6. Первый запуск без ключей

- Главная и страницы работают: контент из JSON.
- Виджет демо без `OPENROUTER_API_KEY` покажет заглушку «демо-режим».
- Заявка без Telegram уйдёт в `tmp-demo-leads/leads.jsonl`, если файл доступен.
- Кабинет и админка работают с файловым стором.
- Метрики пишутся в `tmp-metrics/state.json`.

## 7. Проверка перед коммитом

```bash
npm run typecheck
npm run test
npm run build
```

Если меняли UI — проверить мобильную ширину (375 px) и что виджет не перекрывает
контент. Если меняли API — curl-проверки из
[API_REFERENCE.md](../02-architecture/API_REFERENCE.md).

## Связанные документы

- [Деплой](DEPLOYMENT.md)
- [Troubleshooting](TROUBLESHOOTING.md)
- [Онбординг клиента](../onboarding-client.md)
