# Транзакционные письма (Resend): «оплата получена»

> **Частично устарело** (сверено 12.11.2026). Канон текущей архитектуры —
> [02-architecture/CURRENT_ARCHITECTURE.md](02-architecture/CURRENT_ARCHITECTURE.md).
> Гостевой чекаут `aeo_checkout_sessions` удалён в `105`; письма теперь уходят по
> заказам marketplace (`lib/admin/aeo/notify.ts`).

Письмо клиенту после подтверждённой оплаты гостевого AEO-аудита: спасибо, пакет,
сумма и обещание отчёта в течение 48 часов. Входящего ящика у студии нет —
ответы клиента уходят в Telegram, а сам ящик нужен только как обратный адрес.

## Что где лежит

| Файл | Роль |
|---|---|
| `lib/email/config.ts` | env, `emailConfigured()`, лимиты попыток и lease |
| `lib/email/resend.ts` | `POST /emails`: таймаут, `Idempotency-Key`, маппинг ошибок |
| `lib/email/templates/aeo-paid.ts` | RU/EN шаблон: subject, HTML, plain-text |
| `lib/email/deliver-paid.ts` | claim → рендер → отправка → фиксация/алерт |
| `lib/payments/checkout.ts` | `claimPaidEmail`, `markPaidEmailSent`, `failPaidEmail`, `listPaidEmailBacklog` |
| `app/api/payments/blockbee/callback/route.ts` | `after()`: ставит письмо в фон после `*ok*` |
| `app/api/cron/payments-reconcile/route.ts` | отправка сразу после активации сверкой |
| `app/api/cron/emails/route.ts` | свип долга: `paid` + `email_sent_at is null` |
| `.github/workflows/emails-dispatch.yml` | расписание свипа: каждые 5 минут |
| `supabase/migrations/096_email_delivery.sql` | `email_attempts`, `email_last_error`, `email_locked_until`, `email_provider_id` |
| `tests/email-paid.test.mts` | шаблон, экранирование, конфиг, маппинг ошибок, claim |
| `scripts/email-preview.mts` | рендер RU/EN в `tmp/` без отправки |

## Поток

```text
BlockBee (pending=0, подпись)
  → callback: settleGuestCheckout (CAS → paid)
  → ack *ok*  +  after(deliverPaidEmail)      ← письмо вне критического пути
  → Telegram админу (как раньше)
  ↓ если after() не выполнился (рестарт, сон инстанса)
GitHub Actions (5 мин) → /api/cron/emails → те же сессии → deliverPaidEmail
```

## Почему так

- **Вебхук не ждёт Resend.** Лежащий провайдер не должен превращать подтверждение
  оплаты в 5xx (BlockBee начнёт ретраить) и не должен задерживать `*ok*`.
- **`after()` — ускоритель, не гарантия.** Процесс может умереть сразу после
  ответа, поэтому долг по письму живёт в БД: `status = 'paid' and email_sent_at
  is null`.
- **Без отдельной outbox-таблицы.** Письмо одно на сессию; сама сессия и есть
  долг. Outbox понадобится, когда видов писем станет 3+ (отчёт готов, напоминание,
  чек подписки).
- **Свип раз в 5 минут, а не 15.** Благодарность через четверть часа выглядит как
  забытый клиент.

## Переменные окружения

| Переменная | Обяз. | Смысл |
|---|---|---|
| `RESEND_API_KEY` | да | ключ `re_…` с правами **Sending access** |
| `EMAIL_FROM` | да | `mono. <hello@mail.getmono.site>` — имя и адрес на подтверждённом домене |
| `EMAIL_REPLY_TO` | нет | `hello@getmono.site`; пусто — Resend подставит `from` |
| `EMAIL_ENABLED` | да | `1` включает доставку; `0`/пусто — выключена |
| `CRON_SECRET` | уже есть | защита `/api/cron/emails` |

`EMAIL_ENABLED=0` — нормальное стартовое состояние: код деплоится до DNS, письма
ждут в БД и уйдут после включения (но не старше 72 часов). Флаг виден в
`/api/health` (`checks.email`).

## Настройка Resend (Ops)

1. **resend.com → Domains → Add** — добавить поддомен `mail.getmono.site`
   (не корень: репутация корня остаётся чистой). Регион выбрать сразу, потом его
   не поменять.
2. Прописать в DNS записи из дашборда: DKIM (CNAME), SPF (TXT), MX для
   return-path/bounces, DMARC (TXT, старт `p=none`, затем `p=quarantine`).
3. **API Keys → Create** — ключ «Sending access», положить в Render →
   Environment → `RESEND_API_KEY`.
4. Отправить тест в Gmail/Outlook/Proton и проверить «Show original»:
   `spf=pass`, `dkim=pass`, `dmarc=pass`.
5. Только после этого `EMAIL_ENABLED=1`.

## Идемпотентность

Четыре замка, каждый закрывает свой сценарий:

1. `settleGuestCheckout` переводит сессию в `paid` через CAS — повторный вебхук
   получает `duplicate` и письмо не ставит.
2. `claimPaidEmail` — атомарный CAS: поднимает `email_attempts`, ставит lease на
   2 минуты. Второй воркер (вебхук vs свип) письмо не возьмёт.
3. Resend `Idempotency-Key: aeo-paid/<sessionId>` — 24 часа: падение между
   отправкой и записью `email_sent_at` не даёт второго письма.
4. `email_attempts` + `email_last_error`: постоянная ошибка (401/403/422) сразу
   закрывает попытки и уходит админу в Telegram, а не ретраится вечно.

Ограничение: за пределами 24 часов и после 5 попыток автоматики нет — нужен
ручной разбор (сессия видна в БД по `email_last_error`).

## Локальная проверка

```bash
npx tsx tests/email-paid.test.mts   # 81 проверка: шаблон, экранирование, claim
npm run email:preview               # tmp/email-paid-ru.html и -en.html
```

Сквозной прогон без Resend: `EMAIL_ENABLED=0` → в вебхуке письмо не уходит, статус
сессии `paid` ставится, `/api/cron/emails` отвечает `{ok:true,enabled:false}`.

## Отладка

| Симптом | Причина | Что делать |
|---|---|---|
| `email_sent_at` не появляется, `email_last_error` пустой | `EMAIL_ENABLED` не `1`, нет ключа или `EMAIL_FROM` | `/api/health` → `checks.email` |
| `Resend 401/403` | ключ отозван или не тот тип | новый «Sending access», обновить env |
| `Resend 422` | невалидный адрес клиента | письмо не повторить; связаться в Telegram |
| `email_attempts = 5` | исчерпаны попытки | найти `email_last_error`, отправить вручную |
| Письмо в спаме у одного клиента | домен новый, нет прогрева | проверить SPF/DKIM/DMARC, не менять контент-шаблон |
| `column "email_attempts" does not exist` | не применена миграция 096 | выполнить `supabase/migrations/096_email_delivery.sql` |
