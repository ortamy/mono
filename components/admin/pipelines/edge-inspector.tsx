'use client';

import { Trash2 } from 'lucide-react';
import { useState } from 'react';

import {
  formatWhenValue,
  parseWhenValue,
  type EditorEdge,
} from '@/lib/agents/graph/editor';
import { WHEN_OPS, type WhenOp, type WhenPredicate } from '@/lib/agents/graph/schema';
import { cn } from '@/lib/utils';
import { useAdminI18n } from '../i18n';

const FIELD_CLASS =
  'h-8 w-full rounded-control border border-agentos-line bg-agentos-bg px-2 text-[11.5px] text-agentos-ink placeholder:text-agentos-subtle focus:border-agentos-ink/30 focus:outline-none focus:ring-2 focus:ring-agentos-ink/15';
const LABEL_CLASS = 'block text-[10.5px] font-medium text-agentos-muted';

/**
 * Форма ребра: безусловное или условное.
 *
 * `when` — закрытый контракт `{path, op, value}`. Значение вводится строкой и
 * разбирается в примитив/JSON на blur: так числовые и булевы условия не
 * превращаются в строки. Для `exists` значение не нужно и поле скрыто.
 */
export default function EdgeInspector({
  edge,
  onChange,
  onDelete,
}: {
  edge: EditorEdge;
  onChange: (when: WhenPredicate | undefined) => void;
  onDelete: () => void;
}) {
  const { t } = useAdminI18n();
  const copy = t.pipelines.edge;
  const when = edge.data.when;
  const [valueDraft, setValueDraft] = useState(formatWhenValue(when?.value));

  const conditional = Boolean(when);
  const op: WhenOp = when?.op ?? 'eq';

  const commitValue = () => {
    if (!when) return;
    onChange({ ...when, value: parseWhenValue(valueDraft) });
  };

  const update = (patch: Partial<WhenPredicate>) => {
    if (!when) return;
    const next: WhenPredicate = { ...when, ...patch };
    if (next.op === 'exists') delete next.value;
    onChange(next);
  };

  return (
    <section
      aria-labelledby="admin-pipelines-edge"
      className="rounded-agentos border border-agentos-line bg-agentos-card"
    >
      <div className="flex items-center justify-between gap-2 border-b border-agentos-line px-3 py-2.5">
        <h3 id="admin-pipelines-edge" className="text-[12px] font-medium text-agentos-ink">
          {copy.title}
        </h3>
        <span className="font-mono text-[9px] text-agentos-subtle">
          {edge.source} → {edge.target}
        </span>
      </div>

      <div className="space-y-2.5 p-3">
        <div className="grid grid-cols-2 gap-2 text-[10.5px]">
          <div className="min-w-0">
            <p className={LABEL_CLASS}>{copy.fromLabel}</p>
            <p className="mt-0.5 truncate rounded-control border border-agentos-line bg-agentos-soft px-2 py-1 font-mono text-[10px] text-agentos-muted">
              {edge.source}
            </p>
          </div>
          <div className="min-w-0">
            <p className={LABEL_CLASS}>{copy.toLabel}</p>
            <p className="mt-0.5 truncate rounded-control border border-agentos-line bg-agentos-soft px-2 py-1 font-mono text-[10px] text-agentos-muted">
              {edge.target}
            </p>
          </div>
        </div>

        <label className="flex items-center gap-2 text-[11.5px] text-agentos-ink">
          <input
            type="checkbox"
            checked={conditional}
            onChange={(event) => {
              if (event.target.checked) {
                setValueDraft('error');
                onChange({ path: 'status', op: 'eq', value: 'error' });
              } else {
                setValueDraft('');
                onChange(undefined);
              }
            }}
            className="h-3.5 w-3.5 rounded border-agentos-line text-agentos-ink focus:ring-agentos-ink/30"
          />
          {copy.conditional}
        </label>

        {when ? (
          <>
            <label className="block">
              <span className={LABEL_CLASS}>{copy.pathLabel}</span>
              <input
                value={when.path}
                onChange={(event) => update({ path: event.target.value })}
                placeholder={copy.pathPlaceholder}
                className={cn(FIELD_CLASS, 'mt-1 font-mono')}
              />
            </label>

            <label className="block">
              <span className={LABEL_CLASS}>{copy.opLabel}</span>
              <select
                value={op}
                onChange={(event) => {
                  const nextOp = event.target.value as WhenOp;
                  if (nextOp === 'exists') setValueDraft('');
                  update({ op: nextOp });
                }}
                className={cn(FIELD_CLASS, 'mt-1 font-mono')}
              >
                {WHEN_OPS.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </label>

            {op === 'exists' ? (
              <p className="text-[9.5px] leading-[1.45] text-agentos-subtle">{copy.existsHint}</p>
            ) : (
              <label className="block">
                <span className={LABEL_CLASS}>{copy.valueLabel}</span>
                <input
                  value={valueDraft}
                  onChange={(event) => setValueDraft(event.target.value)}
                  onBlur={commitValue}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault();
                      commitValue();
                    }
                  }}
                  placeholder={copy.valuePlaceholder}
                  className={cn(FIELD_CLASS, 'mt-1 font-mono')}
                />
                <span className="mt-1 block text-[9.5px] leading-[1.45] text-agentos-subtle">
                  {copy.valueHint}
                </span>
              </label>
            )}
          </>
        ) : null}

        <div className="pt-0.5">
          <button
            type="button"
            onClick={() => {
              if (window.confirm(copy.deleteConfirm)) onDelete();
            }}
            className="inline-flex h-7 items-center gap-1 rounded-control border border-agentos-line px-2 text-[10.5px] font-medium text-agentos-muted transition-colors hover:border-agentos-downLine hover:text-agentos-down"
          >
            <Trash2 size={12} strokeWidth={1.9} aria-hidden="true" />
            {copy.delete}
          </button>
        </div>
      </div>
    </section>
  );
}
