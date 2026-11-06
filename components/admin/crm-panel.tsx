'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import {
  BadgeCheck,
  Briefcase,
  CalendarClock,
  CircleAlert,
  Loader2,
  Plus,
  RefreshCcw,
  RefreshCw,
  X,
} from 'lucide-react';

import {
  createAdminProject,
  createAdminRetainer,
  fetchAdminProjects,
  fetchAdminRetainers,
  updateAdminProject,
  updateAdminRetainer,
} from '@/lib/admin/client';
import { localeTag, type Language } from '@/lib/i18n';
import {
  PROJECT_STATUSES,
  PROJECT_TYPES,
  RETAINER_STATUSES,
  type Project,
  type ProjectStatus,
  type ProjectType,
  type Retainer,
  type RetainerStatus,
} from '@/lib/types';
import { cn } from '@/lib/utils';
import { useAdminI18n } from './i18n';
import { Card } from './ui';

/**
 * Вкладки «Проекты» и «Ретейнеры» — CRM для кастомной разработки и поддержки.
 *
 * Проекты — воронка продаж: лид → дискавери → предложение → переговоры →
 * сделка → сдача. Пайплайн считается по всем карточкам, кроме потерянных:
 * иначе сумма выглядела бы больше, чем есть на самом деле.
 *
 * Ретейнеры — отдельный денежный поток. Сданный проект переводится в ретейнер
 * кнопкой на карточке: создаётся строка в `retainers`, а проект остаётся в
 * архиве сделок. MRR считаем только по активным — пауза и отмена денег не
 * приносят.
 *
 * Панель живёт в двух экземплярах (по одному на вкладку) и грузит данные при
 * первом открытии. Повторное открытие вкладки делает refresh — так ретейнер,
 * созданный из «Проектов», появляется в «Ретейнерах» без перезагрузки страницы.
 *
 * Оформление строго монохромное: статусы различаются точкой и подписью, а не
 * цветом. Единственный цветной акцент — зелёная точка у активного ретейнера.
 */

/** Сколько колонок воронки помещается без горизонтального скролла. */
const COLUMN_CLASS = 'w-[264px] shrink-0';

const FIELD_CLASS =
  'mt-1.5 h-10 w-full rounded-control border border-agentos-line bg-agentos-bg px-3 text-[13px] text-agentos-ink placeholder:text-agentos-subtle focus:border-agentos-ink/40 focus:outline-none focus:ring-2 focus:ring-agentos-ink/10 disabled:opacity-60';

const SELECT_FIELD_CLASS =
  'mt-1.5 h-10 w-full rounded-control border border-agentos-line bg-agentos-bg px-2.5 text-[13px] text-agentos-ink focus:border-agentos-ink/40 focus:outline-none focus:ring-2 focus:ring-agentos-ink/10 disabled:opacity-60';

const TEXTAREA_CLASS =
  'mt-1.5 block w-full resize-y rounded-control border border-agentos-line bg-agentos-bg px-3 py-2.5 text-[12.5px] leading-[1.55] text-agentos-ink placeholder:text-agentos-subtle focus:border-agentos-ink/40 focus:outline-none focus:ring-2 focus:ring-agentos-ink/10 disabled:opacity-60';

const PRIMARY_BUTTON_CLASS =
  'inline-flex h-10 w-full items-center justify-center gap-2 whitespace-nowrap rounded-control bg-agentos-ink px-4 text-[13px] font-medium text-agentos-inverseInk transition-colors hover:bg-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card disabled:cursor-wait disabled:opacity-70';

const OUTLINE_BUTTON_CLASS =
  'inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-2.5 text-[11.5px] font-medium text-agentos-muted transition-colors hover:border-agentos-ink/30 hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg disabled:opacity-60';

const DIALOG_CONTENT_CLASS =
  'fixed left-1/2 top-1/2 z-50 max-h-[calc(100dvh_-_2rem)] w-[calc(100vw-2rem)] max-w-[480px] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-agentos border border-agentos-line bg-agentos-card p-5 shadow-[0_24px_80px_rgba(10,10,10,0.20)] focus:outline-none sm:p-6';

/** Деньги в USD: валюта одна, локаль меняет только разделители. */
function money(value: number, lang: Language): string {
  return `$${value.toLocaleString(localeTag(lang), {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
}

/** Дата без времени. `next_billing_date` — календарный день, не момент, поэтому UTC. */
function formatDate(iso: string, lang: Language): string {
  const time = Date.parse(`${iso}T00:00:00Z`);
  if (Number.isNaN(time)) return iso;
  return new Date(time).toLocaleDateString(localeTag(lang), {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

/** Сегодняшняя дата в локальной зоне администратора, YYYY-MM-DD. */
function todayIso(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Сдвиг даты на целое число месяцев с ограничением по длине месяца: 31 января
 * +1 месяц — 28/29 февраля, а не 3 марта. Считаем в UTC, как и показываем.
 */
function addMonthsIso(iso: string, months: number): string {
  const [year, month, day] = iso.split('-').map(Number);
  if (!year || !month || !day) return iso;

  const target = new Date(Date.UTC(year, month - 1 + months, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(day, lastDay));
  return target.toISOString().slice(0, 10);
}

type CrmView = 'projects' | 'retainers';

export default function CrmPanel({ view, active }: { view: CrmView; active: boolean }) {
  const { lang, t } = useAdminI18n();
  const projectsCopy = t.crm.projects;
  const retainersCopy = t.crm.retainers;

  const [projects, setProjects] = useState<Project[]>([]);
  const [retainers, setRetainers] = useState<Retainer[]>([]);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const loadedRef = useRef(false);

  /**
   * Загрузка. «Проектам» нужны и ретейнеры: по ним карточка понимает, что
   * ретейнер уже создан, и не предлагает создать второй. «Ретейнерам» список
   * проектов не нужен вовсе.
   */
  const load = useCallback(
    async (mode: 'initial' | 'refresh') => {
      if (mode === 'initial') setLoading(true);
      else setRefreshing(true);
      setError('');

      if (view === 'projects') {
        const [projectsResult, retainersResult] = await Promise.all([
          fetchAdminProjects(),
          fetchAdminRetainers(),
        ]);

        if (!projectsResult.ok) {
          setError(projectsResult.error);
          setLoading(false);
          setRefreshing(false);
          return;
        }

        setProjects(projectsResult.projects);
        if (retainersResult.ok) setRetainers(retainersResult.retainers);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const result = await fetchAdminRetainers();
      if (!result.ok) {
        setError(result.error);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      setRetainers(result.retainers);
      setLoading(false);
      setRefreshing(false);
    },
    [view],
  );

  useEffect(() => {
    if (!active) return;
    void load(loadedRef.current ? 'refresh' : 'initial');
    loadedRef.current = true;
  }, [active, load]);

  const visibleProjects = useMemo(() => projects.filter((project) => project.status !== 'lost'), [projects]);

  const pipelineTotal = useMemo(
    () => visibleProjects.reduce((sum, project) => sum + project.totalValueUsd, 0),
    [visibleProjects],
  );

  const activeRetainers = useMemo(
    () => retainers.filter((row) => row.status === 'active'),
    [retainers],
  );

  const mrr = useMemo(
    () => activeRetainers.reduce((sum, row) => sum + row.monthlyValueUsd, 0),
    [activeRetainers],
  );

  const grouped = useMemo(() => {
    const map = new Map<ProjectStatus, Project[]>();
    for (const status of PROJECT_STATUSES) map.set(status, []);
    for (const project of projects) map.get(project.status)?.push(project);
    return map;
  }, [projects]);

  const retainerProjectIds = useMemo(
    () => new Set(retainers.map((row) => row.projectId).filter((id): id is string => Boolean(id))),
    [retainers],
  );

  async function handleProjectStatus(project: Project, status: ProjectStatus) {
    if (busyId) return;
    setBusyId(project.id);
    setError('');
    setNotice('');

    const result = await updateAdminProject({ id: project.id, status });
    setBusyId(null);

    if (!result.ok) {
      setError(result.error || projectsCopy.updateError);
      return;
    }

    setProjects((prev) => prev.map((item) => (item.id === result.project.id ? result.project : item)));
  }

  function handleProjectCreated(project: Project) {
    setProjects((prev) => [project, ...prev]);
    setNotice(projectsCopy.createdNotice(project.clientName));
  }

  function handleRetainerCreated(retainer: Retainer) {
    setRetainers((prev) => [retainer, ...prev]);
    setNotice(projectsCopy.retainer.createdNotice(retainer.clientName));
  }

  async function handleAddMonth(retainer: Retainer) {
    if (busyId) return;
    const nextDate = addMonthsIso(retainer.nextBillingDate, 1);
    setBusyId(retainer.id);
    setError('');
    setNotice('');

    const result = await updateAdminRetainer({ id: retainer.id, nextBillingDate: nextDate });
    setBusyId(null);

    if (!result.ok) {
      setError(result.error || retainersCopy.updateError);
      return;
    }

    setRetainers((prev) => prev.map((row) => (row.id === result.retainer.id ? result.retainer : row)));
    setNotice(retainersCopy.billingUpdated(formatDate(nextDate, lang)));
  }

  async function handleRetainerStatus(retainer: Retainer, status: RetainerStatus) {
    if (busyId) return;
    setBusyId(retainer.id);
    setError('');
    setNotice('');

    const result = await updateAdminRetainer({ id: retainer.id, status });
    setBusyId(null);

    if (!result.ok) {
      setError(result.error || retainersCopy.updateError);
      return;
    }

    setRetainers((prev) => prev.map((row) => (row.id === result.retainer.id ? result.retainer : row)));
  }

  const headingId = view === 'projects' ? 'admin-heading-projects' : 'admin-heading-retainers';

  return (
    <section aria-labelledby={headingId}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 id={headingId} className="text-[17px] font-semibold tracking-[-0.4px] text-agentos-ink">
            {view === 'projects' ? projectsCopy.heading : retainersCopy.heading}
          </h2>
          <p className="mt-1 max-w-[640px] text-[12.5px] leading-[1.6] text-agentos-muted">
            {view === 'projects' ? projectsCopy.subtitle : retainersCopy.subtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {view === 'projects' ? (
            <span
              className="inline-flex h-8 items-center gap-1.5 rounded-full border border-agentos-line bg-agentos-card px-2.5 text-[11px] tabular-nums text-agentos-ink"
              title={projectsCopy.pipelineTitle}
            >
              <Briefcase size={12} strokeWidth={1.8} aria-hidden="true" className="text-agentos-muted" />
              {projectsCopy.pipeline(money(pipelineTotal, lang))}
            </span>
          ) : (
            <>
              <span
                className="inline-flex h-8 items-center gap-1.5 rounded-full border border-agentos-line bg-agentos-card px-2.5 text-[11px] tabular-nums text-agentos-ink"
                title={retainersCopy.mrrTitle}
              >
                <RefreshCcw size={12} strokeWidth={1.8} aria-hidden="true" className="text-agentos-muted" />
                {retainersCopy.mrr(money(mrr, lang))}
              </span>
              <span className="inline-flex h-8 items-center rounded-full border border-agentos-line bg-agentos-bg px-2.5 text-[11px] tabular-nums text-agentos-subtle">
                {retainersCopy.activeCount(activeRetainers.length)}
              </span>
            </>
          )}

          <button
            type="button"
            onClick={() => {
              loadedRef.current = true;
              void load('refresh');
            }}
            disabled={refreshing || loading}
            className={OUTLINE_BUTTON_CLASS}
          >
            <RefreshCw
              size={12}
              strokeWidth={1.8}
              aria-hidden="true"
              className={refreshing ? 'animate-spin' : undefined}
            />
            {t.common.refresh}
          </button>

          {view === 'projects' && <ProjectDialog onCreated={handleProjectCreated} />}
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-agentos border border-agentos-down/30 bg-agentos-down/5 px-4 py-3 text-[12px] leading-[1.55] text-agentos-down"
        >
          <span className="flex items-start gap-2">
            <CircleAlert size={14} strokeWidth={1.8} className="mt-0.5 shrink-0" aria-hidden="true" />
            {t.errors.map(error)}
          </span>
          <button
            type="button"
            onClick={() => void load('refresh')}
            className="rounded-[3px] font-medium underline underline-offset-2 hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-down/30"
          >
            {t.common.retry}
          </button>
        </div>
      )}

      {notice && (
        <div
          role="status"
          className="mt-4 flex items-start gap-2 rounded-agentos border border-agentos-line bg-agentos-soft px-4 py-3 text-[12px] leading-[1.55] text-agentos-ink"
        >
          <BadgeCheck
            size={14}
            strokeWidth={1.8}
            className="mt-0.5 shrink-0 text-agentos-graphite"
            aria-hidden="true"
          />
          {notice}
        </div>
      )}

      {view === 'projects' ? (
        loading ? (
          <div className="mt-4 flex items-center justify-center gap-2 rounded-agentos border border-agentos-line bg-agentos-card px-4 py-16 text-[12.5px] text-agentos-muted">
            <Loader2 size={15} strokeWidth={2} className="animate-spin" aria-hidden="true" />
            {projectsCopy.loading}
          </div>
        ) : projects.length === 0 ? (
          <div className="mt-4 rounded-agentos border border-agentos-line bg-agentos-card px-4 py-12 text-center">
            <span className="mx-auto flex h-10 w-10 items-center justify-center rounded-agentos border border-agentos-line bg-agentos-bg text-agentos-subtle">
              <Briefcase size={17} strokeWidth={1.7} aria-hidden="true" />
            </span>
            <p className="mx-auto mt-3 max-w-[360px] text-[12.5px] leading-[1.6] text-agentos-muted">
              {projectsCopy.empty}
            </p>
          </div>
        ) : (
          <div className="mt-4 overflow-x-auto pb-2">
            <div className="flex min-w-max gap-3">
              {PROJECT_STATUSES.map((status) => {
                const items = grouped.get(status) ?? [];
                const columnTotal = items.reduce((sum, project) => sum + project.totalValueUsd, 0);

                return (
                  <section
                    key={status}
                    aria-label={projectsCopy.statusLabels[status]}
                    className={cn(COLUMN_CLASS, 'flex flex-col rounded-agentos border border-agentos-line bg-agentos-bg')}
                  >
                    <header className="flex items-baseline justify-between gap-2 border-b border-agentos-line bg-agentos-soft px-2.5 py-2">
                      <h3 className="truncate text-[10.5px] font-medium uppercase tracking-[0.06em] text-agentos-graphite">
                        {projectsCopy.statusLabels[status]}
                      </h3>
                      <span className="shrink-0 text-[10px] tabular-nums text-agentos-subtle" title={money(columnTotal, lang)}>
                        {items.length}
                      </span>
                    </header>

                    <div className="flex-1 space-y-2 p-2">
                      {items.length === 0 ? (
                        <p className="rounded-agentos border border-dashed border-agentos-line px-2 py-6 text-center text-[10.5px] text-agentos-faint">
                          {projectsCopy.columnEmpty}
                        </p>
                      ) : (
                        items.map((project) => (
                          <article
                            key={project.id}
                            className="rounded-agentos border border-agentos-line bg-agentos-card p-2.5"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <h4 className="truncate text-[12.5px] font-medium text-agentos-ink">
                                  {project.clientName}
                                </h4>
                                {project.company && (
                                  <p className="mt-0.5 truncate text-[10.5px] text-agentos-muted">{project.company}</p>
                                )}
                              </div>
                              <span className="shrink-0 rounded-full border border-agentos-line bg-agentos-bg px-1.5 py-0.5 text-[9px] uppercase tracking-[0.06em] text-agentos-subtle">
                                {projectsCopy.typeLabels[project.projectType]}
                              </span>
                            </div>

                            <p className="mt-2 text-[14px] font-semibold tabular-nums tracking-[-0.2px] text-agentos-ink">
                              {money(project.totalValueUsd, lang)}
                            </p>

                            {project.contact && (
                              <p className="mt-1 truncate text-[10.5px] text-agentos-subtle" title={projectsCopy.contactLabel}>
                                {project.contact}
                              </p>
                            )}

                            {project.notes && (
                              <p className="mt-1.5 line-clamp-2 text-[10.5px] leading-[1.45] text-agentos-muted">
                                {project.notes}
                              </p>
                            )}

                            <div className="mt-2.5 space-y-2 border-t border-agentos-line pt-2.5">
                              <label htmlFor={`crm-project-status-${project.id}`} className="sr-only">
                                {projectsCopy.statusLabel}
                              </label>
                              <select
                                id={`crm-project-status-${project.id}`}
                                value={project.status}
                                onChange={(event) =>
                                  void handleProjectStatus(project, event.target.value as ProjectStatus)
                                }
                                disabled={busyId === project.id}
                                className="h-7 w-full rounded-control border border-agentos-line bg-agentos-bg px-1.5 text-[10.5px] text-agentos-graphite focus:border-agentos-ink/40 focus:outline-none focus:ring-2 focus:ring-agentos-ink/10 disabled:opacity-60"
                              >
                                {PROJECT_STATUSES.map((option) => (
                                  <option key={option} value={option}>
                                    {projectsCopy.statusLabels[option]}
                                  </option>
                                ))}
                              </select>

                              {project.status === 'delivered' &&
                                (retainerProjectIds.has(project.id) ? (
                                  <span className="inline-flex w-full items-center justify-center gap-1.5 rounded-control border border-agentos-line bg-agentos-soft px-2 py-1 text-[10px] text-agentos-subtle">
                                    <RefreshCcw size={10} strokeWidth={1.8} aria-hidden="true" />
                                    {projectsCopy.retainerBadge}
                                  </span>
                                ) : (
                                  <RetainerDialog project={project} onCreated={handleRetainerCreated} />
                                ))}
                            </div>
                          </article>
                        ))
                      )}
                    </div>
                  </section>
                );
              })}
            </div>
          </div>
        )
      ) : (
        <Card className="mt-4 overflow-hidden">
          {loading ? (
            <div className="flex items-center justify-center gap-2 px-4 py-16 text-[12.5px] text-agentos-muted">
              <Loader2 size={15} strokeWidth={2} className="animate-spin" aria-hidden="true" />
              {retainersCopy.loading}
            </div>
          ) : retainers.length === 0 ? (
            <div className="px-4 py-12 text-center">
              <span className="mx-auto flex h-10 w-10 items-center justify-center rounded-agentos border border-agentos-line bg-agentos-bg text-agentos-subtle">
                <RefreshCcw size={17} strokeWidth={1.7} aria-hidden="true" />
              </span>
              <p className="mt-3 text-[13px] font-medium text-agentos-ink">{retainersCopy.emptyTitle}</p>
              <p className="mx-auto mt-1 max-w-[420px] text-[12.5px] leading-[1.6] text-agentos-muted">
                {retainersCopy.emptyText}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] border-collapse text-left">
                <caption className="sr-only">{retainersCopy.heading}</caption>
                <thead>
                  <tr className="border-b border-agentos-line text-[11px] uppercase tracking-[0.06em] text-agentos-subtle">
                    <th scope="col" className="px-4 py-2.5 font-medium sm:px-5">{retainersCopy.thClient}</th>
                    <th scope="col" className="px-4 py-2.5 text-right font-medium">{retainersCopy.thMonthly}</th>
                    <th scope="col" className="px-4 py-2.5 font-medium">{retainersCopy.thNextBilling}</th>
                    <th scope="col" className="px-4 py-2.5 font-medium">{retainersCopy.thStatus}</th>
                    <th scope="col" className="px-4 py-2.5 text-right font-medium sm:px-5">{retainersCopy.thAction}</th>
                  </tr>
                </thead>
                <tbody>
                  {retainers.map((row) => {
                    const overdue = row.status === 'active' && row.nextBillingDate < todayIso();

                    return (
                      <tr key={row.id} className="border-b border-agentos-line last:border-b-0">
                        <td className="px-4 py-3 sm:px-5">
                          <p className="text-[13px] font-medium text-agentos-ink">{row.clientName}</p>
                          {row.notes && (
                            <p className="mt-0.5 max-w-[320px] truncate text-[11px] text-agentos-muted">{row.notes}</p>
                          )}
                        </td>

                        <td className="whitespace-nowrap px-4 py-3 text-right text-[13px] font-semibold tabular-nums text-agentos-ink">
                          {money(row.monthlyValueUsd, lang)}
                        </td>

                        <td className="whitespace-nowrap px-4 py-3 text-[12.5px] tabular-nums text-agentos-muted">
                          <span className={cn(overdue && 'font-medium text-agentos-ink')}>
                            {formatDate(row.nextBillingDate, lang)}
                          </span>
                          {overdue && (
                            <span className="ml-1.5 text-[10px] uppercase tracking-[0.06em] text-agentos-subtle">
                              {retainersCopy.overdue}
                            </span>
                          )}
                        </td>

                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <span
                              className={cn(
                                'h-1.5 w-1.5 shrink-0 rounded-full',
                                row.status === 'active' ? 'bg-agentos-up' : 'bg-agentos-faint',
                              )}
                              aria-hidden="true"
                            />
                            <label htmlFor={`crm-retainer-status-${row.id}`} className="sr-only">
                              {retainersCopy.statusLabel}
                            </label>
                            <select
                              id={`crm-retainer-status-${row.id}`}
                              value={row.status}
                              onChange={(event) =>
                                void handleRetainerStatus(row, event.target.value as RetainerStatus)
                              }
                              disabled={busyId === row.id}
                              className="h-7 rounded-control border border-agentos-line bg-agentos-bg px-1.5 text-[11px] text-agentos-graphite focus:border-agentos-ink/40 focus:outline-none focus:ring-2 focus:ring-agentos-ink/10 disabled:opacity-60"
                            >
                              {RETAINER_STATUSES.map((option) => (
                                <option key={option} value={option}>
                                  {retainersCopy.statusLabels[option]}
                                </option>
                              ))}
                            </select>
                          </div>
                        </td>

                        <td className="px-4 py-3 text-right sm:px-5">
                          <button
                            type="button"
                            onClick={() => void handleAddMonth(row)}
                            disabled={busyId === row.id}
                            title={retainersCopy.addMonthTitle}
                            className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-2.5 text-[11.5px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg disabled:opacity-60"
                          >
                            {busyId === row.id ? (
                              <Loader2 size={12} strokeWidth={2} className="animate-spin" aria-hidden="true" />
                            ) : (
                              <CalendarClock size={12} strokeWidth={1.8} aria-hidden="true" />
                            )}
                            {retainersCopy.addMonth}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}
    </section>
  );
}

/** Модалка «Новый проект»: клиент, компания, контакт, сумма, этап и тип. */
function ProjectDialog({ onCreated }: { onCreated: (project: Project) => void }) {
  const { t } = useAdminI18n();
  const copy = t.crm.projects;

  const [open, setOpen] = useState(false);
  const [clientName, setClientName] = useState('');
  const [company, setCompany] = useState('');
  const [contact, setContact] = useState('');
  const [value, setValue] = useState('');
  const [projectType, setProjectType] = useState<ProjectType>('custom-dev');
  const [status, setStatus] = useState<ProjectStatus>('lead');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  function handleOpenChange(next: boolean) {
    if (submitting) return;
    setOpen(next);
    if (next) {
      setClientName('');
      setCompany('');
      setContact('');
      setValue('');
      setProjectType('custom-dev');
      setStatus('lead');
      setNotes('');
    }
    setError('');
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    if (!clientName.trim()) {
      setError(copy.clientError);
      return;
    }

    const numericValue = Number(value.replace(',', '.'));
    if (!Number.isFinite(numericValue) || numericValue < 0) {
      setError(copy.valueError);
      return;
    }

    setSubmitting(true);
    setError('');

    const result = await createAdminProject({
      clientName: clientName.trim(),
      company: company.trim() || undefined,
      contact: contact.trim() || undefined,
      projectType,
      totalValueUsd: numericValue,
      status,
      notes: notes.trim() || undefined,
    });

    setSubmitting(false);

    if (!result.ok) {
      setError(result.error || copy.createError);
      return;
    }

    setOpen(false);
    onCreated(result.project);
  }

  return (
    <Dialog.Root open={open} onOpenChange={handleOpenChange}>
      <Dialog.Trigger asChild>
        <button
          type="button"
          className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-control bg-agentos-ink px-2.5 text-[11.5px] font-medium text-agentos-inverseInk transition-colors hover:bg-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
        >
          <Plus size={13} strokeWidth={2} aria-hidden="true" />
          {copy.newProject}
        </button>
      </Dialog.Trigger>

      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-[var(--mono-scrim)]" />
        <Dialog.Content className={DIALOG_CONTENT_CLASS}>
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <Dialog.Title className="text-[17px] font-semibold tracking-[-0.4px] text-agentos-ink">
                {copy.formTitle}
              </Dialog.Title>
              <Dialog.Description className="mt-1 text-[12.5px] leading-[1.55] text-agentos-muted">
                {copy.formSubtitle}
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label={copy.closeAria}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-control border border-agentos-line text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
              >
                <X size={15} strokeWidth={1.8} aria-hidden="true" />
              </button>
            </Dialog.Close>
          </div>

          <form onSubmit={handleSubmit} className="mt-5 space-y-3.5" noValidate>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="crm-project-client" className="block text-[12px] font-medium text-agentos-graphite">
                  {copy.fieldClient}
                </label>
                <input
                  id="crm-project-client"
                  type="text"
                  value={clientName}
                  onChange={(event) => setClientName(event.target.value)}
                  disabled={submitting}
                  maxLength={200}
                  placeholder={copy.fieldClientPlaceholder}
                  className={FIELD_CLASS}
                />
              </div>
              <div>
                <label htmlFor="crm-project-company" className="block text-[12px] font-medium text-agentos-graphite">
                  {copy.fieldCompany}
                </label>
                <input
                  id="crm-project-company"
                  type="text"
                  value={company}
                  onChange={(event) => setCompany(event.target.value)}
                  disabled={submitting}
                  maxLength={200}
                  placeholder={copy.fieldCompanyPlaceholder}
                  className={FIELD_CLASS}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="crm-project-contact" className="block text-[12px] font-medium text-agentos-graphite">
                  {copy.fieldContact}
                </label>
                <input
                  id="crm-project-contact"
                  type="text"
                  value={contact}
                  onChange={(event) => setContact(event.target.value)}
                  disabled={submitting}
                  maxLength={200}
                  placeholder={copy.fieldContactPlaceholder}
                  className={FIELD_CLASS}
                />
              </div>
              <div>
                <label htmlFor="crm-project-value" className="block text-[12px] font-medium text-agentos-graphite">
                  {copy.fieldValue}
                </label>
                <input
                  id="crm-project-value"
                  type="number"
                  min="0"
                  step="1"
                  inputMode="decimal"
                  value={value}
                  onChange={(event) => setValue(event.target.value)}
                  disabled={submitting}
                  className={cn(FIELD_CLASS, 'tabular-nums')}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="crm-project-type" className="block text-[12px] font-medium text-agentos-graphite">
                  {copy.fieldType}
                </label>
                <select
                  id="crm-project-type"
                  value={projectType}
                  onChange={(event) => setProjectType(event.target.value as ProjectType)}
                  disabled={submitting}
                  className={SELECT_FIELD_CLASS}
                >
                  {PROJECT_TYPES.map((option) => (
                    <option key={option} value={option}>
                      {copy.typeLabels[option]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="crm-project-status" className="block text-[12px] font-medium text-agentos-graphite">
                  {copy.fieldStatus}
                </label>
                <select
                  id="crm-project-status"
                  value={status}
                  onChange={(event) => setStatus(event.target.value as ProjectStatus)}
                  disabled={submitting}
                  className={SELECT_FIELD_CLASS}
                >
                  {PROJECT_STATUSES.map((option) => (
                    <option key={option} value={option}>
                      {copy.statusLabels[option]}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="crm-project-notes" className="block text-[12px] font-medium text-agentos-graphite">
                {copy.fieldNotes}
              </label>
              <textarea
                id="crm-project-notes"
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                disabled={submitting}
                rows={2}
                maxLength={2000}
                placeholder={copy.notesPlaceholder}
                className={TEXTAREA_CLASS}
              />
            </div>

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-control border border-agentos-down/30 bg-agentos-down/5 px-3 py-2.5 text-[12px] leading-[1.55] text-agentos-down"
              >
                <CircleAlert size={14} strokeWidth={1.8} className="mt-0.5 shrink-0" aria-hidden="true" />
                <span>{t.errors.map(error)}</span>
              </div>
            )}

            <button type="submit" disabled={submitting} className={PRIMARY_BUTTON_CLASS}>
              {submitting ? (
                <>
                  <Loader2 size={15} strokeWidth={2} className="animate-spin" aria-hidden="true" />
                  {copy.submitting}
                </>
              ) : (
                <>
                  <Plus size={15} strokeWidth={1.8} aria-hidden="true" />
                  {copy.submit}
                </>
              )}
            </button>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** Модалка «Создать ретейнер» — открывается с карточки сданного проекта. */
function RetainerDialog({ project, onCreated }: { project: Project; onCreated: (retainer: Retainer) => void }) {
  const { t } = useAdminI18n();
  const copy = t.crm.projects.retainer;

  const [open, setOpen] = useState(false);
  const [monthly, setMonthly] = useState('');
  const [nextBillingDate, setNextBillingDate] = useState(() => addMonthsIso(todayIso(), 1));
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  function handleOpenChange(next: boolean) {
    if (submitting) return;
    setOpen(next);
    if (next) {
      setMonthly('');
      setNextBillingDate(addMonthsIso(todayIso(), 1));
      setNotes('');
    }
    setError('');
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    const numericMonthly = Number(monthly.replace(',', '.'));
    if (!Number.isFinite(numericMonthly) || numericMonthly < 0) {
      setError(copy.monthlyError);
      return;
    }
    if (!nextBillingDate) {
      setError(copy.dateError);
      return;
    }

    setSubmitting(true);
    setError('');

    const result = await createAdminRetainer({
      projectId: project.id,
      clientName: project.clientName,
      monthlyValueUsd: numericMonthly,
      nextBillingDate,
      status: 'active',
      notes: notes.trim() || undefined,
    });

    setSubmitting(false);

    if (!result.ok) {
      setError(result.error || copy.createError);
      return;
    }

    setOpen(false);
    onCreated(result.retainer);
  }

  return (
    <Dialog.Root open={open} onOpenChange={handleOpenChange}>
      <Dialog.Trigger asChild>
        <button
          type="button"
          className="inline-flex h-8 w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-2 text-[10.5px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
        >
          <RefreshCcw size={11} strokeWidth={1.8} aria-hidden="true" />
          {t.crm.projects.createRetainer}
        </button>
      </Dialog.Trigger>

      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-[var(--mono-scrim)]" />
        <Dialog.Content className={DIALOG_CONTENT_CLASS}>
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <Dialog.Title className="text-[17px] font-semibold tracking-[-0.4px] text-agentos-ink">
                {copy.title}
              </Dialog.Title>
              <Dialog.Description className="mt-1 text-[12.5px] leading-[1.55] text-agentos-muted">
                {copy.subtitle(project.clientName)}
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label={t.crm.projects.closeAria}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-control border border-agentos-line text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
              >
                <X size={15} strokeWidth={1.8} aria-hidden="true" />
              </button>
            </Dialog.Close>
          </div>

          <form onSubmit={handleSubmit} className="mt-5 space-y-3.5" noValidate>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor={`crm-retainer-monthly-${project.id}`} className="block text-[12px] font-medium text-agentos-graphite">
                  {copy.monthly}
                </label>
                <input
                  id={`crm-retainer-monthly-${project.id}`}
                  type="number"
                  min="0"
                  step="1"
                  inputMode="decimal"
                  value={monthly}
                  onChange={(event) => setMonthly(event.target.value)}
                  disabled={submitting}
                  className={cn(FIELD_CLASS, 'tabular-nums')}
                />
              </div>
              <div>
                <label htmlFor={`crm-retainer-date-${project.id}`} className="block text-[12px] font-medium text-agentos-graphite">
                  {copy.nextBilling}
                </label>
                <input
                  id={`crm-retainer-date-${project.id}`}
                  type="date"
                  value={nextBillingDate}
                  onChange={(event) => setNextBillingDate(event.target.value)}
                  disabled={submitting}
                  className={FIELD_CLASS}
                />
              </div>
            </div>

            <div>
              <label htmlFor={`crm-retainer-notes-${project.id}`} className="block text-[12px] font-medium text-agentos-graphite">
                {copy.notes}
              </label>
              <textarea
                id={`crm-retainer-notes-${project.id}`}
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                disabled={submitting}
                rows={2}
                maxLength={2000}
                placeholder={copy.notesPlaceholder}
                className={TEXTAREA_CLASS}
              />
            </div>

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-control border border-agentos-down/30 bg-agentos-down/5 px-3 py-2.5 text-[12px] leading-[1.55] text-agentos-down"
              >
                <CircleAlert size={14} strokeWidth={1.8} className="mt-0.5 shrink-0" aria-hidden="true" />
                <span>{t.errors.map(error)}</span>
              </div>
            )}

            <button type="submit" disabled={submitting} className={PRIMARY_BUTTON_CLASS}>
              {submitting ? (
                <>
                  <Loader2 size={15} strokeWidth={2} className="animate-spin" aria-hidden="true" />
                  {copy.submitting}
                </>
              ) : (
                <>
                  <RefreshCcw size={15} strokeWidth={1.8} aria-hidden="true" />
                  {copy.submit}
                </>
              )}
            </button>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
