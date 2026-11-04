'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Terminal } from 'lucide-react';

import {
  DEV_MODE_MAX_LOG,
  DEV_MODE_STREAM_PATH,
  type DevConnection,
  type DevLogEntry,
  type DevPreviewFocus,
  type DevProposal,
  type DevStatusSnapshot,
  type DevStreamSource,
} from '@/lib/admin/dev-mode';
import { decideAdminDevModeProposal, fetchAdminDevModeProposals } from '@/lib/admin/client';
import { useAdminI18n } from './i18n';
import DevModeDrawer from './dev-mode-drawer';

/**
 * Провайдер Developer Mode.
 *
 * Стоит в `app/admin/(panel)/layout.tsx` — выше страниц, но ниже `AdminGate`:
 * соединение и журнал переживают переход между вкладками и не открываются
 * анонимно. Подключение ленивое: EventSource создаётся при первом открытии
 * листа, а не на каждом заходе в админку.
 *
 * Кто чем владеет:
 *   • провайдер — состояние, поток, буфер строк, решения, горячая клавиша;
 *   • `dev-mode-drawer.tsx` — только представление;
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

  const [open, setOpen] = useState(false);
  const [connection, setConnection] = useState<DevConnection>('idle');
  const [source, setSource] = useState<DevStreamSource>('demo');
  const [status, setStatus] = useState<DevStatusSnapshot | null>(null);
  const [entries, setEntries] = useState<DevLogEntry[]>([]);
  const [proposals, setProposals] = useState<DevProposal[]>([]);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [focus, setFocus] = useState<DevPreviewFocus | null>(null);

  const tRef = useRef(t);
  useEffect(() => {
    tRef.current = t;
  }, [t]);

  const esRef = useRef<EventSource | null>(null);
  const pollRef = useRef<number | null>(null);
  const failuresRef = useRef(0);
  const initializedRef = useRef(false);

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

  // Первое открытие: снимок предложений + поток. Дальше поток живёт сам.
  useEffect(() => {
    if (!open) return;
    if (!initializedRef.current) {
      initializedRef.current = true;
      void refreshProposals();
    }
    openStream();
  }, [open, openStream, refreshProposals]);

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
      setOpen((value) => !value);
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  return (
    <>
      {children}

      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-expanded={open}
        className="fixed bottom-4 right-4 z-40 inline-flex h-9 items-center gap-2 whitespace-nowrap rounded-full border border-agentos-line bg-agentos-card px-3 text-[12px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
      >
        <Terminal size={15} strokeWidth={1.8} aria-hidden="true" />
        {t.devMode.trigger}
        <span className="rounded-control border border-agentos-line bg-agentos-soft px-1 py-px text-[10px] text-agentos-subtle">
          {t.devMode.shortcut}
        </span>
      </button>

      <DevModeDrawer
        open={open}
        onClose={() => setOpen(false)}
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
