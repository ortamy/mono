'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import {
  DEV_MODE_MAX_LOG,
  DEV_MODE_STREAM_PATH,
  pendingProposals,
  type DevConnection,
  type DevLogEntry,
  type DevPreviewFocus,
  type DevProposal,
  type DevRunPlan,
  type DevStatusSnapshot,
  type DevStreamSource,
  type DevSystemStatus,
} from '@/lib/admin/dev-mode';
import {
  approveAdminOrchestration,
  decideAdminDevModeProposal,
  fetchAdminDevModeProposals,
  fetchAdminMigrationStatus,
  fetchAdminMetrics,
  orchestrateAdminAgents,
  rejectAdminOrchestration,
} from '@/lib/admin/client';
import { useAdminI18n } from './i18n';
import DevModeDrawer from './dev-mode-drawer';
import DevModePill from './dev-mode-pill';
import { useAdminSettings } from '@/lib/admin/settings';

/**
 * Провайдер Developer Mode.
 *
 * Стоит в `app/admin/(panel)/layout.tsx` — выше страниц, но ниже `AdminGate`:
 * соединение и журнал переживают переход между вкладками и не открываются
 * анонимно. Поток поднимается на монтировании, а не при первом раскрытии:
 * свёрнутая пилюля показывает живой шаг и состояние связи, поэтому сворачивание
 * листа не должно останавливать EventSource.
 *
 * Кто чем владеет:
 *   • провайдер — состояние, поток, буфер строк, решения, горячая клавиша,
 *     а также единственное состояние поверхности: `isMinimized`;
 *   • `dev-mode-pill.tsx` — свёрнутая пилюля (не модальная);
 *   • `dev-mode-drawer.tsx` — полный лист (Radix Dialog);
 *   • `dev-mode-preview.tsx` — iframe и оверлей.
 * Поэтому закрытие листа не рвёт поток, а повторное открытие показывает историю.
 *
 * Отказы: EventSource не сообщает HTTP-статус, поэтому 401 ловит первый
 * HTTP-запрос (`/dev-mode/proposals`), а три подряд ошибки потока переводят лист
 * в режим опроса — на статическом экспорте SSE-роутов нет вовсе.
 */

function parseJson<T>(event: MessageEvent): T | null {
  try {
    return JSON.parse(String(event.data)) as T;
  } catch {
    return null;
  }
}

export default function DevModeProvider({ children }: { children: React.ReactNode }) {
  const { t } = useAdminI18n();
  // Личные настройки: мастер-выключатель режима и «живой MRR». Стор общий с
  // панелью «Настройки», поэтому переключатель там гасит островок сразу.
  const settings = useAdminSettings();

  // Одно состояние поверхности вместо `open` + `isMinimized`: два булевых
  // флага допускали бы «свёрнут, но открыт» и гонку двух setState.
  // По умолчанию свёрнуто: админка загружается с пилюлей, а не с листом.
  const [isMinimized, setIsMinimized] = useState(true);
  // Пауза потока — отдельный флаг: она не меняет поверхность, только приём
  // событий. Иначе «пауза» и «свёрнуто» слились бы в одно и путались.
  const [paused, setPaused] = useState(false);
  const [connection, setConnection] = useState<DevConnection>('idle');
  const [source, setSource] = useState<DevStreamSource>('demo');
  const [status, setStatus] = useState<DevStatusSnapshot | null>(null);
  const [entries, setEntries] = useState<DevLogEntry[]>([]);
  const [proposals, setProposals] = useState<DevProposal[]>([]);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [focus, setFocus] = useState<DevPreviewFocus | null>(null);
  // Пакет M: запуск плана из шторки. План живёт на клиенте только до решения —
  // сервер уже сохранил сессию как `awaiting_approval`.
  const [planning, setPlanning] = useState(false);
  const [plan, setPlan] = useState<DevRunPlan | null>(null);
  const [deciding, setDeciding] = useState(false);
  const [runError, setRunError] = useState('');
  const [composerToken, setComposerToken] = useState(0);
  // Куда прокрутить лист после клика по иконке капсулы: { section, at } вместо
  // простого флага, чтобы повторный клик по той же иконке снова срабатывал.
  const [sectionFocus, setSectionFocus] = useState<{ section: 'stream' | 'hitl'; at: number } | null>(null);
  // Узкий экран = lite-лист: без потока и превью, только запуск и HITL.
  // Определяется после монтирования, чтобы серверный рендер совпал с клиентским.
  const [isNarrow, setIsNarrow] = useState(false);
  // Системные статусы для HUD: MRR, платные клиенты, пульс и режим хранилища.
  // Один запрос метрик на монтирование (и раз в минуту при «живом MRR»).
  const [system, setSystem] = useState<DevSystemStatus | null>(null);
  // Сколько миграций из репозитория не применено: `null` — проверить не удалось.
  // Раньше это был баннер на каждой странице, теперь — точка в островке.
  const [migrationsPending, setMigrationsPending] = useState<number | null>(null);

  const tRef = useRef(t);
  useEffect(() => {
    tRef.current = t;
  }, [t]);

  const esRef = useRef<EventSource | null>(null);
  const pollRef = useRef<number | null>(null);
  const failuresRef = useRef(0);

  const pushEntry = useCallback((entry: DevLogEntry) => {
    setEntries((prev) => {
      const next = [...prev, entry];
      return next.length > DEV_MODE_MAX_LOG ? next.slice(next.length - DEV_MODE_MAX_LOG) : next;
    });
  }, []);

  const stopPolling = useCallback(() => {
    if (pollRef.current !== null) {
      window.clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }, []);

  const refreshProposals = useCallback(async () => {
    const result = await fetchAdminDevModeProposals();
    if (!result.ok) {
      // 401 — единственный отказ, который нельзя показать как «попробуйте ещё»:
      // кука админки живёт 12 часов и могла истечь, пока лист был закрыт.
      if (result.status === 401) setError(tRef.current.devMode.errors.auth);
      else if (!result.unavailable) setError(result.error || tRef.current.devMode.errors.load);
      return;
    }
    setProposals(result.proposals);
  }, []);

  const startPolling = useCallback(() => {
    if (pollRef.current !== null) return;
    pollRef.current = window.setInterval(() => {
      void refreshProposals();
    }, 8000);
  }, [refreshProposals]);

  const openStream = useCallback(() => {
    if (esRef.current) return;
    if (typeof window === 'undefined' || typeof EventSource === 'undefined') {
      setConnection('offline');
      return;
    }

    failuresRef.current = 0;
    setConnection('connecting');

    const stream = new EventSource(DEV_MODE_STREAM_PATH);
    esRef.current = stream;

    stream.addEventListener('open', () => {
      failuresRef.current = 0;
      setConnection('live');
      stopPolling();
    });

    stream.addEventListener('status', (event: MessageEvent) => {
      const snapshot = parseJson<DevStatusSnapshot>(event);
      if (!snapshot) return;
      setStatus(snapshot);
      setSource(snapshot.source);
      setConnection('live');
    });

    stream.addEventListener('proposals', (event: MessageEvent) => {
      const payload = parseJson<DevProposal[]>(event);
      if (payload) setProposals(payload);
    });

    stream.addEventListener('log', (event: MessageEvent) => {
      const entry = parseJson<DevLogEntry>(event);
      if (entry) pushEntry(entry);
    });

    stream.addEventListener('error', () => {
      failuresRef.current += 1;
      if (failuresRef.current < 3) {
        setConnection('connecting');
        return;
      }

      // Три ошибки подряд — не «моргание сети»: закрываем EventSource (иначе он
      // переподключается вечно и грузит роут) и живём на опросе.
      setConnection('offline');
      setError(tRef.current.devMode.errors.stream);
      stream.close();
      esRef.current = null;
      startPolling();
    });
  }, [pushEntry, startPolling, stopPolling]);

  const decide = useCallback(
    (proposal: DevProposal, decision: 'approve' | 'reject') => {
      void (async () => {
        setPendingId(proposal.id);
        setError('');

        const result = await decideAdminDevModeProposal(proposal.id, decision, proposal.version);
        setPendingId(null);

        if (!result.ok) {
          if (result.status === 409) {
            setError(tRef.current.devMode.hitl.stale);
            void refreshProposals();
          } else {
            setError(result.error || tRef.current.devMode.errors.decision);
          }
          return;
        }

        setProposals((prev) =>
          prev.map((item) => (item.id === result.proposal.id ? result.proposal : item)),
        );

        // Одобрение — это «применить в превью», а не изменить сайт: лист
        // переезжает на элемент и показывает призрачный текст правки.
        if (decision === 'approve') {
          setFocus({
            id: result.proposal.id,
            selector: result.proposal.selector,
            after: result.proposal.after,
            path: result.proposal.targetPath,
          });
        }
      })();
    },
    [refreshProposals],
  );

  const selectProposal = useCallback((proposal: DevProposal) => {
    setFocus({
      id: proposal.id,
      selector: proposal.selector,
      after: proposal.after,
      path: proposal.targetPath,
    });
  }, []);

  const clearLog = useCallback(() => {
    setEntries([]);
  }, []);

  const togglePause = useCallback(() => {
    setPaused((value) => !value);
  }, []);

  /**
   * Перезапуск потока. Нужен после одобрения плана: SSE резолвит сессию один раз
   * при открытии, поэтому уже исполняемую сессию он увидит только после
   * переподключения.
   */
  const restartStream = useCallback(() => {
    esRef.current?.close();
    esRef.current = null;
    stopPolling();
    openStream();
  }, [openStream, stopPolling]);

  /** Пакет M: цель → план (сервер сохраняет сессию в `awaiting_approval`). */
  const runGoal = useCallback((raw: string) => {
    const goal = raw.trim();
    if (goal.length < 3) {
      setRunError(tRef.current.devMode.run.goalTooShort);
      return;
    }

    setPlanning(true);
    setRunError('');

    void (async () => {
      const result = await orchestrateAdminAgents(goal);
      setPlanning(false);

      if (!result.ok) {
        setRunError(result.error || tRef.current.devMode.run.failed);
        return;
      }

      setPlan({
        sessionId: result.session.id,
        goal: result.session.goal,
        steps: result.session.plan.steps.length,
        impact: result.session.forecast.impact,
        status: result.session.status,
      });
    })();
  }, []);

  /** Решение по плану: тот же серверный гейт, что в модалке вкладки «Агенты». */
  const decideRun = useCallback(
    (decision: 'approve' | 'reject') => {
      if (!plan) return;

      setDeciding(true);
      setRunError('');

      void (async () => {
        const result =
          decision === 'approve'
            ? await approveAdminOrchestration(plan.sessionId)
            : await rejectAdminOrchestration(plan.sessionId);
        setDeciding(false);

        if (!result.ok) {
          setRunError(result.error || tRef.current.devMode.run.decisionFailed);
          return;
        }

        setPlan(null);
        if (decision === 'approve') restartStream();
      })();
    },
    [plan, restartStream],
  );

  /** Кнопка «Промпт» на капсуле: раскрыть лист и сфокусировать поле цели. */
  const openComposer = useCallback(() => {
    setIsMinimized(false);
    setComposerToken((value) => value + 1);
  }, []);

  /** Открыть лист и прокрутить к нужному блоку (поток или решения). */
  const openSection = useCallback((section: 'stream' | 'hitl') => {
    setSectionFocus({ section, at: Date.now() });
    setIsMinimized(false);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia('(max-width: 1023px)');
    const update = () => setIsNarrow(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  /**
   * Проверка миграций — один раз на монтирование: схема БД меняется только
   * вместе с деплоем. Статус нужен островку (красная точка), а не баннеру.
   */
  useEffect(() => {
    if (!settings.devModeEnabled) return;

    let cancelled = false;
    void (async () => {
      const result = await fetchAdminMigrationStatus();
      if (cancelled) return;
      if (!result.ok) {
        setMigrationsPending(null);
        return;
      }
      setMigrationsPending(result.status.ok ? result.status.missing.length : null);
    })();

    return () => {
      cancelled = true;
    };
  }, [settings.devModeEnabled]);

  // Поток не зависит от видимости листа: свёрнутая пилюля показывает живой шаг,
  // поэтому EventSource поднимается на монтировании провайдера. Провайдер стоит
  // в (panel)/layout и переживает переключение вкладок, значит collapse не рвёт
  // соединение — иначе после каждого сворачивания поток начинался бы заново.
  useEffect(() => {
    void refreshProposals();
  }, [refreshProposals]);

  /**
   * MRR для островка. «Живой» режим — минута и возврат на вкладку: сумма меняется
   * при оплатах, а держать вечный интервал на скрытой вкладке незачем.
   */
  useEffect(() => {
    if (!settings.devModeEnabled) return;

    let cancelled = false;
    const load = async () => {
      const result = await fetchAdminMetrics();
      if (cancelled || !result.ok) return;
      const metrics = result.metrics;
      setSystem({
        storageMode: metrics.storageMode,
        mrr: metrics.kpi.mrr.current,
        paidClients: metrics.kpi.paidClients.current,
        paidTarget: metrics.kpi.paidClients.target,
        health: metrics.health.score,
      });
    };

    void load();

    if (!settings.liveMrr) {
      return () => {
        cancelled = true;
      };
    }

    const timer = window.setInterval(() => {
      void load();
    }, 60_000);

    const onVisibility = () => {
      if (document.visibilityState === 'visible') void load();
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [settings.devModeEnabled, settings.liveMrr]);

  // Пауза потока: закрываем сокет и опрос, ставим связь в «idle». Это не
  // косметика — на мобильном постоянный SSE греет батарею, а шумный лог мешает
  // читать. Пока пауза включена, новые события не приходят; resume поднимает
  // поток заново (проект состояния не теряет — буфер лежит в провайдере).
  useEffect(() => {
    if (!paused && settings.devModeEnabled) {
      openStream();
      return;
    }

    esRef.current?.close();
    esRef.current = null;
    stopPolling();
    setConnection('idle');
  }, [openStream, paused, settings.devModeEnabled, stopPolling]);

  // Закрытие вкладки/переход на серверную страницу — гасим сокет и таймер.
  useEffect(() => {
    return () => {
      esRef.current?.close();
      esRef.current = null;
      stopPolling();
    };
  }, [stopPolling]);

  // Cmd/Ctrl+K. Реагируем только вне полей ввода: в админке есть поиск и
  // текстовые поля, и перехватывать там сочетание нельзя.
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'k') return;

      const target = event.target as HTMLElement | null;
      if (target) {
        const tag = target.tagName;
        if (target.isContentEditable || tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      }

      event.preventDefault();
      setIsMinimized((value) => !value);
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Что показать на свёрнутой капсуле: сколько решений ждёт человек и есть ли
  // среди них критичное. Считаем здесь, а не в пилюле: провайдер и так владеет
  // предложениями, пилюля остаётся представлением.
  const pending = pendingProposals(proposals);
  const pendingCount = pending.length;
  const hasCriticalPending = pending.some((proposal) => proposal.severity === 'critical');

  // Мастер-выключатель: островок и лист не рендерятся, поток уже закрыт эффектом
  // выше. Все хуки отработаны — ранний return стоит после useEffect.
  if (!settings.devModeEnabled) {
    return <>{children}</>;
  }

  return (
    <>
      {children}

      <DevModePill
        visible={isMinimized}
        connection={connection}
        agentsRunning={status?.agentNames.length ?? 0}
        system={system}
        migrationsPending={migrationsPending}
        pendingCount={pendingCount}
        hasCritical={hasCriticalPending}
        paused={paused}
        onExpand={() => setIsMinimized(false)}
        onOpenStream={() => openSection('stream')}
        onOpenDecisions={() => openSection('hitl')}
        onCompose={openComposer}
      />

      <DevModeDrawer
        open={!isMinimized}
        onClose={() => setIsMinimized(true)}
        onMinimize={() => setIsMinimized(true)}
        paused={paused}
        onTogglePause={togglePause}
        lite={isNarrow}
        system={system}
        migrationsPending={migrationsPending}
        focusSection={sectionFocus}
        planning={planning}
        plan={plan}
        deciding={deciding}
        runError={runError}
        composerToken={composerToken}
        onCompose={openComposer}
        onRunGoal={runGoal}
        onDecideRun={decideRun}
        connection={connection}
        source={source}
        status={status}
        entries={entries}
        proposals={proposals}
        pendingId={pendingId}
        error={error}
        focus={focus}
        onClearLog={clearLog}
        onSelectProposal={selectProposal}
        onDecide={decide}
      />
    </>
  );
}
