import { z } from 'zod';

/**
 * Доменные типы задач и агентов админки.
 *
 * Одна задача — это «что запускать», один запуск — «что получилось».
 * Агент — исполнитель: он не хранит логику, логика в обработчике типа задачи.
 */

export const TASK_TYPES = [
  'content-draft',
  'seo-audit',
  'link-check',
  'competitor-research',
  'education-sync',
  'manual',
] as const;
export type TaskType = (typeof TASK_TYPES)[number];

export const TASK_SCHEDULES = ['manual', 'nightly', 'weekly'] as const;
export type TaskSchedule = (typeof TASK_SCHEDULES)[number];

export const RUN_STATUSES = ['queued', 'running', 'success', 'failed', 'timeout'] as const;
export type RunStatus = (typeof RUN_STATUSES)[number];

export type AgentStatus = 'idle' | 'running';

/**
 * Роль агента в системе.
 *
 *   • worker       — исполнитель: получает задачу и генерирует отчёт;
 *   • orchestrator — планировщик: составляет план из worker-агентов и
 *     прогнозирует эффект. Оркестратор не может быть шагом собственного плана,
 *     поэтому списки исполнителей для LLM фильтруются по этому полю.
 */
export const AGENT_TYPES = ['worker', 'orchestrator'] as const;
export type AgentType = (typeof AGENT_TYPES)[number];
export const DEFAULT_AGENT_TYPE: AgentType = 'worker';

/**
 * Важность агента для «совета директоров»:
 *   • critical  — без него система теряет деньги или безопасность;
 *   • routine   — плановая работа, можно отложить;
 *   • on-demand — запускается по запросу, когда появилась задача.
 */
export const AGENT_PRIORITIES = ['critical', 'routine', 'on-demand'] as const;
export type AgentPriority = (typeof AGENT_PRIORITIES)[number];

export const DEFAULT_AGENT_PRIORITY: AgentPriority = 'routine';
export const DEFAULT_AGENT_FREQUENCY = 'As needed';

/**
 * На кого работает агент (миграция 041).
 *
 *   • internal — студия mono.: сайт, код, контент, лиды и деньги студии.
 *     Такой агент виден только в админке;
 *   • client   — бизнес клиента (клиника, отель, enterprise). Такой агент
 *     виден в кабинете клиента и обязан читать данные своего `account_id`
 *     (website_url и knowledge), а не сайт студии.
 *
 * Значение по умолчанию — internal: до миграции 041 все строки принадлежали
 * студии, и трактовать неизвестную категорию как client было бы утечкой
 * внутреннего ростера в кабинет клиента.
 */
export const AGENT_CATEGORIES = ['internal', 'client'] as const;
export type AgentCategory = (typeof AGENT_CATEGORIES)[number];
export const DEFAULT_AGENT_CATEGORY: AgentCategory = 'internal';

export function isAgentCategory(value: unknown): value is AgentCategory {
  return typeof value === 'string' && (AGENT_CATEGORIES as readonly string[]).includes(value);
}

/**
 * Клиентский агент — единственный тип, который имеет право на данные тенанта.
 *
 * Сравнение живёт функцией, а не `agent.category === 'client'` по месту: от него
 * зависит, к какому сайту пойдёт фетчер (сайт клиента или getmono.site) и
 * покажется ли агент в кабинете клиента.
 */
export function isClientAgent(agent: Pick<Agent, 'category'>): boolean {
  return agent.category === 'client';
}

export interface Agent {
  id: string;
  slug: string;
  name: string;
  description: string;
  status: AgentStatus;
  /** Внутренний агент студии или агент бизнеса клиента (миграция 041). */
  category: AgentCategory;
  /** Насколько агент важен для ежедневной работы совета. */
  priority: AgentPriority;
  /** Рекомендуемая частота запуска: 'Daily', 'Weekly', 'After deploy'… */
  frequency: string;
  /** Worker или orchestrator. До миграции 031 у старых строк поля нет — worker. */
  agentType: AgentType;
  createdAt: string;
}

/**
 * Агенты, которых нельзя ставить шагом плана оркестратора.
 *
 * `outreach-hunter` — не генератор отчёта, а пайплайн с побочными действиями
 * (черновики в `action_queue`, смена статусов проспектов). Если оркестратор
 * выберет его шагом, `runAgentReport` выдаст обычный Markdown и ничего не
 * поставит в очередь. Поэтому роль запускается только из своей карточки.
 *
 * `lead-developer` — тот же случай по другой причине: его ответ — техническое
 * задание для внешнего кодового агента, а не отчёт для человека. План
 * оркестратора не содержит брифа «что построить», поэтому шаг без брифа
 * сгенерировал бы ТЗ на выдуманную фичу, потратив ~4 800 выходных токенов.
 * Роль запускается только из карточки с бриф-модалкой.
 *
 * Заглушки (см. `STUB_AGENT_SLUGS`) проверяются отдельно, а не перечислением в
 * этом списке: у оставшейся заглушки нет ни промпта, ни задачи, и шаг плана дал
 * бы «успешный» прогон без результата. Иначе каждый новый анонс приходилось бы
 * вписывать дважды, и забытая строка вернула бы планировщику роль, которую
 * нельзя запускать.
 *
 * `client-hr-hunter` и `client-aeo-auditor` добавлены сюда после того, как у них
 * появились промпты: план оркестратора не содержит `accountId`, поэтому шаг
 * клиентской роли молча ушёл бы в fallback-тенант студии и выдал отчёт не про
 * клиента. Запуск этих ролей — только из карточки, где тенант выбирается явно
 * (либо осознанно остаётся fallback с предупреждением в отчёте).
 *
 * `prompt-architect` — тот же случай, что у `lead-developer`, и по той же
 * причине: его вход — сырая идея владельца из брифа, а план оркестратора брифа
 * не содержит. Шаг плана сгенерировал бы 2-фазный промпт на выдуманную фичу и
 * потратил ~4 800 выходных токенов. Роль запускается только из карточки с
 * бриф-модалкой.
 *
 * `ax-designer` — тот же контракт с брифом: `target` (URL или имя системы) и
 * `mode` задаются только из карточки. Без `target` роль спроектировала бы
 * контракт для несуществующего сайта, а без `task` — выдала бы зелёную приёмку
 * без критерия. План оркестратора ни того, ни другого не передаёт.
 */
export const NON_ORCHESTRATABLE_AGENT_SLUGS = [
  'outreach-hunter',
  'lead-developer',
  'prompt-architect',
  'ax-designer',
  'crawler',
  'client-hr-hunter',
  'client-aeo-auditor',
  /*
   * `ai-financial-analyst` — тот же контракт с брифом: описание бизнеса и
   * текущие цифры приходят только из карточки. План оркестратора брифа не
   * содержит, и шаг плана собрал бы «финансовую модель» на выдуманных нулях,
   * потратив 4 800 выходных токенов и поставив в очередь черновик, который
   * партнёр не сможет подписать.
   */
  'ai-financial-analyst',
] as const;

export function isOrchestratableAgent(agent: Pick<Agent, 'slug'>): boolean {
  if (isStubAgent(agent.slug)) return false;
  return !(NON_ORCHESTRATABLE_AGENT_SLUGS as readonly string[]).includes(agent.slug);
}

/**
 * «Pet Project Idea Validator» — валидация идеи пет-проекта до первой строки кода.
 *
 * Phase 9 бэклога (`docs/01-product/BACKLOG.md`). Вход — идея текстом, выход —
 * отчёт «стоит ли это кодить»: конкуренты на Product Hunt, обсуждения в Reddit и
 * Twitter, поисковый спрос. Рантайма нет: три платных API и ворота `$5,000 MRR`,
 * поэтому роль живёт карточкой в админке и не запускается.
 *
 * Слаг вынесен сюда, а не в сид, по тому же правилу, что и остальные заглушки:
 * список `STUB_AGENT_SLUGS` — единственный гейт, который одновременно закрывает
 * кнопку в карточке, паспорт, узел графа и `POST /api/admin/agents/run`.
 */
export const PET_PROJECT_VALIDATOR_SLUG = 'pet-project-validator';

/**
 * Роли-заглушки: карточка и паспорт уже видны в админке, но запускать их нечем.
 *
 * `client-concierge` — клиентский «Консьерж» из HR-вертикали (миграция `070`).
 * Его обещание — отвечать посетителям и записывать на приём, а это клиентский
 * пайплайн с побочными действиями (action_queue, интеграция с записью). Отчёт
 * «вот как я бы отвечал» выглядел бы как работающий консьерж.
 *
 * `customer-insights` — анонсированный «Агент-исследователь болей»: витрина уже
 * показывает его черновиком (статус `draft`), роль заведена в сиде и миграции
 * `110`, но рантайма (граф, адаптеры источников, кредиты) ещё нет. Без этого
 * списка карточка открывала бы «Запустить» и звала общий промпт совета
 * директоров на выдуманный отчёт — ровно то, что запрещено.
 *
 * `eval-agent` — «Контролёр качества»: будущий прогон агентов по «Золотому
 * датасету» с поиском регрессий и правками промптов. Сейчас это только план:
 * нет ни датасета, ни judge-рубрики, ни рантайма, поэтому карточка живёт
 * черновиком (`draft`) и запуск закрыт. Если бы слага здесь не было, кнопка
 * звала бы общий промпт совета директоров на выдуманную оценку качества.
 *
 * `legal-doc-analyzer`, `omnichannel-support`, `outbound-sales-hunter` — три
 * анонса вертикалей Legal, Support, Sales (миграция `118`). Их карточки
 * `live` в витрине: задача заглушки — занять место в `/agents` и показать
 * направление развития. Продавать их пока нельзя, поэтому слаги здесь:
 * карточка получает бейдж «В разработке», кнопка покупки выключена, а
 * `POST /api/marketplace/orders` отвечает 409. Без этой строки живая карточка с
 * ценой стала бы обычным товаром без рантайма — ровно то, что запрещено.
 *
 * `pet-project-validator` — Phase 9 бэклога: валидатор идей пет-проектов.
 * Товара у него нет намеренно (в отличие от трёх анонсов выше): это внутренний
 * инструмент студии и будущий продукт для вайбкодеров, а витрина обещала бы
 * покупку раньше, чем появились платные API. Карточка нужна админке, чтобы
 * идея не потерялась между релизами.
 *
 * Список живёт в изоморфном модуле, а не в UI: его читают клиентская панель,
 * роут запуска и файловый сид, поэтому заблокировать кнопку в одном месте и
 * забыть в другом не получится. Бейдж «В разработке» и подсказка у кнопки —
 * `t.agents.stubBadge` / `t.agents.stubRunHint`, а на витрине — `isStub` из
 * `toCatalogProductDto` и `copy.card.badgeStub` / `copy.detail.stubHint`.
 */
export const STUB_AGENT_SLUGS = [
  'client-concierge',
  'customer-insights',
  'eval-agent',
  'legal-doc-analyzer',
  'omnichannel-support',
  'outbound-sales-hunter',
  PET_PROJECT_VALIDATOR_SLUG,
] as const;

export function isStubAgent(slug: string): boolean {
  return (STUB_AGENT_SLUGS as readonly string[]).includes(slug);
}

/**
 * «Разведчик выручки» — внутренний агент оценки рынка и GTM.
 *
 * Слаг живёт здесь, а не только в `revenue-scout.ts`, потому что его читают обе
 * стороны: сервер (ветка промпта, сид, миграция) и клиентская панель агентов,
 * которая по нему открывает бриф-модалку. Импорт серверного модуля в клиент
 * притащил бы в бандл `data/offers.ts` и `node:crypto` из стора.
 */
export const REVENUE_SCOUT_SLUG = 'revenue-scout';

/**
 * Вход запуска «Разведчика выручки».
 *
 * `icpCount` — проверенное человеком число клиентов: если оно есть, модель не
 * имеет права «уточнять» его оценкой. `note` — свободный комментарий (источник
 * данных, ограничения города); в промпт уходит как недоверенные данные.
 */
export interface RevenueScoutBrief {
  industry: string;
  city: string;
  icpCount?: number | null;
  note?: string;
}

/**
 * «Ведущий разработчик» — внутренний агент, который пишет технические задания.
 *
 * Отвечает не на «что происходит», а на «что и где писать код»: читает канон
 * репозитория из файлов промптбуков и выдаёт Markdown-ТЗ для DSH (файлы,
 * миграции, API, UI, критерии приёмки). Код не пишет и миграции не применяет.
 *
 * Слаг и форма брифа живут здесь по той же причине, что у разведчика:
 * их читают и сервер (ветка промпта, сид, миграция), и клиентская панель
 * (по слагу открывается бриф-модалка). Импорт серверного модуля роли в клиент
 * притащил бы в бандл весь системный промпт и `node:fs` из промптбуков.
 */
export const LEAD_DEVELOPER_SLUG = 'lead-developer';

/**
 * Вход запуска «Ведущего разработчика».
 *
 * `featureRequest` — что построить (например, «Agent Marketplace»);
 * `constraints` — ограничения владельца: что не трогать, без новых
 * зависимостей, только free-тариф. Оба поля уходят в промпт как недоверенные
 * данные и в аудит — только длинами, потому что запрос может содержать данные
 * клиента.
 */
export interface LeadDeveloperBrief {
  featureRequest: string;
  constraints?: string | null;
}

/**
 * «Prompt Architect» — внутренний агент, который превращает сырую идею в
 * двухфазный промпт для DSH.
 *
 * Отличие от `lead-developer`: тот пишет ТЗ на одну фичу (файлы, миграции, API,
 * критерии приёмки), а этот — промпт внедрения, по которому кодовый агент сам
 * проведёт разведку и исполнение. Поэтому вход — идея в свободной форме, а не
 * структурированный запрос на фичу.
 *
 * Слаг и форма брифа живут здесь, а не только в модуле роли: их читают сервер
 * (ветка промпта, сид, миграция) и клиентская панель, которая по слагу открывает
 * бриф-модалку. Импорт серверного модуля в клиент притащил бы в бандл системный
 * промпт и `node:fs` из карты репозитория.
 */
export const PROMPT_ARCHITECT_SLUG = 'prompt-architect';

/**
 * Вход запуска «Prompt Architect».
 *
 * `idea` — что владелец хочет получить, своими словами: цель и границы, а не
 * техническая постановка. Поле обязательное (минимум 10 символов): без него
 * роль сгенерировала бы промпт на выдуманную задачу.
 * `constraints` — ограничения владельца (что не трогать, без новых
 * зависимостей). Оба поля уходят в промпт как недоверенные данные и в аудит
 * только длинами, потому что идея может содержать данные клиента.
 */
export interface PromptArchitectBrief {
  idea: string;
  constraints?: string | null;
}

/**
 * «AX-дизайнер» — внутренний агент, который проектирует машиночитаемый контракт
 * системы для AI-агентов.
 *
 * Отличие от соседей по ростеру:
 *   • `ux-auditor` судит о понятности человеку, `ui-auditor` — о визуале;
 *   • `client-aeo-auditor` проверяет, найдут ли сайт answer engine (JSON-LD,
 *     llms.txt, robots, sitemap);
 *   • `ax-designer` отвечает на вопрос «сможет ли агент ВЫПОЛНИТЬ действие»:
 *     какие намерения система обещает, какими действиями они выражаются, какие
 *     состояния и ошибки агент получает, что передаёт дальше.
 *
 * Слаг и форма брифа живут здесь, а не только в модуле роли: их читают сервер
 * (ветка промпта, сид, миграция) и клиентская панель, которая по слагу решает,
 * какую модалку брифа открыть. Импорт серверного промпта в клиент притащил бы
 * в бандл `node:fs` из фетчеров.
 *
 * `target` — URL сайта или имя внутренней системы; `task` нужна только в режиме
 * `acceptance` (проверка «агент выполняет сценарий end-to-end»). Режим
 * `orchestration` проектирует tool-контракт внутренних ролей и сеть не читает.
 */
export const AX_DESIGNER_SLUG = 'ax-designer';

/** Режим запуска. `contract` — до дизайна, `acceptance` — после сборки. */
export const AX_DESIGNER_MODES = ['contract', 'acceptance', 'orchestration'] as const;
export type AxDesignerMode = (typeof AX_DESIGNER_MODES)[number];

export interface AxDesignerBrief {
  target: string;
  mode: AxDesignerMode;
  task?: string | null;
  constraints?: string | null;
}

export function isAxDesignerBrief(value: unknown): value is AxDesignerBrief {
  if (!value || typeof value !== 'object') return false;
  const brief = value as Record<string, unknown>;
  const target = typeof brief.target === 'string' ? brief.target.trim() : '';
  const mode = typeof brief.mode === 'string' ? brief.mode.trim() : '';
  if (target.length < 5 || !(AX_DESIGNER_MODES as readonly string[]).includes(mode)) return false;
  // Задача обязательна только в acceptance: без неё роль проверила бы «что-то
  // вообще», а не конкретный сценарий, и выдала бы зелёную приёмку без критерия.
  if (mode === 'acceptance') {
    const task = typeof brief.task === 'string' ? brief.task.trim() : '';
    if (task.length < 10) return false;
  }
  return true;
}

/**
 * «Краулер базы» — внутренний агент, который собирает клиники из выдачи карт и
 * дозаполняет им контакты.
 *
 * Отличие от остальных ролей: он не пишет текст моделью, а запускает браузер.
 * Поэтому у него свой роут (`/api/admin/agents/crawler`), а слаг добавлен в
 * `NON_ORCHESTRATABLE_AGENT_SLUGS`: оркестратор, дойдя до него, вызвал бы общий
 * Markdown-путь и получил бы отчёт «я бы собрал базу» вместо самой базы.
 */
export const CRAWLER_SLUG = 'crawler';

/**
 * Вход запуска краулера.
 *
 * `query` уходит в URL выдачи Maps, поэтому это не просто текст: сервер режет
 * его по длине и запрещает управляющие символы. `limit` ограничен 20: одна
 * карточка занимает 7–12 секунд, и 20 — уже потолок для 240-секундного дедлайна
 * внутри `maxDuration` роута.
 */
export interface CrawlerBrief {
  query: string;
  limit: number;
}

/**
 * Outreach Copywriter (миграция 100): холодное письмо по сайту проспекта.
 *
 * Слаг и форма живут в общем клиент-безопасном модуле: их читают панель
 * (модалка Pre-Flight), серверная схема брифа и ветка промпта. Импорт роли из
 * `lib/outreach` притащил бы в клиент серверные зависимости.
 */
export const OUTREACH_COPYWRITER_SLUG = 'outreach-copywriter';

export interface OutreachCopywriterBrief {
  /** Сайт проспекта: источник фактов для письма. */
  url: string;
  /** Название компании: попадает в письмо и тему. */
  companyName: string;
  /** Язык письма; не задан — русский. */
  language?: 'ru' | 'en';
  /** Кому адресовано письмо (необязательная подсказка). */
  audience?: string | null;
  /**
   * Сайт конкурента для Competitor Hook. Не задан — письмо пишется без
   * сравнения; задан — два AEO-аудита дают баллы проспекта и конкурента.
   */
  competitorUrl?: string | null;
  /** Что учесть в письме. */
  note?: string | null;
}

export function isOutreachCopywriterBrief(value: unknown): value is OutreachCopywriterBrief {
  if (!value || typeof value !== 'object') return false;
  const brief = value as Record<string, unknown>;
  return (
    typeof brief.url === 'string' &&
    brief.url.trim().length >= 3 &&
    typeof brief.companyName === 'string' &&
    brief.companyName.trim().length >= 1
  );
}

/**
 * Любой бриф карточки агента. Поле `brief` в `POST /api/admin/agents/run`
 * одно на все роли: маршрут валидирует его схемой конкретного slug
 * (`lib/agents/briefs.ts`), а не «общей формой, которую кто-нибудь разберёт».
 */
export type AgentBrief =
  | RevenueScoutBrief
  | LeadDeveloperBrief
  | PromptArchitectBrief
  | AxDesignerBrief
  | CrawlerBrief
  | FinancialAnalystBrief
  | OutreachCopywriterBrief;

/**
 * Структурные охранники брифа.
 *
 * Нужны, потому что формы несовместимы, а `brief` приходит из одного
 * JSON-поля: без проверки сервер отдал бы бриф разведки в промпт разработчика
 * и наоборот. Поля проверяются на непустоту, а не только на наличие: пустая
 * строка — такой же невалидный вход, как отсутствие поля.
 */
export function isRevenueScoutBrief(value: unknown): value is RevenueScoutBrief {
  if (!value || typeof value !== 'object') return false;
  const brief = value as Record<string, unknown>;
  return (
    typeof brief.industry === 'string' &&
    brief.industry.trim().length >= 2 &&
    typeof brief.city === 'string' &&
    brief.city.trim().length >= 2
  );
}

export function isLeadDeveloperBrief(value: unknown): value is LeadDeveloperBrief {
  if (!value || typeof value !== 'object') return false;
  const brief = value as Record<string, unknown>;
  return typeof brief.featureRequest === 'string' && brief.featureRequest.trim().length >= 10;
}

export function isPromptArchitectBrief(value: unknown): value is PromptArchitectBrief {
  if (!value || typeof value !== 'object') return false;
  const brief = value as Record<string, unknown>;
  return typeof brief.idea === 'string' && brief.idea.trim().length >= 10;
}

export function isCrawlerBrief(value: unknown): value is CrawlerBrief {
  if (!value || typeof value !== 'object') return false;
  const brief = value as Record<string, unknown>;
  return typeof brief.query === 'string' && brief.query.trim().length >= 3;
}

/* -------------------------------------------------------------------------- */
/* AI Financial Analyst (миграция 098)                                        */
/* -------------------------------------------------------------------------- */

/**
 * «AI Financial Analyst» — продаваемая роль Маркетплейса: финансовая модель
 * стартапа и черновик заключения для инвестора.
 *
 * Слаг живёт здесь, а не только в `prompts/financial-analyst.ts`, по той же
 * причине, что у остальных ролей с брифом: его читают обе стороны — сервер
 * (ветка промпта, бриф, сид, миграция) и клиентская панель агентов, которая по
 * нему открывает бриф-модалку. Импорт серверного модуля в клиент притащил бы в
 * бандл `node:crypto` из стора.
 */
export const FINANCIAL_ANALYST_SLUG = 'ai-financial-analyst';

/** Валюты, в которых принимается и считается модель. */
export const FINANCIAL_ANALYST_CURRENCIES = ['USD', 'EUR', 'GEL', 'RUB'] as const;
export type FinancialAnalystCurrency = (typeof FINANCIAL_ANALYST_CURRENCIES)[number];

/** Горизонт модели в месяцах. 24 — предел, дальше это уже не модель, а прогноз. */
export const FINANCIAL_ANALYST_MIN_HORIZON_MONTHS = 3;
export const FINANCIAL_ANALYST_MAX_HORIZON_MONTHS = 24;

/**
 * Вход запуска: вводные данные клиента.
 *
 * Почему две строки, а не десятки полей. Клиент присылает цифры как придётся:
 * таблицей в письме, скриншотом, строчками «MRR 12k, burn 8k, CAC 300».
 * Структурировать это zod-полями значит отвергать половину реальных входов.
 * Поэтому `business` — описание, `numbers` — свободный список текущих цифр;
 * разбирает их модель, а источники ([ВВОД]/[РАСЧЁТ]/[ОЦЕНКА]) она обязана
 * помечать. Валюта и горизонт ограничены списком и диапазоном: они уходят в
 * таблицы как числа, и «13.5 месяцев» сломало бы шапку модели.
 */
export interface FinancialAnalystBrief {
  /** Описание бизнеса: чем занимается, кому и за что платит. */
  business: string;
  /** Текущие цифры в свободной форме: выручка, затраты, CAC, churn, burn, cash. */
  numbers: string;
  /** Валюта модели. Не задана — USD. */
  currency?: FinancialAnalystCurrency;
  /** Горизонт в месяцах. Не задан — 12. */
  horizonMonths?: number;
  /** Контекст: раунд, цель модели, ограничения клиента. */
  note?: string;
}

export function isFinancialAnalystBrief(value: unknown): value is FinancialAnalystBrief {
  if (!value || typeof value !== 'object') return false;
  const brief = value as Record<string, unknown>;
  if (typeof brief.business !== 'string' || brief.business.trim().length < 20) return false;
  if (typeof brief.numbers !== 'string' || brief.numbers.trim().length < 10) return false;
  if ('currency' in brief && brief.currency !== undefined) {
    if (
      typeof brief.currency !== 'string' ||
      !(FINANCIAL_ANALYST_CURRENCIES as readonly string[]).includes(brief.currency)
    ) {
      return false;
    }
  }
  if ('horizonMonths' in brief && brief.horizonMonths !== undefined) {
    if (
      typeof brief.horizonMonths !== 'number' ||
      !Number.isInteger(brief.horizonMonths) ||
      brief.horizonMonths < FINANCIAL_ANALYST_MIN_HORIZON_MONTHS ||
      brief.horizonMonths > FINANCIAL_ANALYST_MAX_HORIZON_MONTHS
    ) {
      return false;
    }
  }
  return true;
}

export function isAgentPriority(value: unknown): value is AgentPriority {
  return typeof value === 'string' && (AGENT_PRIORITIES as readonly string[]).includes(value);
}

export function isAgentType(value: unknown): value is AgentType {
  return typeof value === 'string' && (AGENT_TYPES as readonly string[]).includes(value);
}

/**
 * Агенты, которые «видят» сайт: скриншот через Microlink уходит в vision-модель.
 *
 * Список живёт здесь, а не в executive.ts, потому что по нему принимают решение
 * две стороны: исполнитель (какой провайдер звать) и тесты/админка (кому нужен
 * визуальный аудит). Сравниваем со slug: в задаче поле называется `agentId`, но
 * в коде и в базе человекочитаемый идентификатор роли — `agents.slug`.
 */
export const VISUAL_AUDIT_AGENT_SLUGS = ['ui-auditor', 'ux-architect'] as const;
export type VisualAuditAgentSlug = (typeof VISUAL_AUDIT_AGENT_SLUGS)[number];

export function isVisualAuditAgent(slug: string): slug is VisualAuditAgentSlug {
  return (VISUAL_AUDIT_AGENT_SLUGS as readonly string[]).includes(slug);
}

export interface Task {
  id: string;
  name: string;
  agentId: string;
  /** Заполняется join-ом для списка; в БД отдельной колонки нет. */
  agentName?: string;
  agentSlug?: string;
  type: TaskType;
  schedule: TaskSchedule;
  enabled: boolean;
  config: Record<string, unknown>;
  lastRunId: string | null;
  nextRunAt: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface TaskRun {
  id: string;
  taskId: string;
  agentId: string;
  taskName?: string;
  agentName?: string;
  status: RunStatus;
  triggeredBy: 'manual' | 'schedule';
  startedAt: string;
  finishedAt: string | null;
  summary: string;
  resultMd: string;
  error: string | null;
  createdAt: string;
}

/**
 * Оценка отчёта человеком: 1 — полезно, -1 — отклонено.
 *
 * Отдельный тип, а не `number`: роут feedback принимает только эти два
 * значения, и UI не должен изобретать «3 звезды» на пустом месте.
 */
export type AgentFeedbackRating = 1 | -1;

/**
 * Отчёт, сгенерированный моделью прямо из карточки агента.
 *
 * Отдельно от `TaskRun`: задача — это расписание и обработчик, а здесь агент
 * отвечает как executive-роль. `valueGenerated` — успешный непустой отчёт:
 * именно из него считается «ценность» в карточке.
 *
 * Атрибуция (миграция 081). До маркетплейса прогон знал только агента; теперь
 * `accountId`/`productId`/`tier`/`source` отвечают на вопросы «чей это запуск»,
 * «каким тарифом» и «считать ли его в квоту». Поля необязательные: старые
 * строки и файловый fallback читаются без них, а админский запуск студии
 * остаётся `admin`.
 */
export const AGENT_RUN_SOURCES = ['admin', 'marketplace', 'test'] as const;
export type AgentRunSource = (typeof AGENT_RUN_SOURCES)[number];

/**
 * Тариф прогона. Те же три значения, что `IntelligenceLevel` (069) и
 * `MarketplaceTier`: второй словарь разошёлся бы с check-констрейнтом 081.
 */
export const AGENT_RUN_TIERS = ['standard', 'mindful', 'super-smart'] as const;
export type AgentRunTier = (typeof AGENT_RUN_TIERS)[number];

export function isAgentRunSource(value: unknown): value is AgentRunSource {
  return typeof value === 'string' && (AGENT_RUN_SOURCES as readonly string[]).includes(value);
}

export function isAgentRunTier(value: unknown): value is AgentRunTier {
  return typeof value === 'string' && (AGENT_RUN_TIERS as readonly string[]).includes(value);
}

/**
 * Токены, как их вернул провайдер (OpenAI-контракт `usage`).
 *
 * Храним именно два числа, а не `total_tokens`: для расчёта стоимости нужны
 * вход и выход по отдельности, а сумма всегда вычисляется. `undefined` —
 * провайдер не прислал `usage`; это не ноль и не должно выглядеть как ноль.
 */
export interface AgentTokenUsage {
  promptTokens: number;
  completionTokens: number;
}

export interface AgentRun {
  id: string;
  agentId: string;
  status: 'running' | 'success' | 'failed' | 'timeout';
  outputText: string;
  valueGenerated: boolean;
  error: string | null;
  /** Оценка человека; null — отчёт ещё не оценивали. */
  feedbackRating: AgentFeedbackRating | null;
  /** Пояснение к отрицательной оценке; хранится только как контекст разбора. */
  feedbackText: string | null;
  /** Чей прогон (081). `null` — внутренний запуск студии. */
  accountId?: string | null;
  /** Какой товар маркетплейса исполнялся (081). */
  productId?: string | null;
  /** Каким тарифом; `null` у админских запусков. */
  tier?: AgentRunTier | null;
  /** Источник: квоты считают только `marketplace`. */
  source?: AgentRunSource;
  /**
   * Сколько кредитов списано за прогон (миграция 088). `null`/`undefined` —
   * старые строки и админские прогоны без маркетплейса. Пишется после settle:
   * до завершения прогона резерв живёт в `usage_ledger`, а не здесь.
   */
  credits?: number | null;
  /**
   * Телеметрия реального вызова модели (миграция 092). `null`/`undefined` —
   * старые строки, прогоны без модели (краулер, outreach-пакет) и случаи, когда
   * провайдер не прислал `usage`. `costUsd` — расчёт по прайсу модели, не сумма
   * счёта провайдера; при неизвестной модели остаётся `null`, а не выдуманный 0.
   */
  provider?: string | null;
  model?: string | null;
  promptTokens?: number | null;
  completionTokens?: number | null;
  costUsd?: number | null;
  latencyMs?: number | null;
  /** Сквозной id трейса: связывает `agent_runs` с `agent_trace_events`. */
  traceId?: string | null;
  createdAt: string;
}

/**
 * «Урок» из отклонённого отчёта — одно строгое правило для будущих запусков.
 *
 * Хранится отдельно от `agent_runs`, потому что живёт дольше одного отчёта:
 * последние уроки подмешиваются в системный промпт агента. `agentId` — строка:
 * урок привязан к роли (id/slug), а не к строке каталога с FK.
 */
export interface AgentLesson {
  id: string;
  agentId: string;
  lesson: string;
  createdAt: string;
}

/* -------------------------------------------------------------------------- */
/* Meta-Orchestrator                                                          */
/* -------------------------------------------------------------------------- */

/**
 * Уровень влияния прогноза.
 *
 * `impact` — информационная оценка для человека, а не переключатель HITL:
 * гейт обязателен для любого плана, поэтому `low`/`medium` тоже не исполняются
 * без явного одобрения. Уровень нужен, чтобы человек понимал цену ошибки.
 */
export const ORCHESTRATOR_IMPACT_LEVELS = ['low', 'medium', 'high'] as const;
export type OrchestratorImpact = (typeof ORCHESTRATOR_IMPACT_LEVELS)[number];

/** Статусы сессии оркестратора. Совпадают с констрейнтом миграции 031. */
export const ORCHESTRATOR_SESSION_STATUSES = [
  'planning',
  'awaiting_approval',
  'approved',
  'executing',
  'completed',
  'rejected',
  'failed',
] as const;
export type OrchestratorSessionStatus = (typeof ORCHESTRATOR_SESSION_STATUSES)[number];

export function isOrchestratorImpact(value: unknown): value is OrchestratorImpact {
  return typeof value === 'string' && (ORCHESTRATOR_IMPACT_LEVELS as readonly string[]).includes(value);
}

export function isOrchestratorSessionStatus(value: unknown): value is OrchestratorSessionStatus {
  return (
    typeof value === 'string' &&
    (ORCHESTRATOR_SESSION_STATUSES as readonly string[]).includes(value)
  );
}

/** Один шаг плана: кто из worker-агентов что делает. */
export interface OrchestratorPlanStep {
  /** UUID агента из `agents.id`. */
  agentId: string;
  /** Человекочитаемый slug — для логов и UI, чтобы не делать join. */
  agentSlug: string;
  agentName: string;
  /** Задача для агента; попадает в `config.instruction` синтетической задачи. */
  task: string;
  /** Какого результата ожидаем — нужен человеку при одобрении. */
  expectedOutcome: string;
}

/** План, сгенерированный моделью и нормализованный по списку агентов. */
export interface OrchestratorPlan {
  goal: string;
  summary: string;
  steps: OrchestratorPlanStep[];
  createdAt: string;
}

/** Оценка стоимости исполнения плана. */
export interface ForecastCost {
  /** Ожидаемый расход токенов на все шаги. */
  tokens: number;
  /** Ожидаемое время исполнения в минутах. */
  minutes: number;
  /** Ориентировочная цена в USD; необязательна — зависит от провайдера. */
  usd?: number;
}

/**
 * Прогноз влияния и стоимости.
 *
 * `impact` объясняет человеку цену ошибки, но не управляет HITL-гейтом: он
 * обязателен для любого плана. Остальные поля объясняют, почему план стоит
 * (или не стоит) одобрять. `basis` показывает, на каких исторических данных
 * построен прогноз — это не украшение: без него цифры выглядят как обещания
 * модели, а не как оценка.
 */
export interface ForecastResult {
  impact: OrchestratorImpact;
  impactSummary: string;
  /** Например, «+2%» — оценка влияния на конверсию. */
  expectedConversionLift: string;
  cost: ForecastCost;
  risks: string[];
  /**
   * Всегда `true`: любой план ждёт одобрения человека. Поле осталось в
   * контракте, чтобы UI и сохранённые сессии видели флаг явно.
   */
  requiresApproval: boolean;
  basis: string;
}

/** Сохранённая сессия оркестратора (таблица `orchestrator_sessions`). */
export interface OrchestratorSession {
  id: string;
  goal: string;
  status: OrchestratorSessionStatus;
  plan: OrchestratorPlan;
  forecast: ForecastResult;
  /**
   * Сколько шагов плана уже завершено (0 — исполнение ещё не начиналось).
   * Обновляется после каждого агента, поэтому UI может рисовать прогресс-бар
   * по данным из базы, а не по локальному таймеру.
   */
  currentStep: number;
  /**
   * Отчёты завершённых шагов. Дописываются по одному после каждого агента:
   * если процесс упадёт посреди плана, готовые отчёты не потеряются.
   */
  results: OrchestratorStepResult[];
  createdAt: string;
}

/** Результат одного шага исполнения: отчёт агента и созданный `agent_runs`. */
export interface OrchestratorStepResult {
  agentId: string;
  agentSlug: string;
  agentName: string;
  task: string;
  status: 'success' | 'failed';
  runId: string | null;
  report: string;
  error: string | null;
}

/**
 * Ответ `GET /api/admin/agents/orchestrate/status`.
 *
 * Отдельный тип, а не `OrchestratorSession`: клиенту для экрана исполнения
 * нужны только прогресс и отчёты, а цель и прогноз он уже получил при
 * планировании. Так в ответ не уезжает лишний JSONB.
 */
export interface OrchestratorStatusSnapshot {
  status: OrchestratorSessionStatus;
  /** Число завершённых шагов; следующий по счёту шаг ещё выполняется. */
  currentStep: number;
  totalSteps: number;
  results: OrchestratorStepResult[];
}

/** Полный ответ оркестратора: сессия + исполнение (или ожидание одобрения). */
export interface OrchestratorRunResult {
  session: OrchestratorSession;
  requiresApproval: boolean;
  executed: boolean;
  results: OrchestratorStepResult[];
}

export interface AgentSummary extends Agent {
  tasksCount: number;
  runsCount: number;
  successCount: number;
  lastRunAt: string | null;
  recentRuns: TaskRun[];
  /** Сколько отчётов агент сгенерировал из карточки (value_generated = true). */
  valueCount: number;
}

export interface CreateTaskInput {
  name: string;
  agentId: string;
  type: TaskType;
  schedule: TaskSchedule;
  enabled: boolean;
  config: Record<string, unknown>;
  createdBy?: string;
}

export interface UpdateTaskInput {
  name?: string;
  agentId?: string;
  type?: TaskType;
  schedule?: TaskSchedule;
  enabled?: boolean;
  config?: Record<string, unknown>;
  lastRunId?: string | null;
  nextRunAt?: string | null;
}

/* -------------------------------------------------------------------------- */
/* Схемы конфигурации по типу задачи                                          */
/* -------------------------------------------------------------------------- */

export const contentDraftConfigSchema = z.object({
  topic: z.string().trim().min(3).max(200),
  audience: z.string().trim().min(2).max(120).default('бизнесы Тбилиси'),
  count: z.number().int().min(1).max(5).default(1),
  tone: z.string().trim().max(80).optional(),
});

export const seoAuditConfigSchema = z.object({
  paths: z.array(z.string().trim().min(1)).max(60).optional(),
});

export const linkCheckConfigSchema = z.object({
  scope: z.array(z.enum(['app', 'components'])).max(2).optional(),
});

export const competitorResearchConfigSchema = z.object({
  urls: z.array(z.string().trim().max(500)).max(10).default([]),
  notes: z.string().trim().max(4000).default(''),
});

export const manualConfigSchema = z.object({
  instruction: z.string().trim().min(3).max(1000),
});

/** Отчёт об актуальности раздела «Обучение»: порог проверки в днях. */
export const educationSyncConfigSchema = z.object({
  maxAgeDays: z.number().int().min(30).max(365).default(90),
});

export const TASK_CONFIG_SCHEMAS = {
  'content-draft': contentDraftConfigSchema,
  'seo-audit': seoAuditConfigSchema,
  'link-check': linkCheckConfigSchema,
  'competitor-research': competitorResearchConfigSchema,
  'education-sync': educationSyncConfigSchema,
  manual: manualConfigSchema,
} as const;

export type TaskConfigMap = {
  'content-draft': z.infer<typeof contentDraftConfigSchema>;
  'seo-audit': z.infer<typeof seoAuditConfigSchema>;
  'link-check': z.infer<typeof linkCheckConfigSchema>;
  'competitor-research': z.infer<typeof competitorResearchConfigSchema>;
  'education-sync': z.infer<typeof educationSyncConfigSchema>;
  manual: z.infer<typeof manualConfigSchema>;
};

/** Проверка и нормализация config: возвращает безопасный объект или бросает. */
export function parseTaskConfig(type: TaskType, config: unknown): Record<string, unknown> {
  const schema = TASK_CONFIG_SCHEMAS[type];
  return schema.parse(config ?? {}) as Record<string, unknown>;
}

export const createTaskSchema = z.object({
  name: z.string().trim().min(3).max(120),
  agentId: z.string().uuid(),
  type: z.enum(TASK_TYPES),
  schedule: z.enum(TASK_SCHEDULES).default('manual'),
  enabled: z.boolean().default(true),
  config: z.record(z.string(), z.unknown()).default({}),
});

export const updateTaskSchema = z
  .object({
    name: z.string().trim().min(3).max(120).optional(),
    agentId: z.string().uuid().optional(),
    type: z.enum(TASK_TYPES).optional(),
    schedule: z.enum(TASK_SCHEDULES).optional(),
    enabled: z.boolean().optional(),
    config: z.record(z.string(), z.unknown()).optional(),
  })
  .strict();

export function isTaskType(value: string): value is TaskType {
  return (TASK_TYPES as readonly string[]).includes(value);
}

export function isTaskSchedule(value: string): value is TaskSchedule {
  return (TASK_SCHEDULES as readonly string[]).includes(value);
}
