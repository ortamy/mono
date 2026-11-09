# 2026-11-09 · Pre-Flight: Customer Insights Agent (Mode 4)

**Статус:** Pre-Flight готов, код не писался. Ждёт Approve владельца.

Полный документ (архитектура графа, источники, схема отчёта, системный промпт, billing,
риски, план сборки): [`reports/PREFLIGHT_CUSTOMER_INSIGHTS_AGENT_2026-11-09.md`](../reports/PREFLIGHT_CUSTOMER_INSIGHTS_AGENT_2026-11-09.md).

Коротко:

- **Что** — второй self-serve агент маркетплейса: публичный спрос → доказанные боли
  (insight = боль + обход + плательщик + цитата + идея фичи).
- **Граф** — LangGraph-библиотека внутри Next.js (`intake → plan → collect → triage → extract →
  cluster → score → stress_test → gate → market → synthesize → render → settle`), состояние
  сериализуемо, чекпойнт в Postgres, никакого второго рантайма.
- **Числа — только код:** score и TAM считает детерминированная формула; модель, приславшая
  число, отбрасывается валидатором.
- **Источники:** HN / Stack Exchange / Product Hunt / App Store RSS / X API (pay-per-use) +
  сниппет-слой для Reddit/Quora/G2. Reddit, G2, Quora, Google Play, YouTube — не собираем
  до лицензии (ToS/лицензионный тупик).
- **Деньги:** подписка ($149/4 прогона, $521.50/12, custom) + кредиты сверх пакета через
  `usage_ledger`; per-agent квота `runsPerMonth` включается (в AX-роуте она намеренно
  отключена: `usedRuns: 0`).
- **Долгий прогон:** `after()` + `pending` + поллинг + heartbeat + cron-tick (паттерн
  AEO-агента), без нового воркера. Черновик-заглушка уже в миграции 110 (109 занят
  параллельной работой по бандлам); полный агент — следующие свободные префиксы.
- **Возвраты:** провал = 100%, `weak_report` = 50%, `thin_evidence` (данных нет) = 100%.

Решения, которые нужны до старта (12 вопросов, §12 отчёта): LangGraph как библиотека,
цены, потолок `maxCreditsPerRun` (сейчас 50 — мало), бюджет X API, переговоры с Reddit,
хранение сырья 30 дней, бесплатный preview, `insight_pains` как общий актив.
