# Проверка статистики о провале GenAI/agentic-пилотов

_Метод: web_search/web_fetch были недоступны (HTTP 402, нулевой баланс API поиска), поэтому источники проверялись напрямую — через архивные копии Internet Archive (HTTP 200) и извлечённый текст первичных документов. Все цитаты ниже взяты из текста самих источников, а не из поисковых сниппетов._

## 1. MIT NANDA — «95% пилотов без эффекта на P&L»

- **Точная формулировка (отчёт):** «Despite $30–40 billion in enterprise investment into GenAI, this report uncovers a surprising result in that 95% of organizations are getting zero return» (Executive Summary, с. 2); также: «The 95% failure rate for enterprise AI solutions represents the clearest manifestation of the GenAI Divide» (с. 7).
- **Организация:** MIT NANDA (Project NANDA); авторы A. Challapally, C. Pease, R. Raskar, P. Chari. Подзаголовок: «Preliminary Findings from AI Implementation Research», версия v0.1.
- **Дата:** июль 2025 (обложка); исследовательский период — январь–июнь 2025.
- **URL:** https://mlq.ai/media/quarterly_decks/v0.1_State_of_AI_in_Business_2025_Report.pdf
- **Ограничения:** 52 интервью + 153 анкеты + обзор 300+ публичных инициатив; успех определялся как «marked and sustained productivity and/or P&L impact» по словам респондентов; авторы прямо пишут: «These figures are directionally accurate based on individual interviews rather than official company reporting». Не рецензировано, аудированной P&L-статистики нет. Ходовая формулировка «95% пилотов не дают измеримого эффекта на P&L» — парафраз; в отчёте речь о «zero return» для организаций.
- **RU:** «Согласно отчёту MIT NANDA “The GenAI Divide: State of AI in Business 2025” (июль 2025), 95% организаций не получают отдачи от инвестиций в генеративный ИИ — вывод основан на 52 интервью и 153 анкетах, а не на аудированных финансовых данных».

## 2. Gartner — >40% agentic-проектов отменят к концу 2027

- **Точная формулировка:** «Over 40% of agentic AI projects will be canceled by the end of 2027, due to escalating costs, unclear business value or inadequate risk controls, according to Gartner, Inc.»
- **Организация/дата:** Gartner, Inc.; пресс-релиз 25 июня 2025 (Сидней), аналитик Anushree Verma.
- **URL:** https://www.gartner.com/en/newsroom/press-releases/2025-06-25-gartner-predicts-over-40-percent-of-agentic-ai-projects-will-be-canceled-by-end-of-2027
- **Ограничения:** это прогноз, а не измеренный результат; опирается на опрос вебинара (январь 2025, 3 412 участников) и оценку «agent washing»; горизонт 2027 ещё не наступил.
- **RU:** «Gartner прогнозирует, что более 40% проектов агентного ИИ будут свёрнуты к концу 2027 года из-за роста затрат, неясной бизнес-ценности и недостаточных контролей риска (пресс-релиз Gartner, 25 июня 2025 г.)».

## 3. Gartner — ~30% GenAI-проектов забросят после PoC к концу 2025

- **Точная формулировка:** «At least 30% of generative AI (GenAI) projects will be abandoned after proof of concept by the end of 2025, due to poor data quality, inadequate risk controls, escalating costs or unclear business value, according to Gartner, Inc.»
- **Организация/дата:** Gartner, Inc.; пресс-релиз 29 июля 2024 (Сидней), Rita Sallam.
- **URL:** https://www.gartner.com/en/newsroom/press-releases/2024-07-29-gartner-predicts-30-percent-of-generative-ai-projects-will-be-abandoned-after-proof-of-concept-by-end-of-2025
- **Ограничения:** формулировка «at least 30%», а не «около 30%»; прогноз 2024 года о горизонте, который уже прошёл, при этом Gartner не опубликовал верифицируемого «scorecard» с фактическим числом; в релизе приводится вилка затрат $5–20 млн на внедрение.
- **RU:** «Gartner прогнозировал, что как минимум 30% проектов генеративного ИИ будут заброшены после стадии proof of concept к концу 2025 года из-за качества данных, затрат и неясной ценности (пресс-релиз Gartner, 29 июля 2024 г.)».

## 4. Галлюцинации в прикладных задачах

**(a) Юридические ссылки — 17–33%**
- **Точная формулировка:** «we find that the AI research tools made by LexisNexis (Lexis+ AI) and Thomson Reuters (Westlaw AI-Assisted Research and Ask Practical Law AI) each hallucinate between 17% and 33% of the time».
- **Источник/дата:** Magesh, Surani, Dahl, Suzgun, Ho et al., «Hallucination-Free? Assessing the Reliability of Leading AI Legal Research Tools», arXiv:2405.20362 (май 2024).
- **URL:** https://arxiv.org/abs/2405.20362
- **Ограничения:** пререгистрированное, но точечное измерение 2024 года (вендоры с тех пор обновили системы); метрика — неверные/неподкреплённые ответы в юридическом ресёрче, не извлечение данных из бизнес-документов.
- **RU:** «Пререгистрированное исследование Стэнфорда (arXiv:2405.20362, 2024) показало, что ИИ-инструменты Lexis+ AI и Westlaw галлюцинируют в 17–33% случаев при юридическом поиске и цитировании».

**(b) Суммаризация — 1,8–5,3%**
- **Данные:** лидерборд Vectara HHEM, «Last updated on October 22, 2026»: доля галлюцинаций у топ-моделей 1,8–5,3% (напр., openai/gpt-5.4-nano — 3,1%, deepseek-ai/DeepSeek-V3.2-Exp — 5,3%).
- **URL:** https://github.com/vectara/hallucination-leaderboard
- **Ограничения:** вендорский лидерборд, одна задача (суммаризация документа относительно источника), судья — модель Vectara HHEM; колонка «answer rate» показывает, что часть моделей чаще уходит от ответа (у Phi-4 — 80,7%).
- **RU:** «По лидерборду Vectara HHEM (обновление 22 октября 2026 г.) доля галлюцинаций при суммаризации документов у ведущих моделей составляет 1,8–5,3% — на порядок ниже, чем в открытых юридических задачах, что говорит о сильной зависимости от типа задачи».

## 5. Стоимость малых vs фронтирных моделей (начало 2026)

- **DeepSeek (Models & Pricing, снимок 4 февраля 2026):** deepseek-chat = DeepSeek-V3.2; $0,028 / 1M входных токенов при попадании в кэш, $0,28 при промахе, $0,42 / 1M выходных. URL: https://api-docs.deepseek.com/quick_start/pricing
- **OpenAI (Standard tier, снимок 1 февраля 2026):** gpt-4o-mini — $0,15 вход / $0,60 выход; gpt-5.1 — $1,25 / $10,00; gpt-5.2 — $1,75 / $14,00 за 1M токенов. URL: https://platform.openai.com/docs/pricing
- **Соотношение:** малые модели дешевле фронтирных примерно в 4,5–6 раз по входу и в 24–33 раза по выходу.
- **Ограничения:** это прайс-листы (без скидок за батчи/кэш и корпоративных тарифов), они меняются ежемесячно; **данных о латентности в проверенных источниках нет — «не подтверждено»**, для latency нужны независимые замеры (Artificial Analysis и т. п.).
- **RU:** «На начало 2026 года DeepSeek-V3.2 стоит $0,28 за 1 млн входных и $0,42 за 1 млн выходных токенов, тогда как фронтирные модели OpenAI — $1,25–1,75 и $10–14 соответственно, то есть малые модели дешевле в 5–30 раз по совокупной стоимости инференса (прайс-листы DeepSeek и OpenAI, февраль 2026)».
