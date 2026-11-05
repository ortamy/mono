/**
 * OpenAI-совместимый резерв для случая «у DeepSeek кончился баланс» (402).
 *
 * Зачем отдельный модуль: и виджет (`lib/widget-agent.ts`), и агенты
 * (`lib/agents/llm.ts`) ходят в OpenAI-совместимые `/chat/completions`.
 * Дублировать разбор ответа и ключи в двух лестницах — гарантированно
 * разъехаться. Здесь только транспорт и выбор целей; формат тела запроса
 * собирает вызывающая сторона.
 *
 * Порядок целей:
 *   1. OpenAI `gpt-4o-mini` — если задан `OPENAI_API_KEY`;
 *   2. локальная модель — если заданы `LOCAL_LLM_BASE_URL` и `LOCAL_LLM_MODEL`
 *      (Ollama/LM Studio/vLLM с OpenAI-совместимым API).
 *
 * Ключ локальной модели необязателен: Ollama обычно не проверяет Authorization.
 */

export type FallbackProvider = 'openai' | 'local';

export interface OpenAiCompatibleTarget {
  provider: FallbackProvider;
  /** Человеческое имя для сообщения об ошибке: «OpenAI 402: …». */
  label: string;
  baseUrl: string;
  apiKey: string;
  model: string;
}

const OPENAI_DEFAULT_BASE_URL = 'https://api.openai.com/v1';
const OPENAI_DEFAULT_MODEL = 'gpt-4o-mini';

function trimBaseUrl(value: string): string {
  return value.replace(/\/+$/, '');
}

/**
 * Настроенные резервные цели в порядке приоритета. Пустой массив — резерв
 * выключен, поведение лестницы не меняется.
 */
export function openAiCompatibleTargets(): OpenAiCompatibleTarget[] {
  const targets: OpenAiCompatibleTarget[] = [];

  const openAiKey = process.env.OPENAI_API_KEY?.trim();
  if (openAiKey) {
    targets.push({
      provider: 'openai',
      label: 'OpenAI',
      baseUrl: trimBaseUrl(process.env.OPENAI_BASE_URL?.trim() || OPENAI_DEFAULT_BASE_URL),
      apiKey: openAiKey,
      model: process.env.OPENAI_MODEL?.trim() || OPENAI_DEFAULT_MODEL,
    });
  }

  const localBaseUrl = process.env.LOCAL_LLM_BASE_URL?.trim();
  const localModel = process.env.LOCAL_LLM_MODEL?.trim();
  if (localBaseUrl && localModel) {
    targets.push({
      provider: 'local',
      label: 'Local',
      baseUrl: trimBaseUrl(localBaseUrl),
      apiKey: process.env.LOCAL_LLM_API_KEY?.trim() || '',
      model: localModel,
    });
  }

  return targets;
}

/**
 * Баланс/кредиты, а не «модель сломалась». 402 — основной сигнал; текст нужен,
 * потому что прямой fetch DeepSeek не кладёт статус в поле.
 */
export function isBalanceFailure(error: unknown): boolean {
  if (!error || typeof error !== 'object') {
    return /\b402\b|insufficient balance|out of credits|no credits|payment required/i.test(String(error));
  }
  const status = (error as { status?: unknown }).status;
  if (status === 402) return true;
  const detail = error instanceof Error ? error.message : String(error);
  return /\b402\b|insufficient (balance|credits|funds)|out of credits|no credits|payment required/i.test(detail);
}

/**
 * Один POST в `/chat/completions`. Тело уже в формате OpenAI.
 * Ошибку не глотаем: лестница выше решит, пробовать ли следующую цель.
 */
export async function postOpenAiCompatible(
  target: OpenAiCompatibleTarget,
  body: Record<string, unknown>,
  timeoutMs = 30_000,
): Promise<unknown> {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (target.apiKey) headers.authorization = `Bearer ${target.apiKey}`;

  const response = await fetch(`${target.baseUrl}/chat/completions`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });

  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw new Error(`${target.label} ${response.status}: ${text.slice(0, 300)}`);
  }

  return response.json();
}
