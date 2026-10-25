# Свой домен и платный Render

> Статус на 2026-10-26: домен **не подключён**. Канон — `https://mono-79im.onrender.com`.
> Код готов к переезду: canonical/sitemap/robots читают `NEXT_PUBLIC_CANONICAL_URL`,
> пустое значение возвращает Render.

## 1. Купить домен и оплатить Render

1. Домен у регистратора (Cloudflare Registrar, Namecheap, reg.ge — без разницы).
2. Render: перевести сервис с **Free** на платный инстанс (Starter).
   Free засыпает через ~15 минут, первый ответ до ~30 секунд — для трафика и
   виджета это хуже отсутствия виджета.
3. В Render → **Settings → Custom Domains** добавить apex (`example.ge`) и,
   если нужно, `www`. Render покажет точные DNS-записи — используйте их, а не
   значения из чужих инструкций.

## 2. DNS

- apex: запись, которую показывает Render (обычно `ALIAS`/`A` на его адрес);
- `www`: `CNAME` на onrender-хост или на apex;
- дождаться статуса **Verified** и TLS-сертификата в Render (выпускается сам).

## 3. Переменные Render

| Переменная | Значение |
|---|---|
| `NEXT_PUBLIC_SITE_URL` | `https://<домен>` |
| `NEXT_PUBLIC_CANONICAL_URL` | `https://<домен>` |
| `NEXT_PUBLIC_BASE_PATH` | пусто |

После сохранения — **Manual Deploy** (это `NEXT_PUBLIC_*`, они вшиваются на
сборке, простого рестарта недостаточно).

Проверить в HTML:

- `<link rel="canonical" href="https://<домен>/...">`
- `sitemap.xml` и `robots.txt` (`Host:`) на новом хосте;
- OG-картинка `https://<домен>/api/og`.

## 4. Telegram webhook

URL вебхука меняется вместе с доменом, иначе ответы менеджера продолжат идти
на старый хост (он жив, но канон должен быть один):

```powershell
$bot = 'TELEGRAM_BOT_TOKEN'
$secret = 'TELEGRAM_WEBHOOK_SECRET'
$payload = @{
  url = 'https://<домен>/api/widget/messages/'
  secret_token = $secret
} | ConvertTo-Json -Compress

Invoke-RestMethod -Method Post `
  -Uri "https://api.telegram.org/bot$bot/setWebhook" `
  -ContentType 'application/json; charset=utf-8' `
  -Body ([System.Text.Encoding]::UTF8.GetBytes($payload))
```

Проверить: `getWebhookInfo` → новый `url`, `pending_update_count: 0`; POST на
`/api/widget/messages/` без заголовка → `403`.

## 5. Keep-alive и мониторинг

`.github/workflows/keep-alive.yml` содержит `BASE_URL` с onrender-адресом.
После переезда обновить его на домен (иначе пингуется старый хост, а сводка
уходит с него). Если onrender остаётся доступным — это не ошибка, но
мониторить надо канон.

## 6. SEO и старый адрес

- Canonical/sitemap уже будут на домене — проверить, что старые страницы не
  отдают canonical на onrender.
- onrender-адрес лучше оставить рабочим: на него могут быть завязаны старые
  сниппеты виджета и закладки. 301 с него на домен — опционально; **не**
  редиректить `/api/*` и `/widget.js`, иначе сломаются уже вставленные скрипты.
- Добавить домен в Google Search Console / Яндекс.Вебмастер, отправить sitemap.
- Проверить `robots.txt` и `sitemap.xml` на новом хосте.

## 7. Что проверить после переезда

- [ ] `https://<домен>/` и `/pricing/` — 200, TLS валиден.
- [ ] canonical, OG, sitemap, robots — новый домен.
- [ ] виджет: config 200, чат отвечает, заявка приходит в Telegram.
- [ ] HITL: ответ менеджера реплаем доходит до нужной сессии.
- [ ] `/admin`, `/dashboard` — вход и куки работают (куки host-only, менять не нужно).
- [ ] `getWebhookInfo` — новый URL, ошибок нет.
- [ ] Render больше не спит; keep-alive переключён.
- [ ] onrender-адрес не сломан для старых сниппетов.

## Связанные документы

- [Деплой](DEPLOYMENT.md)
- [Troubleshooting](TROUBLESHOOTING.md)
