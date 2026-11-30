import type { AuditResponse } from '@/lib/aeo-audit/types';

/**
 * Мост «WebMCP-инструмент → живой виджет аудита».
 *
 * Зачем мост, а не второй fetch в инструменте. У сценария аудита уже есть один
 * владелец состояния — `components/lead-gen/audit-widget.tsx`: он держит
 * модалку, скан-анимацию, тир доступа и чек. Если бы инструмент делал свой
 * запрос, появилось бы второе место, знающее контракт `/api/ai-search/audit/`,
 * и два места, которые могут разойтись (в этом репозитории копия контракта уже
 * стоила расхождения — см. ARCHITECTURE.md). Поэтому инструмент **не сканирует
 * сам**: он просит виджет выполнить тот же сценарий, что и клик человека, и
 * получает его результат.
 *
 * Что это даёт по требованиям плана:
 *   • видимый эффект — открывается та же модалка с тем же результатом, агент не
 *     сканирует «в фоне»;
 *   • нет дублей — запрос, кэш, лимиты, пейволл и тексты ошибок остаются в одном
 *     компоненте;
 *   • отмена — `execute(args, { signal })` доносит AbortSignal до того же
 *     AbortController, которым виджет отменяет свой запрос.
 *
 * Почему реестр по `inputId`, а не одно поле «текущий виджет». Виджет может
 * встретиться на странице дважды (см. комментарий к `inputId` в компоненте).
 * Реестр по id детерминирован: инструмент адресует ровно тот экземпляр, который
 * объявлен основным сканером, а не «последний смонтировавшийся».
 *
 * Модуль изоморфный и без побочных эффектов на импорте: реестр пуст, пока
 * виджет не смонтируется.
 */

/** Как виджет выполняет скан: тот же путь, что у кнопки «Проверить сайт». */
export type AuditRunner = (url: string, signal?: AbortSignal) => Promise<AuditResponse>;

/**
 * id поля URL у основного сканера. Совпадает с `inputId` по умолчанию у
 * `AuditWidget` — это единственная связь между инструментом и компонентом.
 */
export const AUDIT_RUNNER_ID = 'aeo-audit-url';

/** Сколько ждём скан, прежде чем вернуть агенту ошибку вместо зависания. */
export const WEBMCP_AUDIT_TIMEOUT_MS = 75_000;

const runners = new Map<string, AuditRunner>();

/**
 * Регистрирует раннер и возвращает функцию снятия. Снятие идемпотентно и не
 * трогает чужой раннер с тем же id: при мягкой навигации старый экземпляр может
 * размонтироваться уже после монтирования нового.
 */
export function registerAuditRunner(id: string, runner: AuditRunner): () => void {
  runners.set(id, runner);
  return () => {
    if (runners.get(id) === runner) runners.delete(id);
  };
}

/** Виджет аудита не смонтирован на странице — инструменту нечего вызывать. */
export class WebMcpAuditUnavailableError extends Error {
  readonly code = 'audit-widget-not-mounted';

  constructor(message = 'The audit widget is not mounted on this page.') {
    super(message);
    this.name = 'WebMcpAuditUnavailableError';
  }
}

function abortError(): DOMException {
  return new DOMException('The audit was cancelled.', 'AbortError');
}

/** Промис, который отклоняется, как только сигнал отменён. */
function rejectOnAbort(signal: AbortSignal): Promise<never> {
  return new Promise((_, reject) => {
    if (signal.aborted) {
      reject(abortError());
      return;
    }
    signal.addEventListener('abort', () => reject(abortError()), { once: true });
  });
}

/**
 * Просит виджет выполнить скан и дожидается результата.
 *
 * Отменяет и по сигналу агента, и по таймауту: инструмент не должен держать
 * агента дольше, чем живёт страница. Таймаут — страховка на случай, если виджет
 * проигнорирует сигнал; в норме отмену делает он сам.
 */
export async function requestWidgetAudit(
  url: string,
  options: { signal?: AbortSignal; timeoutMs?: number } = {},
): Promise<AuditResponse> {
  const runner = runners.get(AUDIT_RUNNER_ID);
  if (!runner) throw new WebMcpAuditUnavailableError();

  const { signal, timeoutMs = WEBMCP_AUDIT_TIMEOUT_MS } = options;
  if (signal?.aborted) throw abortError();

  const timeout = AbortSignal.timeout(timeoutMs);
  const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;

  return Promise.race([runner(url, combined), rejectOnAbort(combined)]);
}
