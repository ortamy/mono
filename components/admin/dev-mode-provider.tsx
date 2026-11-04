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
  type DevSessionControlSnapshot,
  type DevSessionState,
  type DevStatusSnapshot,
  type DevStreamSource,
  type DevSurface,
  type DevSystemStatus,
} from '@/lib/admin/dev-mode';
import {
  approveAdminOrchestration,
  decideAdminDevModeProposal,
  fetchAdminDevModeProposals,
  fetchAdminDevSessionState,
  fetchAdminMigrationStatus,
  fetchAdminMetrics,
  orchestrateAdminAgents,
  pauseAdminDevSession,
  rejectAdminOrchestration,
  resumeAdminDevSession,
  stopAdminDevSession,
} from '@/lib/admin/client';
import { updateAdminSettings, useAdminSettings } from '@/lib/admin/settings';
import { useAdminI18n } from './i18n';
import DevModeHitlModal from './dev-mode-hitl-modal';
import DevModePreviewModal from './dev-mode-preview-modal';
import DevModeRunModal from './dev-mode-run-modal';
import DevModeStreamModal from './dev-mode-stream-modal';
import DevModePill from './dev-mode-pill';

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

  // Единственная поверхность: null — капсула, иначе одна из четырёх модалок.
  // Одна за раз — поэтому фокус-ловушки не накладываются, а Esc закрывает.
  const [surface, setSurface] = useState<DevSurface | null>(null);
  // По умолчанию на паузе: SSE не открывается, пока не нажмут Play. Метрики и
  // миграции при этом грузятся — это отдельные дешёвые запросы.
  const [paused, setPaused] = useState(true);
  // Контроль исполнения на сервере: IDLE/RUNNING/PAUSING/PAUSED/STOPPED/ERROR.
  const [control, setControl] = useState<DevSessionControlSnapshot | null>(null);
  const [sessionStatus, setSessionStatus] = useState<string | null>(null);
  // Пока идёт запрос pause/resume/stop — кнопки не врут «успех» заранее.
  const [transportPending, setTransportPending] = useState(false);
  const [transportError, setTransportError] = useState('');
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
  // Каждое открытие «Запуска» фокусирует поле цели: после Play/⏻ пользователь
  // не должен искать, куда печатать.
  const [runFocusToken, setRunFocusToken] = useState(0);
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
      if (snapshot.control) setControl(snapshot.control);
      setConnection('live');
    });

    // Отдельное событие контроля: пауза приходит от сервера, а не из статуса
    // сессии (PAUSING/PAUSED в enum сессии нет).
    stream.addEventListener('state_change', (event: MessageEvent) => {
      const next = parseJson<DevSessionControlSnapshot>(event);
      if (next) setControl(next);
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

  /** Открыть одну из четырёх модалок; повторный вызов той же — просто открывает. */
  const openSurface = useCallback((next: DevSurface) => {
    if (next === 'run') setRunFocusToken((value) => value + 1);
    setSurface(next);
  }, []);

  const closeSurface = useCallback(() => {
    setSurface(null);
  }, []);

  const selectProposal = useCallback((proposal: DevProposal) => {
    setFocus({
      id: proposal.id,
      selector: proposal.selector,
      after: proposal.after,
      path: proposal.targetPath,
    });
  }, []);

  /** «Показать» из HITL: фокус на элементе и сразу модалка превью. */
  const locateProposal = useCallback(
    (proposal: DevProposal) => {
      selectProposal(proposal);
      openSurface('preview');
    },
    [openSurface, selectProposal],
  );

  const clearLog = useCallback(() => {
    setEntries([]);
  }, []);

  /**
   * Транспорт: пауза/продолжение/стоп реального исполнения.
   *
   * Никаких оптимистичных «успехов»: состояние берём из ответа сервера, а при
   * ошибке показываем её и остаёмся на фактическом контроле (если сервер его
   * прислал — используем его, он точнее нашего).
   */
  const applyTransport = useCallback(
    async (action: 'pause' | 'resume' | 'stop'): Promise<DevSessionControlSnapshot | null> => {
      setTransportPending(true);
      setTransportError('');

      const result =
        action === 'pause'
          ? await pauseAdminDevSession()
          : action === 'resume'
            ? await resumeAdminDevSession()
            : await stopAdminDevSession();

      setTransportPending(false);

      if (!result.ok) {
        if (result.control) setControl(result.control);
        setTransportError(result.error || tRef.current.devMode.errors.transport);
        return null;
      }

      setControl(result.control);
      return result.control;
    },
    [],
  );

  /**
   * Умный Play/Pause:
   *   RUNNING/PAUSING → пауза (PAUSING покажет спиннер, пока шаг дорабатывает);
   *   PAUSED → resume и подъём потока;
   *   ждёт одобрения → модалка «Нужно решение»;
   *   иначе (IDLE/STOPPED/ERROR) → «Запуск».
   * SSE остаётся закрытым до resume/одобрения: пауза по умолчанию — это тишина.
   */
  const handlePlayPause = useCallback(() => {
    if (transportPending) return;
    const state = control?.state ?? 'IDLE';

    if (state === 'RUNNING' || state === 'PAUSING') {
      void applyTransport('pause');
      return;
    }

    if (state === 'PAUSED') {
      void (async () => {
        const next = await applyTransport('resume');
        if (next) setPaused(false);
      })();
      return;
    }

    if (sessionStatus === 'awaiting_approval') openSurface('hitl');
    else openSurface('run');
  }, [applyTransport, control, openSurface, sessionStatus, transportPending]);

  const handleStopRun = useCallback(() => {
    if (transportPending) return;
    void applyTransport('stop');
  }, [applyTransport, transportPending]);

  /** ⏻ — выключить Developer Mode целиком (настройка переживает перезагрузку). */
  const disableDevMode = useCallback(() => {
    setSurface(null);
    updateAdminSettings({ devModeEnabled: false });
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
        if (decision === 'approve') {
          // Одобрение плана — это и есть «Play» пайплайна: поднимаем поток,
          // иначе капсула узнала бы о старте только по опросу. И сразу ведём
          // человека к шагам, а не оставляем его в форме запуска.
          setPaused(false);
          restartStream();
          setSurface('stream');
        }
      })();
    },
    [plan, restartStream],
  );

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

  /**
   * Один GET контроля на монтирование даже при `paused = true`: пайплайн мог
   * быть запущен из вкладки «Агенты», пока капсула молчала. SSE при этом не
   * открывается — поток живёт только по Play.
   */
  useEffect(() => {
    if (!settings.devModeEnabled) return;

    let cancelled = false;
    void (async () => {
      const result = await fetchAdminDevSessionState();
      if (cancelled || !result.ok) return;
      setControl(result.control);
      setSessionStatus(result.sessionStatus ?? null);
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
      // Cmd/Ctrl+K — быстрый доступ к «Потоку»; повторное нажатие закрывает.
      setSurface((current) => (current === 'stream' ? null : 'stream'));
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

  // Мастер-выключатель: островок и модалки не рендерятся, поток уже закрыт
  // эффектом выше. Все хуки отработаны — ранний return после useEffect.
  if (!settings.devModeEnabled) {
    return <>{children}</>;
  }

  return (
    <>
      {children}

      <DevModePill
        visible={surface === null}
        connection={connection}
        agentsRunning={status?.agentNames.length ?? 0}
        system={system}
        migrationsPending={migrationsPending}
        pendingCount={pendingCount}
        hasCritical={hasCriticalPending}
        paused={paused}
        modalOpen={surface !== null}
        control={control}
        transportPending={transportPending}
        transportError={transportError}
        steps={status?.steps ?? []}
        onPlayPause={handlePlayPause}
        onPower={disableDevMode}
        onOpenStream={() => openSurface('stream')}
        onOpenDecisions={() => openSurface('hitl')}
        onOpenPreview={() => openSurface('preview')}
        onCompose={() => openSurface('run')}
      />

      {/*
        Четыре поверхности вместо одного листа. HITL/Запуск/Превью пока
        заглушки: оболочка и стейт-машина рабочие, содержимое переедет
        следующими шагами.
      */}
      <DevModeStreamModal
        open={surface === 'stream'}
        onClose={closeSurface}
        connection={connection}
        status={status}
        entries={entries}
        paused={paused}
        system={system}
        migrationsPending={migrationsPending}
        control={control}
        transportPending={transportPending}
        transportError={transportError}
        onPlayPause={handlePlayPause}
        onStop={handleStopRun}
        onClearLog={clearLog}
        onOpenRun={() => openSurface('run')}
      />
      <DevModeHitlModal
        open={surface === 'hitl'}
        onClose={closeSurface}
        proposals={pending}
        pendingId={pendingId}
        error={error}
        onDecide={decide}
        onLocate={locateProposal}
      />
      <DevModeRunModal
        open={surface === 'run'}
        onClose={closeSurface}
        planning={planning}
        plan={plan}
        deciding={deciding}
        error={runError}
        focusToken={runFocusToken}
        onRun={runGoal}
        onDecide={decideRun}
      />
      <DevModePreviewModal open={surface === 'preview'} onClose={closeSurface} focus={focus} />
    </>
  );
}
