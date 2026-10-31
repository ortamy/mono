import { logSystemEvent, type AdminActionInput } from './admin/audit'
import type { WidgetMode } from './widget-config'
import {
  isWidgetToolName,
  parseToolArgs,
  readToolArguments,
  toolFieldNames,
  widgetToolNames,
  type WidgetToolName,
} from './widget-schema'

/**
 * Политика вызова инструментов LLM: allowlist имён, единая точка проверки
 * аргументов и аудит каждого решения.
 *
 * Зачем отдельный модуль. До него проверка была размазана по циклу
 * `runToolLoop`: сверка имени, вызов схемы, `continue` с текстом ошибки. Каждое
 * решение при этом нигде не оставалось: в журнале были только имена инструментов
 * из `console.info`, и нельзя было ответить на вопрос «модель правда ошибается в
 * аргументах или это разовая аномалия». Теперь вызов инструмента — решение
 * политики, и оно пишется в `admin_actions` (`action: 'tool_call'`).
 *
 * Границы ответственности (по смыслу, а не по удобству):
 *   • форма, типы, длины и лишние ключи — схемы `lib/widget-schema.ts`;
 *   • allowlist имён — здесь, `TOOL_ALLOWLIST` / `isAllowedTool`;
 *   • семантика («завтра» вместо даты, выдуманный слот) — остаётся в
 *     `lib/widget-agent.ts`: её тексты — контракт с моделью и покрыты тестами;
 *   • предохранитель HITL — **в цикле** (`runToolLoop`), а не здесь: политика
 *     обязана честно писать в аудит, что аргументы плохие, но решение «всё равно
 *     позвать менеджера» принимает тот, у кого есть `onTransferToHuman`. Иначе
 *     модуль, который ничего не знает о менеджере, начал бы решать за продукт.
 *
 * Почему здесь нет своих zod-схем. Они уже есть — `lib/widget-schema.ts`, по
 * одной на инструмент, со `.strict()` и русскими текстами. Второй экземпляр
 * разошёлся бы с первым на первом же изменении поля: в этом репозитории копия
 * контракта уже стоила расхождения (доставка заявки в четырёх местах,
 * `ARCHITECTURE.md`). Поэтому политика **композирует** схемы.
 *
 * Модуль серверный: `recordToolCall` пишет в `admin_actions` через
 * `lib/admin/audit.ts` (Supabase). Чистая, тестируемая без хранилища часть —
 * `validateToolCall` и `toolCallAuditEvent`; побочный эффект изолирован в
 * `recordToolCall` и никогда не бросает: он стоит на пути публичного виджета, и
 * падение журнала не должно ронять диалог.
 */

/** Сколько символов имени инструмента принимаем: имя приходит от модели. */
const MAX_TOOL_NAME = 64
/** Длина одного ключа в аудите: имена полей короткие, остальное — мусор. */
const MAX_KEY_LENGTH = 40
/** Сколько лишних ключей показываем администратору. */
const MAX_EXTRA_KEYS = 5
/** Причина перевода на менеджера: тот же предел, что у схемы. */
const MAX_REASON_LENGTH = 300
/** Управляющие символы: лог не должен ломать JSON-строку. */
const CONTROL_RE = /[\u0000-\u001f\u007f]/g

/**
 * Что вообще можно писать в журнал как имя.
 *
 * Только «человеческие» имена полей: строчная латиница, цифры и подчёркивание.
 * Это не косметика: имена ключей приходят от модели, и без фильтра телефон
 * клиента можно протащить прямо в имя ключа (`{"+995555112233": "x"}`) — тогда
 * он попадёт в `admin_actions`, хотя значения мы не пишем никогда. Ключи вне
 * этого шаблона не пишутся поимённо, а считаются (`oddKeys`).
 */
const SAFE_KEY_RE = /^[a-z][a-z0-9_]{0,39}$/

/**
 * Список разрешённых инструментов — публичное имя для политики.
 *
 * Тот же массив, что описывает схемы: отдельный перечень «разрешённых имён» рядом
 * со схемами разошёлся бы с ними на первом же новом инструменте.
 */
export const TOOL_ALLOWLIST: readonly WidgetToolName[] = widgetToolNames

/** Разрешён ли инструмент политикой. Тонкая обёртка над схемой. */
export function isAllowedTool(name: string): name is WidgetToolName {
  return isWidgetToolName(name)
}

/** Почему вызов отклонён. Отдельное поле, а не разбор текста ошибки. */
export type ToolRejectionReason = 'unknown_tool' | 'invalid_arguments'

type DecisionMeta = {
  /** Имя инструмента в безопасном для журнала виде (управляющие символы срезаны). */
  tool: string
  /** Присланные ключи, которые есть в схеме инструмента. */
  fields: string[]
  /** Присланные ключи сверх схемы — попытка протащить лишнее поле. */
  extraKeys: string[]
  /** Сколько ключей не попало в журнал: опасный charset или лимит показа. */
  oddKeys: number
}

/**
 * Решение политики. Discriminated union, чтобы на месте вызова нельзя было
 * прочитать `args` у отказа: `decision.ok` сужает тип.
 */
export type ToolPolicyDecision =
  | (DecisionMeta & { ok: true; tool: WidgetToolName; args: Record<string, unknown> })
  | (DecisionMeta & { ok: false; error: string; rejection: ToolRejectionReason })

/** Контекст вызова для аудита: сценарий и номер раунда цикла. */
export type ToolCallContext = {
  mode?: WidgetMode
  /** Раунд `runToolLoop` (0…MAX_TOOL_ROUNDS-1). */
  round?: number
}

function sanitizeName(value: string): string {
  return value.replace(CONTROL_RE, '').slice(0, MAX_TOOL_NAME)
}

/**
 * Раскладывает ключи аргументов на три группы: известные поля, лишние ключи и
 * всё, что в журнал писать нельзя.
 *
 * Считается по **исходным** ключам, до санитизации: иначе ключ `phone\0`,
 * который схема отвергла, выглядел бы как известный `phone`, и запись в журнале
 * говорила бы «лишних ключей нет» при отказе по лишнему ключу.
 */
function classifyKeys(
  allowed: readonly string[] | null,
  args: Record<string, unknown> | null,
): { fields: string[]; extraKeys: string[]; oddKeys: number } {
  if (!args) return { fields: [], extraKeys: [], oddKeys: 0 }

  const known = allowed ? new Set(allowed) : new Set<string>()
  const fields: string[] = []
  const extraKeys: string[] = []
  let oddKeys = 0

  for (const key of Object.keys(args)) {
    if (known.has(key)) {
      fields.push(key)
      continue
    }
    if (!SAFE_KEY_RE.test(key)) {
      oddKeys += 1
      continue
    }
    if (extraKeys.length >= MAX_EXTRA_KEYS) {
      oddKeys += 1
      continue
    }
    extraKeys.push(key.slice(0, MAX_KEY_LENGTH))
  }

  return { fields, extraKeys, oddKeys }
}

/**
 * Проверка вызова инструмента перед исполнением: allowlist имени и схема
 * аргументов.
 *
 * Имя проверяется **как есть**, без санитизации: иначе `book\u0000_appointment`
 * проходил бы allowlist (`book_appointment`), а ветки `if` в цикле — нет, и
 * политика с аудитом говорили бы «инструмент разрешён» про вызов, который никуда
 * не попал. Санитизация остаётся только для записи в журнал.
 *
 * Возвращает решение, а не бросает исключение: текст отказа уходит модели в
 * сообщении `role: 'tool'`, чтобы она спросила недостающее у клиента или
 * исправила аргументы, а не повторила тот же вызов.
 */
export function validateToolCall(name: string, rawArgs: unknown): ToolPolicyDecision {
  const rawName = typeof name === 'string' ? name : ''
  const auditName = sanitizeName(rawName) || 'unknown'
  // Разбор ровно один: по нему же считаются ключи для аудита.
  const argsObject = readToolArguments(rawArgs)

  if (!isAllowedTool(rawName)) {
    const { extraKeys, oddKeys } = classifyKeys(null, argsObject)
    return {
      ok: false,
      tool: auditName,
      fields: [],
      extraKeys,
      oddKeys,
      rejection: 'unknown_tool',
      // Формулировка прежняя: диалог и документация на неё завязаны. Менять её
      // вместе с внедрением политики — значит менять два контракта сразу.
      error: `Неизвестный инструмент ${auditName}. Ответь клиенту текстом без вызова инструментов.`,
    }
  }

  const { fields, extraKeys, oddKeys } = classifyKeys(toolFieldNames(rawName), argsObject)
  // Разобранный объект отдаём повторно, чтобы не парсить строку дважды; если
  // JSON битый — исходное значение, и схема вернёт свой текст про JSON.
  const parsed = parseToolArgs(rawName, argsObject ?? rawArgs)

  if (!parsed.ok) {
    return {
      ok: false,
      tool: rawName,
      fields,
      extraKeys,
      oddKeys,
      rejection: 'invalid_arguments',
      error: parsed.error,
    }
  }

  return { ok: true, tool: rawName, fields, extraKeys, oddKeys, args: parsed.args }
}

/**
 * Причина перевода на менеджера из аргументов, которые схема отвергла.
 *
 * Нужна предохранителю HITL в `runToolLoop`: вызов `transfer_to_human` не может
 * быть потерян из-за мусора в аргументах (на HEAD такой вызов всегда срабатывал,
 * подставляя текст клиента). Здесь максимум пользы из испорченного вызова:
 * `reason`, если он вообще читается, иначе пустая строка — цикл подставит текст
 * клиента.
 */
export function salvageEscalationReason(rawArgs: unknown): string {
  const args = readToolArguments(rawArgs)
  const reason = args ? args.reason : undefined
  return typeof reason === 'string' ? reason.trim().slice(0, MAX_REASON_LENGTH) : ''
}

/**
 * Чистое описание события аудита. Вынесено отдельно, чтобы тест мог проверить
 * содержимое журнала, не поднимая Supabase.
 *
 * В журнал идут **только имена полей**, без значений: `phone` и `name` клиента —
 * персональные данные, а `admin_actions` читает админка и выгружают метрики.
 * Имена ограничены безопасным шаблоном (`SAFE_KEY_RE`), поэтому телефон или
 * почта в них не помещаются; нестандартные ключи видны только числом.
 *
 * Объём: одна запись на вызов инструмента, то есть не больше `MAX_TOOL_ROUNDS`
 * на сообщение — столько же, сколько пишет `llm_request` на тот же диалог.
 * Окно чтения журнала ограничено (`listAdminActions(5000)`), поэтому высокочастотные
 * события вытесняют редкие; это свойство журнала, а не этого модуля.
 */
export function toolCallAuditEvent(
  decision: ToolPolicyDecision,
  context: ToolCallContext = {},
): AdminActionInput {
  const details: Record<string, unknown> = {
    ok: decision.ok,
    fields: decision.fields,
  }

  if (decision.extraKeys.length > 0) details.extraKeys = decision.extraKeys
  if (decision.oddKeys > 0) details.oddKeys = decision.oddKeys
  if (!decision.ok) {
    details.rejection = decision.rejection
    // Длина, а не текст: в тексте ошибки бывают имена полей из ответа модели,
    // и хранить его целиком в журнале незачем.
    details.errorChars = decision.error.length
  }
  if (context.mode) details.mode = context.mode
  if (typeof context.round === 'number') details.round = context.round

  return {
    actor: 'system',
    action: 'tool_call',
    entityType: 'tool',
    entityId: decision.tool,
    details,
  }
}

/**
 * Запись решения в `admin_actions`.
 *
 * Fire-and-forget, как и остальные системные события (`llm_request`,
 * `hitl_escalation`): вызов ждёт сеть, а заявка — нет. Если Supabase не
 * настроен, `logSystemEvent` молча выходит; файлового фолбэка у системных
 * событий нет намеренно (см. `lib/admin/audit.ts`), поэтому в локальной
 * разработке журнал пуст — это ожидаемо, а не поломка.
 */
export async function recordToolCall(
  decision: ToolPolicyDecision,
  context: ToolCallContext = {},
): Promise<void> {
  try {
    await logSystemEvent(toolCallAuditEvent(decision, context))
  } catch (error) {
    // logSystemEvent уже глотает свои ошибки; страховка на случай правки там.
    console.warn(
      '[tool-policy] tool_call audit failed:',
      error instanceof Error ? error.message : error,
    )
  }
}
