import {
  MAX_DIFF_SUMMARY,
  isDestructiveActionType,
  requiresManualSignature,
  type ActionDiff,
  type ActionPayload,
  type ActionPolicy,
  type ActionRisk,
  type ActionType,
  type EmailActionPayload,
  type FinancialModelActionPayload,
  type FinopsReportActionPayload,
  type KnowledgeActionPayload,
  type PublishArtifactActionPayload,
  type TelegramActionPayload,
} from './action-types';

/**
 * Политика Action Queue v2: риск, «что меняется» и запрет авто-одобрения.
 *
 * Три правила, которые нельзя разносить по разным файлам:
 *   1. риск вычисляется по виду действия, а не приходит из payload модели;
 *   2. внешняя запись всегда `approval_required` — политику нельзя «попросить»
 *      у модели;
 *   3. деструктивный вид нельзя авто-одобрить ни при каких условиях: это
 *      проверяет код здесь, check-констрейнт миграции 089 и тест.
 *
 * `diff` — проекция для человека, а не второй payload: в нём нет полного текста
 * письма (превью до 600 символов) и нет получателя целиком (маска почты).
 * Карточка одобрения должна отвечать «что изменится», не превращаясь в копию
 * данных клиента.
 */

/**
 * Риск по виду действия.
 *
 * `critical` — необратимая публикация файла на сайте клиента. `high` — уходит
 * третьему лицу (Telegram/email) или меняет то, что виджет отвечает всем
 * посетителям (база знаний). `medium`/`low` зарезервированы под будущие
 * обратимые действия: текущие четыре вида все внешние.
 */
const RISK_BY_ACTION: Readonly<Record<ActionType, ActionRisk>> = {
  send_telegram: 'high',
  send_email: 'high',
  save_knowledge: 'high',
  publish_artifact: 'critical',
  /*
   * FinOps-отчёт меняет только внутренний журнал решений: ничего не уходит
   * наружу и не перезаписывает промпт. `medium` — потому что за отчётом стоит
   * рекомендация сменить модель, а это решение о качестве ответа.
   */
  publish_finops_report: 'medium',
  /*
   * Черновик финансовой модели (`ai-financial-analyst`, миграция 098).
   *
   * `high`, а не `medium`: это единственный внутренний вид, чей одобренный текст
   * становится документом клиента — по нему инвестор принимает решение. Ошибка в
   * P&L или runway стоит дороже, чем неточность внутреннего отчёта, поэтому
   * карточка должна стоять выше рутинных черновиков в очереди.
   *
   * Авто-одобрения нет: `policyForAction` возвращает `approval_required` для всех
   * видов, а вид в список `DESTRUCTIVE_ACTION_TYPES` не входит только потому, что
   * ничего не публикует и не отправляет — исполнение лишь фиксирует подпись.
   */
  publish_financial_model: 'high',
};

export function riskForAction(actionType: ActionType): ActionRisk {
  return RISK_BY_ACTION[actionType];
}

/**
 * Политика по умолчанию. Ни один текущий вид не авто-одобряется: все четыре
 * меняют состояние вне системы. Функция отдельная, а не константа в `draftAction`,
 * чтобы будущий обратимый вид (например, «пауза рассылки») добавляли здесь.
 */
export function policyForAction(actionType: ActionType): ActionPolicy {
  return 'approval_required';
}

/** Может ли вид действия в принципе быть авто-одобрен (сейчас — ни один внешний). */
export function isAutoApprovableAction(actionType: ActionType): boolean {
  // Две независимые причины запрета: необратимый побочный эффект и обязательная
  // подпись человека (финансовая модель, миграция 098). Вторая не «мягче»
  // первой: авто-одобренная модель означала бы подпись без человека.
  return !isDestructiveActionType(actionType) && !requiresManualSignature(actionType);
}

/**
 * Защита от «попросили авто-одобрение для отправки».
 *
 * Бросает, а не возвращает false: это ошибка кода/миграции, а не штатный отказ.
 */
export function assertPolicyAllowsDraft(actionType: ActionType, policy: ActionPolicy): void {
  if (policy !== 'auto_approved') return;
  if (isDestructiveActionType(actionType)) {
    throw new Error(`Действие «${actionType}» деструктивно: авто-одобрение запрещено`);
  }
  if (requiresManualSignature(actionType)) {
    throw new Error(`Действие «${actionType}» требует подписи человека: авто-одобрение запрещено`);
  }
}

function preview(value: string, limit = 600): string {
  // Control-символы не должны ломать JSON-строку карточки.
  const cleaned = value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  return cleaned.length > limit ? `${cleaned.slice(0, limit - 1)}…` : cleaned;
}

function maskEmail(value: string): string {
  const at = value.lastIndexOf('@');
  if (at <= 0) return '…';
  const local = value.slice(0, at);
  const domain = value.slice(at + 1);
  return `${local.slice(0, 1)}…@${domain}`;
}

/**
 * Собрать diff по виду действия. Вызывается при создании черновика: payload уже
 * прошёл zod, поэтому здесь только проекция.
 */
export function buildActionDiff(actionType: ActionType, payload: ActionPayload): ActionDiff {
  switch (actionType) {
    case 'send_telegram': {
      const data = payload as TelegramActionPayload;
      return {
        summary: `Отправить сообщение в Telegram (${data.text.length} символов)`.slice(
          0,
          MAX_DIFF_SUMMARY,
        ),
        after: {
          channel: 'telegram',
          chat: data.chatId ? 'указанный чат' : 'чат студии по умолчанию',
          chars: data.text.length,
          preview: preview(data.text),
        },
      };
    }
    case 'send_email': {
      const data = payload as EmailActionPayload;
      return {
        summary: `Отправить письмо «${data.subject}»`.slice(0, MAX_DIFF_SUMMARY),
        after: {
          channel: 'email',
          to: maskEmail(data.to),
          subject: preview(data.subject, 120),
          chars: data.text.length,
          preview: preview(data.text),
        },
      };
    }
    case 'save_knowledge': {
      const data = payload as KnowledgeActionPayload;
      return {
        summary: `Заменить базу знаний клиента (${data.text.length} символов)`.slice(
          0,
          MAX_DIFF_SUMMARY,
        ),
        after: {
          target: 'knowledge',
          chars: data.text.length,
          preview: preview(data.text),
        },
      };
    }
    case 'publish_artifact': {
      const data = payload as PublishArtifactActionPayload;
      return {
        summary: `Опубликовать ${data.path} (${data.bytes} байт)`.slice(0, MAX_DIFF_SUMMARY),
        after: {
          target: 'artifact',
          path: data.path,
          kind: data.artifactKind,
          sha256: data.sha256.slice(0, 12),
          bytes: data.bytes,
        },
      };
    }
    case 'publish_finops_report': {
      const data = payload as FinopsReportActionPayload;
      return {
        summary:
          `FinOps-отчёт за ${data.windowDays} дн.: $${data.totals.totalUsd.toFixed(4)}, аномалий ${data.anomalyCount}, предложений ${data.suggestions.length}`.slice(
            0,
            MAX_DIFF_SUMMARY,
          ),
        after: {
          target: 'finops',
          windowDays: data.windowDays,
          totalUsd: data.totals.totalUsd,
          runs: data.totals.runs,
          pricedRuns: data.totals.pricedRuns,
          anomalyCount: data.anomalyCount,
          suggestions: data.suggestions.map((suggestion) => suggestion.title),
          reportChars: data.report.length,
        },
      };
    }
    case 'publish_financial_model': {
      const data = payload as FinancialModelActionPayload;
      return {
        summary:
          `Финансовая модель: ${preview(data.business, 80)} — ${data.currency}, ${data.horizonMonths} мес., ${data.report.length} символов`.slice(
            0,
            MAX_DIFF_SUMMARY,
          ),
        after: {
          target: 'financial_model',
          business: preview(data.business, 120),
          currency: data.currency,
          horizonMonths: data.horizonMonths,
          chars: data.report.length,
          // Превью — начало черновика: человек видит, что именно одобрит, не
          // открывая 20 000 символов таблиц в карточке очереди.
          preview: preview(data.report),
        },
      };
    }
  }
}
