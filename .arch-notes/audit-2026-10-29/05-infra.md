# 05 — Инфраструктура, git, сборка, CI/CD, мёртвый код

Дата: 2026-10-29. Режим: только чтение (единственная запись — этот отчёт и логи в `.arch-notes/audit-2026-10-29/`).
Артефакты прогонов: `build.log`, `lint.log`, `check-buttons.log`, `wbgen-typecheck.log`, `build-static.log`,
`outdated.log`, `audit-prod.log`, `deadcode-scan.txt`, `secrets-scan.txt`, `unreachable-commits-log.txt`,
`prod-fonts-probe.log`.

Окружение: Windows/PowerShell, Node v24.19.0, npm (lockfile v3), Next 16.4.2 (webpack), main `37d1a12`.

---

## 1. Сводная таблица находок

| ID | P | Область | Файл / команда | Проблема | Доказательство (вывод) | Действие |
|---|---|---|---|---|---|---|
| I-01 | P0 | CI/CD | `.github/workflows/*.yml` | Нет ни одного workflow, который собирает, типизирует или тестирует проект; деплой на Render идёт по push без гейта | 6 workflow: `education`, `keep-alive`, `night-shift`, `payments-reconcile`, `security`, `seo-agent`; `grep` по `npm run build\|typecheck\|test` — 0 совпадений в workflows | Добавить `ci.yml`: `npm ci` → `typecheck` → `lint` → `test` → `build` (Node 20/24, `permissions: contents: read`, concurrency) |
| I-02 | P0 | Секреты | `tmp-auth-session.json` (корень) | В рабочем дереве лежит файл с боевым токеном прод-аккаунта (`{account, token}`). В git не попал (`tmp-*` в `.gitignore`), но это plaintext-секрет на диске | `git ls-files tmp-auth-session.json` → пусто; файл 4001 B, ключи `account`, `token` | Немедленно отозвать/перевыпустить токен аккаунта, удалить файл, добавить `tmp-auth-session.json` в явный ignore и в `.env.example`-чеклист; проверить, не утёк ли токен в логи (`tmp-*.log`) |
| I-03 | P1 | Линт/CI | `npm run lint` | Линт КРАСНЫЙ: 33 error / 3 warning. В сборке и CI не участвует (Next 16 не линтит при build), поэтому регрессии невидимы | `lint.log`: `✖ 36 problems (33 errors, 3 warnings)`, `LINT_EXIT=1` | 27 из 33 — ложные `react-hooks/rules-of-hooks` из-за хелпера `useSupabase()` в `lib/accounts/server.ts` и `lib/partners/server.ts` → переименовать в `getSupabase()`; 4 реальных `setState` в effect (`components/i18n/language-provider.tsx`, `voice/voice-demo.tsx`, `dashboard/crypto-checkout.tsx`, `partners/partner-dashboard.tsx`); 2 `no-img-element`; 1 parse error из `tmp-widget-prev.js` → добавить `tmp-*/**` в `ignores` |
| I-04 | P1 | CSP/шрифты | `next.config.mjs`, `app/globals.css` | CSP (`font-src 'self' data:`, `style-src 'self' 'unsafe-inline'`) блокирует Google Fonts. На проде ни один webfont не загружается, сайт рендерится fallback-шрифтом | `prod-fonts-probe.log`: console error `Loading the stylesheet 'https://fonts.googleapis.com/css2?...Inter...' violates ... "style-src 'self' 'unsafe-inline'"`; `loadedFonts: []`; `bodyFont: "Inter, Arial, sans-serif"`; своих `.woff2` в репозитории нет | Self-host Inter/DM Mono/JetBrains Mono (next/font или `/public/fonts` + `@font-face`) и убрать `@import` из CSS; либо явно разрешить `fonts.googleapis.com`/`fonts.gstatic.com` (менее желательно) |
| I-05 | P1 | Ops/SEO | `README.md`, `HANDOFF.md`, `docs/03-development/DEPLOYMENT.md`, `.github/workflows/keep-alive.yml` | Источник истины по канону расходится: прод `https://getmono.site`, но документация и часть автоматизации — `https://mono-79im.onrender.com` | `keep-alive.yml`: `env: BASE_URL: https://mono-79im.onrender.com`; README: «единственный прод-хост: https://mono-79im.onrender.com»; `curl` старого хоста → 200 (живой), значит пинг уходит на старый URL, а не на канон | Заменить на `https://getmono.site` в `keep-alive.yml` и документации; секрет `SITE_URL` в night-shift перевести на канон (в `payments-reconcile` fallback уже правильный) |
| I-06 | P1 | Конфиг/onboarding | `.env.example` vs код | 45 переменных читаются кодом, но отсутствуют в примере; из них ~22 — рантайм-конфиг (ключи LLM, стор-файлы, модели) | Скрипт-диф: `USED VARS: 72`, `MISSING IN .env.example: 45`; в списке `ANTHROPIC_API_KEY, OPENAI_API_KEY, MONO_ACCOUNT_STORE, MONO_LEADS_STORE, MONO_PAYMENTS_STORE, MONO_PARTNERS_STORE, MONO_PAYMENT_INTENTS_STORE, MONO_ADMIN_ACTIONS_STORE, MONO_AGENTS_STORE_DIR, MONO_CHAT_DIR, MONO_FOUND_CHATS_STORE, BLOG_LLM_MODEL, BLOG_CRITIC_MODEL, AGENTS_CONTENT_MODEL, DEEPSEEK_MODEL, WIDGET_FREE_MODEL, NEXT_PUBLIC_DEMO_URL, NEXT_PUBLIC_GITHUB_REPO, NEXT_PUBLIC_OG_IMAGE, INTEGRATIONS_ALLOW_LOCAL, TELEGRAM_MANAGER_ONCE, GITHUB_TOKEN` (остальные — локальные флаги скриптов: `DRY_RUN`, `SHOT_DIR`, `PORT`, `NODE_ENV`…) | Дополнить `.env.example` секцией «рантайм» + «только скрипты»; в `DEPLOYMENT.md` таблица env уже отстаёт от кода |
| I-07 | P1 | БД/деплой | `supabase/migrations/*.sql` (22 файла) | Миграции применяются вручную, в репозитории нет ни supabase CLI-конфига, ни workflow; схема прод-БД не воспроизводима | 22 SQL-файла (`000_legacy_tables.sql` … `019_rls_grants_hardening.sql`), нет `supabase/config.toml`, workflows миграции не запускают | Ввести `supabase link`/`db push` (или migration-runner job) + таблица «применено/кем/когда»; минимум — чек-лист в PR-шаблоне |
| I-08 | P1 | Надёжность UI | `app/` | Нет `error.tsx` и `global-error.tsx` — только `not-found.tsx`; ошибка рендера в любом сегменте даёт дефолтный экран Next без брендинга и без восстановления | `Get-ChildItem app -Recurse -Include error.tsx,global-error.tsx` → единственный файл `app/not-found.tsx` | Добавить `app/error.tsx` (client, кнопка «перезагрузить» + ссылка), `app/global-error.tsx`, при необходимости `app/(marketing)/error.tsx` |
| I-09 | P1 | Ops | `/api/health` | Healthcheck отсутствует: канонический `/api/health/` → 404, Render в docs проверяет `/` (тяжёлая главная). Мониторинг не может отличить «жив» от «отдаёт 200-заглушку» | `curl` прод: `/api/health` → 308, `/api/health/` → 404, `/api/widget/metrics/daily/` → 200; `DEPLOYMENT.md`: «Health check: `/`» | Добавить `app/api/health/route.ts` (200 + `{ok, commit, db}`) и указать его в Render; пинг keep-alive перевести на него |
| I-10 | P1 | CI/CD / supply chain | `security.yml`, `seo-agent.yml` | Actions не запинены (`trufflehog@main`, `edtrackai/...@v0`), а `npx --yes github:edtrackai/...` исполняет удалённый код в CI с `pull-requests: write` | `security.yml`: `uses: trufflesecurity/trufflehog@main`; шаг `npx --yes github:edtrackai/nextjs-supabase-stripe-security-checker .` | Запинить на SHA/теги, убрать `npx` из CI или перенести в отдельный job с `permissions: contents: read`, `pull-requests: write` только на шаге комментария |
| I-11 | P1 | CI/CD / квоты | `keep-alive.yml` | `cron: '*/10 * * * *'` = 144 запуска/сутки (~4300 мин/мес). Для приватного репо это больше бесплатных 2000 мин GitHub Actions и ставит в очередь остальные workflow; заодно нет `permissions: {}` | `keep-alive.yml`: две cron-строки, `*/10`; `permissions:` в файле отсутствует | Снизить до `*/20`/`*/30` либо перенести пинг на внешний uptime-монитор (cron-job.org/BetterStack), добавить `permissions: {}` |
| I-12 | P1 | Артефакт в git | `public/widget.js` (122 596 B) | Собранный бандл виджета лежит в git, но исходников/скрипта сборки в репозитории нет — правки в виджете нельзя воспроизвести, версии расходятся | `git ls-files public/widget.js`; `grep widget.js` по `package.json`/`scripts/*` → 0 совпадений; в файле 0 вхождений `trackEvent`/`widget_opened` | Вынести сборку виджета в репо (`scripts/build-widget.*` + исходник) либо зафиксировать в README, где он собирается; временно — добавить шаг «сверка хэша» |
| I-13 | P1 | E2E | `tests/e2e/widget-embed.e2e.mjs` | E2E-тест существует, но не входит в `npm test` и не запускается в CI — фактически мёртвый тест | `package.json` `test` перечисляет 27 `tests/*.test.mts`, e2e-файла там нет; ни один workflow его не вызывает | Добавить `test:e2e` и job в CI (или Playwright-проект с dev-server) |
| I-14 | P2 | Мусор в git | `wbgen/output/**`, `docs/ux-audit/**`, `app/page.tsx.bak`, `.clinerules`, `data/sales/audit-screens.md` | Сгенерированные превью/скриншоты и бэкап-файл в индексе: 114 файлов / 4.5 MB + 24 файла / 2.4 MB (+ `.bak`, `.clinerules` — машинно-специфичные) | `git ls-files wbgen/output` → 114; `git ls-files 'docs/**/*.png'` → 20 (2.4 MB); `git ls-files app/page.tsx.bak`; `.clinerules` tracked | `git rm -r --cached wbgen/output docs/ux-audit app/page.tsx.bak .clinerules`, добавить в `.gitignore`, историю не переписывать (артефакты уже в pack) |
| I-15 | P2 | Локальный мусор | корень репозитория | 59 каталогов `tmp-chrome-*`/`tmp-shots` и 234 временных файла `tmp-*` в корне (~1.6 GB, 26 203 файла). Один из них (`tmp-widget-prev.js`) валит линт | `tmp dirs: 59`, `tmp files: 26203, size 1646.5 MB`; `tmp root files: 234, MB 4.0`; `lint.log`: `tmp-widget-prev.js: Parsing error` | Чистить регулярно (`Remove-Item tmp-chrome-*,tmp-*.log,tmp-*.png`), расширить `ignores` линта до `tmp-*/**` |
| I-16 | P2 | Бандл/зависимости | `npm outdated`, `depcheck` | Отставание: next/eslint-config-next 16.4.2→16.4.3, eslint 9→10, tailwind 3.4.7→4.3.3, typescript 5.5.4→7.0.2, @types/node 20→26, framer-motion 13→14, lucide/openai/postcss/autoprefixer patch. Неиспользуемая зависимость: `class-variance-authority` | `outdated.log` (11 строк, `OUTDATED_EXIT=1`); depcheck: `"dependencies":["class-variance-authority"]`; `npm audit --omit=dev` → `found 0 vulnerabilities` | Обновить patch-версии next/openai/lucide/postcss; мажоры (tailwind 4, TS 7, eslint 10) — отдельной задачей; удалить `class-variance-authority` |
| I-17 | P2 | Инфраструктура как код | корень репозитория | Нет `render.yaml`/`Dockerfile` — Render настроен только руками через дашборд; воспроизводимость и ревью меняющихся параметров невозможны. `engines` в `package.json` не задан | `Get-ChildItem` по `render*`, `Dockerfile*` → ничего; `package.json` без `engines`; `DEPLOYMENT.md` описывает параметры вручную | Добавить `render.yaml` (build `npm ci && npm run build`, start `npm start`, healthCheckPath), `engines: {node: ">=20.9 <25"}`; локально Node 24.19, docs говорят Node 20 — зафиксировать одно |
| I-18 | P2 | Git-гигиена | `.git/` | 163 ref-а `refs/cline/checkpoints/*` держат недостижимые Cline-коммиты, из-за чего `git log --all` зашумлён, GC не собирает мусор; pack раздут до 101 MB (история package-lock + PNG + OTF) | `git for-each-ref` → префикс `refs/cline/checkpoints/...`; `git rev-list --all --count` = 456 против `main` = 293; `size-pack: 101.29 MiB` | `git update-ref -d` по всем `refs/cline/checkpoints/*`, `git reflog expire --expire=now --all && git gc --prune=now`, затем `git repack -ad` (после подтверждения владельца) |
| I-19 | P2 | Дубли источников истины | `app/demo/page.tsx` vs `app/demo/[niche]/page.tsx` | Два поколения демо-страниц: статические `/demo/hotel`, `/demo/dental-house`, `/demo/auto`… и динамические `[niche]` (`guesthouse`, `dentist`, `autoservice`). Список на `/demo` ведёт только на старые, новые страницы — сироты (или наоборот) | `app/demo/page.tsx` 8 ссылок на статические слаги; build: `/demo/[niche]` → `guesthouse, dentist, autoservice` и отдельно `/demo/auto|beauty|dental-house|hotel|...` | Решить, какое поколение канон; удалить/редиректить старое; `sitemap` и меню — из одного массива |
| I-20 | P2 | Качество кода | `lib/payments/activate.ts` | Остатки удалённого Confirmo: `PaymentProviderId = 'blockbee' \| 'confirmo'` и `PROVIDER_LABELS.confirmo` — мёртвая ветка в типе и подписях | `lib/payments/activate.ts:24,28,35`: `confirmo` в union/лейблах, комментарии про Confirmo; вызовов с `provider: 'confirmo'` нет | Сузить тип до `'blockbee'`, удалить лейбл/комментарии |
| I-21 | P2 | Качество кода | `lib/analytics.ts` vs `lib/track.ts` | Два «трекера»: `lib/track.ts` (dataLayer, используется 3 компонентами) и `lib/analytics.ts` (3.4 KB, `trackEvent`/`trackWidgetOpened`/…) — не импортируется НИ ОДНИМ файлом; endpoint `/api/analytics/track` существует, но клиент его не зовёт | `grep "from '@/lib/analytics'"` → 0; `grep` по `public/widget.js` → `widget_opened` 0 вхождений; deadcode-scan: `lib/analytics.ts -> trackWidgetOpened/trackBookingStarted/trackBookingCompleted` без внешних ссылок | Либо удалить `lib/analytics.ts` + роут (если воронка не нужна), либо подключить его в виджет — сейчас события воронки не отправляются |
| I-22 | P2 | Документация | `docs/03-development/DEPLOYMENT.md` | Деплой-док устарел: канон — старый Render-URL, health check `/`, нет упоминания новых cron-роутов (`payments-dunning`) и env | `DEPLOYMENT.md` стр. 9: «Render `https://mono-79im.onrender.com` — Канон»; в env-таблице нет `MONO_*_STORE`, `BLOCKBEE_*` | Обновить док: канон getmono.site, health `/api/health/`, полный список env, cron-роуты и их секреты |
| I-23 | P2 | CI/CD | `education.yml` | Расхождение path-фильтров PR и push (`lib/education.ts` vs `lib/education*.ts`), из-за чего push в новый файл обучения не триггерит гейт | `education.yml`: PR — `lib/education.ts`, `lib/education-types.ts`; push — `lib/education*.ts` | Унифицировать glob `lib/education*.ts` в обоих триггерах |
| I-24 | P2 | Сборка | `scripts/build-static.mjs` | Скрипт физически переносит `app/api/*` в `_skip_static_export` на время сборки. Сейчас падает `EPERM`, т.к. dev-server держит каталог (артефакт окружения, не баг), но при убитом процессе до `finally` возможен полу-перенос; в CI не используется | `build-static.log`: `Error: [build:static] Не удалось временно убрать app/api/widget из сборки (EPERM)`, `STATIC_EXIT=1`; в скрипте есть `finally` + SIGINT/SIGTERM-восстановление | Не гонять при живом `next dev` (или вынести роуты на этап конфига), добавить в CI отдельный job со `STATIC_EXPORT` без dev-server; статус «падает только из-за EPERM» зафиксировать в доке |

---

## 2. Git: вердикт

**Всё закоммичено и запушено. Потерянной работы нет.**

- `HEAD == origin/main == 37d1a12` («feat(accounts): server-side migration 018…»), ветка `main...origin/main` — 0/0.
- Рабочее дерево чистое; единственное `??` — этот отчёт `.arch-notes/audit-2026-10-29/`.
- Локальные ветки (6): `main`, `night-shift/auto`, `fix/funnel-seo-host`, `feat/demo-services`, `cline/48b42`, `cline/ecf5b`.
  Все `--merged main` (незамерженных нет). Три из них (`cline/*`, `feat/demo-services`) не имеют upstream, но целиком содержатся в `main` →
  удалять безопасно, ничего не потеряется. Тегов нет.
- **Stash (2) — оба устарели, работы в них нет:**
  - `stash@{0}` «stash before funnel fix»: `package.json` + `package-lock.json`, по 1 строке (пины next/react версий) — текущие версии новее, применимость нулевая.
  - `stash@{1}` «cline restore transaction …»: `data/site.json` (19 строк) + `lib/nav.ts` (1 строка) — контент перекрыт более поздними коммитами (`8c58d37 refactor(copy): убрать привязку к клиникам`, правки nav).
  - Рекомендация владельцу: `git stash show -p` глазами, затем `git stash drop` оба (по одному, без `clear`). Решение за владельцем — это единственное, что нельзя проверить автоматически на 100 %.
- **Reflog/потерянные коммиты:** reflog цел, 40 последних записей — обычные `commit`, `commit (amend)` и один rebase (2026-10-27 20:49).
  `git fsck --unreachable --no-reflogs`: **1291 коммит, 4970 blob, 930 tree** недостижимы.
  Из них 1285 — автоматические Cline-checkpoint-снапшоты (`cline checkpoint session=…`, `On main: cline checkpoint`, `index on …`, `untracked files on …`), даты 2026-10-09…10-21.
  Реально «человеческих» недостижимых — 6, и все перекрыты содержимым `main`:
  `5bac13b` (Confirmo removal, заменён amend-версией `404d786`), `f198b4b` (EN-версия, заменён `483297a`), `44c5f45` (блок основателя, заменён `434be4d`),
  `1315e0a` (docs UI, заменён `ba7f040`), `76be989` (EN/KA under-construction — страницы `/en/under-construction`, `/ka/under-construction` есть в сборке), `45af72c` (мультиязычный блог — в `main`).
- **163 ссылки `refs/cline/checkpoints/*`** держат часть этих коммитов достижимыми и мешают GC (`git log --all` = 456 против 293 в main).
- **Секреты в истории:** скан 456 коммитов по шаблонам (`sk-…`, `sk-ant-…`, `ghp_…`, `xox…`, Supabase-JWT `eyJhbGciOiJIUzI1NiIs`, `SUPABASE_SERVICE_ROLE_KEY=`, `BLOCKBEE_API_KEY=`, `TELEGRAM_BOT_TOKEN=…`) → 391 совпадение, **живых секретов нет**:
  - `scripts/check-education.mts:43` — это regex-фикстура детектора утечек (`{ name: 'service-ключ Supabase', pattern: /eyJ…\./ }`), JWT-пейлоад пустой/не декодируется;
  - `.env.example` — плейсхолдер `TELEGRAM_BOT_TOKEN=123…xxx`.
  Единственные реальные секреты — вне git: `.env.local` и `tmp-auth-session.json` (см. I-02).
- **Крупнейшие blob-ы в истории:** `screenshots/agents-1440.png` 730 KB, `agents-375.png` 692 KB, `wbgen/assets/fonts/Inter-SemiBold.otf` 615 KB, `Inter-Medium.otf` 613 KB, `Inter-Light.otf` 598 KB, `Inter-Regular.otf` 595 KB, `_agents-dump.html` 484 KB, `screenshots/stack-1440.png` 437 KB, далее — ~10 версий `package-lock.json` по 283–375 KB. Один объект > 1 MB нет, pack 101.29 MiB — это «хвост» из 293 коммитов с перезаписью lock-файла.
- **Объём tracked-дерева:** 825 файлов, 15.8 MB. Крупнейшие tracked-каталоги: `wbgen/output` 4.5 MB (114 файлов), `docs/ux-audit` 2.4 MB (20 PNG).

### Что делать со stash и dangling
1. Показать diff обоих stash владельцу (5 минут), затем `git stash drop stash@{0}` и `git stash drop stash@{1}` — оба устарели.
2. `git for-each-ref --format='%(refname)' refs/cline/checkpoints | ForEach-Object { git update-ref -d $_ }` — снять 163 ref-а (локально, не пушится).
3. `git reflog expire --expire=now --all; git gc --prune=now; git repack -ad` — вернуть место (ориентир: pack с ~101 MB до ~20–30 MB).
4. Переписать историю ради PNG/lock **не нужно** — экономия не оправдывает force-push в единственную прод-ветку.

---

## 3. Сборка: вердикт

| Проверка | Команда | Итог | Примечание |
|---|---|---|---|
| Prod build | `npm run build` | **OK, exit 0** | Next 16.4.2 (webpack); `✓ Compiled successfully in 30.9s`, TypeScript 83 s, 132 статических страницы за 14.6 s. Предупреждений Next в хвосте лога нет |
| Типы | `npm run typecheck` | OK (подтверждено лидом) | `strict: true`, `skipLibCheck: true` |
| Тесты | `npm test` | OK (подтверждено лидом) | 27 unit-наборов; e2e не входит (I-13) |
| Линт | `npm run lint` | **FAIL, exit 1** | 33 error / 3 warning (I-03) |
| Кнопки | `npm run check:buttons` | OK | «подписи кнопок — не длиннее 2 слов» |
| wbgen | `npm run wbgen:typecheck` | OK, exit 0 | отдельный `wbgen/tsconfig.json` |
| Static export | `npm run build:static` | FAIL (EPERM) | Артефакт окружения: dev-server на 3100 держит `app/api/widget`; не баг репозитория (I-24) |
| Прод-зависимости | `npm audit --omit=dev` | **0 vulnerabilities** | |
| Устаревание | `npm outdated` | 11 пакетов | patch: next/eslint-config-next/openai/lucide/postcss/autoprefixer; major: eslint 10, tailwind 4, TS 7, @types/node 26, framer-motion 14 (I-16) |

Бандл: `.next/static` — 2.7 MB / 184 файла. Крупнейшие чанки: 455 KB, 238 KB, 219 KB, `framework` 214 KB, 199 KB, `main` 138 KB.
Явных «раздутых» страниц нет; 455 KB-чанк — общий клиентский бандл (framer-motion/lucide/radix), кандидат на динамический импорт модалок.

**Итог: проект собирается, типы и тесты зелёные, но линт красный и не является гейтом. Для релиза блокеров нет; для «зелёного CI» — линт нужно починить и добавить в пайплайн.**

---

## 4. CI/CD и Render

**Workflows (6).** Общего CI нет (I-01). Разбор:

| Workflow | Триггер | Что делает | Замечания |
|---|---|---|---|
| `security.yml` | PR, push main, cron Пн 06:00 | security-checker (blocking: critical), trufflehog (verified), `npm audit --omit=dev --audit-level=high` | Supply chain: `@main`/`@v0`/`npx github:` (I-10); политика «блокирует только critical» осознанная |
| `keep-alive.yml` | cron `*/10`, `5 7 * * *` | пинг Render + дневная сводка `/api/widget/metrics/daily/` | Старый хост (I-05), 144 запуска/сутки (I-11), нет `permissions` |
| `night-shift.yml` | cron `*/15` | POST `/api/cron/tasks/` c `x-cron-secret` | `SITE_URL` из secrets (скорее старый хост), `permissions: {}` — ок |
| `payments-reconcile.yml` | cron `*/15` | POST `/api/cron/payments-reconcile/`, fallback `getmono.site` | Корректный fallback; нет concurrency (идемпотентно по `note`) |
| `education.yml` | PR/push по путям | `check-education.mts` + `tests/education.test.mts` | Path-фильтры расходятся (I-23) |
| `seo-agent.yml` | cron 1-го числа 06:00 | `node scripts/seo-agent.mjs --apply` с LLM-ключами и `contents: write` | `npm ci` без `--ignore-scripts`/кэша; пуш в main ботом; нет concurrency |

Синтаксис YAML всех шести валиден на глаз (структура `on/permissions/jobs` корректна, `actionlint` не запускался — не установлен).
Пути/скрипты существуют: `scripts/check-education.mts`, `scripts/seo-agent.mjs`, `scripts/check-affiliate.mts`, `scripts/check-button-labels.mjs`, `scripts/build-static.mjs`, `scripts/blockbee-mock.mjs`, `scripts/competitor-shots.mjs` — все на месте.
Секреты, на которые ссылаются workflows: `SITE_URL`, `CRON_SECRET`, `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `GITHUB_TOKEN` — в `.env.example` нет `OPENAI_API_KEY`/`ANTHROPIC_API_KEY` (I-06), но они и не нужны рантайму сайта, только seo-agent.

**Render.** В репозитории **нет** `render.yaml`, `Dockerfile`, `DEPLOYMENT.md` в корне (есть `docs/03-development/DEPLOYMENT.md`). Деплой — вручную через дашборд:
build `npm ci && npm run build`, start `npm start`, Node 20, health check `/`. Команды совпадают с `package.json` (`build` = `next build --webpack`).
Расхождения: локальный Node 24.19 vs Node 20 в доке/CI, `engines` не задан, healthcheck и канон устарели (I-05, I-09, I-17).

---

## 5. Мёртвый код: топ-20

Методика: граф импортов (468 файлов) + `grep` по символам/путям + `depcheck`. «0 ссылок» = ни одного импорта, динамического пути или строкового упоминания во всём коде/тестах/скриптах.

| # | Файл / символ | Используется? | Доказательство |
|---|---|---|---|
| 1 | `lib/analytics.ts` (весь модуль: `trackEvent`, `trackWidgetOpened`, `trackBookingStarted`, `trackBookingCompleted`) | Нет | 0 импортов `@/lib/analytics`; `public/widget.js` не содержит `widget_opened` (0); endpoint `/api/analytics/track` остаётся без клиентов |
| 2 | `components/docs/PasswordForm.tsx` | Нет | единственные вхождения — сам файл (строки 9, 16, 85) |
| 3 | `components/agents/agent-stack-teaser.tsx` | Нет | 0 вхождений пути/имени в проекте |
| 4 | `components/agents/jev-rag-compare.tsx` | Нет | 0 вхождений |
| 5 | `components/agents/pain-checkboxes.tsx` | Нет | 0 вхождений |
| 6 | `components/agents/previews/logs-preview.tsx` | Нет | 0 вхождений |
| 7 | `components/agents/previews/metrics-preview.tsx` | Нет | 0 вхождений |
| 8 | `components/robots/refresh-button.tsx` | Нет | 0 вхождений |
| 9 | `lib/supabase-types.ts` | Нет | 0 вхождений |
| 10 | `lib/chat-widgets-server.ts` | Нет | 0 импортов; используется только `lib/chat-widgets.ts` (через `components/admin/lead-parser.tsx`) |
| 11 | `lib/payments/activate.ts` → `'confirmo'` в `PaymentProviderId`, `PROVIDER_LABELS.confirmo` | Нет | нет вызовов с `provider: 'confirmo'`; Confirmo удалён коммитом `404d786` |
| 12 | `lib/metrika.ts` → `useMetrika` | Нет | экспорт без внешних ссылок (deadcode-scan) |
| 13 | `lib/accounts/browser.ts` → `recordMockDialog` | Нет | экспорт без внешних ссылок |
| 14 | `lib/agents/types.ts` → `isTaskType`, `isTaskSchedule`, `TaskConfigMap` | Нет | экспорты без внешних ссылок |
| 15 | `lib/accounts/server.ts` → `ensureDemoAccount`, `freeLimitMessage`, `AccountSnapshot` | Нет | экспорты без внешних ссылок |
| 16 | `scripts/audit-headers.mjs`, `scripts/audit-theme.mjs`, `scripts/shot-ai.mjs` | Нет | не входят в `package.json` scripts, 0 импортов, ни один workflow не вызывает |
| 17 | `tests/e2e/widget-embed.e2e.mjs` | Не запускается | нет в `npm test`, нет в CI (I-13) |
| 18 | `public/test-widget.html`, `public/test-embed.html`, `public/widget-check.html` | Нет | 0 ссылок из кода (в трекинге, 1.9+1.9+4.7 KB) |
| 19 | `app/demo/[niche]` (guesthouse/dentist/autoservice) | Не связаны | `/demo` линкует только статические слаги; sitemap — тоже (I-19) |
| 20 | `class-variance-authority` (npm) | Нет | depcheck: в `dependencies` без использования |
| — | `lib/dashboard-mock.ts` (мок-данные кабинета) | Используется | известно по вводным, в топ не включаю |

Проверено и **не является мёртвым**: `components/admin/admin-dashboard-server.tsx` (импортируется 9 страницами `app/admin/(panel)/*`), `lib/chat-widgets.ts` (`lead-parser`), `public/templates/business-base.txt` (`app/product/page.tsx`), `public/widget.js` (подключается снаружи), `app/page.tsx.bak` — мусор, но не код.

---

## 6. Безопасно удалить / требует решения владельца

### Безопасно удалить (код не ссылается, проверено grep/графом)
- `lib/analytics.ts` + `app/api/analytics/track/route.ts` (**если** владелец подтвердит, что воронка событий не нужна — иначе сначала подключить).
- `components/docs/PasswordForm.tsx`, `components/agents/{agent-stack-teaser,jev-rag-compare,pain-checkboxes}.tsx`, `components/agents/previews/{logs-preview,metrics-preview}.tsx`, `components/robots/refresh-button.tsx`, `lib/supabase-types.ts`, `lib/chat-widgets-server.ts`.
- `scripts/{audit-headers,audit-theme,shot-ai}.mjs`; `public/{test-widget,test-embed,widget-check}.html`.
- `class-variance-authority` из `dependencies`.
- Из индекса git (с `--cached`): `wbgen/output/**` (4.5 MB), `docs/ux-audit/**` (2.4 MB PNG), `app/page.tsx.bak`, `.clinerules`.
- Локально: 59 `tmp-*`-каталогов и 234 `tmp-*`-файла (~1.6 GB), `out/`, `.next/`, `tsconfig.tsbuildinfo` (уже в ignore).
- 163 `refs/cline/checkpoints/*` + stash-и (после просмотра diff) + `git gc` (I-18).

### Требует решения владельца
- **Ротация прод-токена** и удаление `tmp-auth-session.json` (I-02) — сначала отзыв, потом удаление.
- **Stash-и**: содержат осмысленные когда-то пины версий/контент; удалять только после `git stash show -p`.
- **`lib/analytics.ts`**: удалить или починить воронку виджета (сейчас события не отправляются) — продуктовое решение.
- **Старые демо-страницы** `/demo/hotel`, `/demo/dental-house`… vs новые `[niche]` — какой набор канон (I-19).
- **`public/widget.js`**: где его исходник и как пересобирать (I-12).
- **Целевая версия Node** (20 как в CI/docs или 24 как локально) и переход на `render.yaml` (I-17).
- **Квоты GitHub Actions** для `keep-alive` (I-11): репозиторий приватный? Если да — 10-минутный cron съедает лимит.
- **Миграции**: ручной режим vs Supabase CLI (I-07) — меняет процесс релиза.

---

## 7. Оценка трудоёмкости

| Работа | Оценка | Комментарий |
|---|---|---|
| Зелёный линт (rename `useSupabase` → `getSupabase`, 4 effect-фикса, ignores) | 1.5–2 ч | 27 из 33 ошибок — один rename в двух `server.ts` |
| CI-гейт `ci.yml` (типы, линт, тесты, build) | 1–2 ч | без него остальное не имеет смысла |
| CSP/шрифты (self-host) + прод-проверка | 1.5–2 ч | сверять `document.fonts` на проде |
| `error.tsx` + `global-error.tsx` + `/api/health` | 1–1.5 ч | шаблонные файлы |
| Чистка tracked-мусора + `.gitignore` + gc/cline refs | 1–1.5 ч | экономия pack ~70 MB |
| `.env.example` + `DEPLOYMENT.md` + канон-хост в workflow | 1–1.5 ч | механическая сверка |
| Ротация токена + удаление `tmp-auth-session.json` | 0.5 ч | делать первым |
| Мажорные обновления (tailwind 4, TS 7, eslint 10) | 1–2 дня | отдельный проект, не смешивать с уборкой |

**Итого на «гигиену + безопасность + зелёный CI»: ~1 рабочий день.** Мажорные апгрейды — отдельно.

---

## 8. Главные выводы (6–10)

1. **Git чист**: main == origin/main, дерево чистое, все 6 веток влиты, ничего не потеряно. 1291 недостижимый коммит — это Cline-чекпоинты + старые amend-версии, перекрытые `main`. Оба stash устарели.
2. **Живых секретов в истории нет** (скан 456 коммитов: только regex-фикстура и плейсхолдер `.env.example`), но в рабочем дереве лежит **боевой прод-токен** `tmp-auth-session.json` и `.env.local` — P0.
3. **Сборка зелёная**: `next build` exit 0, 132 страницы, typecheck/test/check:buttons/wbgen — OK, `npm audit --omit=dev` — 0 уязвимостей.
4. **Линт красный: 33 error**, и он не входит ни в build, ни в CI — регрессии невидимы; 27 ошибок лечатся переименованием `useSupabase`.
5. **Нет CI-гейта на build/typecheck/test** вообще: деплой Render происходит по push без проверок. Это главный процессный риск.
6. **Прод отдаёт fallback-шрифты**: CSP блокирует Google Fonts (console CSP error, `loadedFonts: []`, `bodyFont: Inter, Arial`) — визуальный дефект на всём сайте.
7. **Расхождение канона**: `getmono.site` в проде, но `mono-79im.onrender.com` в README/HANDOFF/DEPLOYMENT и в `keep-alive.yml` (старый хост жив, поэтому пинг «работает», но не туда).
8. **45 env-переменных читаются кодом и отсутствуют в `.env.example`** (~22 из них — прод-конфиг: LLM-ключи, `MONO_*_STORE`, модели) — bus factor и риск при переезде.
9. **Мёртвый код**: 8 компонентов, `lib/analytics.ts` (воронка не отправляется), `lib/chat-widgets-server.ts`, `lib/supabase-types.ts`, 3 скрипта, 3 HTML-теста, неиспользуемая npm-зависимость; в git — 7 MB сгенерированных превью/скриншотов.
10. **Ops-гигиена**: 1.6 GB `tmp-*` в корне (один из них валит линт), 163 Cline-ref-а, нет `render.yaml`/`engines`/healthcheck/`error.tsx`, миграции применяются вручную.

**Готовность к продакшену:** функционально — да (сборка и тесты зелёные, прод 200). Процессно — нет: нет CI-гейта, линт красный, живой токен на диске, CSP-шрифты, расхождение канона.
