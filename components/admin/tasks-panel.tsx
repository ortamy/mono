'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  History,
  Info,
  Play,
  Plus,
  Power,
  Trash2,
  X,
} from 'lucide-react';
import { ThinkingOrb } from './ThinkingOrb';

import {
  createAdminTask,
  deleteAdminTask,
  fetchAdminTasks,
  fetchAdminTaskRuns,
  runAdminTask,
  updateAdminTask,
} from '@/lib/admin/client';
import type { Agent, Task, TaskRun, TaskSchedule, TaskType } from '@/lib/agents/types';
import type { AdminMessages } from '@/lib/admin-i18n';
import { localeTag, type Language } from '@/lib/i18n';
import { markdownToHtml } from '@/lib/markdown';
import TaskInfoModal from './agents/task-info-modal';
import { useAdminI18n } from './i18n';

const TYPES: TaskType[] = [
  'content-draft',
  'seo-audit',
  'link-check',
  'competitor-research',
  'education-sync',
  'manual',
];
const SCHEDULES: TaskSchedule[] = ['manual', 'nightly', 'weekly'];

function statusClass(status: TaskRun['status'] | 'idle'): string {
  if (status === 'success') return 'border-agentos-up/30 bg-agentos-up/5 text-agentos-upText';
  if (status === 'failed' || status === 'timeout') return 'border-agentos-down/30 bg-agentos-down/5 text-agentos-down';
  if (status === 'running' || status === 'queued') return 'border-agentos-ink/20 bg-agentos-soft text-agentos-ink';
  return 'border-agentos-line bg-agentos-card text-agentos-muted';
}

function formatDate(value: string | null, lang: Language, t: AdminMessages): string {
  if (!value) return '—';
  try {
    return new Date(value).toLocaleString(localeTag(lang), {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return value;
  }
}

export default function TasksPanel({ active }: { active: boolean }) {
  const { lang, t } = useAdminI18n();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [runsFor, setRunsFor] = useState<string | null>(null);
  const [runs, setRuns] = useState<TaskRun[]>([]);
  const [runsLoading, setRunsLoading] = useState(false);
  /** id задачи, для которой открыта модалка деталей; null — модалка закрыта. */
  const [infoTaskId, setInfoTaskId] = useState<string | null>(null);

  // Поля формы.
  const [name, setName] = useState('');
  const [agentId, setAgentId] = useState('');
  const [type, setType] = useState<TaskType>('seo-audit');
  const [schedule, setSchedule] = useState<TaskSchedule>('manual');
  const [enabled, setEnabled] = useState(true);
  const [topic, setTopic] = useState('');
  const [count, setCount] = useState(1);
  const [paths, setPaths] = useState('');
  const [urls, setUrls] = useState('');
  const [notes, setNotes] = useState('');
  const [instruction, setInstruction] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    const result = await fetchAdminTasks();
    if (result.ok) {
      setTasks(result.tasks);
      setAgents(result.agents);
      setAgentId((current) => current || result.agents[0]?.id || '');
      setLoaded(true);
    } else {
      setError(result.error);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    if (!active || loaded) return;
    let cancelled = false;
    // Начальную загрузку делаем без синхронного setState: правило
    // react-hooks/set-state-in-effect запрещает его в теле эффекта.
    void fetchAdminTasks().then((result) => {
      if (cancelled) return;
      if (result.ok) {
        setTasks(result.tasks);
        setAgents(result.agents);
        setAgentId((current) => current || result.agents[0]?.id || '');
        setLoaded(true);
      } else {
        setError(result.error);
      }
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [active, loaded]);

  const agentName = useMemo(() => {
    const map = new Map(agents.map((agent) => [agent.id, agent.name]));
    return (id: string) => map.get(id) || '—';
  }, [agents]);

  // Модалка деталей живёт на данных списка: открываем по id, чтобы после
  // удаления задачи окно закрылось само, а данные не оказались устаревшими.
  const infoTask = infoTaskId ? (tasks.find((task) => task.id === infoTaskId) ?? null) : null;
  const infoAgent = infoTask
    ? (agents.find((agent) => agent.id === infoTask.agentId) ?? null)
    : null;

  function resetForm() {
    setName('');
    setType('seo-audit');
    setSchedule('manual');
    setEnabled(true);
    setTopic('');
    setCount(1);
    setPaths('');
    setUrls('');
    setNotes('');
    setInstruction('');
    setFormError('');
  }

  function buildConfig(): Record<string, unknown> {
    switch (type) {
      case 'content-draft':
        return { topic, audience: 'компании Тбилиси', count };
      case 'seo-audit':
        return {
          paths: paths
            .split(/[\n,]/)
            .map((item) => item.trim())
            .filter(Boolean),
        };
      case 'competitor-research':
        return {
          urls: urls.split(/[\n,]/).map((item) => item.trim()).filter(Boolean),
          notes,
        };
      case 'education-sync':
        // Порог проверки по умолчанию — 90 дней (educationSyncConfigSchema).
        return { maxAgeDays: 90 };
      case 'manual':
        return { instruction };
      default:
        return {};
    }
  }

  async function handleCreate() {
    setFormError('');
    if (name.trim().length < 3) {
      setFormError(t.tasks.nameError);
      return;
    }
    if (!agentId) {
      setFormError(t.tasks.agentError);
      return;
    }

    setSaving(true);
    const result = await createAdminTask({ name: name.trim(), agentId, type, schedule, enabled, config: buildConfig() });
    setSaving(false);

    if (!result.ok) {
      setFormError(t.errors.map(result.error));
      return;
    }
    setShowForm(false);
    resetForm();
    await load();
  }

  async function handleToggle(task: Task) {
    setBusyId(task.id);
    const result = await updateAdminTask(task.id, { enabled: !task.enabled });
    setBusyId(null);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setTasks((rows) => rows.map((row) => (row.id === task.id ? result.task : row)));
  }

  async function handleRun(task: Task) {
    setBusyId(task.id);
    setError('');
    const result = await runAdminTask(task.id);
    setBusyId(null);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    await load();
    setRunsFor(task.id);
    await loadRuns(task.id);
  }

  async function loadRuns(taskId: string) {
    setRunsLoading(true);
    const result = await fetchAdminTaskRuns(taskId);
    setRunsLoading(false);
    if (result.ok) {
      setRuns(result.runs);
    } else {
      setError(result.error);
    }
  }

  async function handleHistory(task: Task) {
    if (runsFor === task.id) {
      setRunsFor(null);
      return;
    }
    setRunsFor(task.id);
    await loadRuns(task.id);
  }

  async function handleDelete(task: Task) {
    if (!window.confirm(t.tasks.confirmDelete(task.name))) return;
    setBusyId(task.id);
    const result = await deleteAdminTask(task.id);
    setBusyId(null);
    if (!result.ok) {
      setError(result.error || t.tasks.deleteError);
      return;
    }
    setTasks((rows) => rows.filter((row) => row.id !== task.id));
  }

  return (
    <section aria-labelledby="admin-heading-tasks">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="admin-heading-tasks" className="text-[17px] font-semibold tracking-[-0.4px] text-agentos-ink">
            {t.tasks.heading}
          </h2>
          <p className="mt-1 max-w-[640px] text-[12.5px] leading-[1.6] text-agentos-muted">
            {t.tasks.subtitle}
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setShowForm((value) => !value);
            setFormError('');
          }}
          className="inline-flex h-9 items-center gap-1.5 rounded-control bg-agentos-ink px-3.5 text-[12px] font-medium text-white transition-opacity hover:opacity-85"
        >
          {showForm ? <X size={14} aria-hidden="true" /> : <Plus size={14} aria-hidden="true" />}
          {showForm ? t.common.close : t.tasks.newTask}
        </button>
      </div>

      {error && (
        <p role="alert" className="mb-4 rounded-control border border-agentos-down/30 bg-agentos-down/5 px-3 py-2 text-[12.5px] text-agentos-down">
          {t.errors.map(error)}
        </p>
      )}

      {showForm && (
        <div className="mb-5 rounded-[8px] border border-agentos-line bg-agentos-card p-4 sm:p-5">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-[12px] text-agentos-muted">
              {t.tasks.formName}
              <input
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder={t.tasks.namePlaceholder}
                className="mt-1 h-9 w-full rounded-control border border-agentos-line bg-agentos-bg px-3 text-[13px] text-agentos-ink outline-none focus:border-agentos-ink"
              />
            </label>
            <label className="block text-[12px] text-agentos-muted">
              {t.tasks.agent}
              <select
                value={agentId}
                onChange={(event) => setAgentId(event.target.value)}
                className="mt-1 h-9 w-full rounded-control border border-agentos-line bg-agentos-bg px-3 text-[13px] text-agentos-ink outline-none focus:border-agentos-ink"
              >
                {agents.map((agent) => (
                  <option key={agent.id} value={agent.id}>
                    {agent.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-[12px] text-agentos-muted">
              {t.tasks.type}
              <select
                value={type}
                onChange={(event) => setType(event.target.value as TaskType)}
                className="mt-1 h-9 w-full rounded-control border border-agentos-line bg-agentos-bg px-3 text-[13px] text-agentos-ink outline-none focus:border-agentos-ink"
              >
                {TYPES.map((item) => (
                  <option key={item} value={item}>
                    {t.tasks.typeNames[item]}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-[12px] text-agentos-muted">
              {t.tasks.schedule}
              <select
                value={schedule}
                onChange={(event) => setSchedule(event.target.value as TaskSchedule)}
                className="mt-1 h-9 w-full rounded-control border border-agentos-line bg-agentos-bg px-3 text-[13px] text-agentos-ink outline-none focus:border-agentos-ink"
              >
                {SCHEDULES.map((item) => (
                  <option key={item} value={item}>
                    {t.tasks.scheduleNames[item]}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="mt-3">
            {type === 'content-draft' && (
              <div className="grid gap-3 sm:grid-cols-[1fr_120px]">
                <label className="block text-[12px] text-agentos-muted">
                  {t.tasks.topic}
                  <input
                    value={topic}
                    onChange={(event) => setTopic(event.target.value)}
                    placeholder={t.tasks.topicPlaceholder}
                    className="mt-1 h-9 w-full rounded-control border border-agentos-line bg-agentos-bg px-3 text-[13px] text-agentos-ink outline-none focus:border-agentos-ink"
                  />
                </label>
                <label className="block text-[12px] text-agentos-muted">
                  {t.tasks.drafts}
                  <input
                    type="number"
                    min={1}
                    max={5}
                    value={count}
                    onChange={(event) => setCount(Number(event.target.value) || 1)}
                    className="mt-1 h-9 w-full rounded-control border border-agentos-line bg-agentos-bg px-3 text-[13px] text-agentos-ink outline-none focus:border-agentos-ink"
                  />
                </label>
              </div>
            )}
            {type === 'seo-audit' && (
              <label className="block text-[12px] text-agentos-muted">
                {t.tasks.paths}
                <textarea
                  value={paths}
                  onChange={(event) => setPaths(event.target.value)}
                  rows={2}
                  placeholder={t.tasks.pathsPlaceholder}
                  className="mt-1 w-full rounded-control border border-agentos-line bg-agentos-bg px-3 py-2 text-[13px] text-agentos-ink outline-none focus:border-agentos-ink"
                />
              </label>
            )}
            {type === 'competitor-research' && (
              <div className="grid gap-3">
                <label className="block text-[12px] text-agentos-muted">
                  {t.tasks.urls}
                  <textarea
                    value={urls}
                    onChange={(event) => setUrls(event.target.value)}
                    rows={2}
                    placeholder="https://selarti.com"
                    className="mt-1 w-full rounded-control border border-agentos-line bg-agentos-bg px-3 py-2 text-[13px] text-agentos-ink outline-none focus:border-agentos-ink"
                  />
                </label>
                <label className="block text-[12px] text-agentos-muted">
                  {t.tasks.notes}
                  <textarea
                    value={notes}
                    onChange={(event) => setNotes(event.target.value)}
                    rows={3}
                    placeholder={t.tasks.notesPlaceholder}
                    className="mt-1 w-full rounded-control border border-agentos-line bg-agentos-bg px-3 py-2 text-[13px] text-agentos-ink outline-none focus:border-agentos-ink"
                  />
                </label>
              </div>
            )}
            {type === 'manual' && (
              <label className="block text-[12px] text-agentos-muted">
                {t.tasks.instruction}
                <textarea
                  value={instruction}
                  onChange={(event) => setInstruction(event.target.value)}
                  rows={3}
                  placeholder={t.tasks.instructionPlaceholder}
                  className="mt-1 w-full rounded-control border border-agentos-line bg-agentos-bg px-3 py-2 text-[13px] text-agentos-ink outline-none focus:border-agentos-ink"
                />
              </label>
            )}
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 text-[12px] text-agentos-muted">
              <input
                type="checkbox"
                checked={enabled}
                onChange={(event) => setEnabled(event.target.checked)}
                className="h-3.5 w-3.5 accent-[var(--agentos-ink)]"
              />
              {t.tasks.enabled}
            </label>
            <div className="flex items-center gap-2">
              {formError && <span className="text-[12px] text-agentos-down">{formError}</span>}
              <button
                type="button"
                onClick={handleCreate}
                disabled={saving}
                className="inline-flex h-9 items-center gap-1.5 rounded-control bg-agentos-ink px-3.5 text-[12px] font-medium text-white transition-opacity hover:opacity-85 disabled:opacity-50"
              >
                {saving && <ThinkingOrb state="working" size={20} label="Загрузка" />}
                {t.tasks.create}
              </button>
            </div>
          </div>
        </div>
      )}

      {loading ? (
        <p className="inline-flex items-center gap-2 py-8 text-[13px] text-agentos-muted">
          <ThinkingOrb state="working" size={20} label="Загрузка" /> {t.tasks.loading}
        </p>
      ) : tasks.length === 0 ? (
        <div className="rounded-[8px] border border-agentos-line bg-agentos-card px-5 py-10 text-center">
          <p className="text-[13px] text-agentos-muted">{t.tasks.empty}</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-[8px] border border-agentos-line bg-agentos-card">
          {/*
            table-fixed держит колонки стабильными, поэтому `truncate` в первой
            колонке реально обрезает длинное название, а не распирает строку.
            Менее важные колонки прячем на узких экранах; на совсем маленьких
            остаётся горизонтальный скролл (overflow-x-auto выше).
          */}
          <table className="w-full min-w-[360px] table-fixed border-collapse text-left text-[12.5px] sm:min-w-[600px]">
            <thead>
              <tr className="border-b border-agentos-line text-[11px] uppercase tracking-[0.06em] text-agentos-subtle">
                <th className="px-3 py-2.5 font-medium sm:px-4">{t.tasks.thTask}</th>
                <th className="hidden w-[150px] px-4 py-2.5 font-medium md:table-cell">{t.tasks.thAgent}</th>
                <th className="hidden w-[130px] px-4 py-2.5 font-medium sm:table-cell">{t.tasks.thSchedule}</th>
                <th className="hidden w-[104px] px-4 py-2.5 font-medium lg:table-cell">{t.tasks.thStatus}</th>
                <th className="w-[184px] px-3 py-2.5 text-right font-medium sm:w-[244px] sm:px-4">
                  {t.tasks.thActions}
                </th>
              </tr>
            </thead>
            <tbody>
              {tasks.map((task) => (
                <TaskRow
                  key={task.id}
                  task={task}
                  agentName={agentName(task.agentId)}
                  busy={busyId === task.id}
                  runsOpen={runsFor === task.id}
                  runs={runsFor === task.id ? runs : []}
                  runsLoading={runsFor === task.id && runsLoading}
                  lang={lang}
                  t={t}
                  onRun={() => void handleRun(task)}
                  onToggle={() => void handleToggle(task)}
                  onHistory={() => void handleHistory(task)}
                  onDelete={() => void handleDelete(task)}
                  onInfo={() => setInfoTaskId(task.id)}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}

      <TaskInfoModal
        task={infoTask}
        agent={infoAgent}
        onClose={() => setInfoTaskId(null)}
      />
    </section>
  );
}

function TaskRow({
  task,
  agentName,
  busy,
  runsOpen,
  runs,
  runsLoading,
  lang,
  t,
  onRun,
  onToggle,
  onHistory,
  onDelete,
  onInfo,
}: {
  task: Task;
  agentName: string;
  busy: boolean;
  runsOpen: boolean;
  runs: TaskRun[];
  runsLoading: boolean;
  lang: Language;
  t: AdminMessages;
  onRun: () => void;
  onToggle: () => void;
  onHistory: () => void;
  onDelete: () => void;
  onInfo: () => void;
}) {
  return (
    <>
      <tr className="border-b border-agentos-line/70 align-middle last:border-b-0">
        <td className="px-3 py-2.5 sm:px-4">
          <div className="flex min-w-0 items-center gap-1.5">
            {/* truncate = overflow-hidden + text-ellipsis + whitespace-nowrap. */}
            <p className="min-w-0 truncate font-medium text-agentos-ink" title={task.name}>
              {task.name}
            </p>
            <button
              type="button"
              onClick={onInfo}
              aria-label={`${t.tasks.infoTitle}: ${task.name}`}
              aria-haspopup="dialog"
              title={t.tasks.infoTitle}
              className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-agentos-faint transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
            >
              <Info size={13} strokeWidth={1.9} aria-hidden="true" />
            </button>
          </div>
        </td>
        <td className="hidden px-4 py-2.5 md:table-cell">
          <span className="block truncate text-agentos-muted" title={agentName}>
            {agentName}
          </span>
        </td>
        <td className="hidden px-4 py-2.5 sm:table-cell">
          <span className="inline-flex items-center whitespace-nowrap rounded-full border border-agentos-line bg-agentos-bg px-2 py-0.5 text-[11px] text-agentos-muted">
            {t.tasks.scheduleNames[task.schedule]}
          </span>
        </td>
        <td className="hidden px-4 py-2.5 lg:table-cell">
          <span
            className={`inline-flex items-center whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] ${statusClass(
              task.enabled ? 'success' : 'idle',
            )}`}
          >
            {task.enabled ? t.tasks.enabledBadge : t.tasks.disabledBadge}
          </span>
        </td>
        <td className="px-3 py-2.5 sm:px-4">
          <div className="flex items-center justify-end gap-1.5">
            <button
              type="button"
              onClick={onRun}
              disabled={busy}
              title={t.tasks.runNowTitle}
              aria-label={t.tasks.run}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-[5px] border border-agentos-line px-0 text-[11.5px] text-agentos-ink transition-colors hover:bg-agentos-soft disabled:opacity-50 sm:w-auto sm:px-2"
            >
              {busy ? <ThinkingOrb state="working" size={20} label="Загрузка" /> : <Play size={12} aria-hidden="true" />}
              <span className="hidden sm:inline">{t.tasks.run}</span>
            </button>
            <button
              type="button"
              onClick={onToggle}
              disabled={busy}
              title={task.enabled ? t.tasks.disable : t.tasks.enable}
              aria-label={task.enabled ? t.tasks.disable : t.tasks.enable}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[5px] border border-agentos-line text-agentos-muted transition-colors hover:bg-agentos-soft disabled:opacity-50"
            >
              <Power size={12} aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={onHistory}
              title={t.tasks.history}
              aria-label={t.tasks.history}
              aria-expanded={runsOpen}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[5px] border border-agentos-line text-agentos-muted transition-colors hover:bg-agentos-soft"
            >
              {runsOpen ? <ChevronUp size={12} aria-hidden="true" /> : <History size={12} aria-hidden="true" />}
            </button>
            <button
              type="button"
              onClick={onDelete}
              disabled={busy}
              title={t.tasks.delete}
              aria-label={t.tasks.delete}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[5px] border border-agentos-line text-agentos-muted transition-colors hover:bg-agentos-down/10 hover:text-agentos-down disabled:opacity-50"
            >
              <Trash2 size={12} aria-hidden="true" />
            </button>
          </div>
        </td>
      </tr>
      {runsOpen && (
        <tr className="border-b border-agentos-line/70 bg-agentos-bg/60 last:border-b-0">
          <td colSpan={5} className="px-4 py-3">
            {runsLoading ? (
              <p className="inline-flex items-center gap-2 text-[12px] text-agentos-muted">
                <ThinkingOrb state="working" size={20} label="Загрузка" /> {t.tasks.runsLoading}
              </p>
            ) : runs.length === 0 ? (
              <p className="text-[12px] text-agentos-muted">{t.tasks.noRuns}</p>
            ) : (
              <ul className="space-y-3">
                {runs.map((run) => (
                  <li key={run.id} className="rounded-control border border-agentos-line bg-agentos-card p-3">
                    <div className="flex flex-wrap items-center gap-2 text-[11.5px] text-agentos-muted">
                      <span className={`inline-flex items-center rounded-full border px-2 py-0.5 ${statusClass(run.status)}`}>
                        {t.tasks.runStatuses[run.status]}
                      </span>
                      <span>{formatDate(run.startedAt, lang, t)}</span>
                      <span>·</span>
                      <span>{t.tasks.triggers[run.triggeredBy]}</span>
                      <ChevronDown size={12} className="ml-auto text-agentos-faint" aria-hidden="true" />
                    </div>
                    {run.summary && <p className="mt-1.5 text-[12.5px] text-agentos-ink">{run.summary}</p>}
                    {run.error && <p className="mt-1 text-[12px] text-agentos-down">{run.error}</p>}
                    {run.resultMd && (
                      <details className="mt-2">
                        <summary className="cursor-pointer text-[12px] text-agentos-muted hover:text-agentos-ink">
                          {t.tasks.showResult}
                        </summary>
                        <div
                          className="mt-2 max-h-[420px] overflow-y-auto rounded-control border border-agentos-line bg-agentos-bg p-3"
                          dangerouslySetInnerHTML={{ __html: markdownToHtml(run.resultMd) }}
                        />
                      </details>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </td>
        </tr>
      )}
    </>
  );
}
