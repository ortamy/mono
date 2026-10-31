'use client';

import { useCallback, useEffect, useState } from 'react';
import { Check, Inbox, Loader2, RefreshCw, X } from 'lucide-react';

import { decideAdminAction, fetchAdminActionQueue } from '@/lib/admin/client';
import type { AgentDraft } from '@/lib/agents/action-types';
import { cn } from '@/lib/utils';
import { useAdminI18n } from './i18n';
import { Card } from './ui';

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
 */

const PRIMARY_BUTTON_CLASS =
  'inline-flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-control bg-agentos-ink px-3.5 text-[12.5px] font-medium text-agentos-inverseInk transition-colors hover:bg-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card disabled:cursor-wait disabled:opacity-60';

const SECONDARY_BUTTON_CLASS =
  'inline-flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-3.5 text-[12.5px] font-medium text-agentos-muted transition-colors hover:border-agentos-ink/30 hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card disabled:cursor-wait disabled:opacity-60';

const ICON_BUTTON_CLASS =
  'inline-flex h-8 items-center justify-center gap-1.5 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-2.5 text-[11.5px] font-medium text-agentos-muted transition-colors hover:border-agentos-ink/30 hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg disabled:opacity-60';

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
          className="mb-4 rounded-[6px] border border-agentos-down/30 bg-agentos-down/5 px-3 py-2 text-[12.5px] leading-[1.55] text-agentos-down"
        >
          {error}
        </p>
      )}

      {notice && (
        <p
          role="status"
          className="mb-4 rounded-[6px] border border-agentos-up/30 bg-agentos-up/5 px-3 py-2 text-[12.5px] leading-[1.55] text-agentos-upText"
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

            return (
              <li key={action.id}>
                <Card className="p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-semibold text-agentos-ink">
                        {action.agentName || t.actionQueue.agentFallback}
                      </p>
                      <p className="mt-0.5 truncate text-[11.5px] text-agentos-muted">
                        {action.accountName || t.actionQueue.clientFallback}
                        {' · '}
                        {t.actionQueue.created(formatCreatedAt(action.createdAt, lang))}
                      </p>
                    </div>
                    <span className="inline-flex shrink-0 items-center rounded-full border border-agentos-line bg-agentos-soft px-2.5 py-1 text-[10.5px] font-medium text-agentos-muted">
                      {t.actionQueue.types[action.actionType]}
                    </span>
                  </div>

                  <p className="mt-3 max-h-[320px] overflow-y-auto whitespace-pre-wrap break-words rounded-[6px] border border-agentos-line bg-agentos-bg px-3 py-2.5 text-[12.5px] leading-[1.6] text-agentos-ink">
                    {action.payload.text}
                  </p>

                  {action.error && (
                    <p role="alert" className="mt-2 text-[11.5px] leading-[1.5] text-agentos-down">
                      {action.error}
                    </p>
                  )}

                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      title={t.actionQueue.approveHint}
                      onClick={() => void handleDecision(action, 'approve')}
                      disabled={disabled}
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
