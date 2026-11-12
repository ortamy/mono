import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { isSupabaseReady, serviceClient } from '@/lib/store/supabase';
import { ARTIFACT_KINDS, isActionPolicy, isActionRisk, isActionStatus, isActionType, normalizeActionDiff, type ActionDiff, type ActionPayload, type ActionPolicy, type ActionRisk, type ActionStatus, type ActionType, type AgentDraft, type ArtifactKind } from './action-types';
import { estimateCostUsd } from './pricing';
import {
  CRO_DESCRIPTION,
  CRO_INSTRUCTION,
  CRO_NAME,
  CRO_TASK_NAME,
  REVENUE_GUARDIAN_SLUG,
} from './cro';
import {
  LEAD_DEVELOPER_DESCRIPTION,
  LEAD_DEVELOPER_INSTRUCTION,
  LEAD_DEVELOPER_NAME,
  LEAD_DEVELOPER_SLUG,
  LEAD_DEVELOPER_TASK_NAME,
} from './lead-developer';
import {
  MARKETING_STRATEGIST_DESCRIPTION,
  MARKETING_STRATEGIST_INSTRUCTION,
  MARKETING_STRATEGIST_NAME,
  MARKETING_STRATEGIST_SLUG,
  MARKETING_STRATEGIST_TASK_NAME,
} from './marketing-strategist';
import { ROLE_SEEDS, roleSeedFor } from './prompts';
import {
  REVENUE_SCOUT_DESCRIPTION,
  REVENUE_SCOUT_INSTRUCTION,
  REVENUE_SCOUT_NAME,
  REVENUE_SCOUT_SLUG,
  REVENUE_SCOUT_TASK_NAME,
} from './revenue-scout';
import { computeNextRunAt } from './schedule';
import {
  DEFAULT_AGENT_CATEGORY,
  DEFAULT_AGENT_FREQUENCY,
  DEFAULT_AGENT_PRIORITY,
  DEFAULT_AGENT_TYPE,
  isAgentCategory,
  isAgentPriority,
  isAgentRunSource,
  isAgentRunTier,
  isAgentType,
  isOrchestratorSessionStatus,
  PET_PROJECT_VALIDATOR_SLUG,
} from './types';
import type {
  Agent,
  AgentCategory,
  AgentFeedbackRating,
  AgentLesson,
  AgentRun,
  AgentRunSource,
  AgentRunTier,
  AgentTokenUsage,
  AgentType,
  CreateTaskInput,
  ForecastResult,
  OrchestratorPlan,
  OrchestratorPlanStep,
  OrchestratorSession,
  OrchestratorSessionStatus,
  OrchestratorStepResult,
  Task,
  TaskRun,
  TaskType,
  UpdateTaskInput,
} from './types';

/**
 * Хранилище задач и агентов.
 *
 * Два режима, как у остальных сторов проекта:
 *   • Supabase (service_role) — основной путь на проде;
 *   • JSON-файлы в data/ — локальная разработка и тесты без базы.
 *
 * Переключение автоматическое через isSupabaseReady(): пока миграция 008 не
 * выполнена, админка честно работает на файлах и не падает.
 */

const DATA_DIR = process.env.MONO_AGENTS_STORE_DIR || join(process.cwd(), 'data');
const AGENTS_FILE = join(DATA_DIR, 'agents.json');
const TASKS_FILE = join(DATA_DIR, 'agents-tasks.json');
const RUNS_FILE = join(DATA_DIR, 'agents-task-runs.json');
const AGENT_RUNS_FILE = join(DATA_DIR, 'agent-runs.json');
const AGENT_LESSONS_FILE = join(DATA_DIR, 'agent-lessons.json');
const ORCHESTRATOR_SESSIONS_FILE = join(DATA_DIR, 'orchestrator-sessions.json');
const ACTION_QUEUE_FILE = join(DATA_DIR, 'action-queue.json');

/** Потолок очереди действий в файловом режиме: старые черновики не нужны. */
const ACTION_QUEUE_MAX = 1000;
/** Сколько черновиков отдаём админке за один запрос. */
const ACTION_QUEUE_READ_LIMIT = 200;

/* -------------------------------------------------------------------------- */
/* Файловый слой                                                              */
/* -------------------------------------------------------------------------- */

function readJsonArray<T>(file: string): T[] {
  try {
    if (!existsSync(file)) return [];
    const parsed: unknown = JSON.parse(readFileSync(file, 'utf8'));
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

function writeJsonArray(file: string, value: unknown[]): void {
  mkdirSync(dirname(file), { recursive: true });
  const temp = `${file}.tmp`;
  writeFileSync(temp, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  renameSync(temp, file);
}

/**
 * Сид агента. `agentType` необязателен: worker — значение по умолчанию, и
 * повторять его у каждого исполнителя было бы шумом.
 */
type SeedAgent = Omit<Agent, 'id' | 'createdAt' | 'agentType'> & { agentType?: AgentType };

/**
 * Карточка роли из `lib/agents/prompts` с сидовыми умолчаниями.
 *
 * Имя, описание и slug живут в модуле роли (там же, где промпт), чтобы сид и
 * миграция `075` не разъехались с текстом, который видит модель. Категория,
 * приоритет и частота остаются здесь: это решение продукта, а не промпта.
 */
function seedRoleAgent(slug: string, overrides: Partial<SeedAgent> = {}): SeedAgent {
  const seed = roleSeedFor(slug);
  if (!seed) throw new Error(`Unknown role seed: ${slug}`);
  return {
    slug: seed.slug,
    name: seed.name,
    description: seed.description,
    status: 'idle',
    category: 'internal',
    priority: 'on-demand',
    frequency: 'As needed',
    ...overrides,
  };
}

const SEED_AGENTS: SeedAgent[] = [
  {
    slug: 'night-shift',
    name: 'Ночная смена',
    description: 'Автономный агент: контент, аудит и рутина по расписанию.',
    status: 'idle',
    category: 'internal',
    priority: 'routine',
    frequency: 'Nightly',
  },
  {
    slug: 'seo-auditor',
    name: 'SEO-аудитор',
    description: 'Проверяет мета-теги, заголовки и структуру страниц app/.',
    status: 'idle',
    category: 'internal',
    priority: 'routine',
    frequency: 'Weekly',
  },
  {
    slug: 'link-keeper',
    name: 'Сторож ссылок',
    description: 'Ищет битые внутренние ссылки в app/ и components/.',
    status: 'idle',
    category: 'internal',
    priority: 'routine',
    frequency: 'Weekly',
  },
  {
    slug: 'competitor-scout',
    name: 'Разведчик',
    description: 'Собирает заметки по конкурентам и формирует сводку.',
    status: 'idle',
    category: 'internal',
    priority: 'routine',
    frequency: 'Weekly',
  },
  {
    slug: 'knowledge-keeper',
    name: 'Хранитель знаний',
    description: 'Следит за актуальностью раздела «Обучение» и готовит ТЗ на обновление.',
    status: 'idle',
    category: 'internal',
    priority: 'routine',
    frequency: 'Weekly',
  },
  {
    slug: 'operator',
    name: 'Оператор',
    description: 'Ручные задачи администратора без расписания.',
    status: 'idle',
    category: 'internal',
    priority: 'routine',
    frequency: 'As needed',
  },
  /* -------------------------- C-suite (AI board) -------------------------- */
  {
    slug: 'ceo-strategist',
    name: 'CEO-стратег',
    description:
      'Анализирует бизнес-метрики, лиды и рыночные тренды. Выдает утренний дайджест и рекомендации по росту.',
    status: 'idle',
    category: 'internal',
    priority: 'routine',
    frequency: 'Weekly',
  },
  {
    slug: 'cto-architect',
    name: 'CTO-архитектор',
    description:
      'Проверяет безопасность (RLS, API), качество кода и зависимости. Следит за техническим долгом.',
    status: 'idle',
    category: 'internal',
    priority: 'critical',
    frequency: 'After deploy',
  },
  {
    slug: 'legal-compliance',
    name: 'Legal-Compliance',
    description:
      'Аудит законодательства (GDPR, EU AI Act, 152-ФЗ). Генерация Privacy Policy, DPA и проверка архитектуры на утечки данных.',
    status: 'idle',
    category: 'internal',
    priority: 'critical',
    frequency: 'After deploy',
  },
  {
    slug: 'sales-closer',
    name: 'Sales-Closer',
    description:
      'Квалифицирует последние заявки из базы по ICP. Готовит черновики ответов и отмечает Anti-Persona.',
    status: 'idle',
    category: 'internal',
    priority: 'critical',
    frequency: 'Daily',
  },
  {
    slug: 'qa-inspector',
    name: 'QA-инспектор',
    description:
      'Мониторит доступность сайта, скорость загрузки и битые ссылки. Проверяет UI на мобильных.',
    status: 'idle',
    category: 'internal',
    priority: 'critical',
    frequency: 'Daily',
  },
  {
    slug: 'finance-controller',
    name: 'Финконтролер',
    description:
      'Следит за MRR, статусом платежей и расходами на API. Предупреждает о кассовых разрывах.',
    status: 'idle',
    category: 'internal',
    priority: 'routine',
    frequency: 'Weekly',
  },
  {
    slug: 'cro-optimizer',
    name: 'CRO-Оптимизатор',
    description:
      'Анализирует лендинги и тексты. Находит причины низкой конверсии, предлагает A/B тесты и улучшения UX.',
    status: 'idle',
    category: 'internal',
    priority: 'routine',
    frequency: 'After deploy',
  },
  /* --------------------- Visual auditors (vision-модель) -------------------- */
  {
    slug: 'ui-auditor',
    name: 'UI-Инспектор',
    description:
      'Визуальный аудит интерфейса. Ищет кривые отступы, проблемы с контрастом и устаревший дизайн.',
    status: 'idle',
    category: 'internal',
    priority: 'routine',
    frequency: 'After deploy',
  },
  {
    slug: 'ux-architect',
    name: 'UX-Архитектор',
    description:
      'Оценивает конверсию и доверие. Проверяет CTA, понятность оффера и когнитивную нагрузку.',
    status: 'idle',
    category: 'internal',
    priority: 'routine',
    frequency: 'Weekly',
  },
  {
    slug: 'meta-agent',
    name: 'Meta-Agent (Architect)',
    description: 'Analyzes system logs for patterns and suggests new AI agents.',
    status: 'idle',
    category: 'internal',
    priority: 'on-demand',
    frequency: 'As needed',
    // Планировщик, а не исполнитель: его нельзя ставить шагом собственного плана.
    agentType: 'orchestrator',
  },
  {
    slug: 'security-auditor',
    name: 'Security Auditor',
    description: 'Scans repos for exposed keys and vulnerabilities.',
    status: 'idle',
    category: 'internal',
    priority: 'critical',
    frequency: 'After commit',
  },
  {
    slug: 'migration-guardian',
    name: 'Сторож миграций',
    description: 'Проверяет, все ли SQL-миграции применены в Supabase.',
    status: 'idle',
    category: 'internal',
    priority: 'critical',
    frequency: 'After commit',
  },
  {
    // Разбор инцидентов, а не «ещё один отчёт для совета директоров»: отчёт
    // строится на корпусе ошибок из admin_actions, agent_runs, task_runs и
    // action_queue (lib/agents/tools/error-fetcher.ts), а формат ответа задаёт
    // собственная ветка промпта в executive.ts. `priority: critical` — ошибки
    // продакшена стоят денег и доверия, поэтому не `routine`.
    slug: 'system-doctor',
    name: 'Системный доктор',
    description:
      'Разбирает ошибки продакшена: находит повторяющийся паттерн и предлагает исправление с тикетом.',
    status: 'idle',
    category: 'internal',
    priority: 'critical',
    frequency: 'Daily',
  },
  {
    slug: 'linkedin-scribe',
    name: 'LinkedIn Ghostwriter',
    description:
      'Пишет посты для LinkedIn под три сегмента: SMB (клиники и локальный бизнес), mid-market (агентства, сети, отели) и enterprise. У каждого сегмента свой хук, тон и CTA-ссылка.',
    status: 'idle',
    category: 'internal',
    priority: 'routine',
    frequency: '3 times a week',
  },
  {
    slug: 'content-scheduler',
    name: 'Контент-редактор',
    description:
      'Следит за графиком публикаций блога: что выходит на этой неделе, что уже опубликовано и какие посты пора готовить для LinkedIn.',
    status: 'idle',
    category: 'internal',
    priority: 'routine',
    frequency: 'Weekly',
  },
  {
    /*
     * Маркетинг-стратег: канон соцсетей живёт в промптбуке (052) и читается в
     * рантайме (`tools/social-strategy-fetcher`), поэтому правка стратегии в
     * админке не требует пересева роли. Инструкция задачи — контракт ответа,
     * формат плана задаёт `buildMarketingStrategistPrompt` в executive.ts.
     */
    slug: MARKETING_STRATEGIST_SLUG,
    name: MARKETING_STRATEGIST_NAME,
    description: MARKETING_STRATEGIST_DESCRIPTION,
    status: 'idle',
    category: 'internal',
    priority: 'routine',
    frequency: 'Weekly',
  },
  /* ------------------------ Разведка рынка / GTM (062) --------------------- */
  {
    /*
     * Роль отвечает на вопрос «сколько клиентов и денег в этом городе и как
     * туда зайти», а не «что делать с текущими клиентами». Поэтому on-demand:
     * запуск нужен при выходе в новую отрасль или город, а не по расписанию.
     *
     * Текст роли и инструкции — в `./revenue-scout`: те же строки нужны
     * миграции 062 и тесту, который ловит дрейф.
     */
    slug: REVENUE_SCOUT_SLUG,
    name: REVENUE_SCOUT_NAME,
    description: REVENUE_SCOUT_DESCRIPTION,
    status: 'idle',
    category: 'internal',
    priority: 'on-demand',
    frequency: 'As needed',
  },
  /* ---------------------- Техническое задание (063) ------------------------ */
  {
    /*
     * Роль пишет не отчёт, а ТЗ для внешнего кодового агента (DSH), поэтому
     * запускается только из карточки с брифом: без запроса «что построить»
     * получилось бы ТЗ на выдуманную фичу. Частота «As needed» — рекомендация,
     * а не расписание; задача `manual`, потому что cron LLM не зовёт.
     *
     * Тексты роли и инструкции — в `./lead-developer`: те же строки нужны
     * миграции 063 и тесту, который ловит дрейф.
     */
    slug: LEAD_DEVELOPER_SLUG,
    name: LEAD_DEVELOPER_NAME,
    description: LEAD_DEVELOPER_DESCRIPTION,
    status: 'idle',
    category: 'internal',
    priority: 'on-demand',
    frequency: 'As needed',
  },
  /* ---------------------- Двухфазный промпт для DSH (076) ------------------- */
  /*
   * Роль не пишет ТЗ и не исполняет: она превращает сырую идею в промпт
   * внедрения (Phase 1 — разведка, Phase 2 — исполнение). Запускается только из
   * карточки с брифом, поэтому `on-demand`. Слаг и тип брифа живут в
   * `./types` — их читает клиентская панель; текст промпта — в
   * `./prompts/prompt-architect`, чтобы сид и миграция 076 не разъехались.
   *
   * Задача создаётся общим `...ROLE_SEEDS.map` ниже: роль добавлена в реестр
   * промптов, и дублировать её задачу здесь значило бы держать две копии
   * инструкции.
   */
  seedRoleAgent('prompt-architect'),
  /* ------------------- Машиночитаемый контракт для AI (078) ---------------- */
  /*
   * Роль проектирует контракт системы для внешних агентов, а не отчёт для
   * совета директоров. Запускается из карточки с брифом (`target` + `mode`),
   * поэтому она в `NON_ORCHESTRATABLE_AGENT_SLUGS`: шаг плана не содержит URL,
   * и роль спроектировала бы контракт несуществующего сайта.
   *
   * Тексты роли и инструкции — в `./prompts/ax-designer`: те же строки нужны
   * миграции 078 и тесту, который ловит дрейф. Задача создаётся общим
   * `ROLE_SEEDS.map` ниже.
   */
  seedRoleAgent('ax-designer', { priority: 'routine', frequency: 'After deploy' }),
  /* --------------------- Роли Phase 2: промпты и задачи (075) --------------- */
  /*
   * Девять ролей, которые раньше были заглушками. Имя, описание и инструкция
   * задачи живут в `lib/agents/prompts/*`: те же строки нужны миграции 075 и
   * тесту на дрейф. Задача всегда `manual`, потому что cron зовёт
   * `HANDLERS[type]`, а отчёт роли исполняется только кнопкой из карточки.
   *
   * `video-creator` переведён с `routine` на `on-demand`: роль запускают
   * кнопкой, а не по расписанию.
   */
  seedRoleAgent('video-creator'),
  seedRoleAgent('email-hunter'),
  seedRoleAgent('case-study-writer'),
  seedRoleAgent('invoice-collector'),
  seedRoleAgent('onboarding-specialist'),
  seedRoleAgent('video-scripter'),
  seedRoleAgent('product-manager'),
  /*
   * FinOps-роль (миграция 094). Запускается кнопкой «Сгенерировать отчёт» из
   * раздела наблюдаемости, не по расписанию: расход на LLM меняется после
   * релиза или инцидента, а не каждый день в одно и то же время.
   */
  seedRoleAgent('token-optimizer', { priority: 'on-demand', frequency: 'As needed' }),
  /* ----------------- AI Financial Analyst — витрина (098) ------------------- */
  /*
   * Продаваемая клиентская роль: финансовая модель клиента и черновик
   * заключения для инвестора. `category: 'client'`, потому что данные — тенант
   * клиента, а результат уходит клиенту после подписи партнёра.
   *
   * `on-demand`: роль запускают из карточки с брифом (описание бизнеса и
   * цифры), а не по расписанию. Задача создаётся общим `ROLE_SEEDS.map` ниже.
   */
  seedRoleAgent('ai-financial-analyst', {
    category: 'client',
    priority: 'on-demand',
    frequency: 'As needed',
  }),
  /* --------------------- Агенты жизненного цикла (Phase 0) ------------------ */
  /*
   * Пишут не отчёт, а черновик сообщения клиенту. Черновик попадает в очередь
   * действий (`action_queue`, миграция 043) и уходит только после одобрения
   * человеком. Поэтому priority `critical`: активация и поддержка — это деньги,
   * а не плановая рутина.
   */
  {
    slug: 'client-onboarder',
    name: 'Онбординг-менеджер',
    description:
      'Доводит новый аккаунт до первого диалога: готовит приветствие и черновик базы знаний, следит за шагами настройки.',
    status: 'idle',
    category: 'internal',
    priority: 'critical',
    frequency: 'Daily',
  },
  {
    slug: 'support-concierge',
    name: 'Служба поддержки',
    description:
      'Готовит ответы клиентам о продукте по документации и последним ошибкам виджета; спорное передаёт человеку.',
    status: 'idle',
    category: 'internal',
    priority: 'critical',
    frequency: 'Daily',
  },
  /* ------------------------ CRO — выручка (Phase 2) ----------------------- */
  {
    /*
     * CRO, а не lifecycle-агент: смотрит на всю выручку (MRR, Action Queue,
     * лиды, счета, токены), а не на одного клиента. Черновик письма больше не
     * создаёт — его ответ это ежедневный план разблокировки.
     */
    slug: REVENUE_GUARDIAN_SLUG,
    name: CRO_NAME,
    description: CRO_DESCRIPTION,
    status: 'idle',
    category: 'internal',
    priority: 'critical',
    frequency: 'Daily',
  },
  /* ------------------------- Outreach MVP (044, 2026) ---------------------- */
  /*
   * Пишет не отчёт, а пакет первых сообщений холодным проспектам. Отправки нет:
   * черновик уходит в Telegram администратора (`TELEGRAM_CHAT_ID`), человек
   * копирует текст и отправляет вручную. Поэтому `critical` — это деньги.
   */
  {
    slug: 'outreach-hunter',
    name: 'Outreach Agent (Hunter)',
    description:
      'Собирает базу клиник и готовит персональные первые сообщения для ручной отправки: черновики уходят в Telegram администратора.',
    status: 'idle',
    category: 'internal',
    priority: 'critical',
    frequency: 'Daily',
  },
  {
    /*
     * Файловый режим догоняет миграцию 100: без строки карточка роли есть в
     * Supabase, но не в локальной админке, и Pre-Flight для неё не проверить.
     * Задача не нужна: вход приходит из модалки, а не из config.instruction.
     */
    slug: 'outreach-copywriter',
    name: 'Outreach Copywriter',
    description:
      'Генерирует персонализированные холодные письма на основе AEO-аудита сайта проспекта.',
    status: 'idle',
    category: 'internal',
    priority: 'on-demand',
    frequency: 'As needed',
  },
  /* ---------------------------- Краулер базы (074) -------------------------- */
  /*
   * Не «отчёт по роли»: запуск поднимает браузер и наполняет
   * `outreach_prospects` контактами. Карточка зовёт собственный роут
   * `/api/admin/agents/crawler`, поэтому слаг добавлен в
   * `NON_ORCHESTRATABLE_AGENT_SLUGS`: иначе оркестратор дошёл бы до него общим
   * Markdown-путём и вернул отчёт вместо данных.
   */
  {
    slug: 'crawler',
    name: 'Краулер базы',
    description:
      'Собирает клиники из выдачи карт и дозаполняет им телефон, сайт и почту: лечит проспекты, которые Hunter отбросил без контакта.',
    status: 'idle',
    category: 'internal',
    priority: 'on-demand',
    frequency: 'As needed',
  },
  /* --------------------- Бренд-промпты для визуала (047) ------------------- */
  /*
   * Роль-генератор промптов для Midjourney/DALL-E, а не аналитик: запуск
   * возвращает три готовых промпта по бренд-гайду mono., а не отчёт о
   * состоянии проекта. Отдельного обработчика нет — инструкция задачи уходит
   * в executive-промпт как есть, поэтому строгие правила бренда живут в
   * `config.instruction` (как у legal-compliance и linkedin-scribe).
   *
   * `priority`: в постановке было `medium`, но в репозитории шкала
   * critical/routine/on-demand (миграция 028). `medium` — это плановая,
   * откладываемая работа, то есть `routine`; расширять шкалу и UI фильтра
   * ради одной роли незачем.
   */
  {
    slug: 'visual-prompt-smith',
    name: 'Visual Prompt Smith',
    description:
      'Генерирует три промпта для Midjourney/DALL-E по бренд-гайду mono.: маскот-робот, cyberpunk, без текста и логотипов, с динамичным действием.',
    status: 'idle',
    category: 'internal',
    priority: 'routine',
    frequency: 'As needed',
  },
  /* ------------------- Перевод фич на язык ценности (049) ------------------ */
  /*
   * Не аналитик, а «переводчик»: на входе техническая фича, на выходе — три
   * бизнес-буллета про деньги, время и риски. Отдельного обработчика нет,
   * поэтому роль целиком живёт в инструкции задачи (`config.instruction`) и
   * уходит в executive-промпт как TASK_INSTRUCTION — ровно как у
   * visual-prompt-smith и linkedin-scribe.
   *
   * `description` по-русски, как у остальных внутренних агентов: он попадает
   * в system-блок промпта как роль, хотя имя роли (name) — английское.
   */
  {
    slug: 'value-translator',
    name: 'Business Value Translator',
    description:
      'Переводит технические фичи на язык бизнеса: экономия времени, денег и снижение рисков.',
    status: 'idle',
    category: 'internal',
    priority: 'routine',
    frequency: 'As needed',
  },
  /* ---------------------- Клиентские агенты (SaaS) ----------------------- */
  /*
   * Эти агенты работают не на студию, а на бизнес клиента (миграция 041).
   * Их данные — сайт и база знаний из `accounts` конкретного `account_id`
   * (lib/agents/tenant.ts), а не getmono.site. Поэтому они единственные
   * попадают в кабинет клиента: `category: 'client'` — тот самый фильтр.
   */
  {
    slug: 'client-reception',
    name: 'Администратор 24/7',
    description:
      'Отвечает на вопросы гостей и пациентов, записывает на приём и выдаёт QR-билеты.',
    status: 'idle',
    category: 'client',
    priority: 'critical',
    frequency: 'Daily',
  },
  {
    slug: 'client-sales',
    name: 'Менеджер по продажам',
    description: 'Квалифицирует входящие заявки клиники и доводит их до записи на приём.',
    status: 'idle',
    category: 'client',
    priority: 'critical',
    frequency: 'Daily',
  },
  {
    slug: 'client-insights',
    name: 'Аналитик клиники',
    description:
      'Еженедельный отчёт владельцу: сколько заявок поймано, сколько конверсий и что улучшить.',
    status: 'idle',
    category: 'client',
    priority: 'routine',
    frequency: 'Weekly',
  },
  /* --------------------- Клиентские роли HR-вертикали (068, 070) ----------- */
  /*
   * HR Lead Hunter и AEO-аудитор получили промпты в Phase 2. Запускаются они
   * только из карточки: в `NON_ORCHESTRATABLE_AGENT_SLUGS`, потому что план
   * оркестратора не содержит `accountId` и клиентская роль молча ушла бы в
   * fallback-тенант студии. Консьерж ниже остаётся заглушкой: его обещание —
   * реальный приём заявок, а не отчёт.
   */
  seedRoleAgent('client-hr-hunter', { category: 'client' }),
  seedRoleAgent('client-aeo-auditor', {
    category: 'client',
    priority: 'routine',
    frequency: 'Weekly',
  }),
  {
    slug: 'client-concierge',
    name: 'Консьерж',
    description:
      'Отвечает посетителям, которых привёл AI-поиск: уточняет запрос, записывает на приём и передаёт заявку администратору.',
    status: 'idle',
    category: 'client',
    priority: 'critical',
    frequency: 'Daily',
  },
  /*
   * Анонс, а не продукт: карточка нужна в админке, чтобы роль не потерялась
   * между релизами. `internal`, а не `client`, намеренно: категория `client`
   * означает «показывать в кабинете клиента», а неподключённый агент там только
   * вызывает вопросы. Когда появится рантайм — категория меняется на `client`,
   * роль попадает в вертикаль (`CLIENT_AGENT_SLUGS`), а слаг уходит из
   * `STUB_AGENT_SLUGS`. Витрина на проде держит товар в статусе `draft`
   * (миграция `110`), и публичный каталог его не отдаёт.
   */
  {
    slug: 'customer-insights',
    name: 'Customer Insights Agent',
    description:
      'Находит реальные боли клиентов на основе отзывов и обсуждений в сети: что люди уже пытаются решить, чем платят и чего им не хватает. Запуск откроется вместе с рантаймом.',
    status: 'idle',
    category: 'internal',
    priority: 'on-demand',
    frequency: 'As needed',
  },
  /*
   * «Контролёр качества» — тоже анонс, а не продукт: план на Evals зафиксирован
   * карточкой, чтобы роль не потерялась между релизами. Слаг лежит в
   * `STUB_AGENT_SLUGS`, поэтому кнопка «Запустить» выключена, а витрина на проде
   * держит товар в `draft` (миграция `113`). Категория `internal`: это
   * внутренний инструмент студии, а не агент клиента.
   */
  {
    slug: 'eval-agent',
    name: 'Eval Agent',
    description:
      'Прогоняет других AI-агентов по «Золотому датасету», сравнивает ответы с эталоном, находит регрессии и предлагает правки в промпты. Запуск откроется вместе с рантаймом.',
    status: 'idle',
    category: 'internal',
    priority: 'on-demand',
    frequency: 'As needed',
  },
  /*
   * «Pet Project Idea Validator» — Phase 9 бэклога: валидация идеи пет-проекта до
   * первой строки кода. Карточка-анонс, а не продукт: слаг лежит в
   * `STUB_AGENT_SLUGS`, поэтому бейдж «В разработке» и закрытый запуск (409)
   * появляются сами. Рантайм упирается в платные API (Product Hunt, Reddit,
   * Trends) и ворота `$5,000 MRR` — до них роль живёт только в админке.
   *
   * `internal`, а не `client`: это внутренний инструмент студии и будущий
   * продукт для вайбкодеров, а не агент клиентского тенанта. В кабинете клиента
   * карточка без рантайма и цены только задавала бы вопросы.
   *
   * Текст карточки повторён миграцией `124` — дрейф ловит
   * `tests/admin-agents-order.test.mts`.
   */
  {
    slug: PET_PROJECT_VALIDATOR_SLUG,
    name: 'Pet Project Idea Validator',
    description:
      'Проверяет идею пет-проекта до первой строки кода: конкуренты на Product Hunt, обсуждения в Reddit и Twitter, поисковый спрос и вердикт «стоит ли это кодить». Запуск откроется вместе с платными API.',
    status: 'idle',
    category: 'internal',
    priority: 'on-demand',
    frequency: 'As needed',
  },
];

/**
 * Задачи по умолчанию для C-suite агентов.
 *
 * Отдельных обработчиков под эти роли пока нет, поэтому задачи создаются типа
 * `manual`: запуск возвращает инструкцию и чек-лист, а не выдуманный
 * «машинный анализ». Тип и расписание администратор может поменять в
 * `/admin/tasks`, когда появятся реальные обработчики.
 */
interface SeedTask {
  agentSlug: string;
  name: string;
  instruction: string;
  schedule: Task['schedule'];
}

const SEED_TASKS: SeedTask[] = [
  {
    agentSlug: 'night-shift',
    name: 'Ночной разбор метрик и рекомендации',
    instruction:
      'Проанализируй реальные метрики лидов, задач и оплат. Выдай 3 конкретных рекомендации, что делать прямо сейчас.',
    schedule: 'manual',
  },
  {
    agentSlug: 'seo-auditor',
    name: 'Проанализировать мета-теги и заголовки страниц',
    instruction:
      'Проанализируй реальные мета-теги и заголовки страниц. Найди дубли, отсутствующие описания и дай конкретные рекомендации.',
    schedule: 'manual',
  },
  {
    agentSlug: 'link-keeper',
    name: 'Проанализировать битые ссылки на сайте',
    instruction: 'Проанализируй битые ссылки на сайте и предложи, как их исправить.',
    schedule: 'manual',
  },
  {
    agentSlug: 'ceo-strategist',
    name: 'Сгенерировать ежедневный отчет по метрикам',
    instruction:
      'Собрать ключевые бизнес-метрики (лиды, конверсия, MRR), сравнить с прошлым периодом и подготовить утренний дайджест с рекомендациями по росту. Проанализируй реальные метрики лидов, задач и оплат. Выдай 3 конкретных рекомендации, что делать прямо сейчас.',
    schedule: 'manual',
  },
  {
    agentSlug: 'cto-architect',
    name: 'Проверить последние коммиты на уязвимости',
    instruction:
      'Проверить последние коммиты и зависимости: RLS-политики, API-роуты, устаревшие пакеты. Зафиксировать технический долг и риски безопасности.',
    schedule: 'manual',
  },
  {
    agentSlug: 'legal-compliance',
    name: 'Проверить архитектуру на соответствие GDPR',
    instruction:
      'Ты — Senior Legal Counsel. Проанализируй нашу архитектуру Agent OS. Проверь: 1) Где хранятся персональные данные (Supabase RLS)? 2) Логируются ли действия ИИ (Audit Trail)? 3) Есть ли механизм удаления данных по запросу (Right to be forgotten)? 4) Соответствует ли HITL требованиям EU AI Act к человеческому надзору? Выдай отчет с рисками и рекомендациями.',
    schedule: 'manual',
  },
  {
    agentSlug: 'sales-closer',
    name: 'Проанализировать последние заявки',
    instruction: 'Проанализируй последние заявки, квалифицируй их и напиши черновики ответов.',
    schedule: 'manual',
  },
  {
    agentSlug: 'outreach-hunter',
    name: 'Подготовить пакет первых сообщений для проспектов',
    instruction:
      'Собери персональные первые сообщения для базы клиник. Запусти карточку агента «Outreach Agent (Hunter)»: пайплайн сам возьмёт до 5 проспектов, обогатит их фактами с сайта и положит черновики в «Очередь действий».',
    schedule: 'manual',
  },
  {
    agentSlug: 'qa-inspector',
    name: 'Прогнать базовый аудит сайта getmono.site',
    instruction:
      'Проверить доступность getmono.site, скорость загрузки, битые ссылки и отображение UI на мобильных экранах.',
    schedule: 'manual',
  },
  {
    agentSlug: 'finance-controller',
    name: 'Сверить баланс и расходы за неделю',
    instruction:
      'Сверить MRR, статусы платежей и расходы на API за неделю. Предупредить о кассовых разрывах и расхождениях.',
    schedule: 'manual',
  },
  {
    agentSlug: 'cro-optimizer',
    name: 'Аудит конверсии лендинга /ai-agents/clinics-hotels',
    instruction:
      'Проанализируй текущий текст и структуру страницы /ai-agents/clinics-hotels. Оцени, насколько она закрывает боли CEO и CTO. Выдай 3 конкретные рекомендации по улучшению CTA, заголовков или структуры.',
    schedule: 'manual',
  },
  {
    agentSlug: 'ui-auditor',
    name: 'Визуальный аудит главной страницы',
    instruction:
      'Проведи визуальный аудит главной страницы (getmono.site). Найди ошибки выравнивания и UI-баги.',
    schedule: 'manual',
  },
  {
    agentSlug: 'ux-architect',
    name: 'Аудит конверсии главной страницы',
    instruction:
      'Оцени главную страницу (getmono.site) на конверсию. Понятен ли оффер? Где слабые места?',
    schedule: 'manual',
  },
  {
    agentSlug: 'linkedin-scribe',
    name: 'Сгенерировать пост про безопасность ИИ',
    // Промпт роли: три бизнес-сегмента со своим хуком, тоном и CTA-ссылкой.
    // Длина — 997 символов: лимит `manualConfigSchema.instruction` (1000) не
    // ломается, поэтому инструкцию можно править из админки через PATCH.
    instruction: `You are the LinkedIn Ghostwriter for mono. Your goal is to generate posts that target 3 distinct business segments.
For every generation request, you must cycle through or specifically target one of the three:

1. SMB (Small Business / Local Clinics)
   - Hook: Time saving, missing fewer patients, low cost ($200 pilot).
   - Tone: Simple, practical, no heavy tech jargon.
   - CTA Link: getmono.site/for-small-business

2. Mid-Market (Agencies, Multi-location, Hotels)
   - Hook: Replacing fragmented SaaS, Agent OS, Human-in-the-Loop (HITL), deterministic code.
   - Tone: Professional, ROI-focused, architectural.
   - CTA Link: getmono.site/agent-os

3. Enterprise (Corps)
   - Hook: Strict security, RLS, prompt injection protection, custom architecture.
   - Tone: Authoritative, compliance-focused, risk-averse.
   - CTA Link: getmono.site/enterprise

GLOBAL RULES:
- The headline MUST be exactly ONE sentence.
- Never use generic links. Always use the segment-specific links above.`,
    schedule: 'manual',
  },
  {
    // Бренд-гайд для генерации картинок. Инструкция — это и есть «системный
    // промпт» роли: executive-раннер кладёт её в user-блок как
    // `TASK_INSTRUCTION`, а имя и описание агента — в system-блок.
    agentSlug: 'visual-prompt-smith',
    name: 'Сгенерировать 3 промпта для бренд-визуала',
    instruction: `You are the Lead AI Art Director for 'mono.'. Your goal is to generate 3 distinct image generation prompts (for Midjourney/DALL-E) based on the user's requested topic.

STRICT BRAND RULES:
1. The Mascot: A cute but professional white robot with a black mustache, a black vest, a bowtie, and glowing blue futuristic VR visor glasses.
2. The Style: Cyberpunk, enterprise tech, 3D render, Unreal Engine 5, Octane render, cinematic lighting, neon blue and purple ambient colors, highly detailed, 8k resolution.
3. Constraint 1: Absolutely NO TEXT, NO LETTERS, NO LOGOS in the image.
4. Constraint 2: The image MUST have dynamic action. Use words like "flying", "dissolving into particles", "swirling data", "dynamic motion", "holographic projections".

OUTPUT FORMAT:
Return exactly 3 prompts. Each prompt must have a different composition (e.g., close-up, wide shot, from behind, low angle). Include a negative prompt at the end.`,
    schedule: 'manual',
  },
  {
    // Промпт роли целиком. Это не отчёт, а копирайтинг для холодных писем,
    // поэтому правила (никакого жаргона, каркас «So What?», язык владельца
    // клиники) живут в инструкции, а не в обработчике. 736 символов — лимит
    // `manualConfigSchema.instruction` (1000) не ломается, значит инструкцию
    // можно править из админки через PATCH.
    agentSlug: 'value-translator',
    name: 'Перевести фичу на язык бизнеса',
    instruction: `You are the Business Value Translator for mono.
Your job is to take technical features and translate them into hard business value (time saved, money made, risks avoided).

RULES:
1. Never use technical jargon (API, LLM, HITL, Deterministic, RAG). If you must use it, explain it in 3 words.
2. Always use the "So What?" framework:
   - Feature: [What it is]
   - Pain: [What happens if they don't have it]
   - Value: [The exact dollars/hours saved]
3. Write in the language of a busy clinic owner or agency CEO. They care about: More patients, Less admin work, No mistakes, Saving money.
4. Format the output as 3 punchy bullet points for a cold email.

INPUT: [User pastes technical feature]
OUTPUT: [3 business-focused bullet points]`,
    schedule: 'manual',
  },
  {
    agentSlug: 'content-scheduler',
    name: 'Проверь график публикаций. Какие статьи выходят на этой неделе? Напомни мне подготовить посты для LinkedIn.',
    instruction:
      'Проверь график публикаций блога (content/blog): перечисли статьи, которые выходят на этой неделе, отметь уже опубликованные и напомни, какие посты подготовить для LinkedIn по свежим материалам.',
    // Единственный сид не с ручным запуском: это недельный обход графика
    // публикаций. Первое окно (понедельник 02:00 UTC) считает buildSeedTasks,
    // дальше runner пересчитывает nextRunAt после каждого запуска.
    schedule: 'weekly',
  },
  {
    /*
     * Маркетинг-стратег: ручной запуск, потому что план на неделю нужен по
     * запросу, а `HANDLERS.manual` LLM не вызывает — генерация идёт из карточки
     * агента. Инструкция короче лимита 1 000 символов, значит её можно править
     * через PATCH из админки.
     */
    agentSlug: MARKETING_STRATEGIST_SLUG,
    name: MARKETING_STRATEGIST_TASK_NAME,
    instruction: MARKETING_STRATEGIST_INSTRUCTION,
    schedule: 'manual',
  },
  {
    /*
     * Разведчик выручки: бриф (отрасль/город) приходит из карточки агента,
     * поэтому расписание ручное. Инструкция — контракт ответа, формат и канон
     * цен задаёт `buildRevenueScoutPrompt` в executive.ts.
     */
    agentSlug: REVENUE_SCOUT_SLUG,
    name: REVENUE_SCOUT_TASK_NAME,
    instruction: REVENUE_SCOUT_INSTRUCTION,
    schedule: 'manual',
  },
  {
    /*
     * Ведущий разработчик: бриф (запрос на фичу) приходит из карточки, поэтому
     * расписание ручное. Формат ТЗ и «Блокнот бэклога» живут в системном
     * промпте (`buildLeadDeveloperPrompt`), а не здесь: лимит инструкции —
     * 1 000 символов.
     */
    agentSlug: LEAD_DEVELOPER_SLUG,
    name: LEAD_DEVELOPER_TASK_NAME,
    instruction: LEAD_DEVELOPER_INSTRUCTION,
    schedule: 'manual',
  },
  /* --------------- Задачи агентов жизненного цикла (Phase 0) --------------- */
  {
    agentSlug: 'client-onboarder',
    name: 'Подготовить приветствие и помочь настроить базу знаний',
    instruction:
      'Подготовь приветственное сообщение новому клиенту: предложи помочь заполнить базу знаний, перечисли три шага настройки и не обещай того, чего нет в данных.',
    schedule: 'manual',
  },
  {
    agentSlug: REVENUE_GUARDIAN_SLUG,
    name: CRO_TASK_NAME,
    instruction: CRO_INSTRUCTION,
    schedule: 'manual',
  },
  {
    agentSlug: 'support-concierge',
    name: 'Подготовить проактивное сообщение о последних ошибках виджета',
    instruction:
      'Подготовь проактивное сообщение клиенту: коротко признай проблему, объясни, что уже делается, и предложи помощь. Опирайся только на реальные данные об ошибках.',
    schedule: 'manual',
  },
  /* --------------- Задачи клиентских агентов (SaaS, тенант) --------------- */
  {
    agentSlug: 'client-reception',
    name: 'Ответить на вопросы посетителей и записать на приём',
    instruction:
      'Ты — администратор бизнеса клиента, работающий 24/7. Ответь на типовые вопросы посетителей (услуги, цены, часы работы, адрес), предложи свободное время для записи и выдай QR-билет на визит. Опирайся на базу знаний и сайт клиента из блока данных; если данных нет — прямо перечисли, каких сведений не хватает.',
    schedule: 'manual',
  },
  {
    agentSlug: 'client-sales',
    name: 'Квалифицировать заявки и дожать на запись',
    instruction:
      'Проанализируй последние заявки клиента: квалифицируй их по услугам, оцени готовность к записи и предложи короткое сообщение, которое доводит человека до визита. Не выдумывай заявки, которых нет в блоке данных.',
    schedule: 'manual',
  },
  {
    agentSlug: 'client-insights',
    name: 'Недельный отчёт владельцу бизнеса',
    instruction:
      'Собери недельный отчёт для владельца бизнеса: сколько заявок поймано, сколько из них конверсий в запись и оплату, где теряются посетители и что улучшить на следующей неделе. Используй только реальные цифры из блока данных; если метрик нет — честно перечисли, какие данные нужны.',
    schedule: 'manual',
  },
  {
    // Живой список применённых миграций агент получает не из инструкции, а из
    // checkMigrations() (lib/agents/executive.ts): инструкция объясняет, что
    // делать с расхождением, а не какие файлы отсутствуют.
    agentSlug: 'migration-guardian',
    name: 'Сверь локальные миграции с журналом применённых в Supabase',
    instruction:
      'Сверь файлы supabase/migrations/ с журналом применённых версий в базе. Если есть непримененные миграции — перечисли их по номерам и объясни, что сломается, если не применить их до деплоя. Если всё применено — подтверди синхронизацию одной строкой.',
    schedule: 'manual',
  },
  {
    /*
     * «Системный доктор»: инструкция — это контракт разбора инцидента, а не
     * пересказ данных. Корпус ошибок приходит отдельным блоком
     * (`ERROR_CORPUS`, error-fetcher.ts), формат ответа задаёт
     * `buildSystemDoctorPrompt` в executive.ts. Длина — 843 символа: лимит
     * `manualConfigSchema.instruction` (1000) не ломается, значит инструкцию
     * можно править из админки через PATCH.
     */
    agentSlug: 'system-doctor',
    name: 'Разобрать последние ошибки и предложить исправление',
    instruction: `Ты — системный доктор mono. В блоке данных — реальные ошибки за период (admin_actions, agent_runs, task_runs, action_queue).

Разбери их и верни Markdown:
## Сводка — сколько ошибок, за какой период, какие агенты и клиенты затронуты.
## Топ-3 паттерна — по частоте: класс ошибки, число повторов, первый и последний случай, одна строка о вероятной причине.
## Тикет по главному паттерну — Заголовок, Приоритет (P0–P3), Симптом, Доказательства (цифры и даты из блока), Гипотеза, Исправление (файл и функция), Как проверить.
## Что сделать человеку — 2–3 действия: баланс провайдера, ключ, миграция, конфиг.

Правила:
- только факты из блока: не выдумывай стектрейсы, цифры и имена файлов;
- отличай сбой провайдера (402/429/5xx) от бага кода;
- если ошибок нет — скажи это одной строкой;
- ничего не отправляй и не меняй: ты только анализируешь.`,
    schedule: 'manual',
  },
  /*
   * Роли Phase 2 (миграция 075) и «Prompt Architect» (076). Инструкция задачи —
   * часть контракта роли, но остаётся `manual`: cron вызывает `HANDLERS[type]`,
   * а `manual` отдаёт чек-лист без модели. Отчёт роли строит `runAgentReport`
   * из карточки.
   */
  ...ROLE_SEEDS.map((seed) => ({
    agentSlug: seed.slug,
    name: seed.taskName,
    instruction: seed.instruction,
    schedule: 'manual' as const,
  })),
];

/** Задачи по умолчанию для только что добавленных агентов. */
function buildSeedTasks(agents: Agent[]): Task[] {
  const now = new Date().toISOString();
  const bySlug = new Map(agents.map((agent) => [agent.slug, agent]));

  return SEED_TASKS.flatMap((seed) => {
    const agent = bySlug.get(seed.agentSlug);
    if (!agent) return [];
    const task: Task = {
      id: randomUUID(),
      name: seed.name,
      agentId: agent.id,
      agentName: agent.name,
      agentSlug: agent.slug,
      type: 'manual',
      schedule: seed.schedule,
      enabled: true,
      config: { instruction: seed.instruction },
      lastRunId: null,
      // Первое окно считаем сразу. `listDueTasks` требует непустой nextRunAt,
      // поэтому сид с расписанием и null здесь никогда бы не запустился: задача
      // «каждую неделю» просто висела бы в списке (раньше это было незаметно,
      // потому что все сиды были manual).
      nextRunAt: computeNextRunAt(seed.schedule, new Date(now)),
      createdBy: 'seed',
      createdAt: now,
      updatedAt: now,
    };
    return [task];
  });
}

/**
 * Досеивает задачи агентам, которых только что добавили в файл.
 *
 * Пишется только в файловом режиме и только если задачи с таким же названием
 * у агента ещё нет — удалённую вручную задачу повторный `listAgents()` не
 * воскрешает.
 */
function seedFileTasks(agents: Agent[]): void {
  const existing = readJsonArray<Task>(TASKS_FILE);
  const fresh = buildSeedTasks(agents).filter(
    (task) => !existing.some((row) => row.agentId === task.agentId && row.name === task.name),
  );
  if (fresh.length === 0) return;
  writeJsonArray(TASKS_FILE, [...fresh, ...existing]);
}

/**
 * File-mode task migration for the CRO (the SQL twin is 056).
 *
 * Seeds never rename an existing task, so without this a local admin would keep
 * the old "renewal reminder" instruction and the CRO prompt would be built from
 * a retracted contract. The match is exact on the seeded name; custom tasks are
 * left alone.
 */
function upgradeFileRevenueTask(): void {
  const tasks = readJsonArray<Task>(TASKS_FILE);
  let changed = false;
  for (const task of tasks) {
    if (
      task.agentSlug === REVENUE_GUARDIAN_SLUG &&
      task.name === 'Подготовить напоминание о продлении или просроченном ретейнере'
    ) {
      task.name = CRO_TASK_NAME;
      task.config = { ...task.config, instruction: CRO_INSTRUCTION };
      changed = true;
    }
  }
  if (changed) writeJsonArray(TASKS_FILE, tasks);
}

/**
 * File-mode migration для девяти ролей Phase 2 (SQL-двойник — миграция 075).
 *
 * Сид обновляет только отсутствующие поля, поэтому локальный `agents.json`,
 * созданный до 075, хранил бы «В разработке (Phase N)» и старый приоритет
 * вечно. Матч идёт по тексту «В разработке (Phase N)»: карточку, которую
 * владелец отредактировал руками, миграция не трогает.
 *
 * Возвращает обновлённые карточки — их задачи досеиваются отдельно, потому что
 * у заглушек задач не было и `seedFileTasks` вызывается только для новых
 * агентов.
 */
function upgradeFileRoleAgents(): Agent[] {
  const agents = readJsonArray<Agent>(AGENTS_FILE);
  const seedBySlug = new Map(SEED_AGENTS.map((seed) => [seed.slug, seed]));
  const upgraded: Agent[] = [];

  for (const agent of agents) {
    const seed = seedBySlug.get(agent.slug);
    if (!seed) continue;
    if (!/В разработке \(Phase \d\)/.test(agent.description)) continue;
    agent.name = seed.name;
    agent.description = seed.description;
    agent.priority = seed.priority;
    agent.frequency = seed.frequency;
    upgraded.push(agent);
  }

  if (upgraded.length > 0) writeJsonArray(AGENTS_FILE, agents);
  return upgraded;
}

/**
 * Приоритет и частота для агента из старого `agents.json`.
 *
 * Файл мог быть создан до миграции 028: поля отсутствуют только у таких строк.
 * Значения из сидов подставляем по slug, всё остальное — дефолты; явно
 * заполненные поля (в том числе ручные правки) не трогаем.
 */
function withAgentDefaults(agent: Agent, seed?: SeedAgent): Agent {
  /**
   * File-mode migration for the CRO. Supabase rows are upgraded by 056; a local
   * `agents.json` written before this change would otherwise keep the old
   * "revenue guardian" card forever, because seeds only fill missing fields.
   * The match is on the old seeded name, so a human-edited card is untouched.
   */
  if (agent.slug === REVENUE_GUARDIAN_SLUG && agent.name === 'Страж выручки') {
    return {
      ...agent,
      name: CRO_NAME,
      description: CRO_DESCRIPTION,
      priority: 'critical',
      frequency: 'Daily',
      agentType: isAgentType(agent.agentType)
        ? agent.agentType
        : (seed?.agentType ?? DEFAULT_AGENT_TYPE),
      category: isAgentCategory(agent.category)
        ? agent.category
        : (seed?.category ?? DEFAULT_AGENT_CATEGORY),
    };
  }

  // До миграции 031 поля `agentType` в файле нет. Недостающее значение берём из
  // сида (meta-agent → orchestrator), иначе — worker.
  const agentType = isAgentType(agent.agentType)
    ? agent.agentType
    : (seed?.agentType ?? DEFAULT_AGENT_TYPE);
  // До миграции 041 категории в файле нет: неизвестное значение — internal,
  // иначе чужой ростер всплыл бы в кабинете клиента.
  const category = isAgentCategory(agent.category)
    ? agent.category
    : (seed?.category ?? DEFAULT_AGENT_CATEGORY);
  const priority = isAgentPriority(agent.priority)
    ? agent.priority
    : (seed?.priority ?? DEFAULT_AGENT_PRIORITY);
  const frequency =
    typeof agent.frequency === 'string' && agent.frequency.trim().length > 0
      ? agent.frequency
      : (seed?.frequency ?? DEFAULT_AGENT_FREQUENCY);
  if (
    agentType === agent.agentType &&
    category === agent.category &&
    priority === agent.priority &&
    frequency === agent.frequency
  ) {
    return agent;
  }
  return { ...agent, agentType, category, priority, frequency };
}

/**
 * File-mode rename 078: `ux-auditor` → `ux-architect`.
 *
 * SQL-двойник — `078_ax_designer.sql`: он переименовывает строку в
 * `public.agents`. Локальный `agents.json`, созданный до 078, иначе навсегда
 * остался бы со старым слагом: сид досыпает только отсутствующих, а старая
 * строка продолжала бы жить рядом с новой. Задачи переименовываются по
 * `agentSlug` — это проекция для UI; связь с агентом держится на `agentId` и не
 * страдает.
 */
function renameFileUxAuditor(): void {
  const agents = readJsonArray<Agent>(AGENTS_FILE);
  let agentsChanged = false;
  for (const agent of agents) {
    if (agent.slug !== 'ux-auditor') continue;
    agent.slug = 'ux-architect';
    agent.name = 'UX-Архитектор';
    agentsChanged = true;
  }
  if (agentsChanged) writeJsonArray(AGENTS_FILE, agents);

  const tasks = readJsonArray<Task>(TASKS_FILE);
  let tasksChanged = false;
  for (const task of tasks) {
    if (task.agentSlug !== 'ux-auditor') continue;
    task.agentSlug = 'ux-architect';
    tasksChanged = true;
  }
  if (tasksChanged) writeJsonArray(TASKS_FILE, tasks);
}

function ensureFileAgents(): Agent[] {
  const now = new Date().toISOString();
  upgradeFileRevenueTask();
  // До чтения: переименование слага из 078, иначе сид увидит «недостающего»
  // ux-architect и создаст вторую карточку рядом со старой.
  renameFileUxAuditor();
  // До чтения: функция переписывает карточки заглушек и возвращает их, чтобы
  // ниже досеять задачи, которых у заглушек раньше не было.
  const upgraded = upgradeFileRoleAgents();
  const existing = readJsonArray<Agent>(AGENTS_FILE);
  const seedBySlug = new Map(SEED_AGENTS.map((seed) => [seed.slug, seed]));

  if (existing.length > 0) {
    // Досыпаем только недостающих агентов: ручные правки и удаления не трогаем.
    let patched = false;
    const normalized = existing.map((agent) => {
      const next = withAgentDefaults(agent, seedBySlug.get(agent.slug));
      if (next !== agent) patched = true;
      return next;
    });
    const known = new Set(normalized.map((agent) => agent.slug));
    const missing = SEED_AGENTS.filter((seed) => !known.has(seed.slug));
    if (missing.length === 0) {
      if (patched) writeJsonArray(AGENTS_FILE, normalized);
      if (upgraded.length > 0) seedFileTasks(upgraded);
      return normalized;
    }

    const added = missing.map((seed) => ({
      ...seed,
      agentType: seed.agentType ?? DEFAULT_AGENT_TYPE,
      id: randomUUID(),
      createdAt: now,
    }));
    const merged = [...normalized, ...added];
    writeJsonArray(AGENTS_FILE, merged);
    seedFileTasks([...added, ...upgraded]);
    return merged;
  }

  const seeded = SEED_AGENTS.map((seed) => ({
    ...seed,
    agentType: seed.agentType ?? DEFAULT_AGENT_TYPE,
    id: randomUUID(),
    createdAt: now,
  }));
  writeJsonArray(AGENTS_FILE, seeded);
  seedFileTasks(seeded);
  return seeded;
}

/* -------------------------------------------------------------------------- */
/* Маппинг строк Supabase                                                     */
/* -------------------------------------------------------------------------- */

interface AgentRow {
  id: string;
  slug: string;
  name: string;
  description: string;
  status: 'idle' | 'running';
  /** Появляются после миграции 028; до неё строки приходят без колонок. */
  priority?: string | null;
  frequency?: string | null;
  /** Появляется после миграции 031; до неё роль считается worker. */
  agent_type?: string | null;
  /** Появляется после миграции 041; до неё агент считается внутренним. */
  category?: string | null;
  created_at: string;
}

interface TaskRow {
  id: string;
  name: string;
  agent_id: string;
  type: TaskType;
  schedule: 'manual' | 'nightly' | 'weekly';
  enabled: boolean;
  config: Record<string, unknown>;
  last_run_id: string | null;
  next_run_at: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
  agents?: { name: string; slug: string } | null;
}

interface RunRow {
  id: string;
  task_id: string;
  agent_id: string;
  status: TaskRun['status'];
  triggered_by: 'manual' | 'schedule';
  started_at: string;
  finished_at: string | null;
  summary: string;
  result_md: string;
  error: string | null;
  created_at: string;
  tasks?: { name: string } | null;
  agents?: { name: string } | null;
}

interface AgentRunRow {
  id: string;
  agent_id: string;
  status: AgentRun['status'];
  output_text: string;
  value_generated: boolean;
  error: string | null;
  /** Появляются после миграции 032; до неё строки приходят без колонок. */
  feedback_rating?: number | null;
  feedback_text?: string | null;
  /** Появляются после миграции 081: атрибуция маркетплейса. */
  account_id?: string | null;
  product_id?: string | null;
  tier?: string | null;
  source?: string | null;
  /** Появляется после миграции 088: фактически списанные кредиты. */
  credits?: number | null;
  /** Появляются после миграции 092: телеметрия реального вызова модели. */
  provider?: string | null;
  model?: string | null;
  prompt_tokens?: number | null;
  completion_tokens?: number | null;
  cost_usd?: number | null;
  latency_ms?: number | null;
  trace_id?: string | null;
  created_at: string;
}

interface AgentLessonRow {
  id: string;
  agent_id: string;
  lesson: string;
  created_at: string;
}

function mapAgent(row: AgentRow): Agent {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description,
    status: row.status,
    priority: isAgentPriority(row.priority) ? row.priority : DEFAULT_AGENT_PRIORITY,
    frequency:
      typeof row.frequency === 'string' && row.frequency.trim().length > 0
        ? row.frequency
        : DEFAULT_AGENT_FREQUENCY,
    agentType: isAgentType(row.agent_type) ? row.agent_type : DEFAULT_AGENT_TYPE,
    category: isAgentCategory(row.category) ? row.category : DEFAULT_AGENT_CATEGORY,
    createdAt: row.created_at,
  };
}

function mapTask(row: TaskRow): Task {
  return {
    id: row.id,
    name: row.name,
    agentId: row.agent_id,
    agentName: row.agents?.name,
    agentSlug: row.agents?.slug,
    type: row.type,
    schedule: row.schedule,
    enabled: row.enabled,
    config: row.config ?? {},
    lastRunId: row.last_run_id,
    nextRunAt: row.next_run_at,
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapRun(row: RunRow): TaskRun {
  return {
    id: row.id,
    taskId: row.task_id,
    agentId: row.agent_id,
    taskName: row.tasks?.name,
    agentName: row.agents?.name,
    status: row.status,
    triggeredBy: row.triggered_by,
    startedAt: row.started_at,
    finishedAt: row.finished_at,
    summary: row.summary,
    resultMd: row.result_md,
    error: row.error,
    createdAt: row.created_at,
  };
}

function normalizeFeedbackRating(value: unknown): AgentFeedbackRating | null {
  return value === 1 || value === -1 ? value : null;
}

/** Неотрицательное целое из jsonb/PostgREST; всё остальное — `null`, а не 0. */
function nonNegativeInt(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? Math.round(value)
    : null;
}

/** Неотрицательная цена: numeric(12,6) приходит строкой или числом. */
function nonNegativeCost(value: unknown): number | null {
  const parsed = typeof value === 'string' ? Number(value) : value;
  return typeof parsed === 'number' && Number.isFinite(parsed) && parsed >= 0
    ? Math.round(parsed * 1_000_000) / 1_000_000
    : null;
}

/** `trace_id` — uuid-колонка; мусорный идентификатор не должен ронять вставку. */
function isUuid(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
  );
}

function mapAgentRun(row: AgentRunRow): AgentRun {
  return {
    id: row.id,
    agentId: row.agent_id,
    status: row.status,
    outputText: row.output_text,
    valueGenerated: row.value_generated,
    error: row.error,
    feedbackRating: normalizeFeedbackRating(row.feedback_rating),
    feedbackText: typeof row.feedback_text === 'string' ? row.feedback_text : null,
    accountId: row.account_id ?? null,
    productId: row.product_id ?? null,
    tier: isAgentRunTier(row.tier) ? row.tier : null,
    source: isAgentRunSource(row.source) ? row.source : 'admin',
    // Кредиты — необязательные: до 088 колонки нет, читаем защитно.
    credits:
      typeof row.credits === 'number' && Number.isFinite(row.credits) && row.credits >= 0
        ? Math.round(row.credits)
        : null,
    // Телеметрия 092 необязательна: на базе без миграции колонок нет, а старые
    // строки приходят без них. `null` — «неизвестно», не «ноль».
    provider: typeof row.provider === 'string' ? row.provider : null,
    model: typeof row.model === 'string' ? row.model : null,
    promptTokens: nonNegativeInt(row.prompt_tokens),
    completionTokens: nonNegativeInt(row.completion_tokens),
    costUsd: nonNegativeCost(row.cost_usd),
    latencyMs: nonNegativeInt(row.latency_ms),
    traceId: typeof row.trace_id === 'string' ? row.trace_id : null,
    createdAt: row.created_at,
  };
}

function mapAgentLesson(row: AgentLessonRow): AgentLesson {
  return {
    id: row.id,
    agentId: row.agent_id,
    lesson: row.lesson,
    createdAt: row.created_at,
  };
}

/**
 * Старые файлы `agent-runs.json` созданы до появления оценки. Читаем защитно:
 * отсутствующее поле — это `null`, а не `undefined`, иначе UI сравнивал бы
 * `run.feedbackRating === -1` с undefined и молча не показывал бы состояние.
 */
function normalizeFileAgentRun(run: AgentRun): AgentRun {
  return {
    ...run,
    feedbackRating: normalizeFeedbackRating(run.feedbackRating),
    feedbackText: typeof run.feedbackText === 'string' ? run.feedbackText : null,
    accountId: run.accountId ?? null,
    productId: run.productId ?? null,
    tier: isAgentRunTier(run.tier) ? run.tier : null,
    source: isAgentRunSource(run.source) ? run.source : 'admin',
    credits:
      typeof run.credits === 'number' && Number.isFinite(run.credits) && run.credits >= 0
        ? Math.round(run.credits)
        : null,
    provider: typeof run.provider === 'string' ? run.provider : null,
    model: typeof run.model === 'string' ? run.model : null,
    promptTokens: nonNegativeInt(run.promptTokens),
    completionTokens: nonNegativeInt(run.completionTokens),
    costUsd: nonNegativeCost(run.costUsd),
    latencyMs: nonNegativeInt(run.latencyMs),
    traceId: typeof run.traceId === 'string' ? run.traceId : null,
  };
}

/* -------------------------------------------------------------------------- */
/* Публичный API                                                              */
/* -------------------------------------------------------------------------- */

async function readAllAgents(): Promise<Agent[]> {
  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) return [];
    const { data, error } = await client.from('agents').select('*').order('created_at', { ascending: true });
    if (error) throw new Error(`agents read failed: ${error.message}`);
    return ((data || []) as AgentRow[]).map(mapAgent);
  }
  return ensureFileAgents();
}

/**
 * Список агентов с необязательным фильтром по категории (миграция 041).
 *
 * Фильтрация идёт в памяти, а не `.eq('category', …)`: на базе без миграции 041
 * запрос с несуществующей колонкой вернул бы 400, и админка перестала бы
 * открываться целиком. Таблица агентов крошечная (два-три десятка строк), так
 * что фильтр по массиву дешевле и переживает отстающую миграцию.
 */
export async function listAgents(options: { category?: AgentCategory } = {}): Promise<Agent[]> {
  const agents = await readAllAgents();
  if (!options.category) return agents;
  return agents.filter((agent) => agent.category === options.category);
}

export async function getAgent(id: string): Promise<Agent | null> {
  const agents = await listAgents();
  return agents.find((agent) => agent.id === id) ?? null;
}

export async function listTasks(): Promise<Task[]> {
  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) return [];
    const { data, error } = await client
      .from('tasks')
      .select('*, agents ( name, slug )')
      .order('created_at', { ascending: false });
    if (error) throw new Error(`tasks read failed: ${error.message}`);
    return ((data || []) as TaskRow[]).map(mapTask);
  }
  return readJsonArray<Task>(TASKS_FILE).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function getTask(id: string): Promise<Task | null> {
  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) return null;
    const { data, error } = await client
      .from('tasks')
      .select('*, agents ( name, slug )')
      .eq('id', id)
      .maybeSingle();
    if (error) throw new Error(`task read failed: ${error.message}`);
    return data ? mapTask(data as TaskRow) : null;
  }
  return readJsonArray<Task>(TASKS_FILE).find((task) => task.id === id) ?? null;
}

export async function createTask(input: CreateTaskInput): Promise<Task> {
  const now = new Date().toISOString();

  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) throw new Error('Supabase client is not configured');
    const { data, error } = await client
      .from('tasks')
      .insert({
        name: input.name,
        agent_id: input.agentId,
        type: input.type,
        schedule: input.schedule,
        enabled: input.enabled,
        config: input.config,
        created_by: input.createdBy || 'admin',
      })
      .select('*, agents ( name, slug )')
      .single();
    if (error) throw new Error(`task insert failed: ${error.message}`);
    return mapTask(data as TaskRow);
  }

  const agent = await getAgent(input.agentId);
  const task: Task = {
    id: randomUUID(),
    name: input.name,
    agentId: input.agentId,
    agentName: agent?.name,
    agentSlug: agent?.slug,
    type: input.type,
    schedule: input.schedule,
    enabled: input.enabled,
    config: input.config,
    lastRunId: null,
    nextRunAt: null,
    createdBy: input.createdBy || 'admin',
    createdAt: now,
    updatedAt: now,
  };
  const tasks = readJsonArray<Task>(TASKS_FILE);
  writeJsonArray(TASKS_FILE, [task, ...tasks]);
  return task;
}

export async function updateTask(id: string, patch: UpdateTaskInput): Promise<Task | null> {
  const now = new Date().toISOString();

  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) throw new Error('Supabase client is not configured');
    const row: Record<string, unknown> = {};
    if (patch.name !== undefined) row.name = patch.name;
    if (patch.agentId !== undefined) row.agent_id = patch.agentId;
    if (patch.type !== undefined) row.type = patch.type;
    if (patch.schedule !== undefined) row.schedule = patch.schedule;
    if (patch.enabled !== undefined) row.enabled = patch.enabled;
    if (patch.config !== undefined) row.config = patch.config;
    if (patch.lastRunId !== undefined) row.last_run_id = patch.lastRunId;
    if (patch.nextRunAt !== undefined) row.next_run_at = patch.nextRunAt;
    if (Object.keys(row).length === 0) return getTask(id);
    const { data, error } = await client
      .from('tasks')
      .update(row)
      .eq('id', id)
      .select('*, agents ( name, slug )')
      .maybeSingle();
    if (error) throw new Error(`task update failed: ${error.message}`);
    return data ? mapTask(data as TaskRow) : null;
  }

  const tasks = readJsonArray<Task>(TASKS_FILE);
  const index = tasks.findIndex((task) => task.id === id);
  if (index === -1) return null;
  const agent = patch.agentId ? await getAgent(patch.agentId) : null;
  const next: Task = {
    ...tasks[index],
    ...patch,
    agentName: agent ? agent.name : tasks[index].agentName,
    agentSlug: agent ? agent.slug : tasks[index].agentSlug,
    updatedAt: now,
  };
  tasks[index] = next;
  writeJsonArray(TASKS_FILE, tasks);
  return next;
}

export async function deleteTask(id: string): Promise<boolean> {
  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) throw new Error('Supabase client is not configured');
    const { error } = await client.from('tasks').delete().eq('id', id);
    if (error) throw new Error(`task delete failed: ${error.message}`);
    return true;
  }
  const tasks = readJsonArray<Task>(TASKS_FILE);
  const next = tasks.filter((task) => task.id !== id);
  writeJsonArray(TASKS_FILE, next);
  const runs = readJsonArray<TaskRun>(RUNS_FILE).filter((run) => run.taskId !== id);
  writeJsonArray(RUNS_FILE, runs);
  return next.length !== tasks.length;
}

export async function listRuns(options: { taskId?: string; agentId?: string; limit?: number } = {}): Promise<TaskRun[]> {
  const limit = Math.min(Math.max(options.limit ?? 50, 1), 200);

  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) return [];
    let query = client
      .from('task_runs')
      .select('*, tasks ( name ), agents ( name )')
      .order('created_at', { ascending: false })
      .limit(limit);
    if (options.taskId) query = query.eq('task_id', options.taskId);
    if (options.agentId) query = query.eq('agent_id', options.agentId);
    const { data, error } = await query;
    if (error) throw new Error(`runs read failed: ${error.message}`);
    return ((data || []) as RunRow[]).map(mapRun);
  }

  let runs = readJsonArray<TaskRun>(RUNS_FILE).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  if (options.taskId) runs = runs.filter((run) => run.taskId === options.taskId);
  if (options.agentId) runs = runs.filter((run) => run.agentId === options.agentId);
  return runs.slice(0, limit);
}

export async function findRunningRun(taskId: string): Promise<TaskRun | null> {
  const runs = await listRuns({ taskId, limit: 20 });
  return runs.find((run) => run.status === 'running' || run.status === 'queued') ?? null;
}

export async function createRun(input: {
  taskId: string;
  agentId: string;
  triggeredBy: 'manual' | 'schedule';
}): Promise<TaskRun> {
  const now = new Date().toISOString();

  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) throw new Error('Supabase client is not configured');
    const { data, error } = await client
      .from('task_runs')
      .insert({
        task_id: input.taskId,
        agent_id: input.agentId,
        status: 'running',
        triggered_by: input.triggeredBy,
      })
      .select('*')
      .single();
    if (error) throw new Error(`run insert failed: ${error.message}`);
    return mapRun(data as RunRow);
  }

  const run: TaskRun = {
    id: randomUUID(),
    taskId: input.taskId,
    agentId: input.agentId,
    status: 'running',
    triggeredBy: input.triggeredBy,
    startedAt: now,
    finishedAt: null,
    summary: '',
    resultMd: '',
    error: null,
    createdAt: now,
  };
  const runs = readJsonArray<TaskRun>(RUNS_FILE);
  writeJsonArray(RUNS_FILE, [run, ...runs]);
  return run;
}

export async function finishRun(
  id: string,
  status: 'success' | 'failed' | 'timeout',
  summary: string,
  resultMd: string,
  error: string | null,
): Promise<TaskRun | null> {
  const finishedAt = new Date().toISOString();

  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) throw new Error('Supabase client is not configured');
    const { data, error: updateError } = await client
      .from('task_runs')
      .update({
        status,
        summary: summary.slice(0, 2000),
        result_md: resultMd.slice(0, 200_000),
        error,
        finished_at: finishedAt,
      })
      .eq('id', id)
      .select('*')
      .maybeSingle();
    if (updateError) throw new Error(`run finish failed: ${updateError.message}`);
    return data ? mapRun(data as RunRow) : null;
  }

  const runs = readJsonArray<TaskRun>(RUNS_FILE);
  const index = runs.findIndex((run) => run.id === id);
  if (index === -1) return null;
  runs[index] = {
    ...runs[index],
    status,
    summary: summary.slice(0, 2000),
    resultMd: resultMd.slice(0, 200_000),
    error,
    finishedAt,
  };
  writeJsonArray(RUNS_FILE, runs);
  return runs[index];
}

/* -------------------------------------------------------------------------- */
/* Отчёты агентов (Agent Command Center)                                      */
/* -------------------------------------------------------------------------- */

/** Последние отчёты, сгенерированные моделью из карточки агента. */
export async function listAgentRuns(
  options: {
    agentId?: string;
    accountId?: string;
    productId?: string;
    source?: AgentRunSource;
    limit?: number;
  } = {},
): Promise<AgentRun[]> {
  const limit = Math.min(Math.max(options.limit ?? 100, 1), 500);

  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) return [];
    let query = client
      .from('agent_runs')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(limit);
    if (options.agentId) query = query.eq('agent_id', options.agentId);
    if (options.accountId) query = query.eq('account_id', options.accountId);
    if (options.productId) query = query.eq('product_id', options.productId);
    if (options.source) query = query.eq('source', options.source);
    const { data, error } = await query;
    if (error) throw new Error(`agent runs read failed: ${error.message}`);
    return ((data || []) as AgentRunRow[]).map(mapAgentRun);
  }

  let runs = readJsonArray<AgentRun>(AGENT_RUNS_FILE)
    .map(normalizeFileAgentRun)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  if (options.agentId) runs = runs.filter((run) => run.agentId === options.agentId);
  if (options.accountId) runs = runs.filter((run) => run.accountId === options.accountId);
  if (options.productId) runs = runs.filter((run) => run.productId === options.productId);
  if (options.source) runs = runs.filter((run) => run.source === options.source);
  return runs.slice(0, limit);
}

/**
 * Сколько платных прогонов за период — вход для квоты `runsPerMonth`.
 *
 * Считаются только `source = 'marketplace'`: админские прогоны студии и
 * тестовые выдачи не должны съедать лимит клиента. Ошибка чтения не бросает:
 * вызывающий код решает, закрыть запуск (fail closed) или пропустить проверку
 * как «не удалось посчитать»; здесь возвращается `null`, а не ноль, чтобы эту
 * разницу нельзя было случайно проглотить.
 *
 * `statuses` (Этап 2): месячная квота считает только успешные прогоны, а
 * суточный предохранитель — все попытки. Без фильтра поведение прежнее
 * (считаем всё) — старые вызовы и тесты не меняются.
 */
export async function countMarketplaceRuns(options: {
  accountId: string;
  productId?: string | null;
  sinceISO: string;
  statuses?: AgentRun['status'][];
}): Promise<number | null> {
  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) return null;
    let query = client
      .from('agent_runs')
      .select('id', { count: 'exact', head: true })
      .eq('account_id', options.accountId)
      .eq('source', 'marketplace')
      .gte('created_at', options.sinceISO);
    if (options.productId) query = query.eq('product_id', options.productId);
    if (options.statuses && options.statuses.length > 0) {
      query = query.in('status', options.statuses);
    }
    const { count, error } = await query;
    if (error) {
      console.warn('[agents/store] marketplace run count failed:', error.message.slice(0, 200));
      return null;
    }
    return count ?? 0;
  }

  const runs = readJsonArray<AgentRun>(AGENT_RUNS_FILE).map(normalizeFileAgentRun);
  return runs.filter(
    (run) =>
      run.accountId === options.accountId &&
      run.source === 'marketplace' &&
      run.createdAt >= options.sinceISO &&
      (!options.productId || run.productId === options.productId) &&
      (!options.statuses || options.statuses.includes(run.status)),
  ).length;
}

/**
 * Шапка прогона агента — без `output_text`.
 *
 * Ленте уведомлений нужны только статус, время и текст ошибки; полный отчёт
 * бывает на десятки килобайт, и `listAgentRuns` (select *) на сотне строк
 * тянул бы его целиком. Проекция делает чтение дешёвым, а контракт — явным.
 */
export interface AgentRunHeader {
  id: string;
  agentId: string;
  status: AgentRun['status'];
  valueGenerated: boolean;
  error: string | null;
  /**
   * Кто обслужил прогон (миграция 092). Необязательное: история должна
   * читаться и на базе без 092, а прогоны без модели (краулер) его не имеют.
   */
  provider?: string | null;
  /** Длительность успешной попытки, мс (092). */
  latencyMs?: number | null;
  createdAt: string;
}

interface AgentRunHeaderRow {
  id: string;
  agent_id: string;
  status: AgentRun['status'];
  value_generated: boolean;
  error: string | null;
  provider?: string | null;
  latency_ms?: number | null;
  created_at: string;
}

/** Последние прогоны агентов без текста отчёта. Границы те же, что у отчётов. */
export async function listAgentRunHeaders(limit = 100): Promise<AgentRunHeader[]> {
  const normalized = Number.isFinite(limit) ? Math.trunc(limit) : 100;
  const safeLimit = Math.min(Math.max(normalized, 1), 200);

  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) return [];
    /**
     * `provider` нужен Watchdog, чтобы понять, где был последний успех.
     * Колонка появилась в 092, поэтому при отказе деградируем к старой
     * проекции: лента уведомлений обязана работать и на немигрированной базе.
     */
    const base = 'id, agent_id, status, value_generated, error, created_at';
    const read = (columns: string) =>
      client
        .from('agent_runs')
        .select(columns)
        .order('created_at', { ascending: false })
        .limit(safeLimit);
    let result = await read(`${base}, provider`);
    if (result.error) result = await read(base);
    if (result.error) throw new Error(`agent run headers read failed: ${result.error.message}`);
    return ((result.data || []) as unknown as AgentRunHeaderRow[]).map((row) => ({
      id: row.id,
      agentId: row.agent_id,
      status: row.status,
      valueGenerated: row.value_generated,
      error: row.error,
      provider: typeof row.provider === 'string' ? row.provider : null,
      createdAt: row.created_at,
    }));
  }

  return readJsonArray<AgentRun>(AGENT_RUNS_FILE)
    .map(normalizeFileAgentRun)
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
    .slice(0, safeLimit)
    .map((run) => ({
      id: run.id,
      agentId: run.agentId,
      status: run.status,
      valueGenerated: run.valueGenerated,
      error: run.error,
      provider: run.provider ?? null,
      createdAt: run.createdAt,
    }));
}

/** Строка таймлайна: прогон + телеметрия 092, без текста отчёта. */
export interface AgentRunTelemetry {
  id: string;
  agentId: string;
  status: AgentRun['status'];
  provider: string | null;
  model: string | null;
  promptTokens: number | null;
  completionTokens: number | null;
  costUsd: number | null;
  latencyMs: number | null;
  traceId: string | null;
  error: string | null;
  createdAt: string;
}

function mapTelemetryRow(row: Record<string, unknown>): AgentRunTelemetry {
  return {
    id: String(row.id ?? ''),
    agentId: String(row.agent_id ?? ''),
    status: (row.status as AgentRun['status']) ?? 'failed',
    provider: typeof row.provider === 'string' ? row.provider : null,
    model: typeof row.model === 'string' ? row.model : null,
    promptTokens: nonNegativeInt(row.prompt_tokens),
    completionTokens: nonNegativeInt(row.completion_tokens),
    costUsd: nonNegativeCost(row.cost_usd),
    latencyMs: nonNegativeInt(row.latency_ms),
    traceId: typeof row.trace_id === 'string' ? row.trace_id : null,
    error: typeof row.error === 'string' ? row.error : null,
    createdAt: String(row.created_at ?? ''),
  };
}

/**
 * Последние прогоны для админского таймлайна — без `output_text`.
 *
 * `agent_runs` бывает 100 КБ на строку; читать её ради таблицы «сколько
 * стоил прогон» нельзя. Проекция явная. Если миграция 092 ещё не применена,
 * `select` с новыми колонками вернёт 400 — тогда честно деградируем к старой
 * проекции и показываем `null` вместо стоимости, а не роняем админку.
 */
export async function listAgentRunsForObservability(limit = 50): Promise<AgentRunTelemetry[]> {
  const requested = Number.isFinite(limit) ? Math.trunc(limit) : 50;
  const safeLimit = Math.min(Math.max(requested, 1), 100);

  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) return [];

    const fullSelect =
      'id, agent_id, status, provider, model, prompt_tokens, completion_tokens, cost_usd, latency_ms, trace_id, error, created_at';
    const full = await client
      .from('agent_runs')
      .select(fullSelect)
      .order('created_at', { ascending: false })
      .limit(safeLimit);
    if (!full.error) {
      return ((full.data || []) as unknown as Array<Record<string, unknown>>).map(mapTelemetryRow);
    }
    console.warn(
      '[agents/store] observability select failed, falling back to legacy projection:',
      full.error.message.slice(0, 200),
    );

    const legacy = await client
      .from('agent_runs')
      .select('id, agent_id, status, error, created_at')
      .order('created_at', { ascending: false })
      .limit(safeLimit);
    if (legacy.error) throw new Error(`agent run telemetry read failed: ${legacy.error.message}`);
    return ((legacy.data || []) as unknown as Array<Record<string, unknown>>).map(mapTelemetryRow);
  }

  return readJsonArray<AgentRun>(AGENT_RUNS_FILE)
    .map(normalizeFileAgentRun)
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
    .slice(0, safeLimit)
    .map((run) => ({
      id: run.id,
      agentId: run.agentId,
      status: run.status,
      provider: run.provider ?? null,
      model: run.model ?? null,
      promptTokens: run.promptTokens ?? null,
      completionTokens: run.completionTokens ?? null,
      costUsd: run.costUsd ?? null,
      latencyMs: run.latencyMs ?? null,
      traceId: run.traceId ?? null,
      error: run.error,
      createdAt: run.createdAt,
    }));
}

/**
 * Прогоны за окно для FinOps-агента (`token-optimizer`, миграция 094).
 *
 * Зачем отдельная функция, а не `listAgentRunsForObservability`:
 *   • таймлайну нужны последние 100 строк «вообще», а FinOps — всё за 30/90
 *     дней с фильтром по `created_at`; лимит таймлайна молча обрезал бы окно;
 *   • проекция та же — без `output_text` (строка до 100 КБ);
 *   • читаем до 2 000 строк: больше за 90 дней — уже не «оперативный срез», а
 *     выгрузка, которой место в отчёте, а не в памяти процесса.
 *
 * Если миграция 092 не применена, честно деградируем к legacy-проекции: отчёт
 * покажет нулевое покрытие (`cost_usd = null`), а не упадёт.
 */
export async function listAgentRunsForCostWindow(
  options: { days?: number; limit?: number } = {},
): Promise<AgentRunTelemetry[]> {
  const requestedDays = Number.isFinite(options.days) ? Math.trunc(options.days as number) : 30;
  const days = Math.min(Math.max(requestedDays, 1), 90);
  const requestedLimit = Number.isFinite(options.limit) ? Math.trunc(options.limit as number) : 2000;
  const safeLimit = Math.min(Math.max(requestedLimit, 1), 5000);
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();

  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) return [];

    const fullSelect =
      'id, agent_id, status, provider, model, prompt_tokens, completion_tokens, cost_usd, latency_ms, trace_id, error, created_at';
    const full = await client
      .from('agent_runs')
      .select(fullSelect)
      .gte('created_at', since)
      .order('created_at', { ascending: false })
      .limit(safeLimit);
    if (!full.error) {
      return ((full.data || []) as unknown as Array<Record<string, unknown>>).map(mapTelemetryRow);
    }
    console.warn(
      '[agents/store] cost window select failed, falling back to legacy projection:',
      full.error.message.slice(0, 200),
    );

    const legacy = await client
      .from('agent_runs')
      .select('id, agent_id, status, error, created_at')
      .gte('created_at', since)
      .order('created_at', { ascending: false })
      .limit(safeLimit);
    if (legacy.error) throw new Error(`agent run cost window read failed: ${legacy.error.message}`);
    return ((legacy.data || []) as unknown as Array<Record<string, unknown>>).map(mapTelemetryRow);
  }

  return readJsonArray<AgentRun>(AGENT_RUNS_FILE)
    .map(normalizeFileAgentRun)
    .filter((run) => run.createdAt >= since)
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
    .slice(0, safeLimit)
    .map((run) => ({
      id: run.id,
      agentId: run.agentId,
      status: run.status,
      provider: run.provider ?? null,
      model: run.model ?? null,
      promptTokens: run.promptTokens ?? null,
      completionTokens: run.completionTokens ?? null,
      costUsd: run.costUsd ?? null,
      latencyMs: run.latencyMs ?? null,
      traceId: run.traceId ?? null,
      error: run.error,
      createdAt: run.createdAt,
    }));
}

/**
 * Последние прогоны **одного** агента — шапки без `output_text`.
 *
 * Зачем отдельная функция, если есть `listAgentRuns({ agentId })`:
 *   • паспорт агента показывает 5 строк (статус, время, ошибка), а не отчёты;
 *   • `select *` тянул бы до 100 КБ текста на строку ради вкладки, которую
 *     открывают, чтобы увидеть даты;
 *   • отчёт по клику читается поштучно (`getAgentRun`), поэтому история не
 *     должна быть ни «почти полной», ни дорогой.
 *
 * `limit` ограничен 50: это история карточки, а не журнал аудита. Границы
 * нормализуются здесь, потому что до этой функции значение приходит из query.
 */
export async function listAgentRunHistory(options: {
  agentId: string;
  limit?: number;
}): Promise<AgentRunHeader[]> {
  const requested = Number.isFinite(options.limit) ? Math.trunc(options.limit as number) : 5;
  const safeLimit = Math.min(Math.max(requested, 1), 50);

  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) return [];
    /**
     * Сначала просим колонки телеметрии 092, при отказе — базовую проекцию.
     * Так паспорт агента показывает провайдера на мигрированной базе и
     * продолжает работать на немигрированной, а не отдаёт 500.
     */
    const base = 'id, agent_id, status, value_generated, error, created_at';
    const read = (columns: string) =>
      client
        .from('agent_runs')
        .select(columns)
        .eq('agent_id', options.agentId)
        .order('created_at', { ascending: false })
        .limit(safeLimit);
    let result = await read(`${base}, provider, latency_ms`);
    if (result.error) result = await read(base);
    if (result.error) throw new Error(`agent run history read failed: ${result.error.message}`);
    return ((result.data || []) as unknown as AgentRunHeaderRow[]).map((row) => ({
      id: row.id,
      agentId: row.agent_id,
      status: row.status,
      valueGenerated: row.value_generated,
      error: row.error,
      provider: typeof row.provider === 'string' ? row.provider : null,
      latencyMs: nonNegativeInt(row.latency_ms),
      createdAt: row.created_at,
    }));
  }

  // Файловый fallback: та же форма ответа, чтобы роут не знал о режиме стора.
  return readJsonArray<AgentRun>(AGENT_RUNS_FILE)
    .map(normalizeFileAgentRun)
    .filter((run) => run.agentId === options.agentId)
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
    .slice(0, safeLimit)
    .map((run) => ({
      id: run.id,
      agentId: run.agentId,
      status: run.status,
      valueGenerated: run.valueGenerated,
      error: run.error,
      provider: run.provider ?? null,
      latencyMs: run.latencyMs ?? null,
      createdAt: run.createdAt,
    }));
}

/**
 * Записать результат запуска агента. Статус финальный: роут ждёт модель
 * синхронно, поэтому отдельного «running» в базе не бывает — при обрыве
 * запроса записи просто не будет.
 */
export async function createAgentRun(input: {
  agentId: string;
  status: AgentRun['status'];
  outputText: string;
  valueGenerated: boolean;
  error?: string | null;
  /**
   * Атрибуция маркетплейса (081). `accountId`/`productId`/`tier` без активного
   * entitlement не передаются вовсе — админский запуск студии остаётся `admin`.
   * `source` по умолчанию `admin`: старый код и тесты не должны меняться.
   */
  accountId?: string | null;
  productId?: string | null;
  tier?: AgentRunTier | null;
  source?: AgentRunSource;
  /**
   * Фактически списанные кредиты (088). Передаётся после settle; до него
   * прогон создаётся с 0, чтобы упавший процесс не оставил ложную стоимость.
   */
  credits?: number | null;
  /**
   * Телеметрия реального вызова модели (092). `usage` приходит из ответа
   * провайдера; `costUsd` считается по прайсу, если не передан явно. Всё
   * необязательно: краулер и outreach-пакет пишут прогон без вызова модели.
   */
  provider?: string | null;
  model?: string | null;
  usage?: AgentTokenUsage | null;
  costUsd?: number | null;
  latencyMs?: number | null;
  traceId?: string | null;
}): Promise<AgentRun> {
  const createdAt = new Date().toISOString();
  const outputText = input.outputText.slice(0, 100_000);
  const error = input.error ? input.error.slice(0, 4000) : null;
  const accountId = input.accountId ?? null;
  const productId = input.productId ?? null;
  const tier = isAgentRunTier(input.tier) ? input.tier : null;
  const source: AgentRunSource = isAgentRunSource(input.source) ? input.source : 'admin';
  const credits =
    typeof input.credits === 'number' && Number.isFinite(input.credits) && input.credits >= 0
      ? Math.round(input.credits)
      : null;
  const provider = typeof input.provider === 'string' ? input.provider.trim().slice(0, 40) || null : null;
  const model = typeof input.model === 'string' ? input.model.trim().slice(0, 120) || null : null;
  const promptTokens = nonNegativeInt(input.usage?.promptTokens);
  const completionTokens = nonNegativeInt(input.usage?.completionTokens);
  const hasUsage = promptTokens !== null && completionTokens !== null;
  const costUsd = nonNegativeCost(
    input.costUsd ??
      (promptTokens !== null && completionTokens !== null && model
        ? estimateCostUsd(model, { promptTokens, completionTokens })
        : null),
  );
  const latencyMs = nonNegativeInt(input.latencyMs);
  const traceId = isUuid(input.traceId) ? input.traceId : null;

  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) throw new Error('Supabase client is not configured');
    const row: Record<string, unknown> = {
      agent_id: input.agentId,
      status: input.status,
      output_text: outputText,
      value_generated: input.valueGenerated,
      error,
    };
    /**
     * Колонки 081 добавляем только когда они есть по смыслу: на базе без
     * миграции PostgREST отклонил бы неизвестные поля, и запуск агента сломался
     * бы до применения 081. `tier` пишется вместе с `accountId` — без тенанта
     * тариф не имеет смысла. `source` тоже только для клиентского прогона:
     * админский остаётся дефолтом БД (`admin`).
     */
    if (accountId) {
      row.account_id = accountId;
      row.source = source;
      if (productId) row.product_id = productId;
      if (tier) row.tier = tier;
    }
    // Кредиты пишем только когда они посчитаны: на базе без 088 PostgREST
    // отклонил бы неизвестную колонку, и запуск сломался бы до миграции.
    if (credits !== null) row.credits = credits;
    // Телеметрия 092: колонки добавляем только при наличии значения, чтобы
    // прогоны без модели (краулер, outreach) не зависели от новой миграции.
    if (provider) row.provider = provider;
    if (model) row.model = model;
    if (hasUsage) {
      row.prompt_tokens = promptTokens;
      row.completion_tokens = completionTokens;
    }
    if (costUsd !== null) row.cost_usd = costUsd;
    if (latencyMs !== null) row.latency_ms = latencyMs;
    if (traceId) row.trace_id = traceId;
    const { data, error: insertError } = await client
      .from('agent_runs')
      .insert(row)
      .select('*')
      .single();
    if (insertError) throw new Error(`agent run insert failed: ${insertError.message}`);
    return mapAgentRun(data as AgentRunRow);
  }

  const run: AgentRun = {
    id: randomUUID(),
    agentId: input.agentId,
    status: input.status,
    outputText,
    valueGenerated: input.valueGenerated,
    error,
    feedbackRating: null,
    feedbackText: null,
    accountId,
    productId,
    tier,
    source,
    credits,
    provider,
    model,
    promptTokens,
    completionTokens,
    costUsd,
    latencyMs,
    traceId,
    createdAt,
  };
  // Файл не растёт бесконечно: 1000 последних отчётов достаточно для истории.
  const runs = readJsonArray<AgentRun>(AGENT_RUNS_FILE);
  writeJsonArray(AGENT_RUNS_FILE, [run, ...runs].slice(0, 1000));
  return run;
}

/** Один отчёт по id — нужен роуту обратной связи, чтобы найти агента и текст. */
export async function getAgentRun(id: string): Promise<AgentRun | null> {
  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) return null;
    const { data, error } = await client
      .from('agent_runs')
      .select('*')
      .eq('id', id)
      .maybeSingle();
    if (error) throw new Error(`agent run read failed: ${error.message}`);
    return data ? mapAgentRun(data as AgentRunRow) : null;
  }

  const run = readJsonArray<AgentRun>(AGENT_RUNS_FILE).find((row) => row.id === id);
  return run ? normalizeFileAgentRun(run) : null;
}

/**
 * Сохранить оценку человека. Отдельная функция, а не update всего прогона:
 * отчёт неизменяем, меняется только feedback, и роут не должен уметь
 * переписать `output_text` по ошибке.
 */
export async function updateAgentRunFeedback(
  id: string,
  rating: AgentFeedbackRating,
  feedbackText: string | null,
): Promise<AgentRun | null> {
  const text = feedbackText ? feedbackText.trim().slice(0, 4000) || null : null;

  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) throw new Error('Supabase client is not configured');
    const { data, error } = await client
      .from('agent_runs')
      .update({ feedback_rating: rating, feedback_text: text })
      .eq('id', id)
      .select('*')
      .maybeSingle();
    if (error) throw new Error(`agent run feedback failed: ${error.message}`);
    return data ? mapAgentRun(data as AgentRunRow) : null;
  }

  const runs = readJsonArray<AgentRun>(AGENT_RUNS_FILE);
  const index = runs.findIndex((run) => run.id === id);
  if (index === -1) return null;
  runs[index] = { ...normalizeFileAgentRun(runs[index]), feedbackRating: rating, feedbackText: text };
  writeJsonArray(AGENT_RUNS_FILE, runs);
  return runs[index];
}

/**
 * Записать фактическую стоимость прогона после settle (088).
 *
 * Зачем отдельная функция, а не `update` всего прогона: отчёт и атрибуция
 * неизменяемы, меняется только цена. Роут не должен уметь переписать
 * `output_text` по ошибке — тот же принцип, что у feedback.
 *
 * Ошибка не бросает наружу: прогон уже состоялся, а расхождение цены чинится
 * админом; падать из-за этого на ответе клиенту хуже.
 */
export async function updateAgentRunCredits(id: string, credits: number): Promise<boolean> {
  const value = Number.isFinite(credits) && credits >= 0 ? Math.round(credits) : null;
  if (value === null) return false;

  try {
    if (await isSupabaseReady()) {
      const client = serviceClient();
      if (!client) return false;
      const { error } = await client
        .from('agent_runs')
        .update({ credits: value })
        .eq('id', id);
      if (error) {
        console.warn('[agents/store] run credits update failed:', error.message.slice(0, 200));
        return false;
      }
      return true;
    }

    const runs = readJsonArray<AgentRun>(AGENT_RUNS_FILE);
    const index = runs.findIndex((run) => run.id === id);
    if (index === -1) return false;
    runs[index] = { ...normalizeFileAgentRun(runs[index]), credits: value };
    writeJsonArray(AGENT_RUNS_FILE, runs);
    return true;
  } catch (error) {
    console.warn(
      '[agents/store] run credits update failed:',
      error instanceof Error ? error.message.slice(0, 200) : error,
    );
    return false;
  }
}

/* -------------------------------------------------------------------------- */
/* Уроки из обратной связи (self-improvement)                                 */
/* -------------------------------------------------------------------------- */

/**
 * Сохранить урок и вернуть его. Последние уроки агента подмешиваются в
 * системный промпт следующих запусков — это и есть «обучение без fine-tune».
 */
export async function createAgentLesson(input: {
  agentId: string;
  lesson: string;
}): Promise<AgentLesson> {
  const lesson = input.lesson.trim().slice(0, 2000);
  if (!lesson) throw new Error('Урок не может быть пустым');

  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) throw new Error('Supabase client is not configured');
    const { data, error } = await client
      .from('agent_lessons')
      .insert({ agent_id: input.agentId, lesson })
      .select('*')
      .single();
    if (error) throw new Error(`agent lesson insert failed: ${error.message}`);
    return mapAgentLesson(data as AgentLessonRow);
  }

  const row: AgentLesson = {
    id: randomUUID(),
    agentId: input.agentId,
    lesson,
    createdAt: new Date().toISOString(),
  };
  // Уроков не должно быть бесконечно много: свежие важнее старых.
  const lessons = readJsonArray<AgentLesson>(AGENT_LESSONS_FILE);
  writeJsonArray(AGENT_LESSONS_FILE, [row, ...lessons].slice(0, 500));
  return row;
}

/** Последние уроки агента, новые сверху. */
export async function listAgentLessons(agentId: string, limit = 5): Promise<AgentLesson[]> {
  const safeLimit = Math.min(Math.max(limit, 1), 20);

  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) return [];
    const { data, error } = await client
      .from('agent_lessons')
      .select('*')
      .eq('agent_id', agentId)
      .order('created_at', { ascending: false })
      .limit(safeLimit);
    if (error) throw new Error(`agent lessons read failed: ${error.message}`);
    return ((data || []) as AgentLessonRow[]).map(mapAgentLesson);
  }

  return readJsonArray<AgentLesson>(AGENT_LESSONS_FILE)
    .filter((lesson) => lesson.agentId === agentId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, safeLimit);
}

/** Задачи, которые пора запускать планировщику. */
export async function listDueTasks(now = new Date()): Promise<Task[]> {
  const tasks = await listTasks();
  return tasks.filter(
    (task) =>
      task.enabled &&
      task.schedule !== 'manual' &&
      Boolean(task.nextRunAt) &&
      new Date(task.nextRunAt as string).getTime() <= now.getTime(),
  );
}

/* -------------------------------------------------------------------------- */
/* Meta-Orchestrator: сессии планирования                                     */
/* -------------------------------------------------------------------------- */

interface OrchestratorSessionRow {
  id: string;
  goal: string;
  status: string;
  plan_json: unknown;
  forecast_json: unknown;
  current_step: number | null;
  results: unknown;
  created_at: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asPlanStep(value: unknown): OrchestratorPlanStep | null {
  if (!isRecord(value) || typeof value.agentId !== 'string' || !value.agentId.trim()) {
    return null;
  }
  return {
    agentId: value.agentId,
    agentSlug: typeof value.agentSlug === 'string' ? value.agentSlug : '',
    agentName: typeof value.agentName === 'string' ? value.agentName : '',
    task: typeof value.task === 'string' ? value.task : '',
    expectedOutcome: typeof value.expectedOutcome === 'string' ? value.expectedOutcome : '',
  };
}

/**
 * JSONB → план. Читаем защитно: старые строки или ручная правка в SQL Editor
 * не должны ронять список сессий исключением приведения типа.
 */
function asPlan(value: unknown): OrchestratorPlan {
  if (!isRecord(value)) {
    return { goal: '', summary: '', steps: [], createdAt: '' };
  }
  return {
    goal: typeof value.goal === 'string' ? value.goal : '',
    summary: typeof value.summary === 'string' ? value.summary : '',
    steps: Array.isArray(value.steps)
      ? value.steps.map(asPlanStep).filter((step): step is OrchestratorPlanStep => step !== null)
      : [],
    createdAt: typeof value.createdAt === 'string' ? value.createdAt : '',
  };
}

/** JSONB → прогноз. Отсутствующее поле не должно бросать UI в белый экран. */
function asForecast(value: unknown): ForecastResult {
  const empty: ForecastResult = {
    impact: 'low',
    impactSummary: '',
    expectedConversionLift: '',
    cost: { tokens: 0, minutes: 0 },
    risks: [],
    requiresApproval: false,
    basis: '',
  };
  if (!isRecord(value)) return empty;

  const cost = isRecord(value.cost) ? value.cost : {};
  return {
    impact:
      value.impact === 'medium' || value.impact === 'high' || value.impact === 'low'
        ? value.impact
        : empty.impact,
    impactSummary: typeof value.impactSummary === 'string' ? value.impactSummary : '',
    expectedConversionLift:
      typeof value.expectedConversionLift === 'string' ? value.expectedConversionLift : '',
    cost: {
      tokens: typeof cost.tokens === 'number' && Number.isFinite(cost.tokens) ? cost.tokens : 0,
      minutes: typeof cost.minutes === 'number' && Number.isFinite(cost.minutes) ? cost.minutes : 0,
      usd: typeof cost.usd === 'number' && Number.isFinite(cost.usd) ? cost.usd : undefined,
    },
    risks: Array.isArray(value.risks)
      ? value.risks.filter((risk): risk is string => typeof risk === 'string')
      : [],
    requiresApproval: value.requiresApproval === true,
    basis: typeof value.basis === 'string' ? value.basis : '',
  };
}

/**
 * JSONB → массив отчётов шагов. Читаем защитно по той же причине, что и план:
 * строка, записанная другой версией приложения, не должна ронять статус
 * исполнения исключением приведения типа.
 */
function asStepResult(value: unknown): OrchestratorStepResult | null {
  if (!isRecord(value)) return null;
  if (typeof value.agentId !== 'string' || !value.agentId.trim()) return null;
  if (typeof value.task !== 'string') return null;
  if (value.status !== 'success' && value.status !== 'failed') return null;

  return {
    agentId: value.agentId,
    agentSlug: typeof value.agentSlug === 'string' ? value.agentSlug : '',
    agentName: typeof value.agentName === 'string' ? value.agentName : '',
    task: value.task,
    status: value.status,
    runId: typeof value.runId === 'string' ? value.runId : null,
    report: typeof value.report === 'string' ? value.report : '',
    error: typeof value.error === 'string' ? value.error : null,
  };
}

function asStepResults(value: unknown): OrchestratorStepResult[] {
  if (!Array.isArray(value)) return [];
  return value
    .map(asStepResult)
    .filter((result): result is OrchestratorStepResult => result !== null);
}

function mapOrchestratorSession(row: OrchestratorSessionRow): OrchestratorSession {
  return {
    id: row.id,
    goal: row.goal,
    status: isOrchestratorSessionStatus(row.status) ? row.status : 'planning',
    plan: asPlan(row.plan_json),
    forecast: asForecast(row.forecast_json),
    currentStep:
      typeof row.current_step === 'number' && Number.isFinite(row.current_step)
        ? Math.max(0, Math.trunc(row.current_step))
        : 0,
    results: asStepResults(row.results),
    createdAt: row.created_at,
  };
}

export interface CreateOrchestratorSessionInput {
  goal: string;
  status: OrchestratorSessionStatus;
  plan: OrchestratorPlan;
  forecast: ForecastResult;
  currentStep?: number;
  results?: OrchestratorStepResult[];
}

export interface UpdateOrchestratorSessionPatch {
  status?: OrchestratorSessionStatus;
  plan?: OrchestratorPlan;
  forecast?: ForecastResult;
  currentStep?: number;
  results?: OrchestratorStepResult[];
}

export async function createOrchestratorSession(
  input: CreateOrchestratorSessionInput,
): Promise<OrchestratorSession> {
  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) throw new Error('Supabase client is not configured');
    const { data, error } = await client
      .from('orchestrator_sessions')
      .insert({
        goal: input.goal,
        status: input.status,
        plan_json: input.plan,
        forecast_json: input.forecast,
        current_step: input.currentStep ?? 0,
        results: input.results ?? [],
      })
      .select('*')
      .single();
    if (error) throw new Error(`orchestrator session insert failed: ${error.message}`);
    return mapOrchestratorSession(data as OrchestratorSessionRow);
  }

  const session: OrchestratorSession = {
    id: randomUUID(),
    goal: input.goal,
    status: input.status,
    plan: input.plan,
    forecast: input.forecast,
    currentStep: input.currentStep ?? 0,
    results: input.results ?? [],
    createdAt: new Date().toISOString(),
  };
  const sessions = readJsonArray<OrchestratorSession>(ORCHESTRATOR_SESSIONS_FILE);
  writeJsonArray(ORCHESTRATOR_SESSIONS_FILE, [session, ...sessions].slice(0, 200));
  return session;
}

export async function getOrchestratorSession(id: string): Promise<OrchestratorSession | null> {
  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) return null;
    const { data, error } = await client
      .from('orchestrator_sessions')
      .select('*')
      .eq('id', id)
      .maybeSingle();
    if (error) throw new Error(`orchestrator session read failed: ${error.message}`);
    return data ? mapOrchestratorSession(data as OrchestratorSessionRow) : null;
  }

  return (
    readJsonArray<OrchestratorSession>(ORCHESTRATOR_SESSIONS_FILE).find(
      (session) => session.id === id,
    ) ?? null
  );
}

/**
 * Обновление сессии.
 *
 * `expectedStatus` — оптимистичная блокировка: одобрить сессию может только
 * тот запрос, который застал её в `awaiting_approval`. Двойной клик по
 * «Одобрить» не запустит план дважды — второй UPDATE не найдёт строку.
 * В файловом режиме ту же роль играет проверка статуса перед записью.
 */
export async function updateOrchestratorSession(
  id: string,
  patch: UpdateOrchestratorSessionPatch,
  expectedStatus?: OrchestratorSessionStatus,
): Promise<OrchestratorSession | null> {
  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) throw new Error('Supabase client is not configured');
    const row: Record<string, unknown> = {};
    if (patch.status !== undefined) row.status = patch.status;
    if (patch.plan !== undefined) row.plan_json = patch.plan;
    if (patch.forecast !== undefined) row.forecast_json = patch.forecast;
    if (patch.currentStep !== undefined) row.current_step = patch.currentStep;
    if (patch.results !== undefined) row.results = patch.results;
    if (Object.keys(row).length === 0) return getOrchestratorSession(id);
    // Диагностика зависших исполнений: видно, когда сессию трогали в последний раз.
    row.updated_at = new Date().toISOString();

    const { data, error } = await client
      .from('orchestrator_sessions')
      .update(row)
      .match(expectedStatus ? { id, status: expectedStatus } : { id })
      .select('*')
      .maybeSingle();
    if (error) throw new Error(`orchestrator session update failed: ${error.message}`);
    return data ? mapOrchestratorSession(data as OrchestratorSessionRow) : null;
  }

  const sessions = readJsonArray<OrchestratorSession>(ORCHESTRATOR_SESSIONS_FILE);
  const index = sessions.findIndex((session) => session.id === id);
  if (index === -1) return null;
  if (expectedStatus && sessions[index].status !== expectedStatus) return null;

  const next: OrchestratorSession = { ...sessions[index], ...patch };
  sessions[index] = next;
  writeJsonArray(ORCHESTRATOR_SESSIONS_FILE, sessions);
  return next;
}

/** Последние сессии — для истории и диагностики. */
export async function listOrchestratorSessions(limit = 20): Promise<OrchestratorSession[]> {
  const safeLimit = Math.min(Math.max(limit, 1), 100);

  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) return [];
    const { data, error } = await client
      .from('orchestrator_sessions')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(safeLimit);
    if (error) throw new Error(`orchestrator sessions read failed: ${error.message}`);
    return ((data || []) as OrchestratorSessionRow[]).map(mapOrchestratorSession);
  }

  return readJsonArray<OrchestratorSession>(ORCHESTRATOR_SESSIONS_FILE)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, safeLimit);
}

/* -------------------------------------------------------------------------- */
/* Очередь действий (Action Layer)                                            */
/* -------------------------------------------------------------------------- */

/**
 * Черновики агентов до одобрения человеком.
 *
 * Чтение и запись повторяют двойной режим остального стора: Supabase
 * (`action_queue`, миграция 043) на проде, JSON в `data/` для локальной
 * разработки. Валидация payload сюда намеренно не входит: стор отвечает за
 * хранение, а правила формы — `parseActionPayload` в `./action-types`.
 */

interface ActionQueueRow {
  id: string;
  agent_id: string;
  account_id: string | null;
  action_type: string;
  payload: unknown;
  status: string;
  error: string | null;
  executed_at: string | null;
  created_at: string;
  dedupe_key?: string | null;
  prospect_id?: string | null;
  /** Появляются после миграции 089: Action Queue v2. */
  risk?: string | null;
  diff?: unknown;
  idempotency_key?: string | null;
  policy?: string | null;
}

/**
 * Строка БД → черновик. `null` вместо исключения: одна битая строка не должна
 * гасить всю очередь в админке. В файловом режиме та же защита — в
 * `isFileActionDraft`.
 */
function mapActionDraftRow(row: ActionQueueRow): AgentDraft | null {
  if (!isActionType(row.action_type) || !isActionStatus(row.status)) return null;
  if (!row.payload || typeof row.payload !== 'object') return null;

  return {
    id: row.id,
    agentId: row.agent_id,
    // Имена подставляет `listActionQueue` в action-tools: у стора нет задачи
    // делать join-ы ради двух строк.
    agentName: '',
    agentSlug: '',
    accountId: row.account_id,
    accountName: null,
    actionType: row.action_type,
    payload: row.payload as ActionPayload,
    status: row.status,
    // До миграции 044 колонок нет: старые строки читаются как null, а не падают.
    dedupeKey: row.dedupe_key ?? null,
    // 089: у старых строк полей нет. Не выдумываем риск задним числом, но
    // очередь должна открываться — поэтому безопасный medium и ручная политика.
    idempotencyKey: row.idempotency_key ?? null,
    risk: isActionRisk(row.risk) ? row.risk : 'medium',
    diff: normalizeActionDiff(row.diff),
    policy: isActionPolicy(row.policy) ? row.policy : 'approval_required',
    prospectId: row.prospect_id ?? null,
    error: row.error,
    executedAt: row.executed_at,
    createdAt: row.created_at,
  };
}

function isFileActionDraft(value: unknown): value is AgentDraft {
  if (!value || typeof value !== 'object') return false;
  const draft = value as Partial<AgentDraft>;
  return (
    typeof draft.id === 'string' &&
    typeof draft.agentId === 'string' &&
    typeof draft.createdAt === 'string' &&
    isActionType(draft.actionType) &&
    isActionStatus(draft.status) &&
    Boolean(draft.payload) &&
    typeof draft.payload === 'object'
  );
}

/**
 * Дополнить черновик из файла полями v2 (089).
 *
 * Файловый fallback — это старые JSON без `risk`/`policy`/`diff`. Приводим их к
 * тем же безопасным умолчаниям, что и строки БД: medium + approval_required.
 * Иначе TypeScript видел бы поля обязательными, а рантайм — undefined.
 */
function normalizeFileActionDraft(draft: AgentDraft): AgentDraft {
  return {
    ...draft,
    idempotencyKey: typeof draft.idempotencyKey === 'string' ? draft.idempotencyKey : null,
    risk: isActionRisk(draft.risk) ? draft.risk : 'medium',
    diff: normalizeActionDiff(draft.diff),
    policy: isActionPolicy(draft.policy) ? draft.policy : 'approval_required',
    dedupeKey: draft.dedupeKey ?? null,
    prospectId: draft.prospectId ?? null,
  };
}

/**
 * Похоже ли сообщение PostgREST на «колонки ещё нет».
 *
 * Нужно только для переходного периода: код может уехать на сервер раньше, чем
 * человек применит миграцию 089. В этом случае очередь обязана продолжать
 * работать, а не падать на неизвестном поле.
 */
function isMissingColumnError(message: string): boolean {
  return /column .* does not exist|schema cache|Could not find the '.*' column/i.test(message);
}

export interface CreateActionDraftInput {
  agentId: string;
  accountId: string | null;
  actionType: ActionType;
  payload: ActionPayload;
  /**
   * Серверный ключ идемпотентности (миграция 044). `null` — обычное действие
   * жизненного цикла: для него дедупликацию делает `findPendingActionDraft`.
   */
  dedupeKey?: string | null;
  /** Проспект аутрича; null для внутренних действий и сообщений клиенту. */
  prospectId?: string | null;
  /** Action Queue v2 (089): класс риска, diff и ключ идемпотентности. */
  risk?: ActionRisk;
  diff?: ActionDiff | null;
  idempotencyKey?: string | null;
  policy?: ActionPolicy;
}

/** Создать черновик в статусе `pending`. */
export async function createActionDraft(input: CreateActionDraftInput): Promise<AgentDraft> {
  const createdAt = new Date().toISOString();

  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) throw new Error('Supabase client is not configured');
    // Колонки 044 добавляем в insert только когда они реально нужны: на базе без
    // миграции PostgREST отклонил бы неизвестное поле, и черновики жизненного
    // цикла перестали бы создаваться до применения 044.
    const row: Record<string, unknown> = {
      agent_id: input.agentId,
      account_id: input.accountId,
      action_type: input.actionType,
      status: 'pending',
      payload: input.payload,
    };
    if (input.dedupeKey !== undefined && input.dedupeKey !== null) row.dedupe_key = input.dedupeKey;
    if (input.prospectId !== undefined && input.prospectId !== null) row.prospect_id = input.prospectId;
    // Поля 089. Включаем только когда они переданы: на базе без миграции
    // PostgREST отклонил бы неизвестные колонки, и очередь перестала бы работать.
    if (input.risk !== undefined) row.risk = input.risk;
    if (input.diff !== undefined) row.diff = input.diff;
    if (input.idempotencyKey !== undefined && input.idempotencyKey !== null) {
      row.idempotency_key = input.idempotencyKey;
    }
    if (input.policy !== undefined) row.policy = input.policy;

    const insertRow = async (values: Record<string, unknown>) =>
      client.from('action_queue').insert(values).select('*').single();

    let { data, error } = await insertRow(row);
    /**
     * Деплой кода раньше миграции 089 не должен валить очередь: если колонок
     * ещё нет, повторяем вставку без v2-полей. Риск/diff будут восстановлены
     * кодом при чтении (medium/approval_required), а идемпотентность — старой
     * дедупликацией по (агент, аккаунт, тип).
     */
    if (error && isMissingColumnError(error.message)) {
      const legacy = { ...row };
      delete legacy.risk;
      delete legacy.diff;
      delete legacy.idempotency_key;
      delete legacy.policy;
      ({ data, error } = await insertRow(legacy));
    }
    if (error) throw new Error(`action draft insert failed: ${error.message}`);
    const draft = data ? mapActionDraftRow(data as ActionQueueRow) : null;
    if (!draft) throw new Error('action draft insert returned an invalid row');
    return draft;
  }

  const draft: AgentDraft = {
    id: randomUUID(),
    agentId: input.agentId,
    agentName: '',
    agentSlug: '',
    accountId: input.accountId,
    accountName: null,
    actionType: input.actionType,
    payload: input.payload,
    status: 'pending',
    dedupeKey: input.dedupeKey ?? null,
    idempotencyKey: input.idempotencyKey ?? null,
    risk: input.risk ?? 'medium',
    diff: input.diff ?? null,
    policy: input.policy ?? 'approval_required',
    prospectId: input.prospectId ?? null,
    error: null,
    executedAt: null,
    createdAt,
  };
  const rows = readJsonArray<AgentDraft>(ACTION_QUEUE_FILE).filter(isFileActionDraft);
  writeJsonArray(ACTION_QUEUE_FILE, [draft, ...rows].slice(0, ACTION_QUEUE_MAX));
  return draft;
}

/** Последние черновики, свежие сверху; фильтр по статусу и аккаунту — для очереди. */
export async function listActionDrafts(
  options: { status?: ActionStatus; accountId?: string; limit?: number } = {},
): Promise<AgentDraft[]> {
  const safeLimit = Math.min(Math.max(options.limit ?? ACTION_QUEUE_READ_LIMIT, 1), ACTION_QUEUE_READ_LIMIT);

  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) return [];
    let query = client
      .from('action_queue')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(safeLimit);
    if (options.status) query = query.eq('status', options.status);
    // Кабинет читает только свои черновики. Фильтр в БД, а не после чтения:
    // иначе лимит строк мог вытеснить черновик клиента чужими записями.
    if (options.accountId) query = query.eq('account_id', options.accountId);
    const { data, error } = await query;
    if (error) throw new Error(`action queue read failed: ${error.message}`);
    return ((data || []) as ActionQueueRow[])
      .map(mapActionDraftRow)
      .filter((draft): draft is AgentDraft => draft !== null);
  }

  return readJsonArray<AgentDraft>(ACTION_QUEUE_FILE)
    .filter(isFileActionDraft)
    .map(normalizeFileActionDraft)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .filter((draft) => !options.status || draft.status === options.status)
    .filter((draft) => !options.accountId || draft.accountId === options.accountId)
    .slice(0, safeLimit);
}

/**
 * Черновики нескольких проспектов сразу — для follow-up.
 *
 * Пакету нужно понять, какой шаг уже одобрен у каждого проспекта, и не делать
 * по одному запросу на шаг. `in` по `prospect_id` дешевле трёх `findActionDraftByDedupe`
 * на строку и не зависит от формата ключа: ключ остаётся источником истины для
 * дедупликации, а история читается по внешнему ключу.
 */
export async function listActionDraftsForProspects(
  prospectIds: string[],
  status?: ActionStatus,
): Promise<AgentDraft[]> {
  const ids = Array.from(new Set(prospectIds.filter(Boolean))).slice(0, 200);
  if (ids.length === 0) return [];

  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) return [];
    let query = client
      .from('action_queue')
      .select('*')
      .in('prospect_id', ids)
      .order('created_at', { ascending: false })
      .limit(ACTION_QUEUE_READ_LIMIT);
    if (status) query = query.eq('status', status);
    const { data, error } = await query;
    if (error) throw new Error(`action queue read failed: ${error.message}`);
    return ((data || []) as ActionQueueRow[])
      .map(mapActionDraftRow)
      .filter((draft): draft is AgentDraft => draft !== null);
  }

  return readJsonArray<AgentDraft>(ACTION_QUEUE_FILE)
    .filter(isFileActionDraft)
    .map(normalizeFileActionDraft)
    .filter((draft) => draft.prospectId !== null && ids.includes(draft.prospectId))
    .filter((draft) => !status || draft.status === status)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function getActionDraft(id: string): Promise<AgentDraft | null> {
  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) return null;
    const { data, error } = await client.from('action_queue').select('*').eq('id', id).maybeSingle();
    if (error) throw new Error(`action draft read failed: ${error.message}`);
    return data ? mapActionDraftRow(data as ActionQueueRow) : null;
  }

  return (
    readJsonArray<AgentDraft>(ACTION_QUEUE_FILE)
      .filter(isFileActionDraft)
      .map(normalizeFileActionDraft)
      .find((draft) => draft.id === id) ?? null
  );
}

/**
 * Уже ждущий черновик той же роли для того же клиента.
 *
 * Нужен для идемпотентности: повторный запуск агента не должен ставить в
 * очередь второе письмо по той же причине. Возвращаем существующий черновик, а
 * не создаём новый.
 */
export async function findPendingActionDraft(input: {
  agentId: string;
  accountId: string | null;
  actionType: ActionType;
}): Promise<AgentDraft | null> {
  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) return null;
    let query = client
      .from('action_queue')
      .select('*')
      .eq('agent_id', input.agentId)
      .eq('action_type', input.actionType)
      .eq('status', 'pending')
      .order('created_at', { ascending: false })
      .limit(1);
    query = input.accountId ? query.eq('account_id', input.accountId) : query.is('account_id', null);
    const { data, error } = await query;
    if (error) throw new Error(`action queue lookup failed: ${error.message}`);
    const row = (data || [])[0] as ActionQueueRow | undefined;
    return row ? mapActionDraftRow(row) : null;
  }

  return (
    readJsonArray<AgentDraft>(ACTION_QUEUE_FILE)
      .filter(isFileActionDraft)
      .map(normalizeFileActionDraft)
      .find(
        (draft) =>
          draft.agentId === input.agentId &&
          draft.actionType === input.actionType &&
          draft.status === 'pending' &&
          draft.accountId === input.accountId,
      ) ?? null
  );
}

/**
 * Черновик по серверному ключу идемпотентности (миграция 044).
 *
 * Возвращает строку **любого** статуса: `draftAction` решает по ней, создавать
 * ли новый черновик. Pending — вернуть существующий (повторный запуск),
 * approved — не создавать (сообщение уже доставлено), rejected — создать новый
 * после правки промпта.
 *
 * Ключ хранится и для старых строк как null; фильтр по null бессмысленен,
 * поэтому вызывающая сторона обязана передать непустой ключ.
 */
export async function findActionDraftByDedupe(dedupeKey: string): Promise<AgentDraft | null> {
  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) return null;
    const { data, error } = await client
      .from('action_queue')
      .select('*')
      .eq('dedupe_key', dedupeKey)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) throw new Error(`action dedupe lookup failed: ${error.message}`);
    return data ? mapActionDraftRow(data as ActionQueueRow) : null;
  }

  return (
    readJsonArray<AgentDraft>(ACTION_QUEUE_FILE)
      .filter(isFileActionDraft)
      .map(normalizeFileActionDraft)
      .filter((draft) => draft.dedupeKey === dedupeKey)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0] ?? null
  );
}

/**
 * Черновик по ключу идемпотентности (089).
 *
 * Ищет **pending**: уникальный индекс БД держит ровно один такой черновик на
 * ключ. История (approved/rejected) намеренно не возвращается — после отклонения
 * агент должен уметь предложить действие заново.
 */
export async function findPendingActionDraftByIdempotencyKey(
  idempotencyKey: string,
): Promise<AgentDraft | null> {
  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) return null;
    const { data, error } = await client
      .from('action_queue')
      .select('*')
      .eq('idempotency_key', idempotencyKey)
      .eq('status', 'pending')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) {
      // База без 089: ключа ещё нет, дедупликация идёт старым путём.
      if (isMissingColumnError(error.message)) return null;
      throw new Error(`action idempotency lookup failed: ${error.message}`);
    }
    return data ? mapActionDraftRow(data as ActionQueueRow) : null;
  }

  return (
    readJsonArray<AgentDraft>(ACTION_QUEUE_FILE)
      .filter(isFileActionDraft)
      .map(normalizeFileActionDraft)
      .filter((draft) => draft.idempotencyKey === idempotencyKey && draft.status === 'pending')
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0] ?? null
  );
}

export interface UpdateActionDraftPatch {
  status?: ActionStatus;
  /**
   * `null` очищает ошибку: успешное одобрение не должно оставлять на черновике
   * причину прошлой неудачи.
   */
  error?: string | null;
  executedAt?: string | null;
  /**
   * Новый payload целиком. Нужен для миграции уже созданных черновиков: демо-сид
   * помечает старые строки меткой `seed: 'demo'`, чтобы кнопка «Одобрить» перестала
   * отправлять настоящие сообщения. Частичного патча нет намеренно — payload
   * валидируется перед записью целиком, как и при создании черновика.
   */
  payload?: ActionPayload;
  /**
   * Проекция «что меняется» (089). Пересчитывается при правке черновика
   * финансовой модели: иначе превью в карточке осталось бы от прежнего текста и
   * человек видел бы в diff не то, что одобряет. Обычные решения её не трогают.
   */
  diff?: ActionDiff | null;
}

/** Обновить статус черновика после решения человека или попытки отправки. */
export async function updateActionDraft(
  id: string,
  patch: UpdateActionDraftPatch,
): Promise<AgentDraft | null> {
  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) throw new Error('Supabase client is not configured');
    const row: Record<string, unknown> = {};
    if (patch.status !== undefined) row.status = patch.status;
    if (patch.error !== undefined) row.error = patch.error;
    if (patch.executedAt !== undefined) row.executed_at = patch.executedAt;
    if (patch.payload !== undefined) row.payload = patch.payload;
    if (patch.diff !== undefined) row.diff = patch.diff;
    if (Object.keys(row).length === 0) return getActionDraft(id);

    const { data, error } = await client
      .from('action_queue')
      .update(row)
      .eq('id', id)
      .select('*')
      .maybeSingle();
    if (error) throw new Error(`action draft update failed: ${error.message}`);
    return data ? mapActionDraftRow(data as ActionQueueRow) : null;
  }

  const rows = readJsonArray<AgentDraft>(ACTION_QUEUE_FILE).filter(isFileActionDraft);
  const index = rows.findIndex((draft) => draft.id === id);
  if (index === -1) return null;
  const next: AgentDraft = normalizeFileActionDraft({
    ...rows[index],
    ...(patch.status !== undefined ? { status: patch.status } : {}),
    ...(patch.error !== undefined ? { error: patch.error } : {}),
    ...(patch.executedAt !== undefined ? { executedAt: patch.executedAt } : {}),
    ...(patch.payload !== undefined ? { payload: patch.payload } : {}),
    ...(patch.diff !== undefined ? { diff: patch.diff } : {}),
  });
  rows[index] = next;
  writeJsonArray(ACTION_QUEUE_FILE, rows);
  return next;
}

/* -------------------------------------------------------------------------- */
/* Артефакты агентов (agent_artifacts, 078 + 081)                             */
/* -------------------------------------------------------------------------- */

/**
 * Версионируемые файлы, которые собирают роли.
 *
 * Зачем отдельная сущность, а не текст в `agent_runs`: пакет артефактов живёт
 * дольше одного прогона — его скачивают, сравнивают версии и одобряют к
 * публикации. `(artifact_key, version)` уникален (с учётом тенанта, миграция
 * 081), `sha256` доказывает, что одобрен и опубликован один и тот же файл.
 *
 * Идемпотентность: повторный прогон с тем же содержимым возвращает
 * существующую строку, а не создаёт новую версию. Иначе каждый запуск «на
 * всякий случай» раздувал бы историю одинаковыми файлами.
 */

export const ARTIFACT_STATUSES = ['draft', 'approved', 'published', 'rejected'] as const;
export type AgentArtifactStatus = (typeof ARTIFACT_STATUSES)[number];

export function isAgentArtifactStatus(value: unknown): value is AgentArtifactStatus {
  return typeof value === 'string' && (ARTIFACT_STATUSES as readonly string[]).includes(value);
}

export interface AgentArtifact {
  id: string;
  agentSlug: string;
  artifactKey: string;
  kind: ArtifactKind;
  path: string;
  content: string;
  bytes: number;
  sha256: string;
  version: number;
  status: AgentArtifactStatus;
  sourceRunId: string | null;
  accountId: string | null;
  productId: string | null;
  createdAt: string;
  approvedAt: string | null;
}

export interface CreateAgentArtifactInput {
  agentSlug: string;
  /** Хост/система + режим: ключ пакета, по нему считаются версии. */
  artifactKey: string;
  kind: ArtifactKind;
  path: string;
  content: string;
  sourceRunId?: string | null;
  accountId?: string | null;
  productId?: string | null;
}

interface AgentArtifactRow {
  id: string;
  agent_slug: string;
  artifact_key: string;
  kind: string;
  path: string;
  content: string;
  bytes: number;
  sha256: string;
  version: number;
  status: string;
  source_run_id?: string | null;
  account_id?: string | null;
  product_id?: string | null;
  created_at: string;
  approved_at: string | null;
}

const AGENT_ARTIFACTS_FILE = join(DATA_DIR, 'agent-artifacts.json');
/** Потолок файлового стора: артефакты — пакеты, а не поток событий. */
const AGENT_ARTIFACTS_MAX = 500;

function sha256Of(content: string): string {
  return createHash('sha256').update(content, 'utf8').digest('hex');
}

function mapAgentArtifactRow(row: AgentArtifactRow): AgentArtifact | null {
  if (!(ARTIFACT_KINDS as readonly string[]).includes(row.kind)) return null;
  if (!isAgentArtifactStatus(row.status)) return null;
  return {
    id: row.id,
    agentSlug: row.agent_slug,
    artifactKey: row.artifact_key,
    kind: row.kind as ArtifactKind,
    path: row.path,
    content: row.content,
    bytes: row.bytes,
    sha256: row.sha256,
    version: row.version,
    status: row.status,
    sourceRunId: row.source_run_id ?? null,
    accountId: row.account_id ?? null,
    productId: row.product_id ?? null,
    createdAt: row.created_at,
    approvedAt: row.approved_at,
  };
}

function isFileAgentArtifact(value: unknown): value is AgentArtifact {
  if (!value || typeof value !== 'object') return false;
  const artifact = value as Partial<AgentArtifact>;
  return (
    typeof artifact.id === 'string' &&
    typeof artifact.artifactKey === 'string' &&
    typeof artifact.content === 'string' &&
    typeof artifact.sha256 === 'string' &&
    typeof artifact.version === 'number' &&
    (ARTIFACT_KINDS as readonly string[]).includes(String(artifact.kind)) &&
    isAgentArtifactStatus(artifact.status)
  );
}

/** Следующая версия для ключа (с учётом тенанта) в файловом режиме. */
function fileArtifactVersion(
  rows: AgentArtifact[],
  artifactKey: string,
  accountId: string | null,
): number {
  const versions = rows
    .filter((row) => row.artifactKey === artifactKey && row.accountId === accountId)
    .map((row) => row.version);
  return versions.length > 0 ? Math.max(...versions) + 1 : 1;
}

function sameArtifact(
  row: AgentArtifact,
  artifactKey: string,
  accountId: string | null,
  sha256: string,
): boolean {
  return row.artifactKey === artifactKey && row.accountId === accountId && row.sha256 === sha256;
}

/**
 * Сохранить артефакты прогона.
 *
 * Каждый файл получает следующую версию своего ключа. Если последняя версия
 * совпадает по `sha256`, возвращается она: повторный запуск с тем же ответом не
 * создаёт дубль и не требует повторного одобрения.
 */
export async function createAgentArtifacts(
  inputs: CreateAgentArtifactInput[],
): Promise<AgentArtifact[]> {
  if (inputs.length === 0) return [];
  const createdAt = new Date().toISOString();
  const saved: AgentArtifact[] = [];

  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) throw new Error('Supabase client is not configured');

    for (const input of inputs) {
      const sha256 = sha256Of(input.content);
      const bytes = Buffer.byteLength(input.content, 'utf8');
      const accountId = input.accountId ?? null;

      /**
       * Версия читается запросом, а не счётчиком в памяти: два параллельных
       * прогона иначе получили бы один номер и упали на уникальном индексе.
       * `account_id` фильтруем только когда он задан — на базе без 081 колонки
       * ещё нет, и жёсткий фильтр сломал бы сохранение студийных артефактов.
       */
      let versionQuery = client
        .from('agent_artifacts')
        .select('id, version, sha256')
        .eq('artifact_key', input.artifactKey)
        .order('version', { ascending: false })
        .limit(1);
      if (accountId) versionQuery = versionQuery.eq('account_id', accountId);
      const { data: latest, error: latestError } = await versionQuery;
      if (latestError) {
        throw new Error(`artifact version read failed: ${latestError.message}`);
      }
      const current = (latest as { id: string; version: number; sha256: string }[] | null)?.[0] ?? null;
      if (current && current.sha256 === sha256) {
        const existing = await getAgentArtifact(current.id);
        if (existing) {
          saved.push(existing);
          continue;
        }
      }

      const row: Record<string, unknown> = {
        agent_slug: input.agentSlug,
        artifact_key: input.artifactKey,
        kind: input.kind,
        path: input.path,
        content: input.content,
        bytes,
        sha256,
        version: (current?.version ?? 0) + 1,
        status: 'draft',
        created_at: createdAt,
      };
      if (input.sourceRunId) row.source_run_id = input.sourceRunId;
      if (accountId) row.account_id = accountId;
      if (input.productId) row.product_id = input.productId;

      const { data, error } = await client.from('agent_artifacts').insert(row).select('*').single();
      if (error) throw new Error(`artifact insert failed: ${error.message}`);
      const artifact = data ? mapAgentArtifactRow(data as AgentArtifactRow) : null;
      if (!artifact) throw new Error('artifact insert returned an invalid row');
      saved.push(artifact);
    }

    return saved;
  }

  const existingRows = readJsonArray<AgentArtifact>(AGENT_ARTIFACTS_FILE).filter(isFileAgentArtifact);
  const nextRows = [...existingRows];

  for (const input of inputs) {
    const sha256 = sha256Of(input.content);
    const accountId = input.accountId ?? null;
    const duplicate = nextRows.find((row) => sameArtifact(row, input.artifactKey, accountId, sha256));
    if (duplicate) {
      saved.push(duplicate);
      continue;
    }

    const artifact: AgentArtifact = {
      id: randomUUID(),
      agentSlug: input.agentSlug,
      artifactKey: input.artifactKey,
      kind: input.kind,
      path: input.path,
      content: input.content,
      bytes: Buffer.byteLength(input.content, 'utf8'),
      sha256,
      version: fileArtifactVersion(nextRows, input.artifactKey, accountId),
      status: 'draft',
      sourceRunId: input.sourceRunId ?? null,
      accountId,
      productId: input.productId ?? null,
      createdAt,
      approvedAt: null,
    };
    nextRows.unshift(artifact);
    saved.push(artifact);
  }

  writeJsonArray(AGENT_ARTIFACTS_FILE, nextRows.slice(0, AGENT_ARTIFACTS_MAX));
  return saved;
}

/** Прочитать один артефакт; `null` — нет строки или она битая. */
export async function getAgentArtifact(id: string): Promise<AgentArtifact | null> {
  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) return null;
    const { data, error } = await client.from('agent_artifacts').select('*').eq('id', id).maybeSingle();
    if (error) throw new Error(`artifact read failed: ${error.message}`);
    return data ? mapAgentArtifactRow(data as AgentArtifactRow) : null;
  }

  return (
    readJsonArray<AgentArtifact>(AGENT_ARTIFACTS_FILE)
      .filter(isFileAgentArtifact)
      .find((row) => row.id === id) ?? null
  );
}

/** Последние артефакты (для паспорта/кабинета); фильтры — по ключу и тенанту. */
export async function listAgentArtifacts(
  options: { artifactKey?: string; accountId?: string; productId?: string; limit?: number } = {},
): Promise<AgentArtifact[]> {
  const limit = Math.min(Math.max(options.limit ?? 50, 1), 200);

  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) return [];
    let query = client
      .from('agent_artifacts')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(limit);
    if (options.artifactKey) query = query.eq('artifact_key', options.artifactKey);
    if (options.accountId) query = query.eq('account_id', options.accountId);
    if (options.productId) query = query.eq('product_id', options.productId);
    const { data, error } = await query;
    if (error) throw new Error(`artifact list failed: ${error.message}`);
    return ((data || []) as AgentArtifactRow[])
      .map(mapAgentArtifactRow)
      .filter((row): row is AgentArtifact => row !== null);
  }

  return readJsonArray<AgentArtifact>(AGENT_ARTIFACTS_FILE)
    .filter(isFileAgentArtifact)
    .filter((row) => !options.artifactKey || row.artifactKey === options.artifactKey)
    .filter((row) => !options.accountId || row.accountId === options.accountId)
    .filter((row) => !options.productId || row.productId === options.productId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, limit);
}

/**
 * Сменить статус артефакта. Агент создаёт только `draft`; `approved` и
 * `rejected` ставит детерминированный исполнитель одобренного действия.
 */
export async function updateAgentArtifactStatus(
  id: string,
  status: AgentArtifactStatus,
): Promise<AgentArtifact | null> {
  const approvedAt = status === 'approved' || status === 'published' ? new Date().toISOString() : null;

  if (await isSupabaseReady()) {
    const client = serviceClient();
    if (!client) return null;
    const { data, error } = await client
      .from('agent_artifacts')
      .update({ status, approved_at: approvedAt })
      .eq('id', id)
      .select('*')
      .maybeSingle();
    if (error) throw new Error(`artifact update failed: ${error.message}`);
    return data ? mapAgentArtifactRow(data as AgentArtifactRow) : null;
  }

  const rows = readJsonArray<AgentArtifact>(AGENT_ARTIFACTS_FILE).filter(isFileAgentArtifact);
  const index = rows.findIndex((row) => row.id === id);
  if (index === -1) return null;
  const next: AgentArtifact = { ...rows[index], status, approvedAt };
  rows[index] = next;
  writeJsonArray(AGENT_ARTIFACTS_FILE, rows);
  return next;
}
