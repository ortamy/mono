'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  History,
  Loader2,
  Play,
  Plus,
  Power,
  Trash2,
  X,
} from 'lucide-react';

import {
  createAdminTask,
  deleteAdminTask,
  fetchAdminTasks,
  fetchAdminTaskRuns,
  runAdminTask,
  updateAdminTask,
} from '@/lib/admin/client';
import type { Agent, Task, TaskRun, TaskSchedule, TaskType } from '@/lib/agents/types';
import { scheduleLabel } from '@/lib/agents/schedule';
import { markdownToHtml } from '@/lib/markdown';

const TYPE_LABEL: Record<TaskType, string> = {
  'content-draft': 'Черновик статьи',
  'seo-audit': 'SEO-аудит',
  'link-check': 'Проверка ссылок',
  'competitor-research': 'Разведка конкурентов',
  manual: 'Ручная задача',
};

const TYPES: TaskType[] = ['content-draft', 'seo-audit', 'link-check', 'competitor-research', 'manual'];
const SCHEDULES: TaskSchedule[] = ['manual', 'nightly', 'weekly'];

function statusClass(status: TaskRun['status'] | 'idle'): string {
  if (status === 'success') return 'border-agentos-up/30 bg-agentos-up/5 text-agentos-upText';
  if (status === 'failed' || status === 'timeout') return 'border-agentos-down/30 bg-agentos-down/5 text-agentos-down';
  if (status === 'running' || status === 'queued') return 'border-agentos-ink/20 bg-agentos-soft text-agentos-ink';
  return 'border-agentos-line bg-agentos-card text-agentos-muted';
}

function formatDate(value: string | null): string {
  if (!value) return '—';
  try {
    return new Date(value).toLocaleString('ru-RU', {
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
        return { topic, audience: 'клиники и отели Тбилиси', count };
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
      case 'manual':
        return { instruction };
      default:
        return {};
    }
  }

  async function handleCreate() {
    setFormError('');
    if (name.trim().length < 3) {
      setFormError('Название — минимум 3 символа');
      return;
    }
    if (!agentId) {
      setFormError('Выберите агента');
      return;
    }

    setSaving(true);
    const result = await createAdminTask({ name: name.trim(), agentId, type, schedule, enabled, config: buildConfig() });
    setSaving(false);

    if (!result.ok) {
      setFormError(result.error);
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
    if (!window.confirm(`Удалить задачу «${task.name}» и всю её историю?`)) return;
    setBusyId(task.id);
    const result = await deleteAdminTask(task.id);
    setBusyId(null);
    if (!result.ok) {
      setError(result.error || 'Не удалось удалить');
      return;
    }
    setTasks((rows) => rows.filter((row) => row.id !== task.id));
  }

  return (
    <section aria-labelledby="admin-heading-tasks">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="admin-heading-tasks" className="text-[17px] font-semibold tracking-[-0.4px] text-agentos-ink">
            Задачи агентов
          </h2>
          <p className="mt-1 max-w-[640px] text-[12.5px] leading-[1.6] text-agentos-muted">
            Расписание, ручной запуск и история. Результат каждой задачи сохраняется в карточке выполнения.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setShowForm((value) => !value);
            setFormError('');
          }}
          className="inline-flex h-9 items-center gap-1.5 rounded-[6px] bg-agentos-ink px-3.5 text-[12px] font-medium text-white transition-opacity hover:opacity-85"
        >
          {showForm ? <X size={14} aria-hidden="true" /> : <Plus size={14} aria-hidden="true" />}
          {showForm ? 'Закрыть' : 'Новая задача'}
        </button>
      </div>

      {error && (
        <p role="alert" className="mb-4 rounded-[6px] border border-agentos-down/30 bg-agentos-down/5 px-3 py-2 text-[12.5px] text-agentos-down">
          {error}
        </p>
      )}

      {showForm && (
        <div className="mb-5 rounded-[8px] border border-agentos-line bg-agentos-card p-4 sm:p-5">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-[12px] text-agentos-muted">
              Название
              <input
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Ночной SEO-аудит"
                className="mt-1 h-9 w-full rounded-[6px] border border-agentos-line bg-agentos-bg px-3 text-[13px] text-agentos-ink outline-none focus:border-agentos-ink"
              />
            </label>
            <label className="block text-[12px] text-agentos-muted">
              Агент
              <select
                value={agentId}
                onChange={(event) => setAgentId(event.target.value)}
                className="mt-1 h-9 w-full rounded-[6px] border border-agentos-line bg-agentos-bg px-3 text-[13px] text-agentos-ink outline-none focus:border-agentos-ink"
              >
                {agents.map((agent) => (
                  <option key={agent.id} value={agent.id}>
                    {agent.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-[12px] text-agentos-muted">
              Тип
              <select
                value={type}
                onChange={(event) => setType(event.target.value as TaskType)}
                className="mt-1 h-9 w-full rounded-[6px] border border-agentos-line bg-agentos-bg px-3 text-[13px] text-agentos-ink outline-none focus:border-agentos-ink"
              >
                {TYPES.map((item) => (
                  <option key={item} value={item}>
                    {TYPE_LABEL[item]}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-[12px] text-agentos-muted">
              Расписание
              <select
                value={schedule}
                onChange={(event) => setSchedule(event.target.value as TaskSchedule)}
                className="mt-1 h-9 w-full rounded-[6px] border border-agentos-line bg-agentos-bg px-3 text-[13px] text-agentos-ink outline-none focus:border-agentos-ink"
              >
                {SCHEDULES.map((item) => (
                  <option key={item} value={item}>
                    {scheduleLabel(item)}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="mt-3">
            {type === 'content-draft' && (
              <div className="grid gap-3 sm:grid-cols-[1fr_120px]">
                <label className="block text-[12px] text-agentos-muted">
                  Тема
                  <input
                    value={topic}
                    onChange={(event) => setTopic(event.target.value)}
                    placeholder="Почему клиника теряет пациентов ночью"
                    className="mt-1 h-9 w-full rounded-[6px] border border-agentos-line bg-agentos-bg px-3 text-[13px] text-agentos-ink outline-none focus:border-agentos-ink"
                  />
                </label>
                <label className="block text-[12px] text-agentos-muted">
                  Черновиков
                  <input
                    type="number"
                    min={1}
                    max={5}
                    value={count}
                    onChange={(event) => setCount(Number(event.target.value) || 1)}
                    className="mt-1 h-9 w-full rounded-[6px] border border-agentos-line bg-agentos-bg px-3 text-[13px] text-agentos-ink outline-none focus:border-agentos-ink"
                  />
                </label>
              </div>
            )}
            {type === 'seo-audit' && (
              <label className="block text-[12px] text-agentos-muted">
                Маршруты (пусто — все страницы app/)
                <textarea
                  value={paths}
                  onChange={(event) => setPaths(event.target.value)}
                  rows={2}
                  placeholder="/, /web, /agents"
                  className="mt-1 w-full rounded-[6px] border border-agentos-line bg-agentos-bg px-3 py-2 text-[13px] text-agentos-ink outline-none focus:border-agentos-ink"
                />
              </label>
            )}
            {type === 'competitor-research' && (
              <div className="grid gap-3">
                <label className="block text-[12px] text-agentos-muted">
                  URL конкурентов (по одному в строке)
                  <textarea
                    value={urls}
                    onChange={(event) => setUrls(event.target.value)}
                    rows={2}
                    placeholder="https://selarti.com"
                    className="mt-1 w-full rounded-[6px] border border-agentos-line bg-agentos-bg px-3 py-2 text-[13px] text-agentos-ink outline-none focus:border-agentos-ink"
                  />
                </label>
                <label className="block text-[12px] text-agentos-muted">
                  Заметки
                  <textarea
                    value={notes}
                    onChange={(event) => setNotes(event.target.value)}
                    rows={3}
                    placeholder="Что уже известно: цены, фичи, слабые места"
                    className="mt-1 w-full rounded-[6px] border border-agentos-line bg-agentos-bg px-3 py-2 text-[13px] text-agentos-ink outline-none focus:border-agentos-ink"
                  />
                </label>
              </div>
            )}
            {type === 'manual' && (
              <label className="block text-[12px] text-agentos-muted">
                Инструкция
                <textarea
                  value={instruction}
                  onChange={(event) => setInstruction(event.target.value)}
                  rows={3}
                  placeholder="Что нужно сделать и как понять, что готово"
                  className="mt-1 w-full rounded-[6px] border border-agentos-line bg-agentos-bg px-3 py-2 text-[13px] text-agentos-ink outline-none focus:border-agentos-ink"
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
              Включена
            </label>
            <div className="flex items-center gap-2">
              {formError && <span className="text-[12px] text-agentos-down">{formError}</span>}
              <button
                type="button"
                onClick={handleCreate}
                disabled={saving}
                className="inline-flex h-9 items-center gap-1.5 rounded-[6px] bg-agentos-ink px-3.5 text-[12px] font-medium text-white transition-opacity hover:opacity-85 disabled:opacity-50"
              >
                {saving && <Loader2 size={13} className="animate-spin" aria-hidden="true" />}
                Создать
              </button>
            </div>
          </div>
        </div>
      )}

      {loading ? (
        <p className="inline-flex items-center gap-2 py-8 text-[13px] text-agentos-muted">
          <Loader2 size={14} className="animate-spin" aria-hidden="true" /> Загружаем задачи…
        </p>
      ) : tasks.length === 0 ? (
        <div className="rounded-[8px] border border-agentos-line bg-agentos-card px-5 py-10 text-center">
          <p className="text-[13px] text-agentos-muted">Задач пока нет. Создайте первую — например, SEO-аудит.</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-[8px] border border-agentos-line bg-agentos-card">
          <table className="w-full min-w-[760px] border-collapse text-left text-[12.5px]">
            <thead>
              <tr className="border-b border-agentos-line text-[11px] uppercase tracking-[0.06em] text-agentos-subtle">
                <th className="px-4 py-2.5 font-medium">Задача</th>
                <th className="px-4 py-2.5 font-medium">Агент</th>
                <th className="px-4 py-2.5 font-medium">Расписание</th>
                <th className="px-4 py-2.5 font-medium">Статус</th>
                <th className="px-4 py-2.5 font-medium">Действия</th>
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
                  onRun={() => void handleRun(task)}
                  onToggle={() => void handleToggle(task)}
                  onHistory={() => void handleHistory(task)}
                  onDelete={() => void handleDelete(task)}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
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
  onRun,
  onToggle,
  onHistory,
  onDelete,
}: {
  task: Task;
  agentName: string;
  busy: boolean;
  runsOpen: boolean;
  runs: TaskRun[];
  runsLoading: boolean;
  onRun: () => void;
  onToggle: () => void;
  onHistory: () => void;
  onDelete: () => void;
}) {
  return (
    <>
      <tr className="border-b border-agentos-line/70 align-top last:border-b-0">
        <td className="px-4 py-3">
          <p className="font-medium text-agentos-ink">{task.name}</p>
          <p className="mt-0.5 text-[11.5px] text-agentos-subtle">{TYPE_LABEL[task.type]}</p>
        </td>
        <td className="px-4 py-3 text-agentos-muted">{agentName}</td>
        <td className="px-4 py-3">
          <span className="rounded-full border border-agentos-line bg-agentos-bg px-2 py-0.5 text-[11px] text-agentos-muted">
            {scheduleLabel(task.schedule)}
          </span>
          {task.nextRunAt && (
            <p className="mt-1 text-[11px] text-agentos-faint">след. {formatDate(task.nextRunAt)}</p>
          )}
        </td>
        <td className="px-4 py-3">
          <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] ${statusClass(task.enabled ? 'success' : 'idle')}`}>
            {task.enabled ? 'включена' : 'выключена'}
          </span>
          <p className="mt-1 text-[11px] text-agentos-faint">{formatDate(task.updatedAt)}</p>
        </td>
        <td className="px-4 py-3">
          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={onRun}
              disabled={busy}
              title="Запустить сейчас"
              className="inline-flex h-8 items-center gap-1 rounded-[5px] border border-agentos-line px-2 text-[11.5px] text-agentos-ink transition-colors hover:bg-agentos-soft disabled:opacity-50"
            >
              {busy ? <Loader2 size={12} className="animate-spin" aria-hidden="true" /> : <Play size={12} aria-hidden="true" />}
              Запустить
            </button>
            <button
              type="button"
              onClick={onToggle}
              disabled={busy}
              title={task.enabled ? 'Выключить' : 'Включить'}
              className="inline-flex h-8 w-8 items-center justify-center rounded-[5px] border border-agentos-line text-agentos-muted transition-colors hover:bg-agentos-soft disabled:opacity-50"
            >
              <Power size={12} aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={onHistory}
              title="История"
              aria-expanded={runsOpen}
              className="inline-flex h-8 w-8 items-center justify-center rounded-[5px] border border-agentos-line text-agentos-muted transition-colors hover:bg-agentos-soft"
            >
              {runsOpen ? <ChevronUp size={12} aria-hidden="true" /> : <History size={12} aria-hidden="true" />}
            </button>
            <button
              type="button"
              onClick={onDelete}
              disabled={busy}
              title="Удалить"
              className="inline-flex h-8 w-8 items-center justify-center rounded-[5px] border border-agentos-line text-agentos-muted transition-colors hover:bg-agentos-down/10 hover:text-agentos-down disabled:opacity-50"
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
                <Loader2 size={12} className="animate-spin" aria-hidden="true" /> Загружаем историю…
              </p>
            ) : runs.length === 0 ? (
              <p className="text-[12px] text-agentos-muted">Запусков ещё не было.</p>
            ) : (
              <ul className="space-y-3">
                {runs.map((run) => (
                  <li key={run.id} className="rounded-[6px] border border-agentos-line bg-agentos-card p-3">
                    <div className="flex flex-wrap items-center gap-2 text-[11.5px] text-agentos-muted">
                      <span className={`inline-flex items-center rounded-full border px-2 py-0.5 ${statusClass(run.status)}`}>
                        {run.status}
                      </span>
                      <span>{formatDate(run.startedAt)}</span>
                      <span>·</span>
                      <span>{run.triggeredBy === 'schedule' ? 'по расписанию' : 'вручную'}</span>
                      <ChevronDown size={12} className="ml-auto text-agentos-faint" aria-hidden="true" />
                    </div>
                    {run.summary && <p className="mt-1.5 text-[12.5px] text-agentos-ink">{run.summary}</p>}
                    {run.error && <p className="mt-1 text-[12px] text-agentos-down">{run.error}</p>}
                    {run.resultMd && (
                      <details className="mt-2">
                        <summary className="cursor-pointer text-[12px] text-agentos-muted hover:text-agentos-ink">
                          Показать результат
                        </summary>
                        <div
                          className="mt-2 max-h-[420px] overflow-y-auto rounded-[6px] border border-agentos-line bg-agentos-bg p-3"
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
