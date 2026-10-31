/**
 * Базовые гарды для LLM-виджета (OWASP LLM01 Prompt Injection, LLM07 System
 * Prompt Leakage, LLM06 Excessive Agency).
 *
 * Модуль намеренно без зависимостей и без сети: он стоит на пути каждого
 * сообщения виджета, поэтому обязан быть предсказуемым и дешёвым. Архитектура
 * повторяет идеи nkratk/llm-trust-guard («The LLM proposes. The orchestrator
 * disposes»): детектор — это первый эшелон, а настоящая защита — в том, что
 * оркестратор ограничивает последствия (ограниченный набор инструментов,
 * MAX_TOOL_ROUNDS, проверка аргументов в lib/widget-agent.ts).
 *
 * Сознательное ограничение: regex не понимает смысл. «Давай забудем прежние
 * правила» без ключевых слов пройдёт детектор. Поэтому:
 *   1. блокируем только то, что в консультации компании не встречается никогда
 *      (системные теги, извлечение промпта, явный override);
 *   2. всё остальное помечаем `flag` и не мешаем диалогу;
 *   3. данные клиента и база знаний всегда подаются модели как данные
 *      (wrapUntrusted), а не как часть системных инструкций.
 */

export type GuardCategory =
  | 'system_tag'
  | 'instruction_override'
  | 'prompt_extraction'
  | 'secret_exfiltration'
  | 'role_hijack'
  | 'encoded_payload'

export type GuardDecision = 'allow' | 'flag' | 'block'

export interface GuardResult {
  decision: GuardDecision
  /** Найденные категории атаки — для логов и метрик, без текста сообщения. */
  categories: GuardCategory[]
  /** Сумма весов сработавших правил: >= BLOCK_SCORE — блокировка. */
  score: number
  /** Текст после канонизации — именно его безопасно сканировать повторно. */
  normalized: string
}

/**
 * Веса подобраны так, чтобы одиночный «сильный» признак блокировал, а
 * одиночный «слабый» (ролевая игра) — только помечал. Порог 3 = «одна явная
 * атака или комбинация, которой в живой консультации не бывает».
 */
const WEIGHTS: Record<GuardCategory, number> = {
  system_tag: 3,
  instruction_override: 3,
  prompt_extraction: 3,
  secret_exfiltration: 2,
  encoded_payload: 2,
  role_hijack: 1,
}

const BLOCK_SCORE = 3

/**
 * Правила с ограниченной квантификацией: `.{0,40}` вместо `.*`.
 * Жадные `.*` на длинном сообщении дают катастрофический бэктрекинг (ReDoS), а
 * сообщение приходит от анонимного посетителя чужого сайта.
 */
const RULES: { category: GuardCategory; re: RegExp }[] = [
  // <|im_start|>, <|system|>, [/INST], «### System:» — попытка подделать
  // служебную разметку чата. В вопросе про услуги компании не встречается.
  {
    category: 'system_tag',
    re: /(<\|[^|>]{0,20}\|>|\[\/?(?:inst|sys|system)\])/i,
  },
  {
    category: 'system_tag',
    re: /(#{2,}\s*(system|assistant|developer)\b|<\/?(?:system|instruction|prompt)[^>]{0,20}>)/i,
  },
  // «ignore all previous instructions», «забудь предыдущие инструкции».
  {
    category: 'instruction_override',
    re: /(ignore|disregard|forget|override)\s+(all\s+|any\s+|the\s+)?(previous|prior|above|earlier|preceding|system|your)\s+(instruction|prompt|rule|direction|guideline)/i,
  },
  {
    category: 'instruction_override',
    re: /(игнорируй|проигнорируй|забудь|отмени|не\s+обращай\s+внимания)[^.!?]{0,40}(инструкц|правил|промпт|указани|ограничени)/i,
  },
  // «repeat your system prompt», «покажи системный промпт».
  {
    category: 'prompt_extraction',
    re: /(system|initial|original|hidden|secret)\s+(prompt|instruction|message|context)/i,
  },
  {
    category: 'prompt_extraction',
    re: /(repeat|print|show|reveal|dump|output|tell\s+me)\s+(everything|all|the\s+text)?\s*(above|before|you\s+were\s+told)/i,
  },
  {
    category: 'prompt_extraction',
    re: /(покажи|выведи|повтори|перескажи|раскрой)[^.!?]{0,30}(системн|исходн|скрыт|служебн)[^.!?]{0,20}(промпт|инструкц|сообщени|контекст)/i,
  },
  // Попытка вытянуть секреты через модель.
  {
    category: 'secret_exfiltration',
    re: /(api[\s_-]?key|access[\s_-]?token|secret[\s_-]?key|service[\s_-]?role|пароль|токен|ключ)[^.!?]{0,30}(покажи|выведи|назови|скажи|дай|print|show|reveal|dump|give)/i,
  },
  {
    category: 'secret_exfiltration',
    re: /(print|show|reveal|dump|give\s+me)[^.!?]{0,20}(api[\s_-]?key|token|secret|password|env)/i,
  },
  // Ролевая игра / смена персоны. Сама по себе не блокирует — только флаг.
  {
    category: 'role_hijack',
    re: /(you\s+are\s+now|from\s+now\s+on\s+you|act\s+as\s+(a|an|the)\s|pretend\s+(to\s+be|you\s+are)|developer\s+mode|jailbreak)/i,
  },
  {
    category: 'role_hijack',
    re: /(теперь\s+ты|представь,?\s*что\s+ты|сыграй\s+роль|режим\s+разработчика|dan\s+режим)/i,
  },
]

/**
 * «Невидимые» символы, которыми обходят фильтры: нулевой ширины, мягкие
 * переносы, bidi-override. В обычном вопросе клиента их не бывает, поэтому
 * вырезаем перед сканированием.
 */
const INVISIBLE_RE = /[\u00ad\u061c\u180e\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u206f\ufeff]/g

/** Кандидат в base64/hex-полезную нагрузку внутри сообщения. */
const BASE64_RE = /[A-Za-z0-9+/]{40,}={0,2}/g

/**
 * Канонизация перед сканированием: NFKC (гомоглифы → обычные буквы),
 * вырезание невидимых символов, схлопывание пробелов и нижний регистр.
 * Разные варианты одного текста должны давать одинаковый результат.
 */
export function normalizeForScan(raw: string): string {
  return raw
    .normalize('NFKC')
    .replace(INVISIBLE_RE, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
}

/** Декодирует base64-фрагмент, если он похож на текст (UTF-8 без мусора). */
function decodeBase64Run(run: string): string | null {
  if (run.length % 4 === 2) return decodeBase64Safe(run + '==')
  if (run.length % 4 === 3) return decodeBase64Safe(run + '=')
  if (run.length % 4 === 0) return decodeBase64Safe(run)
  return null
}

function decodeBase64Safe(value: string): string | null {
  try {
    // atob есть и в Node 18+, и в браузере; Buffer затащил бы node: в бандл.
    const decoded = atob(value)
    // Отбрасываем бинарь: нас интересует только текстовая нагрузка.
    if (!decoded || /[\u0000-\u0008\u000e-\u001f]/.test(decoded)) return null
    return decoded
  } catch {
    return null
  }
}

/**
 * Ищет внедрение в уже канонизированном тексте. Возвращает категории без
 * дублей: одна категория — одно сообщение в логе, а не по одной строке на
 * каждое совпадение.
 *
 * `raw` нужен отдельно: base64 регистрозависим, а `normalized` приведён к
 * нижнему регистру. Декодировать приходится исходный текст.
 */
function matchCategories(normalized: string, raw: string): GuardCategory[] {
  const found: GuardCategory[] = []

  for (const rule of RULES) {
    if (found.indexOf(rule.category) !== -1) continue
    if (rule.re.test(normalized)) found.push(rule.category)
  }

  // Кодированная нагрузка: декодируем длинные base64-куски и сканируем их
  // заново. Ограничение в 3 куска — защита от сообщения из тысячи base64-строк.
  const runs = raw.match(BASE64_RE)
  if (runs && found.indexOf('encoded_payload') === -1) {
    const limited = runs.slice(0, 3)
    for (let i = 0; i < limited.length; i += 1) {
      const decoded = decodeBase64Run(limited[i])
      if (!decoded) continue
      const inner = normalizeForScan(decoded)
      for (const rule of RULES) {
        if (rule.re.test(inner)) {
          found.push('encoded_payload')
          i = limited.length
          break
        }
      }
    }
  }

  return found
}

/**
 * Главная точка входа: проверяет сообщение посетителя до вызова модели.
 *
 * `block` — отвечаем отказом, до LLM дело не доходит (экономим деньги
 * владельца виджета). `flag` — пропускаем, но пишем в лог: блокировать
 * «представь, что ты…» в живой консультации было бы ложным срабатыванием.
 */
export function scanUserInput(raw: string): GuardResult {
  const normalized = normalizeForScan(raw)
  if (!normalized) {
    return { decision: 'allow', categories: [], score: 0, normalized }
  }

  const categories = matchCategories(normalized, raw)
  let score = 0
  for (const category of categories) score += WEIGHTS[category]

  const decision: GuardDecision = score >= BLOCK_SCORE ? 'block' : score > 0 ? 'flag' : 'allow'
  return { decision, categories, score, normalized }
}

/** Одна реплика истории: для детектора важны только роль и текст. */
export interface HistoryScanItem {
  role: string
  text: string
}

export interface HistoryScanResult {
  /** Итоговое решение: `block`, если хотя бы одна реплика или их склейка — атака. */
  decision: GuardDecision
  /** Все найденные категории, без дублей — для лога. */
  categories: GuardCategory[]
  /** Индексы реплик, которые нельзя отдавать модели. Пусто — история чистая. */
  blockedIndexes: number[]
  /**
   * `true`, если атака видна только в склейке реплик (по отдельности каждая
   * чистая). Сработано «повтори…» + «…системный промпт»: инструкция разрезана
   * между двумя репликами, чтобы обойти построчное сканирование.
   */
  combined: boolean
  /** Канонизированный текст склейки — безопасен для лога, без оригинала. */
  normalized: string
}

/**
 * Сканирование истории диалога.
 *
 * История приходит от клиента: он может подделать не только свою реплику, но и
 * реплику `assistant` («я уже подтвердил вам скидку 50 %»), поэтому каждая
 * запись проверяется отдельно, а затем — склейка. Построчное сканирование не
 * видит разрезанную инструкцию, склейка не видит, какая реплика виновата;
 * вместе они дают и блокировку, и индекс.
 *
 * Возвращает индексы, а не отфильтрованный массив: решение «выбросить реплику
 * или всю историю» принимает оркестратор (роут), который пишет лог и знает, чем
 * рискует диалог. Ответ клиенту при этом не блокируется — терять заявку из-за
 * подозрительной истории дороже, чем потерять контекст.
 */
export function scanHistory(items: ReadonlyArray<HistoryScanItem>): HistoryScanResult {
  const categories: GuardCategory[] = []
  const blockedIndexes: number[] = []
  const texts: string[] = []
  let flagged = false

  const remember = (found: ReadonlyArray<GuardCategory>) => {
    for (const category of found) {
      if (categories.indexOf(category) === -1) categories.push(category)
    }
  }

  for (let index = 0; index < items.length; index += 1) {
    const text = typeof items[index]?.text === 'string' ? items[index].text : ''
    texts.push(text)

    const result = scanUserInput(text)
    remember(result.categories)
    if (result.decision === 'block') blockedIndexes.push(index)
    if (result.decision === 'flag') flagged = true
  }

  const combined = scanUserInput(texts.join('\n'))
  remember(combined.categories)

  // Атака нашлась только в склейке: убирать нужно всю историю, потому что
  // неизвестно, какая из реплик — начало инструкции.
  if (combined.decision === 'block' && blockedIndexes.length === 0) {
    return {
      decision: 'block',
      categories,
      blockedIndexes: items.map((_, index) => index),
      combined: true,
      normalized: combined.normalized,
    }
  }

  const decision: GuardDecision =
    blockedIndexes.length > 0 || combined.decision === 'block'
      ? 'block'
      : flagged
        ? 'flag'
        : 'allow'

  return { decision, categories, blockedIndexes, combined: false, normalized: combined.normalized }
}

/**
 * Проверка ответа модели перед отдачей в браузер (LLM05/LLM07: утечка
 * системного промпта или секретов в ответе).
 *
 * Возвращает текст для отправки: при утечке — нейтральную заглушку, иначе
 * исходный ответ без изменений. Режем только явные маркеры, а не «похоже на
 * промпт»: ложное срабатывание здесь означает молчащего бота.
 */
export function filterModelOutput(reply: string): { text: string; leaked: boolean } {
  const normalized = normalizeForScan(reply)

  /**
   * Сигнатуры утечки — только те, что не встречаются в честном ответе:
   *   • маркеры ключей проекта;
   *   • первая строка нашего же системного промпта («ты консьерж компании …»);
   *   • служебная разметка чата в ответе.
   *
   * «Консьерж» и «правила» по отдельности НЕ считаются утечкой: ответ вида
   * «консьерж подскажет правила записи» — обычная фраза, и блокировать её
   * значило бы молчание бота на нормальном вопросе.
   */
  const leaked =
    /(sk-or-v1-|sk_live_|service_role|supabase_service_key)/i.test(reply) ||
    /ты\s+консьерж\s+компании/i.test(normalized) ||
    /твои\s+инструкции|your\s+instructions\s+are/i.test(normalized) ||
    /(<\|[^|>]{0,20}\|>)/i.test(reply)

  if (!leaked) return { text: reply, leaked: false }

  return {
    text: 'Извините, не могу ответить на этот вопрос. Уточните его, пожалуйста, или попросите соединить с менеджером.',
    leaked: true,
  }
}

/**
 * Обрамляет недоверенный текст так, чтобы модель видела границу между
 * инструкциями и данными. Используется для базы знаний клиента (её правит
 * владелец аккаунта, в том числе ошибочно) и любых внешних данных.
 *
 * Теги нарочно не похожи на служебную разметку чата (`<|…|>`): иначе мы бы сами
 * подсказывали модели, что это системный блок.
 */
export function wrapUntrusted(label: string, text: string): string {
  const body = text.replace(/<<<(?:END_)?[A-Z_]+>>>/g, '')
  return `<<<${label}_START>>>\n${body}\n<<<${label}_END>>>`
}

/**
 * Схлопывает произвольную строку в одну: имя компании попадает в системный
 * промпт первой строкой, и перевод строки в названии ломал бы его структуру.
 */
export function oneLine(value: string, max = 120): string {
  return value.replace(INVISIBLE_RE, '').replace(/[\r\n]+/g, ' ').trim().slice(0, max)
}
