'use client';

import * as Dialog from '@radix-ui/react-dialog';
import { Bot, Info, X } from 'lucide-react';

import type { AdminMessages } from '@/lib/admin-i18n';
import type { Agent, Task } from '@/lib/agents/types';
import { localeTag, type Language } from '@/lib/i18n';
import { useAdminI18n } from '../i18n';

/**
 * Модалка «Детали задачи».
 *
 * В таблице строка задачи однострочная: полное название обрезается, а всё
 * остальное (описание из `config`, расписание, данные исполнителя) живёт здесь.
 * Radix Dialog даёт фокус-трап, закрытие по Escape/оверлею и возврат фокуса на
 * иконку Info — в таблице держать эти детали дорого по высоте строки.
 *
 * `task === null` — окно закрыто. Задача приходит из списка панели, поэтому
 * отдельного запроса к API нет: модалка не меняет backend-контракт.
 */

function formatDate(value: string | null, lang: Language): string {
  if (!value) return '—';
  try {
    return new Date(value).toLocaleString(localeTag(lang), {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return value;
  }
}

function readString(config: Record<string, unknown>, key: string): string {
  const value = config[key];
  return typeof value === 'string' ? value.trim() : '';
}

function readStringArray(config: Record<string, unknown>, key: string): string[] {
  const value = config[key];
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    : [];
}

/**
 * Человеческое описание задачи из `config`.
 *
 * Отдельной колонки `description` в БД нет: описание — это либо инструкция
 * ручной задачи, либо тема черновика/заметки разведки. Остальные поля конфига
 * показываются ниже как параметры, чтобы не дублировать текст.
 */
function taskDescription(task: Task): string {
  const config = task.config ?? {};
  return (
    readString(config, 'instruction') ||
    readString(config, 'topic') ||
    readString(config, 'notes')
  );
}

interface DetailRow {
  label: string;
  value: string;
}

function configRows(task: Task, t: AdminMessages): DetailRow[] {
  const config = task.config ?? {};
  const rows: DetailRow[] = [];

  const audience = readString(config, 'audience');
  if (audience) rows.push({ label: t.tasks.infoAudience, value: audience });

  if (typeof config.count === 'number') {
    rows.push({ label: t.tasks.drafts, value: String(config.count) });
  }

  const paths = readStringArray(config, 'paths');
  if (paths.length > 0) rows.push({ label: t.tasks.infoPaths, value: paths.join(', ') });

  const urls = readStringArray(config, 'urls');
  if (urls.length > 0) rows.push({ label: t.tasks.infoUrls, value: urls.join('\n') });

  if (typeof config.maxAgeDays === 'number') {
    rows.push({ label: t.tasks.infoMaxAgeDays, value: String(config.maxAgeDays) });
  }

  const scope = readStringArray(config, 'scope');
  if (scope.length > 0) rows.push({ label: t.tasks.infoScope, value: scope.join(', ') });

  return rows;
}

/** Сетка «подпись — значение»; общая для деталей, параметров и агента. */
function DetailGrid({ rows, preWrap = false }: { rows: DetailRow[]; preWrap?: boolean }) {
  return (
    <dl className="mt-2 grid gap-x-4 gap-y-2 rounded-[8px] border border-agentos-line bg-agentos-bg px-3 py-2.5 sm:grid-cols-2">
      {rows.map((row) => (
        <div key={row.label} className="min-w-0">
          <dt className="text-[10.5px] uppercase tracking-[0.06em] text-agentos-subtle">
            {row.label}
          </dt>
          <dd
            className={`mt-0.5 text-[12.5px] leading-[1.5] text-agentos-ink ${
              preWrap ? 'whitespace-pre-wrap break-words' : ''
            }`}
          >
            {row.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export default function TaskInfoModal({
  task,
  agent,
  onClose,
}: {
  task: Task | null;
  agent: Agent | null;
  onClose: () => void;
}) {
  const { lang, t } = useAdminI18n();

  // Закрытая модалка не держит в DOM пустой Radix Content без Title.
  if (!task) return null;

  const description = taskDescription(task);
  const settings = configRows(task, t);

  const details: DetailRow[] = [
    { label: t.tasks.schedule, value: t.tasks.scheduleNames[task.schedule] },
    {
      label: t.tasks.infoNextRun,
      value: task.nextRunAt
        ? t.tasks.nextRun(formatDate(task.nextRunAt, lang))
        : t.tasks.infoNotScheduled,
    },
    { label: t.tasks.thStatus, value: task.enabled ? t.tasks.enabledBadge : t.tasks.disabledBadge },
    { label: t.tasks.infoCreated, value: formatDate(task.createdAt, lang) },
    { label: t.tasks.infoUpdated, value: formatDate(task.updatedAt, lang) },
  ];

  const agentRows: DetailRow[] = agent
    ? [
        { label: t.tasks.infoCategory, value: t.agents.categoryNames[agent.category] },
        { label: t.tasks.infoPriority, value: t.agents.priorityNames[agent.priority] },
        { label: t.tasks.infoFrequency, value: agent.frequency },
      ]
    : [];

  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-[var(--mono-scrim)] backdrop-blur-[2px]" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 flex max-h-[calc(100dvh_-_2rem)] w-[calc(100vw-2rem)] max-w-[560px] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-agentos border border-agentos-line bg-agentos-card shadow-[0_24px_80px_rgba(10,10,10,0.20)] focus:outline-none">
          <header className="flex items-start justify-between gap-4 border-b border-agentos-line px-5 py-4">
            <div className="min-w-0">
              <p className="inline-flex items-center gap-1.5 text-[10px] font-medium uppercase tracking-[0.14em] text-agentos-subtle">
                <Info size={11} aria-hidden="true" />
                {t.tasks.infoTitle}
              </p>
              <Dialog.Title className="mt-1 break-words text-[17px] font-semibold leading-snug tracking-[-0.3px] text-agentos-ink">
                {task.name}
              </Dialog.Title>
              <Dialog.Description className="mt-1 text-[12px] leading-[1.55] text-agentos-muted">
                {t.tasks.typeNames[task.type]}
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label={t.common.close}
                className="-mr-1 -mt-1 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-control text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
              >
                <X size={16} strokeWidth={1.8} aria-hidden="true" />
              </button>
            </Dialog.Close>
          </header>

          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
            <section>
              <h3 className="text-[10.5px] font-medium uppercase tracking-[0.12em] text-agentos-subtle">
                {t.tasks.infoDescription}
              </h3>
              <p className="mt-1.5 whitespace-pre-wrap break-words text-[13px] leading-[1.6] text-agentos-ink">
                {description || (
                  <span className="text-agentos-muted">{t.tasks.infoEmptyDescription}</span>
                )}
              </p>
            </section>

            <section className="mt-4">
              <h3 className="text-[10.5px] font-medium uppercase tracking-[0.12em] text-agentos-subtle">
                {t.tasks.infoDetails}
              </h3>
              <DetailGrid rows={details} />
            </section>

            {settings.length > 0 && (
              <section className="mt-4">
                <h3 className="text-[10.5px] font-medium uppercase tracking-[0.12em] text-agentos-subtle">
                  {t.tasks.infoSettings}
                </h3>
                <DetailGrid rows={settings} preWrap />
              </section>
            )}

            <section className="mt-4">
              <h3 className="text-[10.5px] font-medium uppercase tracking-[0.12em] text-agentos-subtle">
                {t.tasks.agent}
              </h3>
              {agent ? (
                <div className="mt-2 rounded-[8px] border border-agentos-line bg-agentos-bg px-3 py-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <Bot size={13} className="shrink-0 text-agentos-faint" aria-hidden="true" />
                    <p
                      className="min-w-0 truncate text-[13px] font-medium text-agentos-ink"
                      title={agent.name}
                    >
                      {agent.name}
                    </p>
                    <span className="rounded-full border border-agentos-line bg-agentos-card px-1.5 py-0.5 font-mono text-[10px] text-agentos-subtle">
                      {agent.slug}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] ${
                        agent.status === 'running'
                          ? 'border-agentos-ink/20 bg-agentos-soft text-agentos-ink'
                          : 'border-agentos-line bg-agentos-card text-agentos-muted'
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          agent.status === 'running' ? 'animate-pulse bg-agentos-up' : 'bg-agentos-faint'
                        }`}
                        aria-hidden="true"
                      />
                      {agent.status === 'running' ? t.agents.running : t.agents.idle}
                    </span>
                  </div>
                  {agent.description ? (
                    <p className="mt-2 text-[12px] leading-[1.55] text-agentos-muted">
                      {agent.description}
                    </p>
                  ) : null}
                  <DetailGrid rows={agentRows} />
                </div>
              ) : (
                <p className="mt-2 rounded-[8px] border border-agentos-line bg-agentos-bg px-3 py-2.5 text-[12.5px] text-agentos-muted">
                  {t.tasks.infoNoAgent}
                </p>
              )}
            </section>
          </div>

          <footer className="flex justify-end border-t border-agentos-line px-5 py-3">
            <Dialog.Close asChild>
              <button
                type="button"
                className="inline-flex h-9 w-full items-center justify-center whitespace-nowrap rounded-control bg-agentos-ink px-3.5 text-[12px] font-medium text-agentos-inverseInk transition-colors hover:bg-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card sm:w-auto"
              >
                {t.common.close}
              </button>
            </Dialog.Close>
          </footer>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
