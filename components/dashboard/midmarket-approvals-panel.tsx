'use client';

import { useCallback, useEffect, useState } from 'react';
import { Clock, ExternalLink, RefreshCw } from 'lucide-react';

import type { ActionType, ClientBattleCard } from '@/lib/agents/action-types';
import {
  DRAFT_TIME_ZONE,
  clockLabel,
  draftFreshness,
  durationParts,
  nextSendWindow,
} from '@/lib/draft-timing';
import { cn } from '@/lib/utils';
import { LoadingState } from '@/components/ui/loading-state';
import { CopyButton } from './copy-button';
import { useDashboardI18n } from './i18n';
import { useMinuteClock } from './minute-clock';
import { Card, Eyebrow } from './ui';

/**
 * Очередь одобрений Mid-Market-кабинета.
 *
 * Агент создаёт черновик, человек подтверждает — до решения ничего не
 * отправляется. Источник — `/api/dashboard/approvals`, который фильтрует
 * очередь по `account_id` сессии; чужие id получают 404, а не 403, чтобы по
 * ответу нельзя было перебирать действия.
 *
 * Решение не оптимистичное: строка меняет состояние только после ответа
 * сервера. Иначе «одобрено» могло бы остаться на экране при ошибке отправки.
 */

type Decision = 'approved' | 'rejected';

interface ApprovalAction {
  id: string;
  actionType: ActionType;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: string;
  agentName: string;
  agentSlug: string;
  text: string;
  /**
   * Клиентская проекция Battle Card. `null` — обычный черновик (сообщение
   * жизненного цикла или действие без карточки): он рисуется как раньше, одним
   * блоком текста.
   */
  battleCard: ClientBattleCard | null;
}

type LoadState =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; actions: ApprovalAction[] };

/** Каналы карточки: те же, что в `OUTREACH_CHANNELS`, но без импорта серверной схемы. */
const CARD_CHANNELS: ClientBattleCard['channel'][] = [
  'telegram',
  'instagram',
  'email',
  'phone',
  'website',
];

/**
 * Карточка приходит с сервера уже суженной, но проверяем форму ещё раз: payload
 * в `action_queue` — JSONB, и строку могли поправить руками. Невалидная карточка
 * отбрасывается целиком, а не ломает список: текст черновика остаётся.
 */
function isBattleCard(value: unknown): value is ClientBattleCard {
  if (!value || typeof value !== 'object') return false;
  const card = value as Partial<ClientBattleCard>;
  const contact = card.contact;
  const contactOk =
    contact === null ||
    (typeof contact === 'object' &&
      contact !== null &&
      typeof contact.label === 'string' &&
      typeof contact.href === 'string');
  return (
    typeof card.companyName === 'string' &&
    typeof card.city === 'string' &&
    typeof card.painPoint === 'string' &&
    typeof card.angle === 'string' &&
    typeof card.draftBody === 'string' &&
    typeof card.channel === 'string' &&
    CARD_CHANNELS.includes(card.channel as ClientBattleCard['channel']) &&
    contactOk
  );
}

function isAction(value: unknown): value is ApprovalAction {
  if (!value || typeof value !== 'object') return false;
  const action = value as Partial<ApprovalAction>;
  return (
    typeof action.id === 'string' &&
    typeof action.actionType === 'string' &&
    typeof action.createdAt === 'string' &&
    typeof action.text === 'string' &&
    (action.status === 'pending' || action.status === 'approved' || action.status === 'rejected') &&
    (action.battleCard === undefined || action.battleCard === null || isBattleCard(action.battleCard))
  );
}

function readActions(payload: unknown): ApprovalAction[] | null {
  if (!payload || typeof payload !== 'object') return null;
  const { actions } = payload as { actions?: unknown };
  if (!Array.isArray(actions)) return null;
  return actions
    .filter(isAction)
    .map((action) => ({ ...action, battleCard: action.battleCard ?? null }));
}

function formatDate(iso: string, locale: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString(locale, {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * Один блок Battle Card: подпись + текст.
 *
 * Заметки короткие (схема ограничивает боль 120 символами, угол — 160), поэтому
 * блок — обычный абзац, а не `<pre>`: переносы здесь не несут смысла.
 */
function NoteBlock({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-[10px] font-medium uppercase tracking-[0.1em] text-agentos-subtle">
        {label}
      </p>
      <p className="mt-0.5 text-[12px] leading-[1.55] text-agentos-ink">{value}</p>
    </div>
  );
}

/**
 * Тайминги одного черновика: сколько осталось до 36-часового срока и когда
 * сообщение лучше отправить.
 *
 * Стоит отдельно от карточки и подписан на общие часы кабинета
 * (`minute-clock.ts`): раз в минуту перерисовывается только эта строка, а не
 * весь список из сотни Battle Card.
 *
 * Срок — правило интерфейса, а не сервера: по возрасту черновик не
 * отклоняется и не удаляется, поэтому «срок истёк» — предупреждение, а не
 * заблокированная кнопка (см. комментарий в `lib/draft-timing.ts`).
 */
function DraftTiming({ createdAt, actionType }: { createdAt: string; actionType: ActionType }) {
  const { t, lang } = useDashboardI18n();
  const copy = t.midmarket.approvals;
  const locale = lang === 'en' ? 'en-US' : 'ru-RU';
  // 0 — сервер и гидратация: часы ещё не пошли, индикатор не рисуем.
  const nowMs = useMinuteClock();

  const freshness = nowMs > 0 ? draftFreshness(createdAt, nowMs) : null;
  // У правки базы знаний нет канала отправки: окно ей не нужно.
  const sendWindow = nowMs > 0 && actionType !== 'save_knowledge' ? nextSendWindow(nowMs) : null;

  if (!freshness && !sendWindow) return null;

  let freshnessText = '';
  if (freshness) {
    const { hours, minutes } = durationParts(freshness.leftMs);
    freshnessText =
      freshness.state === 'expired'
        ? copy.freshness.expired(hours, minutes)
        : copy.freshness.left(hours, minutes);
  }

  let windowText = '';
  if (sendWindow) {
    if (sendWindow.state === 'open') {
      windowText = copy.sendWindow.open;
    } else {
      let day = copy.sendWindow.today;
      if (sendWindow.dayOffset === 1) {
        day = copy.sendWindow.tomorrow;
      } else if (sendWindow.dayOffset > 1) {
        // В Тбилиси нет DST: прибавленные сутки не сдвигают день недели.
        day = new Date(nowMs + sendWindow.dayOffset * 86_400_000).toLocaleDateString(locale, {
          weekday: 'short',
          timeZone: DRAFT_TIME_ZONE,
        });
      }
      windowText = copy.sendWindow.at(day, clockLabel(sendWindow.hour, sendWindow.minute));
    }
  }

  return (
    <>
      {freshness ? (
        <span
          className={cn(
            'inline-flex items-center gap-1.5 whitespace-nowrap tabular-nums',
            freshness.state === 'expired'
              ? 'text-agentos-down'
              : freshness.state === 'ending'
                ? 'text-agentos-muted'
                : 'text-agentos-upText',
          )}
        >
          <span
            className={cn(
              'h-1.5 w-1.5 shrink-0 rounded-full',
              freshness.state === 'expired' ? 'bg-agentos-down' : 'bg-agentos-up',
            )}
            aria-hidden="true"
          />
          {freshnessText}
        </span>
      ) : null}
      {freshness && sendWindow ? (
        <span className="text-agentos-faint" aria-hidden="true">
          ·
        </span>
      ) : null}
      {sendWindow ? (
        <span className="inline-flex min-w-0 items-center gap-1.5" title={copy.sendWindow.hint}>
          <Clock size={12} strokeWidth={1.8} aria-hidden="true" className="shrink-0" />
          <span>{windowText}</span>
        </span>
      ) : null}
    </>
  );
}

export function MidMarketApprovalsPanel() {
  const { t, lang } = useDashboardI18n();
  const copy = t.midmarket.approvals;
  const locale = lang === 'en' ? 'en-US' : 'ru-RU';
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [decisions, setDecisions] = useState<Record<string, Decision>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    // setState здесь только после `await fetch`: синхронный setState в эффекте
    // даёт каскадный рендер (react-hooks/set-state-in-effect).
    const controller = new AbortController();

    const load = async () => {
      try {
        const response = await fetch('/api/dashboard/approvals', {
          credentials: 'same-origin',
          cache: 'no-store',
          signal: controller.signal,
        });
        const payload: unknown = await response.json().catch(() => null);
        const actions = readActions(payload);
        setState(response.ok && actions ? { status: 'ready', actions } : { status: 'error' });
      } catch (fetchError) {
        if (fetchError instanceof DOMException && fetchError.name === 'AbortError') return;
        setState({ status: 'error' });
      }
    };

    void load();
    return () => controller.abort();
  }, [reloadKey]);

  const reload = useCallback(() => {
    setState({ status: 'loading' });
    setReloadKey((value) => value + 1);
  }, []);

  const decide = useCallback(
    async (action: ApprovalAction, decision: 'approve' | 'reject') => {
      setBusyId(action.id);
      setError('');
      try {
        const response = await fetch('/api/dashboard/approvals', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: action.id, decision }),
        });
        const payload: unknown = await response.json().catch(() => null);
        if (!response.ok) {
          const message =
            payload && typeof payload === 'object' && typeof (payload as { error?: unknown }).error === 'string'
              ? (payload as { error: string }).error
              : copy.failed;
          setError(message);
          return;
        }
        setDecisions((current) => ({
          ...current,
          [action.id]: decision === 'approve' ? 'approved' : 'rejected',
        }));
      } catch {
        setError(copy.failed);
      } finally {
        setBusyId(null);
      }
    },
    [copy.failed],
  );

  // Живой счётчик: решение принимается на клиенте и сразу убирает карточку из
  // «Ждут N», не дожидаясь повторной загрузки очереди с сервера.
  const pendingCount =
    state.status === 'ready'
      ? state.actions.filter((action) => !decisions[action.id]).length
      : 0;

  return (
    <div className="space-y-3">
      {/* Тулбар: слева — состояние очереди, справа — единственное действие
          экрана. «Повторить» больше не висит одна в правом углу. */}
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
        <div className="flex min-w-0 items-center gap-2">
          <h2 className="sr-only">{copy.title}</h2>
          {pendingCount > 0 ? (
            <Eyebrow className="tabular-nums">{t.midmarket.overview.approvalsBadge(pendingCount)}</Eyebrow>
          ) : null}
        </div>
        <button
          type="button"
          onClick={reload}
          className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-2.5 text-[11px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
        >
          <RefreshCw size={16} strokeWidth={1.8} aria-hidden="true" />
          {copy.retry}
        </button>
      </div>

      {error ? (
        <p role="alert" className="rounded-agentos border border-agentos-down/40 bg-agentos-down/5 px-3 py-2 text-[12px] text-agentos-down">
          {error}
        </p>
      ) : null}

      {state.status === 'loading' ? (
        <p role="status" className="text-[12px] leading-[1.6] text-agentos-muted"><LoadingState label={copy.loading} /></p>
      ) : state.status === 'error' ? (
        <p role="alert" className="text-[12px] leading-[1.6] text-agentos-muted">
          {copy.error}
        </p>
      ) : state.actions.length === 0 ? (
        <Card className="px-4 py-3">
          <p className="text-[13px] font-medium text-agentos-ink">{copy.emptyTitle}</p>
          <p className="mt-1 text-[12px] leading-[1.6] text-agentos-muted">{copy.emptyText}</p>
        </Card>
      ) : (
        <div className="space-y-2">
          {state.actions.map((action) => {
            const decided = decisions[action.id];
            const busy = busyId === action.id;
            return (
              <Card key={action.id} className={cn('flex flex-col px-4 py-3', decided && 'opacity-70')}>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="rounded-full border border-agentos-line bg-agentos-bg px-2 py-0.5 text-[10px] uppercase tracking-[0.1em] text-agentos-muted">
                    {action.battleCard
                      ? copy.battleCard.channels[action.battleCard.channel]
                      : copy.actions[action.actionType]}
                  </span>
                  <span className="text-[11px] text-agentos-subtle">
                    {action.agentName || action.agentSlug || copy.agentFallback}
                  </span>
                  <span className="text-[11px] text-agentos-subtle">
                    · {formatDate(action.createdAt, locale)}
                  </span>
                </div>

                {action.battleCard ? (
                  <div className="mt-2 space-y-2">
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-semibold text-agentos-ink">
                        {action.battleCard.companyName}
                      </p>
                      {action.battleCard.city ? (
                        <p className="mt-0.5 truncate text-[11px] text-agentos-subtle">
                          {action.battleCard.city}
                        </p>
                      ) : null}
                    </div>
                    {/* Боль и решение — рядом на десктопе: карточка ниже, а
                        связка «проблема → ответ» читается как одна мысль.
                        На 375 px сетка складывается в колонку сама. */}
                    <div className="grid gap-2 sm:grid-cols-2">
                      <NoteBlock label={copy.battleCard.pain} value={action.battleCard.painPoint} />
                      <NoteBlock label={copy.battleCard.angle} value={action.battleCard.angle} />
                    </div>
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-[10px] font-medium uppercase tracking-[0.1em] text-agentos-subtle">
                          {copy.battleCard.draft}
                        </p>
                        <CopyButton
                          value={action.battleCard.draftBody}
                          label={copy.battleCard.copy}
                          iconOnly
                        />
                      </div>
                      <pre className="mt-1 max-h-[160px] overflow-y-auto whitespace-pre-wrap break-words rounded-control bg-agentos-soft px-3 py-2 font-mono text-[11.5px] leading-[1.65] text-agentos-graphite">
                        {action.battleCard.draftBody}
                      </pre>
                      {action.battleCard.contact ? (
                        <a
                          href={action.battleCard.contact.href}
                          className="mt-1 inline-flex max-w-full items-center gap-1 text-[11.5px] text-agentos-graphite underline-offset-2 hover:underline"
                        >
                          <ExternalLink size={12} strokeWidth={1.8} aria-hidden="true" />
                          <span className="truncate">{action.battleCard.contact.label}</span>
                        </a>
                      ) : null}
                    </div>
                  </div>
                ) : (
                  <pre className="mt-2 max-h-[160px] overflow-y-auto whitespace-pre-wrap break-words rounded-control bg-agentos-soft px-3 py-2 font-mono text-[11.5px] leading-[1.65] text-agentos-graphite">
                    {action.text || copy.noText}
                  </pre>
                )}

                {/* Подвал: слева — тайминги черновика, справа — решение
                    (RULES §6.1). Индикаторы стоят рядом с кнопкой, потому что
                    отвечают на вопрос «стоит ли отправлять именно сейчас», а
                    не описывают карточку. На узком экране строка таймингов
                    переносится над кнопками, а кнопки остаются справа. */}
                <div className="mt-auto flex flex-wrap items-center justify-end gap-x-3 gap-y-2 border-t border-agentos-line pt-3">
                  <div className="mr-auto flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] leading-[1.45]">
                    <DraftTiming createdAt={action.createdAt} actionType={action.actionType} />
                  </div>
                  {decided ? (
                    <span className="text-[11px] uppercase tracking-[0.1em] text-agentos-muted">
                      {decided === 'approved' ? copy.approved : copy.rejected}
                    </span>
                  ) : (
                    <>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void decide(action, 'approve')}
                        className="inline-flex h-8 items-center whitespace-nowrap rounded-control bg-agentos-ink px-3 text-[11.5px] font-medium text-agentos-inverseInk transition-opacity hover:opacity-85 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
                      >
                        {copy.approve}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void decide(action, 'reject')}
                        className="inline-flex h-8 items-center whitespace-nowrap rounded-control border border-agentos-line px-3 text-[11.5px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
                      >
                        {copy.reject}
                      </button>
                    </>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
