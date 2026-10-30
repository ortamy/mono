/**
 * The hero visual: a faux agent-runtime console rendered entirely with markup
 * and CSS — no images, no canvas. It shows the exact promise of the page
 * (a workflow executing against live tools) instead of a generic illustration.
 *
 * Decorative by design: the copy above already carries the message, so the
 * whole block is hidden from assistive tech.
 */

interface TraceLine {
  mark: '→' | '✓';
  tone: 'run' | 'ok' | 'tool';
  name: string;
  arg: string;
  time: string;
  /** Counts towards the "N tools" footer. */
  tool?: boolean;
  /** Tool call rendered as a nested step under the intent. */
  nested?: boolean;
}

const TRACE: TraceLine[] = [
  { mark: '→', tone: 'run', name: 'intake.message', arg: 'Thu 14:30 · free?', time: '0.02s' },
  { mark: '✓', tone: 'ok', name: 'intent.classify', arg: 'booking.create', time: '0.14s' },
  { mark: '→', tone: 'tool', name: 'supabase.slots.lock', arg: 'slot 8f2a…c1', time: '0.31s', tool: true, nested: true },
  { mark: '→', tone: 'tool', name: 'calendar.create_event', arg: '2026-11-05 14:30', time: '0.22s', tool: true, nested: true },
  { mark: '✓', tone: 'ok', name: 'telegram.send_pass', arg: '#A-1183 · QR', time: '0.18s', tool: true },
  { mark: '✓', tone: 'ok', name: 'crm.upsert_contact', arg: 'patient.synced', time: '0.09s', tool: true },
];

/** Totals are derived from the trace so the footer can never contradict it. */
const TOTAL_SECONDS = TRACE.reduce((sum, line) => sum + Number.parseFloat(line.time), 0).toFixed(2);
const TOOL_COUNT = TRACE.filter((line) => line.tool).length;

const JSON_ROWS = [
  { key: 'status', value: '"confirmed"', tone: 'str' },
  { key: 'slot', value: '"Thu 14:30"', tone: 'str' },
  { key: 'contact', value: '"crm.synced"', tone: 'str' },
  { key: 'double_booking', value: 'false', tone: 'bool' },
  { key: 'guardrails', value: '"on"', tone: 'str' },
] as const;

const CHIPS = ['SUPABASE', 'CRM', 'TELEGRAM', 'ICS'];

export default function HeroConsole() {
  return (
    <div className="ag-console-wrap" aria-hidden="true">
      <div className="ag-console-glow" />

      <svg className="ag-net" viewBox="0 0 1000 520" fill="none">
        <defs>
          <linearGradient id="ag-net-gradient" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#8B5CF6" stopOpacity="0" />
            <stop offset="45%" stopColor="#8B5CF6" stopOpacity="0.55" />
            <stop offset="100%" stopColor="#3B82F6" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d="M30 96 C 180 60, 280 150, 430 210" />
        <path d="M60 420 C 220 470, 300 360, 470 330" />
        <path d="M720 90 C 820 130, 860 220, 940 280" />
        <path d="M640 440 C 760 430, 820 380, 930 400" />
        <circle cx="30" cy="96" r="3" />
        <circle cx="430" cy="210" r="2.5" />
        <circle cx="60" cy="420" r="2.5" />
        <circle cx="470" cy="330" r="3" />
        <circle cx="720" cy="90" r="2.5" />
        <circle cx="940" cy="280" r="3" />
        <circle cx="640" cy="440" r="2.5" />
        <circle cx="930" cy="400" r="2.5" />
      </svg>

      <div className="ag-console">
        <div className="ag-console-head">
          <div className="flex min-w-0 items-center gap-3">
            <span className="ag-win-dots">
              <i />
              <i />
              <i />
            </span>
            <span className="ag-mono truncate text-[10px] text-white/60">agent://booking-runtime</span>
          </div>
          <span className="ag-live">
            <span className="ag-live-dot" />
            LIVE
          </span>
        </div>

        <div className="ag-console-tabs">
          <span className="is-active">TRACE</span>
          <span>TOOLS</span>
          <span>PAYLOAD</span>
        </div>

        <div className="ag-console-body">
          <div className="ag-log">
            {TRACE.map((line) => (
              <div
                key={line.name}
                className={['ag-log-row', line.nested ? 'ag-log-row--tool' : ''].filter(Boolean).join(' ')}
              >
                <span className={`ag-log-ico ag-log-ico--${line.tone}`}>{line.mark}</span>
                <span className="ag-log-name">{line.name}</span>
                <span className="ag-log-arg">{line.arg}</span>
                <span className="ag-log-time">{line.time}</span>
              </div>
            ))}

            <div className="ag-progress">
              <span />
            </div>
            <div className="ag-log-foot">
              <span>workflow complete</span>
              <span>{`${TOTAL_SECONDS}s · ${TRACE.length} steps · ${TOOL_COUNT} tools`}</span>
            </div>
          </div>

          <div className="ag-json">
            <div className="ag-json-head">
              <span>tool_result.json</span>
              <span className="ag-json-status">200 OK</span>
            </div>
            <div className="ag-json-row">
              <span className="ag-json-brace">{'{'}</span>
            </div>
            {JSON_ROWS.map((row, index) => (
              <div key={row.key} className="ag-json-row pl-3">
                <span className="ag-json-key">{`"${row.key}"`}</span>
                <span className="ag-json-brace">: </span>
                <span className={row.tone === 'bool' ? 'ag-json-bool' : 'ag-json-str'}>{row.value}</span>
                {index < JSON_ROWS.length - 1 ? <span className="ag-json-brace">,</span> : null}
              </div>
            ))}
            <div className="ag-json-row">
              <span className="ag-json-brace">{'}'}</span>
            </div>
          </div>
        </div>
      </div>

      {CHIPS.map((label, index) => (
        <span key={label} className={`ag-chip ag-chip--${index + 1}`}>
          <span className="ag-chip-dot" />
          {label}
        </span>
      ))}

      <div className="ag-chip-row">
        {CHIPS.map((label) => (
          <span key={label} className="ag-chip">
            <span className="ag-chip-dot" />
            {label}
          </span>
        ))}
      </div>
    </div>
  );
}
