# SEO-агент: ручной запуск и секреты

## Секреты (GitHub Actions)

Задаются в Settings → Secrets and variables → Actions:

- `OPENAI_API_KEY` или `ANTHROPIC_API_KEY` — LLM-провайдер
- `TELEGRAM_BOT_TOKEN` — уведомления
- `TELEGRAM_CHAT_ID` — чат для уведомлений
- `GITHUB_TOKEN` — встроенный, выдаётся автоматически

## Ручной запуск

```bash
node scripts/seo-agent.mjs --dry-run --limit=1
node scripts/seo-agent.mjs --apply
```

## Файлы

- `last-run.json` — создаётся скриптом, в gitignore.
- `gsc.json` — опционально, метрики Search Console.
- `trends.json` — опционально, текущие тренды (массив ключей).
