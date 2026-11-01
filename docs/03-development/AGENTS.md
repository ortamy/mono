# Задачи и агенты (`/admin/tasks`, `/admin/agents`)

Внутренний конструктор фоновых задач: админ создаёт задачу, выбирает агента и
расписание, запускает вручную или ждёт планировщик. Результат каждого запуска —
markdown в `task_runs.result_md`, история видна в админке.

Старый статический пульт `/robots` заменён: страница отдаёт meta refresh на
`/admin/agents`.

## Модель

| Сущность | Где | Что |
|---|---|---|
| `agents` | Supabase / `data/agents.json` | Исполнители. Сиды: `night-shift`, `seo-auditor`, `link-keeper`, `competitor-scout`, `knowledge-keeper`, `operator`, `ceo-strategist`, `cto-architect`, `sales-closer`, `qa-inspector`, `finance-controller` |
| `tasks` | Supabase / `data/agents-tasks.json` | Что запускать: `type`, `schedule`, `enabled`, `config` (JSONB) |
| `task_runs` | Supabase / `data/agents-task-runs.json` | История: `status`, `summary`, `result_md`, `error` |

Типы задач MVP: `content-draft`, `seo-audit`, `link-check`,
`competitor-research`, `education-sync`, `manual`.

Расписания: `manual` (только кнопкой), `nightly` (02:00 UTC), `weekly`
(понедельник 02:00 UTC). Произвольный cron не поддерживается намеренно.

## Как создать задачу

1. `/admin/tasks` → «Новая задача».
2. Имя, агент, тип, расписание, поля конфига.
3. «Создать». Дальше — «Запустить» или ждать планировщика.

Конфиг валидируется zod-схемой на сервере (`lib/agents/types.ts`,
`TASK_CONFIG_SCHEMAS`). Невалидный конфиг даёт 400 с `issues`, а не 500.

## C-suite агенты (AI Board of Directors)

Пять исполнителей внутреннего «совета директоров»: `ceo-strategist`,
`cto-architect`, `sales-closer`, `qa-inspector`, `finance-controller`. Агентов и
их задачи по умолчанию добавляет `supabase/migrations/025_csuite_agents.sql`; в
файловом режиме — `SEED_AGENTS` и `SEED_TASKS` в `lib/agents/store.ts` (задачи
досеиваются один раз при появлении агента).

Задачи создаются типа `manual` с инструкцией в `config.instruction`: отдельных
обработчиков под эти роли пока нет, поэтому запуск отдаёт инструкцию и
чек-лист, а не выдуманный машинный анализ. Расписание — `manual` (запуск
кнопкой). Реальную автоматизацию даст новый тип задачи с обработчиком — см.
«Как добавить тип задачи».

## Agent Command Center (`/admin/agents`)

Карточка агента — не только счётчики: её можно запустить и сразу прочитать
отчёт модели.

- `POST /api/admin/agents/run` принимает `{ agentId }`, берёт роль агента и
  инструкцию его задачи по умолчанию (`config.instruction`), зовёт модель
  (`lib/agents/executive.ts`, OpenRouter → DeepSeek → Vibecode) и возвращает
  Markdown. Исключение — `outreach-hunter`, см. раздел ниже.
- Каждый запуск сохраняется в `agent_runs` (миграция `026_agent_runs.sql`);
  в файловом режиме — `data/agent-runs.json`. В `admin_actions` пишется факт
  `agent.run` / `agent.run_failed` для аудита.
- «Ценность» в карточке = число успешных отчётов с `value_generated = true`;
  «Последний запуск» — самый свежий из отчётов и запусков задач.
- UI: кнопка «Запустить» с состоянием загрузки и модалка с отчётом
  (`components/admin/agents/agent-result-modal.tsx`).
- Ключи: `OPENROUTER_API_KEY` / `DEEPSEEK_API_KEY` / `VIBECODE_API_KEY`.
  Vibecode — третий и последний провайдер лестницы (`lib/agents/llm.ts`),
  OpenAI-совместимый шлюз: включается, когда первые два ответили 401/402/5xx.
  Каждый провайдер пробуется ровно один раз. Без единого ключа роут честно
  отвечает 502; если отказали все три — текст ошибки прямо просит проверить
  балансы OpenRouter, DeepSeek и Vibecode.
- Адрес Vibecode по умолчанию — `https://vibecode.moe/v1` (тот же шлюз, что у
  Jev), модель — `gpt-6-sol` (проверена по OpenAI-контракту); переопределяются
  `VIBECODE_BASE_URL` и `VIBECODE_MODEL`. Для ключей Bitrix24 —
  `https://vibecode.bitrix24.com/v1`.

## Аутрич из карточки (`outreach-hunter`)

Кнопка «Запустить» у `outreach-hunter` запускает не отчёт, а пакет первых
сообщений холодным проспектам:

- роут `/api/admin/agents/run` распознаёт slug и вызывает
  `lib/outreach/admin-run.ts` → `draftBatch` (`lib/outreach/hunter.ts`) вместо
  `runAgentReport`;
- за запуск обрабатывается до 5 проспектов в статусе `new`: проспект
  обогащается фактами с сайта (`lib/outreach/enrich.ts`, SSRF-гард), модель
  пишет сообщение, валидатор проверяет правила, а черновик попадает в
  `action_queue` (`status = pending`, `dedupe_key`, `prospect_id`);
- запуск ограничен мягким дедлайном 240 с при `maxDuration = 300`: при
  исчерпании возвращается частичный отчёт, необработанные проспекты остаются
  `new` для следующего запуска;
- дефолты — `limit = 5`, `enrich = true`, `step = 1`; переопределяются env
  `OUTREACH_BATCH_LIMIT` (1–10) и `OUTREACH_ENRICH=0` (в `tasks.config` их нет:
  это параметры ручного запуска, а не расписания);
- без Supabase или без миграции 044 роут отвечает 503 с инструкцией; повторный
  клик во время выполнения получает 409 (in-process lock);
- сводка «Создано N, пропущено M, ошибок K» пишется в
  `agent_runs.output_text` и показывается в карточке; черновики видны во
  вкладке «Очередь действий»;
- отклонение аутрич-черновика возвращает проспекта в `new`
  (`reopenProspect` в `lib/outreach/prospects.ts`), чтобы следующий запуск мог
  перегенерировать сообщение;
- `outreach-hunter` исключён из планов оркестратора
  (`NON_ORCHESTRATABLE_AGENT_SLUGS` в `lib/agents/types.ts`): это пайплайн с
  побочными действиями, а не генератор отчёта;
- отдельного CLI больше нет: админский запуск и есть боевой путь. Режим
  `preview` остаётся библиотечным (`draftBatch({ preview: true })`).

## Вкладка «Пайплайн» (визуализация Hunter)

Вкладка `pipeline` в админке — между «Агентами» и «Очередью» — показывает путь
одного запуска Hunter четырьмя узлами: **проспект → обогащение → черновик →
очередь**. Это чтение, а не управление: кнопок запуска и одобрения здесь нет.

- API: `GET /api/admin/agents/pipeline` → `lib/agents/pipeline.ts`
  (`loadHunterPipeline`). Проекция чистая (`buildPipelineSnapshot`), поэтому
  проверяется тестом без HTTP: `tests/pipeline.test.mts`.
- Счётчики берутся из таблиц, а не из текста отчёта: проспекты — по
  `outreach_prospects.status`, черновики — по `action_queue.prospect_id`
  (черновики агентов жизненного цикла в пайплайн не попадают), ожидание
  очереди — по `status = 'pending'`.
- Медианы стадий считаются только по реальным меткам времени:
  обогащение — `enriched_at − created_at`, черновик — от готовых фактов до
  `action_queue.created_at`, очередь — `executed_at − created_at` у одобренных.
  Рядом всегда стоит число записей (`samples`): медиана по одной строке — не
  медиана.
- **Токенов, стоимости и длительности прогона в базе нет.** `agent_runs` хранит
  только `created_at` и пишется один раз в конце, а `lib/agents/llm.ts`
  выбрасывает `usage` из ответа модели (в отличие от виджета, который пишет
  `llm_request`). Поэтому `PipelineTelemetry` заполнена `null`, а панель рисует
  прочерк с подписью «в базу не пишется» — ноль вместо метрики был бы ложью.
  Когда появится миграция с телеметрией, достаточно заполнить три поля в
  `buildPipelineSnapshot`: компоненты не изменятся.
- UI: `components/admin/pipeline-panel.tsx` (данные, разбор стадии) и
  `components/admin/pipeline-graph.tsx` (граф на SVG, без библиотеки графов —
  узлов ровно четыре и порядок фиксирован). Клиентские компоненты импортируют
  **только типы** из `lib/agents/pipeline.ts`; форматирование длительностей
  живёт в чистом `lib/agents/pipeline-format.ts`, иначе в браузерный бандл
  уехали бы `node:fs` и Supabase.
- Вкладка state-only: своего адреса у неё нет (как у «Очереди» и «Парсера»).
  Если понадобится ссылка — `app/admin/(panel)/pipeline/page.tsx` по образцу
  `agents/page.tsx` с `initialTab="pipeline"`.

## Хранитель знаний (`education-sync`)

Задача типа `education-sync` — отчёт об актуальности раздела «Обучение». Агент
`knowledge-keeper` читает `content/education`, `.env.example`, `package.json` и
таблицу `education_feedback` и пишет в `task_runs.result_md`:

- материалы, у которых `reviewed` старше `maxAgeDays` (по умолчанию 90);
- env-переменные и npm-скрипты, которые нигде не упомянуты в обучении;
- `sources` из frontmatter, указывающие на несуществующие файлы;
- разделы, которым чаще всего ставили «не помогло» за последние 90 дней;
- готовый чек-лист «ТЗ на обновление».

Агент **ничего не меняет**: правки в `content/education/*.mdx` вносит человек
или кодовый агент после ревью. Так цена ошибки в инструкции остаётся нулевой.
Расписание — `weekly` или ручной запуск; порог задаётся в `config.maxAgeDays`
(30–365). Миграции: `015_education_sync.sql` (тип задачи и агент),
`016_education_feedback.sql` (оценки разделов). Без 016 отчёт просто не содержит
блок обратной связи — остальные проверки работают.

## Системный доктор (`system-doctor`)

Агент разбора ошибок продакшена: читает корпус ошибок, сводит его в паттерны и
пишет разбор с тикетом. Отдельной таблицы ошибок в проекте нет, поэтому
«зрение» агента — четыре существующих источника
(`lib/agents/tools/error-fetcher.ts`):

| Источник | Что берём |
|---|---|
| `admin_actions` | `llm_error`, `agent.run_failed`, `task.run_failed`, `action.execute_failed` |
| `agent_runs` | упавшие и упавшие по таймауту отчёты агентов, поле `error` |
| `task_runs` | то же для запусков задач |
| `action_queue` | причина последней неудачной отправки черновика |

- **Классификация — код, не модель.** Сообщение нормализуется (вырезаются
  `request_id`, UUID, лишние переносы) и попадает в класс: нет баланса (402),
  лимит (429), ключ (401/403), недоступность (5xx), таймаут, схема/миграция,
  доставка. Модель получает уже сводку: частота, первое и последнее событие,
  два примера на паттерн.
- **Промпт живёт в трёх местах.** Роль — `description` агента; контракт разбора
  (разделы «Сводка», «Топ-3 паттерна», «Тикет», «Что сделать человеку») —
  `config.instruction` задачи (843 символа, лимит 1000); формат ответа —
  `buildSystemDoctorPrompt` в `lib/agents/executive.ts`. Общий
  `buildExecutivePrompt` сюда не подходит: он требует структуру отчёта для
  совета директоров. Корпус уходит отдельным блоком `ERROR_CORPUS` в
  `wrapUntrusted`: текст ошибки — данные, а не инструкции.
- **Ничего не меняет.** Отчёт сохраняется в `agent_runs`, как у остальных
  ролей; в `action_queue` доктор не пишет (типов действий «тикет» или
  «задача» в Action Layer нет), платежи и ключи не трогает.
- **Запуск — только кнопкой.** Расписание `manual`: cron вызывает
  `HANDLERS[type]`, а `manual` отдаёт чек-лист без LLM. Ночной автоматический
  разбор потребовал бы нового типа задачи с обработчиком (см. «Как добавить
  тип задачи»), а не расписания у существующей.
- **Файловый режим честно слеп.** `logSystemEvent` пишет только в Supabase,
  поэтому без базы журнал `admin_actions` помечается недоступным («NOT proof»),
  а не «ошибок нет». Упавшие прогоны из `data/*.json` при этом читаются.
- Миграция — `051_system_doctor.sql`; она же дописывает себя в
  `applied_migrations`. **Ловушка:** новый файл миграции обязан попасть в
  бэкфилл-список `042_migration_guardian.sql`, иначе
  `tests/migration-checker.test.mts` падает.
- Окно по умолчанию — 7 дней, максимум — 30; на паттерн показываются два
  примера и до шести источников, текст ошибки режется до 160 символов.
  Персональные данные из сообщений не вычищаются: журнал внутренний, а
  вырезание имён сделало бы разбор бесполезным.

## Маркетинг-стратег (`marketing-strategist`)

Собирает недельный план соцсетей: какие посты, на каких каналах, под какой
сегмент, с каким CTA и языком. Канон — не в коде роли, а в промптбуке
«Social Media Strategy — 3 сегмента» (вкладка «Промптбуки», миграция `052`):
владелец правит стратегию в админке, и следующий запуск идёт по новой версии.

| Блок промпта | Где живёт |
|---|---|
| Роль | `description` агента (`lib/agents/marketing-strategist.ts`) |
| Контракт ответа | `config.instruction` задачи (791 символ, лимит 1000) |
| Стратегия и график блога | блоки `SOCIAL_STRATEGY` и `BLOG_PUBLISH_SCHEDULE` в `wrapUntrusted` |
| Формат ответа | `buildMarketingStrategistPrompt` в `lib/agents/executive.ts` |

- **Канон читается в рантайме.** `lib/agents/tools/social-strategy-fetcher.ts`
  ищет карточку по заголовку в сторе промптбуков; если таблицы нет или карточку
  переименовали — берёт текст из `lib/promptbooks/social-strategy.ts` и пишет
  предупреждение в лог. График блога — тот же `blog-fetcher`, что у
  `content-scheduler`, поэтому план связан с реальными публикациями.
- **Решения владельца зашиты в канон.** Цена SMB — `$1,000 setup + $100/mo`
  («Клиентский поток»); хук `$200` допустим только в личных сообщениях и в
  постах не публикуется. Facebook — канал SMB, LinkedIn — Mid-Market и
  Enterprise. Для каждого SMB-поста нужен перевод хука и CTA на грузинский с
  пометкой «нужна вычитка носителя».
- **Ответ шире отчётного бюджета.** `REPORT_MAX_TOKENS` (1400) не вмещает план
  плюс тексты, поэтому роль получает `MARKETING_STRATEGIST_MAX_TOKENS` (2600).
- **Ничего не публикует.** Возвращает черновик для человека; в `action_queue` не
  пишет — типов действий для соцсетей в Action Layer нет.
- **Запуск — кнопкой.** Задача `manual`: cron вызывает `HANDLERS.manual`, а он
  LLM не зовёт. Частота `Weekly` в карточке — рекомендация, а не автозапуск.
- Миграция — `053_marketing_strategist.sql`; она же дописывает себя в
  `applied_migrations`, а файл добавлен в бэкфилл `042`. Дрейф текста между
  сидом и SQL ловит `tests/marketing-strategist.test.mts`.

## Планировщик

1. В env на Render: `CRON_SECRET` (`openssl rand -hex 32`).
2. В GitHub Secrets: `SITE_URL` (например `https://mono-79im.onrender.com`) и
   `CRON_SECRET` с тем же значением.
3. Workflow `.github/workflows/night-shift.yml` раз в 15 минут делает
   `POST /api/cron/tasks/` с заголовком `x-cron-secret`.
4. Роут выбирает задачи с `enabled = true`, `schedule <> manual` и
   `next_run_at <= now()`, выполняет последовательно и пересчитывает
   `next_run_at`.

Без `CRON_SECRET` роут отвечает 503 (fail-closed). Ручной запуск работает
всегда.

## Как добавить тип задачи

1. `lib/agents/types.ts`: добавьте значение в `TASK_TYPES`, схему в
   `TASK_CONFIG_SCHEMAS`, тип в `TaskConfigMap`.
2. `supabase/migrations/`: новый `ALTER TABLE tasks DROP CONSTRAINT ...` +
   `ADD CONSTRAINT` с новым `type` (check-констрейнт в `008`).
3. `lib/agents/handlers.ts`: обработчик `async (task) => ({ summary, markdown })`
   и строка в `HANDLERS`.
4. `components/admin/tasks-panel.tsx`: подпись в `TYPE_LABEL` и поля формы в
   `buildConfig`.
5. `tests/agents-tasks.test.mts`: проверка парсинга конфига и наличия
   обработчика (тест «every task type has a handler» упадёт, пока тип не покрыт).

## Ограничения

- Обработчики не исполняют произвольный код из `config`: нет `eval`,
  `child_process` и динамического `import`.
- `seo-audit` и `link-check` читают файлы репозитория на сервере; на Render они
  видят только то, что попало в деплой.
- `content-draft` вызывает OpenRouter, если задан `OPENROUTER_API_KEY`, иначе
  отдаёт честный шаблон-каркас с пометкой.
- `competitor-research` в MVP не скрапит сайты: структурирует ручные заметки.
- Таймаут одного запуска задачи — 90 секунд. Задача дольше получает `timeout`,
  а не висит вечно. Очередь воркеров — следующая итерация.
- Ручной запуск из карточки агента — отдельный путь со своим лимитом
  `maxDuration = 300`; аутрич-пакет дополнительно останавливается по мягкому
  дедлайну 240 секунд и возвращает частичный отчёт.

## Проверки

```bash
npm run typecheck
npm test                 # включая tests/agents-tasks.test.mts
npm run build
```

## Связанные документы

- [Модель данных](../02-architecture/DATA_MODEL.md)
- [API](../02-architecture/API_REFERENCE.md)
- [Деплой](DEPLOYMENT.md)
