import type { ActionType } from './action-types';

/**
 * Граница инструментов агентской платформы.
 *
 * Зачем отдельный слой. Промпт объясняет модели, чего от неё ждут, но не
 * запрещает вызвать инструмент. Запрет должен быть в коде — и он должен быть
 * один на всю платформу, иначе новый инструмент добавляется в одном месте, а
 * проверка забывается в другом.
 *
 * Классы:
 *   • read     — чтение данных тенанта/сайта/метрик. Модели можно;
 *   • compute  — расчёты и сборка артефактов в памяти. Модели можно;
 *   • propose  — создаёт черновик действия в Action Queue. Модели можно;
 *   • external_write — отправка, публикация, запись в чужую систему. Модели
 *     НЕЛЬЗЯ: только человек через Approve и детерминированный исполнитель.
 *
 * Важно: это граница агентской платформы (`lib/agents/**`), а не
 * посетительского виджета. У виджета своя модель угроз и свой HITL-контур
 * (`lib/tool-policy.ts` + сессия «ждёт менеджера»): записи на приём выполняются
 * по сценарию брони, а не по свободному вызову инструмента.
 *
 * Как проверяется на практике:
 *   1. `MODEL_TOOL_CLASSES` — единственный allowlist для `tools` в запросе к
 *      LLM. `modelTools()`/`filterModelTools()` не отдают external_write, даже
 *      если инструмент случайно зарегистрирован.
 *   2. `draftAction` требует, чтобы действие было external_write и имело
 *      политику `approval_required`; прямого пути «модель → отправка» нет.
 *   3. `executeAction` дополнительно проверяет, что решение принял человек, а не
 *      агент/система (`isHumanActor`).
 *   4. Тест `agents-tool-boundary` падает, если в реестре появится
 *      external_write без action_type или если модель получит write-имя.
 */

export const TOOL_CLASSES = ['read', 'compute', 'propose', 'external_write'] as const;
export type ToolClass = (typeof TOOL_CLASSES)[number];

/** Классы, которые разрешено показывать модели в `tools`. */
export const MODEL_TOOL_CLASSES = ['read', 'compute', 'propose'] as const;
export type ModelToolClass = (typeof MODEL_TOOL_CLASSES)[number];

export interface AgentToolSpec {
  /** Имя, которое увидит модель. Латинница, snake_case — как у tool-calling. */
  name: string;
  class: ToolClass;
  /** Короткое описание для `tools[].description` и аудита. */
  description: string;
  /**
   * Для `external_write` — вид действия очереди. Исполнитель берёт его из
   * `action_queue.action_type`; второго словаря не заводим.
   */
  actionType?: ActionType;
}

/**
 * Реестр возможностей агентской платформы.
 *
 * `read`-имена — это фетчеры, которые `runAgentReport` собирает до вызова
 * модели. Они перечислены, чтобы у границы был один источник правды: когда
 * появится tool-loop, модели достанется ровно этот список.
 */
export const AGENT_TOOLS: readonly AgentToolSpec[] = [
  // read — серверные фетчеры контекста
  { name: 'read_leads', class: 'read', description: 'Заявки и лиды студии/клиента' },
  { name: 'read_seo', class: 'read', description: 'SEO-снимок сайта' },
  { name: 'read_links', class: 'read', description: 'Битые ссылки' },
  { name: 'read_business_metrics', class: 'read', description: 'Метрики выручки и воронки' },
  { name: 'read_errors', class: 'read', description: 'Корпус ошибок приложения' },
  { name: 'read_lifecycle', class: 'read', description: 'Сроки и статусы подписок' },
  { name: 'read_prospects', class: 'read', description: 'Проспекты аутрича' },
  { name: 'read_clients', class: 'read', description: 'Клиентские аккаунты и база знаний' },
  { name: 'read_platform_signals', class: 'read', description: 'Сигналы платформы' },
  { name: 'read_aeo', class: 'read', description: 'AEO-снимок видимости' },
  { name: 'read_site_snapshot', class: 'read', description: 'DOM/машиночитаемый снимок сайта' },
  { name: 'read_repo_facts', class: 'read', description: 'Карта репозитория и миграции' },
  { name: 'read_product_data', class: 'read', description: 'Данные продуктового менеджера' },
  { name: 'read_email_hunter', class: 'read', description: 'Контакты для email-аутрича' },
  { name: 'read_account_data', class: 'read', description: 'Онбординг и счета клиента' },
  { name: 'read_blog_schedule', class: 'read', description: 'Контент-план блога' },
  { name: 'read_social_strategy', class: 'read', description: 'Соцстратегия' },
  { name: 'read_screenshot', class: 'read', description: 'Скриншот страницы для vision-модели' },

  // compute — расчёты и сборка файлов в памяти
  { name: 'compute_ax_artifacts', class: 'compute', description: 'Извлечь JSON-LD/llms.txt/манифест из отчёта' },
  { name: 'compute_plan', class: 'compute', description: 'Собрать план оркестратора' },
  { name: 'compute_forecast', class: 'compute', description: 'Оценить стоимость и эффект плана' },
  { name: 'compute_credits', class: 'compute', description: 'Посчитать вес прогона в кредитах' },
  /*
   * FinOps (миграция 094). Это не function-calling: у агентской платформы его
   * нет. Три функции считает детерминированный код (`lib/finops/derive.ts`), а
   * модель получает готовый дайджест. Записаны в реестр, чтобы граница
   * инструментов знала о них и тест мог проверить, что модели не отдаётся
   * внешняя запись.
   */
  { name: 'analyze_costs', class: 'compute', description: 'Агрегировать расходы по агентам и моделям за период' },
  { name: 'detect_bloat', class: 'compute', description: 'Найти аномально большой контекст (абсолютный и относительный порог)' },
  { name: 'suggest_optimizations', class: 'compute', description: 'Кандидаты на смену модели и сжатие контекста с ценой и риском' },

  // propose — единственный выход модели наружу
  {
    name: 'propose_action',
    class: 'propose',
    description: 'Создать черновик действия в Action Queue (без исполнения)',
  },

  // external_write — только исполнитель после Approve
  {
    name: 'send_telegram',
    class: 'external_write',
    description: 'Отправить сообщение в Telegram',
    actionType: 'send_telegram',
  },
  {
    name: 'send_email',
    class: 'external_write',
    description: 'Отправить письмо',
    actionType: 'send_email',
  },
  {
    name: 'save_knowledge',
    class: 'external_write',
    description: 'Записать базу знаний клиента',
    actionType: 'save_knowledge',
  },
  {
    name: 'publish_artifact',
    class: 'external_write',
    description: 'Опубликовать артефакт AX-пакета',
    actionType: 'publish_artifact',
  },
  {
    name: 'publish_finops_report',
    class: 'external_write',
    description: 'Опубликовать FinOps-отчёт в очередь решений (после одобрения человеком)',
    actionType: 'publish_finops_report',
  },
  {
    name: 'publish_financial_model',
    class: 'external_write',
    description:
      'Положить черновик финансовой модели в очередь решений: правит и подписывает экономист-партнёр',
    actionType: 'publish_financial_model',
  },
];

export type ToolBoundaryCode = 'unknown-tool' | 'model-cannot-write' | 'not-an-action';

export class ToolBoundaryError extends Error {
  readonly code: ToolBoundaryCode;

  constructor(code: ToolBoundaryCode, message: string) {
    super(message);
    this.name = 'ToolBoundaryError';
    this.code = code;
  }
}

const TOOLS_BY_NAME = new Map(AGENT_TOOLS.map((tool) => [tool.name, tool]));

/** Все инструменты класса `external_write` — для аудита и тестов. */
export function externalWriteTools(): AgentToolSpec[] {
  return AGENT_TOOLS.filter((tool) => tool.class === 'external_write');
}

/** Инструменты, которые разрешено отдавать модели (`read|compute|propose`). */
export function modelTools(): AgentToolSpec[] {
  return AGENT_TOOLS.filter((tool) => isModelToolClass(tool.class));
}

/** Имена для `tools` в запросе к LLM. Единственный allowlist. */
export function modelToolNames(): string[] {
  return modelTools().map((tool) => tool.name);
}

export function isModelToolClass(value: ToolClass): value is ModelToolClass {
  return (MODEL_TOOL_CLASSES as readonly ToolClass[]).includes(value);
}

export function toolSpec(name: string): AgentToolSpec | null {
  return TOOLS_BY_NAME.get(name) ?? null;
}

export function toolClassOf(name: string): ToolClass | null {
  return toolSpec(name)?.class ?? null;
}

/** Может ли модель вызвать инструмент. Неизвестное имя — нельзя. */
export function isModelTool(name: string): boolean {
  const spec = toolSpec(name);
  return spec ? isModelToolClass(spec.class) : false;
}

/**
 * Жёсткая проверка на месте вызова инструмента моделью.
 *
 * Бросает, а не возвращает `false`: пропустить вызов «на всякий случай» значит
 * дать модели писать наружу. Вызывающая сторона обязана отфильтровать список
 * заранее (`filterModelTools`), поэтому исключение здесь — это ошибка кода, а не
 * штатная ветка.
 */
export function assertModelToolAllowed(name: string): AgentToolSpec {
  const spec = toolSpec(name);
  if (!spec) {
    throw new ToolBoundaryError('unknown-tool', `Инструмент «${name}» не зарегистрирован`);
  }
  if (!isModelToolClass(spec.class)) {
    throw new ToolBoundaryError(
      'model-cannot-write',
      `Инструмент «${name}» — ${spec.class}: модель не может писать наружу, нужен черновик в Action Queue`,
    );
  }
  return spec;
}

/** Оставить в списке только те инструменты, которые можно отдать модели. */
export function filterModelTools<T extends { name: string }>(tools: readonly T[]): T[] {
  return tools.filter((tool) => isModelTool(tool.name));
}

/**
 * Вид действия очереди по имени инструмента.
 *
 * Нужен `draftAction`: черновик создаётся только для зарегистрированного
 * `external_write`. Попытка «предложить» read-инструмент — ошибка кода, а не
 * пользователя.
 */
export function actionTypeForTool(name: string): ActionType | null {
  return toolSpec(name)?.actionType ?? null;
}

/** Проверка, что действие очереди действительно является внешней записью. */
export function assertExternalWriteAction(actionType: ActionType): AgentToolSpec {
  const spec = AGENT_TOOLS.find((tool) => tool.actionType === actionType);
  if (!spec || spec.class !== 'external_write') {
    throw new ToolBoundaryError(
      'not-an-action',
      `Действие «${actionType}» не зарегистрировано как external_write`,
    );
  }
  return spec;
}

/**
 * Кто принял решение.
 *
 * Только человек: админка (`admin`) или кабинет (`account:<email>`). Машинные
 * акторы (`agent:*`, `system*`, `mcp:*`, `a2a:*`, `cron:*`, `bot:*`) не могут
 * одобрять действия — иначе внешний агент поставит Approve сам себе и HITL
 * исчезнет. `test*` разрешён: тесты вызывают исполнитель с меткой, как и demo.
 */
export const MACHINE_ACTOR_PREFIXES = ['agent:', 'system', 'mcp:', 'a2a:', 'cron:', 'bot:'] as const;

export function isHumanActor(actor: unknown): boolean {
  if (typeof actor !== 'string') return false;
  const normalized = actor.trim().toLowerCase();
  if (!normalized) return false;
  return !MACHINE_ACTOR_PREFIXES.some((prefix) => normalized.startsWith(prefix));
}
