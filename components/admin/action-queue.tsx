'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { AtSign, Check, Copy, Globe, Inbox, Loader2, Mail, Pencil, Phone, RefreshCw, Send, X } from 'lucide-react';

import { decideAdminAction, fetchAdminActionQueue, saveAdminActionDraft } from '@/lib/admin/client';
import type { AgentDraft, OutreachChannel } from '@/lib/agents/action-types';
import { outreachStepFromDedupeKey } from '@/lib/outreach/sequence';
import { cn } from '@/lib/utils';
import { useAdminI18n } from './i18n';
import { Card } from './ui';
import { ActionVisualAudit } from './action-visual-audit';

/**
 * «Очередь действий»: черновики агентов до одобрения человеком.
 *
 * Это единственный UI, где действие агента превращается в отправку. Модель
 * сюда не ходит: одобрение нажимает администратор, сервер вызывает
 * `executeAction` и присылает обновлённый черновик.
 *
 * Панель грузит данные при открытии вкладки и после каждого решения. Если
 * отправка не удалась (нет токена Telegram, провайдер почты не подключён),
 * черновик остаётся в очереди с причиной — поэтому после ошибки список
 * перечитывается, а не просто показывает тост.
 *
 * Аутрич-черновик рисуется как «Battle Card»: клиника и ссылки сверху, затем
 * четыре заметки в сетке 2×2 — «Проблема», «Потеря выручки», «Наше решение»,
 * «Влияние на лояльность»; ниже — тело сообщения с кнопкой копирования.
 * Контекст приходит из `payload.battleCard`; черновики без него (жизненный
 * цикл, старые строки) рендерятся по-прежнему одной строкой текста.
 *
 * Деньги на карточке — ОЦЕНКА, а не факт: у «Потери выручки» стоит чип
 * «оценка», чтобы оператор не пересказал клиенту диапазон как измерение.
 * Старые карточки без новых полей показывают две заметки — без пустых блоков.
 */

const PRIMARY_BUTTON_CLASS =
  'inline-flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-control bg-agentos-ink px-3.5 text-[12.5px] font-medium text-agentos-inverseInk transition-colors hover:bg-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card disabled:cursor-wait disabled:opacity-60';

const SECONDARY_BUTTON_CLASS =
  'inline-flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-3.5 text-[12.5px] font-medium text-agentos-muted transition-colors hover:border-agentos-ink/30 hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card disabled:cursor-wait disabled:opacity-60';

const ICON_BUTTON_CLASS =
  'inline-flex h-8 items-center justify-center gap-1.5 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-2.5 text-[11.5px] font-medium text-agentos-muted transition-colors hover:border-agentos-ink/30 hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg disabled:opacity-60';

/**
 * Чип ссылки в шапке карточки. Живёт без иконок брендов: в lucide-react нет
 * логотипов Telegram/Instagram, а эмодзи в UI запрещены правилами проекта.
 */
const CHIP_CLASS =
  'inline-flex h-7 max-w-full items-center gap-1 whitespace-nowrap rounded-full border border-agentos-line bg-agentos-soft px-2.5 text-[11px] font-medium text-agentos-muted';

/** Иконки каналов. Ключи совпадают с `OutreachChannel` из action-types. */
const CHANNEL_ICON: Record<OutreachChannel, typeof Globe> = {
  telegram: Send,
  instagram: AtSign,
  email: Mail,
  phone: Phone,
  website: Globe,
};

/** Сколько держать состояние «Скопировано» на кнопке. */
const COPY_FEEDBACK_MS = 2400;

/**
 * Копирование в буфер.
 *
 * `navigator.clipboard` доступен только в secure context (https или localhost).
 * На http-стендах он молча отсутствует, поэтому второй путь — временный
 * textarea + `execCommand('copy')`: старый способ, но единственный, который
 * работает без HTTPS.
 */
async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Падение Clipboard API — пробуем fallback ниже.
  }

  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.top = '0';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const copied = document.execCommand('copy');
    document.body.removeChild(area);
    return copied;
  } catch {
    return false;
  }
}

/**
 * Дата создания черновика. Админка живёт на двух языках (ru/en), поэтому
 * Intl-локаль выбираем явно: `localeTag` рассчитан на витрину с ka и здесь
 * сузил бы тип до другого union.
 */
function formatCreatedAt(iso: string, lang: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(lang === 'en' ? 'en-US' : 'ru-RU', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    // Фиксированный пояс: без него серверный и браузерный рендер дали бы
    // разные строки и React ругался бы на несовпадение гидрации.
    timeZone: 'Asia/Tbilisi',
  });
}

export function ActionQueue({ active }: { active: boolean }) {
  const { t, lang } = useAdminI18n();
  const [actions, setActions] = useState<AgentDraft[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  /**
   * Правка черновика финансовой модели (098).
   *
   * Живёт в состоянии панели, а не в каждой карточке: одновременно правится
   * один документ, и «Сохранить» не должно конкурировать с решением по другой
   * строке. `editText` — только для отображения; сервер принимает текст и сам
   * валидирует payload целиком.
   */
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(async (showSpinner = true) => {
    if (showSpinner) setLoading(true);
    setError('');

    const result = await fetchAdminActionQueue('pending');
    if (result.ok) {
      setActions(result.actions);
    } else {
      setError(result.error || t.actionQueue.errorFallback);
    }
    setLoading(false);
  }, [t]);

  useEffect(() => {
    if (!active) return;
    // Синхронный setState в теле эффекта запрещён правилом
    // react-hooks/set-state-in-effect — грузим в следующем тике.
    const timer = setTimeout(() => {
      void load();
    }, 0);
    return () => clearTimeout(timer);
  }, [active, load]);

  // Таймер подтверждения копирования не должен пережить размонтирование.
  useEffect(() => {
    return () => {
      if (copyTimer.current) clearTimeout(copyTimer.current);
    };
  }, []);

  async function handleCopy(actionId: string, text: string) {
    const copied = await copyToClipboard(text);
    if (!copied) {
      setError(t.actionQueue.battleCard.copyFailed);
      return;
    }

    setError('');
    setCopiedId(actionId);
    if (copyTimer.current) clearTimeout(copyTimer.current);
    copyTimer.current = setTimeout(() => setCopiedId(null), COPY_FEEDBACK_MS);
  }

  async function handleDecision(action: AgentDraft, decision: 'approve' | 'reject') {
    if (busyId) return;
    setBusyId(action.id);
    setError('');
    setNotice('');

    const result = await decideAdminAction(action.id, decision);
    if (result.ok) {
      setActions((previous) => previous.filter((row) => row.id !== action.id));
      setNotice(
        decision === 'approve' ? t.actionQueue.approveSuccess : t.actionQueue.rejectSuccess,
      );
    } else {
      setError(result.error || t.actionQueue.errorFallback);
      // Ошибка исполнения оставляет черновик в `pending` с причиной — перечитываем.
      await load(false);
    }
    setBusyId(null);
  }

  /** Открыть правку: текст берём из payload, а не из отрисованного превью. */
  function startEdit(action: AgentDraft) {
    if (action.payload.kind !== 'publish_financial_model') return;
    setError('');
    setNotice('');
    setEditingId(action.id);
    setEditText(action.payload.report);
  }

  function cancelEdit() {
    setEditingId(null);
    setEditText('');
  }

  /**
   * Сохранить правку. Черновик остаётся `pending`: это ещё не подпись, а
   * подготовка документа. Approve нажимается отдельно — по сохранённому тексту.
   */
  async function saveEdit(action: AgentDraft) {
    if (savingEdit) return;
    setSavingEdit(true);
    setError('');

    const result = await saveAdminActionDraft(action.id, editText);
    if (result.ok) {
      setActions((previous) =>
        previous.map((row) => (row.id === action.id ? result.action : row)),
      );
      setNotice(t.actionQueue.saved);
      setEditingId(null);
      setEditText('');
    } else {
      setError(result.error || t.actionQueue.saveFailed);
    }
    setSavingEdit(false);
  }

  return (
    <section aria-labelledby="admin-heading-actions" aria-busy={loading}>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h2
            id="admin-heading-actions"
            className="text-[17px] font-semibold tracking-[-0.4px] text-agentos-ink"
          >
            {t.actionQueue.heading}
          </h2>
          <p className="mt-1 max-w-[640px] text-[12.5px] leading-[1.6] text-agentos-muted">
            {t.actionQueue.subtitle}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-agentos-line bg-agentos-card px-2.5 py-1 text-[11px] tabular-nums text-agentos-muted">
            {t.actionQueue.pendingCount(actions.length)}
          </span>
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            className={ICON_BUTTON_CLASS}
          >
            <RefreshCw
              size={12}
              strokeWidth={1.8}
              aria-hidden="true"
              className={cn(loading && 'animate-spin')}
            />
            {t.actionQueue.refresh}
          </button>
        </div>
      </div>

      {error && (
        <p
          role="alert"
          className="mb-4 rounded-control border border-agentos-down/30 bg-agentos-down/5 px-3 py-2 text-[12.5px] leading-[1.55] text-agentos-down"
        >
          {error}
        </p>
      )}

      {notice && (
        <p
          role="status"
          className="mb-4 rounded-control border border-agentos-up/30 bg-agentos-up/5 px-3 py-2 text-[12.5px] leading-[1.55] text-agentos-upText"
        >
          {notice}
        </p>
      )}

      {loading && actions.length === 0 && (
        <Card className="flex items-center justify-center gap-2 p-8 text-[12.5px] text-agentos-muted">
          <Loader2 size={14} strokeWidth={1.8} aria-hidden="true" className="animate-spin" />
          {t.actionQueue.loading}
        </Card>
      )}

      {!loading && actions.length === 0 && (
        <Card className="flex flex-col items-center justify-center gap-2 p-10 text-center">
          <Inbox size={20} strokeWidth={1.6} aria-hidden="true" className="text-agentos-faint" />
          <p className="text-[13px] font-medium text-agentos-ink">{t.actionQueue.empty}</p>
          <p className="max-w-[420px] text-[11.5px] leading-[1.55] text-agentos-muted">
            {t.actionQueue.emptyHint}
          </p>
        </Card>
      )}

      {actions.length > 0 && (
        <ul className="space-y-3">
          {actions.map((action) => {
            const busy = busyId === action.id;
            const disabled = busyId !== null;
            // Battle Card есть только у аутрич-черновиков: остальные действия
            // рендерятся ровно как раньше.
            const battleCard =
              action.payload.kind === 'send_telegram' ? action.payload.battleCard : undefined;
            const copied = copiedId === action.id;
            // Шаг читаем из ключа идемпотентности: отдельного поля в очереди нет,
            // а ключ уже различает касания (`:step2`).
            const step = outreachStepFromDedupeKey(action.dedupeKey);
            // Оператор копирует тело без служебного заголовка «Ready to send to …»;
            // старые черновики и действия жизненного цикла отдают весь текст, а
            // публикация артефакта — путь и превью файла, а не «текст сообщения».
            const draftText =
              battleCard?.draftBody ??
              (action.payload.kind === 'publish_artifact'
                ? action.payload.preview || action.payload.path
                : action.payload.kind === 'publish_finops_report'
                  ? action.payload.report
                  : action.payload.kind === 'publish_financial_model'
                    ? action.payload.report
                    : action.payload.text);
            /**
             * Финансовая модель — единственный черновик, который партнёр правит
             * перед подписью (098). Для остальных видов кнопки правки нет:
             * отправляемый клиенту текст меняется новым прогоном роли, а не в
             * очереди.
             */
            const editable = action.payload.kind === 'publish_financial_model';
            const isEditing = editable && editingId === action.id;
            // Подпись модели ничего не отправляет клиенту — обещать «отправить
            // сейчас» в подсказке кнопки было бы ложью.
            const approveHint = editable ? t.actionQueue.approveModelHint : t.actionQueue.approveHint;
            const ChannelIcon = battleCard ? CHANNEL_ICON[battleCard.recommendedChannel] : null;
            // Заметки карточки. Новые поля необязательные: у старых строк их нет,
            // и пустые ячейки не рисуются — карточка просто короче.
            const notes = battleCard
              ? [
                  {
                    key: 'issue',
                    label: t.actionQueue.battleCard.issue,
                    value: battleCard.painPoint,
                    estimate: false,
                    emphasis: false,
                  },
                  {
                    key: 'revenue',
                    label: t.actionQueue.battleCard.revenueLoss,
                    value: battleCard.revenueLoss ?? '',
                    estimate: true,
                    emphasis: true,
                  },
                  {
                    key: 'solution',
                    label: t.actionQueue.battleCard.solution,
                    value: battleCard.angle,
                    estimate: false,
                    emphasis: false,
                  },
                  {
                    key: 'loyalty',
                    label: t.actionQueue.battleCard.loyaltyImpact,
                    value: battleCard.loyaltyImpact ?? '',
                    estimate: false,
                    emphasis: false,
                  },
                ].filter((note) => note.value)
              : [];

            return (
              <li key={action.id}>
                <Card className="p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-semibold text-agentos-ink">
                        {battleCard ? battleCard.clinicName : action.agentName || t.actionQueue.agentFallback}
                      </p>
                      <p className="mt-0.5 truncate text-[11.5px] text-agentos-muted">
                        {battleCard
                          ? [battleCard.city, t.actionQueue.created(formatCreatedAt(action.createdAt, lang))]
                              .filter(Boolean)
                              .join(' · ')
                          : `${action.accountName || t.actionQueue.clientFallback} · ${t.actionQueue.created(formatCreatedAt(action.createdAt, lang))}`}
                      </p>
                    </div>
                    <span className="inline-flex shrink-0 items-center rounded-full border border-agentos-line bg-agentos-soft px-2.5 py-1 text-[10.5px] font-medium text-agentos-muted">
                      {t.actionQueue.types[action.actionType]}
                    </span>
                    {step !== null && step > 1 && (
                      <span className="inline-flex shrink-0 items-center rounded-full border border-agentos-line bg-agentos-bg px-2.5 py-1 text-[10.5px] font-medium text-agentos-graphite">
                        {t.actionQueue.followUpStep(step)}
                      </span>
                    )}
                  </div>

                  {battleCard && battleCard.targetSocials.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                      {battleCard.targetSocials.map((social, index) => {
                        const Icon = CHANNEL_ICON[social.kind];
                        const external = social.href?.startsWith('http') ?? false;
                        const content = (
                          <>
                            <Icon size={11} strokeWidth={1.9} aria-hidden="true" />
                            <span className="max-w-[150px] truncate">{social.label}</span>
                          </>
                        );

                        return social.href ? (
                          <a
                            key={`${social.kind}-${index}`}
                            href={social.href}
                            title={social.label}
                            aria-label={social.label}
                            {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
                            className={cn(
                              CHIP_CLASS,
                              'transition-colors hover:border-agentos-ink/30 hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card',
                            )}
                          >
                            {content}
                          </a>
                        ) : (
                          <span key={`${social.kind}-${index}`} title={social.label} className={CHIP_CLASS}>
                            {content}
                          </span>
                        );
                      })}
                    </div>
                  )}

                  {/* Скриншоты сайта — между контактами и заметками: оператор
                      сначала видит, куда писать и как выглядит сайт, и только
                      потом читает аргументацию. Без аудита блок не рисуется. */}
                  {battleCard?.visualAudit && (
                    <ActionVisualAudit draftId={action.id} audit={battleCard.visualAudit} />
                  )}

                  {battleCard && notes.length > 0 && (
                    <div className="mt-3 rounded-control border border-agentos-llmLine bg-agentos-llmSoft px-3 py-2.5">
                      <dl className="grid gap-x-4 gap-y-2.5 sm:grid-cols-2">
                        {notes.map((note) => (
                          <div key={note.key} className="min-w-0">
                            <dt className="flex flex-wrap items-center gap-1.5 text-[10px] font-medium uppercase tracking-[0.06em] text-agentos-muted">
                              {note.label}
                              {note.estimate && (
                                <span className="rounded-full border border-agentos-llmLine bg-agentos-card px-1.5 py-0.5 text-[9px] font-medium normal-case tracking-[0.02em] text-agentos-llmText">
                                  {t.actionQueue.battleCard.estimate}
                                </span>
                              )}
                            </dt>
                            <dd
                              className={cn(
                                'mt-0.5 break-words text-[12.5px] leading-[1.55] text-agentos-ink',
                                note.emphasis && 'font-medium tabular-nums',
                              )}
                            >
                              {note.value}
                            </dd>
                          </div>
                        ))}
                      </dl>

                      <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-agentos-llmLine pt-2">
                        <span className="text-[10px] font-medium uppercase tracking-[0.06em] text-agentos-muted">
                          {t.actionQueue.battleCard.channel}
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-full border border-agentos-llmLine bg-agentos-card px-2 py-0.5 text-[10.5px] font-medium text-agentos-llmText">
                          {ChannelIcon && <ChannelIcon size={11} strokeWidth={1.9} aria-hidden="true" />}
                          {t.actionQueue.battleCard.channels[battleCard.recommendedChannel]}
                        </span>
                      </div>
                    </div>
                  )}

                  <div className="mt-3 flex items-center justify-between gap-2">
                    <span className="text-[10px] font-medium uppercase tracking-[0.06em] text-agentos-muted">
                      {t.actionQueue.battleCard.draftLabel}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {editable && !isEditing && (
                        <button
                          type="button"
                          title={t.actionQueue.editHint}
                          onClick={() => startEdit(action)}
                          disabled={disabled || savingEdit}
                          className={ICON_BUTTON_CLASS}
                        >
                          <Pencil size={12} strokeWidth={1.8} aria-hidden="true" />
                          {t.actionQueue.edit}
                        </button>
                      )}
                      {battleCard && (
                        <button
                          type="button"
                          title={t.actionQueue.battleCard.copyHint}
                          onClick={() => void handleCopy(action.id, draftText)}
                          className={ICON_BUTTON_CLASS}
                        >
                          {copied ? (
                            <Check size={12} strokeWidth={2.2} aria-hidden="true" />
                          ) : (
                            <Copy size={12} strokeWidth={1.8} aria-hidden="true" />
                          )}
                          {copied ? t.actionQueue.battleCard.copied : t.actionQueue.battleCard.copy}
                        </button>
                      )}
                    </div>
                  </div>

                  {/*
                    Редактор — только для финансовой модели. Textarea, а не
                    contenteditable: Markdown с таблицами должен остаться текстом,
                    а высота 360 px — чтобы таблицы P&L были видны без прокрутки
                    всей страницы.
                  */}
                  {isEditing ? (
                    <div className="mt-2">
                      <textarea
                        value={editText}
                        onChange={(event) => setEditText(event.target.value)}
                        aria-label={t.actionQueue.editHint}
                        spellCheck={false}
                        className="h-[360px] w-full resize-y rounded-control border border-agentos-line bg-agentos-bg px-3 py-2.5 font-mono text-[12px] leading-[1.6] text-agentos-ink outline-none focus-visible:border-agentos-ink/40 focus-visible:ring-2 focus-visible:ring-agentos-ink/20"
                      />
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void saveEdit(action)}
                          disabled={savingEdit}
                          className={PRIMARY_BUTTON_CLASS}
                        >
                          {savingEdit ? (
                            <Loader2 size={13} strokeWidth={1.8} aria-hidden="true" className="animate-spin" />
                          ) : (
                            <Check size={13} strokeWidth={2} aria-hidden="true" />
                          )}
                          {t.actionQueue.save}
                        </button>
                        <button
                          type="button"
                          onClick={cancelEdit}
                          disabled={savingEdit}
                          className={SECONDARY_BUTTON_CLASS}
                        >
                          <X size={13} strokeWidth={2} aria-hidden="true" />
                          {t.actionQueue.cancel}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <p className="mt-2 max-h-[320px] overflow-y-auto whitespace-pre-wrap break-words rounded-control border border-agentos-line bg-agentos-bg px-3 py-2.5 text-[12.5px] leading-[1.6] text-agentos-ink">
                      {draftText}
                    </p>
                  )}

                  {action.error && (
                    <p role="alert" className="mt-2 text-[11.5px] leading-[1.5] text-agentos-down">
                      {action.error}
                    </p>
                  )}

                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      title={approveHint}
                      onClick={() => void handleDecision(action, 'approve')}
                      disabled={disabled || isEditing}
                      className={PRIMARY_BUTTON_CLASS}
                    >
                      {busy ? (
                        <Loader2 size={13} strokeWidth={1.8} aria-hidden="true" className="animate-spin" />
                      ) : (
                        <Check size={13} strokeWidth={2} aria-hidden="true" />
                      )}
                      {t.actionQueue.approve}
                    </button>
                    <button
                      type="button"
                      title={t.actionQueue.rejectHint}
                      onClick={() => void handleDecision(action, 'reject')}
                      disabled={disabled}
                      className={SECONDARY_BUTTON_CLASS}
                    >
                      <X size={13} strokeWidth={2} aria-hidden="true" />
                      {t.actionQueue.reject}
                    </button>
                  </div>
                </Card>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
