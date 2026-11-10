'use client';

import * as Dialog from '@radix-ui/react-dialog';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  ListChecks,
  Play,
  X,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';

import type { AdminMessages } from '@/lib/admin-i18n';
import {
  AEO_AUDITOR_ALIAS,
  AEO_AUDITOR_SLUG,
  OUTREACH_COPYWRITER_SLUG,
  defaultPreflightValues,
  isFieldRequired,
  missingRequiredFields,
  preflightSpecFor,
  toPreflightBrief,
  validatePreflight,
  visibleFields,
  type PreflightErrorCode,
  type PreflightField,
  type PreflightFieldId,
  type PreflightSpec,
  type PreflightValues,
} from '@/lib/agents/preflight';
import {
  AX_DESIGNER_SLUG,
  CRAWLER_SLUG,
  FINANCIAL_ANALYST_SLUG,
  LEAD_DEVELOPER_SLUG,
  PROMPT_ARCHITECT_SLUG,
  REVENUE_SCOUT_SLUG,
  type AgentSummary,
} from '@/lib/agents/types';
import { cn } from '@/lib/utils';

import { ThinkingOrb } from '../ThinkingOrb';
import { useAdminI18n } from '../i18n';
import { AgentGlyph } from './agent-icon';

/**
 * Единая модалка Pre-Flight для всех запусков агента.
 *
 * Компонент не знает ни про один конкретный бриф: поля приходят из
 * `lib/agents/preflight.ts`, а копия — из словаря админки. Это убирает пять
 * почти одинаковых модалок и, главное, не даёт добавить новую роль «одним
 * кликом» мимо контекста.
 *
 * Правила, которые держит диалог:
 *   • только видимые поля валидируются и уходят в бриф;
 *   • `required`/`requiredWhen` блокируют «Запустить» и объясняют, чего не хватает;
 *   • ошибки показываются под полем, фокус уходит на первое невалидное;
 *   • значения — данные, поэтому preview показывает ровно тот блок, который
 *     уйдёт в промпт (без скрытых преобразований).
 *
 * Radix Dialog даёт фокус-трап, Escape и возврат фокуса на кнопку запуска.
 */

interface RoleIntro {
  title: string;
  subtitle: string;
  warning?: string;
  contextHint?: string;
  outcomes?: readonly string[];
  /** Значения, зависящие от языка (отрасль/город по умолчанию и т. п.). */
  defaults?: PreflightValues;
}

interface FieldCopy {
  label: string;
  hint?: string;
  placeholder?: string;
  optionLabels?: Record<string, string>;
  optionHints?: Record<string, string>;
}

function roleIntroFor(slug: string, t: AdminMessages): RoleIntro {
  switch (slug) {
    case REVENUE_SCOUT_SLUG:
      return {
        title: t.agents.revenueScout.title,
        subtitle: t.agents.revenueScout.subtitle,
        warning: t.agents.revenueScout.warning,
        defaults: {
          industry: t.agents.revenueScout.defaultIndustry,
          city: t.agents.revenueScout.defaultCity,
        },
      };
    case LEAD_DEVELOPER_SLUG:
      return {
        title: t.agents.leadDeveloper.title,
        subtitle: t.agents.leadDeveloper.subtitle,
        warning: t.agents.leadDeveloper.warning,
        contextHint: t.agents.leadDeveloper.contextHint,
      };
    case PROMPT_ARCHITECT_SLUG:
      return {
        title: t.agents.promptArchitect.title,
        subtitle: t.agents.promptArchitect.subtitle,
        warning: t.agents.promptArchitect.warning,
        contextHint: t.agents.promptArchitect.contextHint,
      };
    case AX_DESIGNER_SLUG:
      return {
        title: t.agents.axDesigner.title,
        subtitle: t.agents.axDesigner.subtitle,
        warning: t.agents.axDesigner.warning,
      };
    case CRAWLER_SLUG:
      return {
        title: t.agents.crawler.title,
        subtitle: t.agents.crawler.subtitle,
        warning: t.agents.crawler.warning,
        defaults: { query: t.agents.crawler.defaultQuery, limit: '10' },
      };
    case FINANCIAL_ANALYST_SLUG:
      return {
        title: t.agents.preflight.financial.title,
        subtitle: t.agents.preflight.financial.subtitle,
        warning: t.agents.preflight.financial.warning,
        outcomes: t.agents.preflight.financial.outcomes,
      };
    case OUTREACH_COPYWRITER_SLUG:
      return {
        title: t.agents.preflight.outreach.title,
        subtitle: t.agents.preflight.outreach.subtitle,
        warning: t.agents.preflight.outreach.warning,
        outcomes: t.agents.preflight.outreach.outcomes,
      };
    /*
     * AEO-аудитор: в базе слаг `client-aeo-auditor`, короткое имя осталось
     * историческим алиасом. Диалог понимает оба, иначе роль получала бы
     * generic-подтверждение без обязательного сайта.
     */
    case AEO_AUDITOR_SLUG:
    case AEO_AUDITOR_ALIAS:
      return {
        title: t.agents.aeo.runTitle,
        subtitle: t.agents.aeo.description,
        outcomes: [t.agents.aeo.scanning24, t.agents.aeo.competitorsLabel, t.agents.aeo.openReport],
      };
    default:
      return {
        title: t.agents.preflight.generic.title,
        subtitle: t.agents.preflight.generic.subtitle,
      };
  }
}

function fieldCopyFor(
  slug: string,
  field: PreflightField,
  t: AdminMessages,
): FieldCopy {
  switch (field.id) {
    case 'industry':
      return {
        label: t.agents.revenueScout.industryLabel,
        placeholder: t.agents.revenueScout.industryPlaceholder,
      };
    case 'city':
      return {
        label: t.agents.revenueScout.cityLabel,
        placeholder: t.agents.revenueScout.cityPlaceholder,
      };
    case 'icpCount':
      return {
        label: t.agents.revenueScout.icpLabel,
        hint: t.agents.revenueScout.icpHint,
        placeholder: '0',
      };
    case 'note':
      if (slug === FINANCIAL_ANALYST_SLUG) {
        return {
          label: t.agents.preflight.financial.noteLabel,
          placeholder: t.agents.preflight.financial.notePlaceholder,
        };
      }
      if (slug === OUTREACH_COPYWRITER_SLUG) {
        return {
          label: t.agents.preflight.outreach.noteLabel,
          placeholder: t.agents.preflight.outreach.notePlaceholder,
        };
      }
      if (slug === REVENUE_SCOUT_SLUG) {
        return {
          label: t.agents.revenueScout.noteLabel,
          placeholder: t.agents.revenueScout.notePlaceholder,
        };
      }
      return {
        label: t.agents.preflight.generic.noteLabel,
        placeholder: t.agents.preflight.generic.notePlaceholder,
      };
    case 'featureRequest':
      return {
        label: t.agents.leadDeveloper.requestLabel,
        placeholder: t.agents.leadDeveloper.requestPlaceholder,
        hint: t.agents.leadDeveloper.requestHint,
      };
    case 'idea':
      return {
        label: t.agents.promptArchitect.ideaLabel,
        placeholder: t.agents.promptArchitect.ideaPlaceholder,
        hint: t.agents.promptArchitect.ideaHint,
      };
    case 'constraints':
      if (slug === LEAD_DEVELOPER_SLUG) {
        return {
          label: t.agents.leadDeveloper.constraintsLabel,
          placeholder: t.agents.leadDeveloper.constraintsPlaceholder,
          hint: t.agents.leadDeveloper.constraintsHint,
        };
      }
      if (slug === PROMPT_ARCHITECT_SLUG) {
        return {
          label: t.agents.promptArchitect.constraintsLabel,
          placeholder: t.agents.promptArchitect.constraintsPlaceholder,
          hint: t.agents.promptArchitect.constraintsHint,
        };
      }
      return {
        label: t.agents.axDesigner.constraintsLabel,
        placeholder: t.agents.axDesigner.constraintsPlaceholder,
        hint: t.agents.axDesigner.constraintsHint,
      };
    case 'target':
      return {
        label: t.agents.axDesigner.targetLabel,
        placeholder: t.agents.axDesigner.targetPlaceholder,
        hint: t.agents.axDesigner.targetHint,
      };
    case 'mode':
      return {
        label: t.agents.axDesigner.modeLabel,
        optionLabels: Object.fromEntries(
          Object.entries(t.agents.axDesigner.modes).map(([value, item]) => [value, item.label]),
        ),
        optionHints: Object.fromEntries(
          Object.entries(t.agents.axDesigner.modes).map(([value, item]) => [value, item.hint]),
        ),
      };
    case 'task':
      return {
        label: t.agents.axDesigner.taskLabel,
        placeholder: t.agents.axDesigner.taskPlaceholder,
        hint: t.agents.axDesigner.taskHint,
      };
    case 'query':
      return {
        label: t.agents.crawler.queryLabel,
        placeholder: t.agents.crawler.queryPlaceholder,
      };
    case 'limit':
      return {
        label: t.agents.crawler.limitLabel,
        hint: t.agents.crawler.limitHint,
      };
    case 'business':
      return {
        label: t.agents.preflight.financial.businessLabel,
        placeholder: t.agents.preflight.financial.businessPlaceholder,
        hint: t.agents.preflight.financial.businessHint,
      };
    case 'numbers':
      return {
        label: t.agents.preflight.financial.numbersLabel,
        placeholder: t.agents.preflight.financial.numbersPlaceholder,
        hint: t.agents.preflight.financial.numbersHint,
      };
    case 'currency':
      return { label: t.agents.preflight.financial.currencyLabel };
    case 'horizonMonths':
      return {
        label: t.agents.preflight.financial.horizonLabel,
        hint: t.agents.preflight.financial.horizonHint,
      };
    case 'url':
      if (slug === AEO_AUDITOR_SLUG || slug === AEO_AUDITOR_ALIAS) {
        return {
          label: t.agents.aeo.urlLabel,
          placeholder: t.agents.aeo.urlPlaceholder,
          hint: t.agents.aeo.competitorsHint,
        };
      }
      return {
        label: t.agents.preflight.outreach.urlLabel,
        placeholder: t.agents.preflight.outreach.urlPlaceholder,
        hint: t.agents.preflight.outreach.urlHint,
      };
    case 'companyName':
      return {
        label: t.agents.preflight.outreach.companyLabel,
        placeholder: t.agents.preflight.outreach.companyPlaceholder,
        hint: t.agents.preflight.outreach.companyHint,
      };
    case 'competitorUrl':
      return {
        label: t.agents.preflight.outreach.competitorLabel,
        placeholder: t.agents.preflight.outreach.competitorPlaceholder,
        hint: t.agents.preflight.outreach.competitorHint,
      };
    case 'language':
      return {
        label: t.agents.preflight.outreach.languageLabel,
        optionLabels: {
          ru: t.leadManager.locales.ru,
          en: t.leadManager.locales.en,
        },
      };
    case 'audience':
      return {
        label: t.agents.preflight.outreach.audienceLabel,
        placeholder: t.agents.preflight.outreach.audiencePlaceholder,
        hint: t.agents.preflight.outreach.audienceHint,
      };
    case 'competitors':
      return {
        label: t.agents.aeo.competitorsLabel,
        placeholder: t.agents.aeo.competitorsPlaceholder,
        hint: t.agents.aeo.competitorsHint,
      };
    case 'clientLabel':
      return {
        label: t.agents.aeo.clientLabel,
        placeholder: t.agents.aeo.clientPlaceholder,
      };
    default:
      return { label: field.id };
  }
}

function errorTextFor(
  field: PreflightField,
  code: PreflightErrorCode,
  t: AdminMessages,
): string {
  switch (code) {
    case 'required':
      return t.agents.preflight.requiredError;
    case 'min':
      return t.agents.preflight.minError(field.minLength ?? 0);
    case 'max':
      return field.kind === 'number'
        ? t.agents.preflight.numberError(field.min ?? 0, field.max ?? 0)
        : t.agents.preflight.maxError(field.maxLength ?? 0);
    case 'number':
      return t.agents.preflight.numberError(field.min ?? 0, field.max ?? 0);
    case 'url':
      return t.agents.preflight.urlError;
    case 'items':
      return t.agents.preflight.itemsError(field.maxItems ?? 0);
  }
}

function fieldInputId(fieldId: PreflightFieldId): string {
  return `preflight-field-${fieldId}`;
}

function initialValues(spec: PreflightSpec, intro: RoleIntro): PreflightValues {
  return { ...defaultPreflightValues(spec), ...(intro.defaults ?? {}) };
}

export default function PreFlightDialog({
  agent,
  runningId,
  onClose,
  onSubmit,
}: {
  agent: AgentSummary;
  /** id агента, который уже выполняется: блокирует повторный запуск. */
  runningId: string | null;
  onClose: () => void;
  /** Родитель сам решает, на какой роут отправить готовый бриф. */
  onSubmit: (agent: AgentSummary, brief: Record<string, unknown>) => void;
}) {
  const { t } = useAdminI18n();
  const spec = preflightSpecFor(agent.slug);
  const intro = roleIntroFor(agent.slug, t);
  const [values, setValues] = useState<PreflightValues>(() => initialValues(spec, intro));
  const [errors, setErrors] = useState<Partial<Record<PreflightFieldId, PreflightErrorCode>>>({});

  const isRunning = runningId === agent.id;
  const isBlocked = runningId !== null;
  const missing = missingRequiredFields(spec, values);
  const canSubmit = missing.length === 0 && !isBlocked;
  const requiredCount = spec.fields.filter((field) => isFieldRequired(field, values)).length;
  const visible = visibleFields(spec, values);
  const previewLines = visible
    .filter((field) => (values[field.id] ?? '').trim())
    .map((field) => {
      const value = (values[field.id] ?? '').trim();
      return `${fieldCopyFor(agent.slug, field, t).label}: ${value.length > 160 ? `${value.slice(0, 157)}…` : value}`;
    });

  function updateValue(fieldId: PreflightFieldId, value: string) {
    setValues((current) => ({ ...current, [fieldId]: value }));
    setErrors((current) => ({ ...current, [fieldId]: undefined }));
  }

  function focusField(fieldId: PreflightFieldId) {
    if (typeof document === 'undefined') return;
    document.getElementById(fieldInputId(fieldId))?.focus();
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isBlocked) return;

    const result = validatePreflight(spec, values);
    if (!result.ok) {
      setErrors(result.errors);
      const first = Object.keys(result.errors)[0] as PreflightFieldId | undefined;
      if (first) focusField(first);
      return;
    }

    setErrors({});
    onSubmit(agent, toPreflightBrief(spec, values));
  }

  function renderControl(field: PreflightField) {
    const copy = fieldCopyFor(agent.slug, field, t);
    const value = values[field.id] ?? '';
    const error = errors[field.id];
    const describedBy = error
      ? `${fieldInputId(field.id)}-error`
      : copy.hint
        ? `${fieldInputId(field.id)}-hint`
        : undefined;
    const baseClass =
      'mt-1.5 w-full rounded-control border border-agentos-line bg-agentos-bg px-3 text-[13px] text-agentos-ink placeholder:text-agentos-subtle focus:border-agentos-ink/40 focus:outline-none focus:ring-2 focus:ring-agentos-ink/10';

    if (field.kind === 'radio') {
      return (
        <div className="mt-1.5 grid gap-1.5">
          {(field.options ?? []).map((option) => {
            const checked = value === option;
            return (
              <label
                key={option}
                className={cn(
                  'flex cursor-pointer items-start gap-2.5 rounded-control border px-3 py-2 transition-colors',
                  checked
                    ? 'border-agentos-ink/40 bg-agentos-soft'
                    : 'border-agentos-line bg-agentos-bg hover:bg-agentos-soft',
                )}
              >
                <input
                  type="radio"
                  name={field.id}
                  value={option}
                  checked={checked}
                  onChange={() => updateValue(field.id, option)}
                  className="mt-0.5 h-3.5 w-3.5 accent-[var(--agentos-ink)]"
                />
                <span className="min-w-0">
                  <span className="block text-[12px] font-medium text-agentos-ink">
                    {copy.optionLabels?.[option] ?? option}
                  </span>
                  {copy.optionHints?.[option] ? (
                    <span className="mt-0.5 block text-[11px] leading-[1.5] text-agentos-subtle">
                      {copy.optionHints[option]}
                    </span>
                  ) : null}
                </span>
              </label>
            );
          })}
        </div>
      );
    }

    if (field.kind === 'select') {
      return (
        <select
          id={fieldInputId(field.id)}
          value={value}
          onChange={(event) => updateValue(field.id, event.target.value)}
          aria-invalid={Boolean(error)}
          aria-describedby={describedBy}
          className={cn(baseClass, 'h-10')}
        >
          {(field.options ?? []).map((option) => (
            <option key={option} value={option}>
              {copy.optionLabels?.[option] ?? option}
            </option>
          ))}
        </select>
      );
    }

    if (field.kind === 'textarea') {
      return (
        <textarea
          id={fieldInputId(field.id)}
          value={value}
          onChange={(event) => updateValue(field.id, event.target.value)}
          placeholder={copy.placeholder}
          maxLength={field.maxLength}
          rows={field.rows ?? 3}
          aria-invalid={Boolean(error)}
          aria-describedby={describedBy}
          className={cn(baseClass, 'block resize-y py-2.5 text-[12.5px] leading-[1.55]')}
        />
      );
    }

    const isNumber = field.kind === 'number';
    return (
      <input
        id={fieldInputId(field.id)}
        type={field.kind === 'url' ? 'url' : 'text'}
        value={value}
        onChange={(event) => updateValue(field.id, event.target.value)}
        placeholder={copy.placeholder}
        maxLength={field.maxLength}
        inputMode={isNumber ? 'numeric' : field.kind === 'url' ? 'url' : undefined}
        autoComplete={field.kind === 'url' ? 'url' : 'off'}
        spellCheck={false}
        aria-invalid={Boolean(error)}
        aria-describedby={describedBy}
        className={cn(baseClass, 'h-10', isNumber && 'tabular-nums sm:max-w-[200px]')}
      />
    );
  }

  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open && !isBlocked) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-[var(--mono-scrim)] backdrop-blur-[2px]" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 flex max-h-[calc(100dvh_-_2rem)] w-[calc(100vw-2rem)] max-w-[560px] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-agentos border border-agentos-line bg-agentos-card shadow-[0_24px_80px_rgba(10,10,10,0.20)] focus:outline-none">
          <header className="flex items-start justify-between gap-4 border-b border-agentos-line px-5 py-4">
            <div className="flex min-w-0 items-start gap-3">
              <span
                className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] border border-agentos-line bg-agentos-soft text-agentos-ink"
                aria-hidden="true"
              >
                <AgentGlyph slug={agent.slug} size={17} />
              </span>
              <div className="min-w-0">
                <p className="text-[10px] font-medium uppercase tracking-[0.14em] text-agentos-subtle">
                  {t.agents.preflight.eyebrow} · {agent.name}
                </p>
                <Dialog.Title className="mt-1 text-[18px] font-semibold tracking-[-0.4px] text-agentos-ink">
                  {intro.title}
                </Dialog.Title>
                <Dialog.Description className="mt-1 max-w-[420px] text-[12px] leading-[1.55] text-agentos-muted">
                  {intro.subtitle}
                </Dialog.Description>
              </div>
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

          <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col" noValidate>
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
              {intro.warning ? (
                <p className="flex items-start gap-2 rounded-control border border-agentos-warn/40 bg-agentos-warn/5 px-3 py-2 text-[11.5px] leading-[1.55] text-agentos-warn">
                  <AlertTriangle
                    size={14}
                    strokeWidth={1.8}
                    className="mt-0.5 shrink-0"
                    aria-hidden="true"
                  />
                  <span>{intro.warning}</span>
                </p>
              ) : null}

              {intro.contextHint ? (
                <p className="text-[11.5px] leading-[1.55] text-agentos-subtle">
                  {intro.contextHint}
                </p>
              ) : null}

              {visible.map((field) => {
                const copy = fieldCopyFor(agent.slug, field, t);
                const error = errors[field.id];
                const required = isFieldRequired(field, values);
                return (
                  <div key={field.id}>
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <label
                        htmlFor={fieldInputId(field.id)}
                        className="text-[11px] font-medium text-agentos-muted"
                      >
                        {copy.label}
                        {required ? (
                          <span className="ml-0.5 text-agentos-muted" aria-hidden="true">
                            *
                          </span>
                        ) : null}
                      </label>
                      <span className="text-[10px] uppercase tracking-[0.06em] text-agentos-subtle">
                        {required ? t.agents.preflight.required : t.agents.preflight.optional}
                      </span>
                    </div>
                    {renderControl(field)}
                    {copy.hint && !error ? (
                      <p
                        id={`${fieldInputId(field.id)}-hint`}
                        className="mt-1 text-[11px] leading-[1.5] text-agentos-subtle"
                      >
                        {copy.hint}
                      </p>
                    ) : null}
                    {error ? (
                      <p
                        id={`${fieldInputId(field.id)}-error`}
                        role="alert"
                        className="mt-1 text-[11px] leading-[1.5] text-agentos-downText"
                      >
                        {errorTextFor(field, error, t)}
                      </p>
                    ) : null}
                  </div>
                );
              })}

              {intro.outcomes && intro.outcomes.length > 0 ? (
                <div className="rounded-control border border-agentos-line bg-agentos-bg px-3 py-2.5">
                  <p className="flex items-center gap-1.5 text-[11px] font-medium text-agentos-ink">
                    <ListChecks size={13} strokeWidth={1.8} aria-hidden="true" />
                    {t.agents.preflight.outcomesTitle}
                  </p>
                  <ul className="mt-1.5 space-y-1 text-[11.5px] leading-[1.5] text-agentos-muted">
                    {intro.outcomes.map((outcome) => (
                      <li key={outcome} className="flex items-start gap-1.5">
                        <CheckCircle2
                          size={12}
                          strokeWidth={2}
                          className="mt-0.5 shrink-0 text-agentos-upText"
                          aria-hidden="true"
                        />
                        <span>{outcome}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {visible.length > 0 ? (
                <details className="group rounded-control border border-agentos-line bg-agentos-bg">
                  <summary className="flex cursor-pointer list-none items-center gap-1.5 px-3 py-2 text-[11px] font-medium text-agentos-muted marker:content-none">
                    <Eye size={13} strokeWidth={1.8} aria-hidden="true" />
                    {t.agents.preflight.previewTitle}
                  </summary>
                  <div className="border-t border-agentos-line px-3 py-2">
                    <p className="text-[10px] leading-[1.5] text-agentos-subtle">
                      {t.agents.preflight.previewHint}
                    </p>
                    <pre className="mt-1.5 max-h-32 overflow-auto whitespace-pre-wrap break-words font-mono text-[10.5px] leading-[1.5] text-agentos-muted">
                      {previewLines.length > 0 ? previewLines.join('\n') : '—'}
                    </pre>
                  </div>
                </details>
              ) : null}

            </div>

            <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-agentos-line px-5 py-3">
              <p
                id="preflight-status"
                role="status"
                aria-live="polite"
                className={cn(
                  'text-[11px] leading-[1.5]',
                  missing.length > 0 ? 'text-agentos-subtle' : 'text-agentos-upText',
                )}
              >
                {isBlocked
                  ? t.agents.running
                  : missing.length > 0
                    ? t.agents.preflight.remaining(
                        missing.map((field) => fieldCopyFor(agent.slug, field, t).label),
                      )
                    : requiredCount > 0
                      ? t.agents.preflight.ready
                      : null}
              </p>
              <div className="flex items-center gap-2">
                <Dialog.Close asChild>
                  <button
                    type="button"
                    disabled={isBlocked}
                    className="inline-flex h-9 items-center justify-center whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-3 text-[12px] font-medium text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {t.agents.preflight.cancel}
                  </button>
                </Dialog.Close>
                <button
                  type="submit"
                  disabled={!canSubmit}
                  aria-busy={isRunning}
                  aria-describedby={missing.length > 0 ? 'preflight-status' : undefined}
                  className="inline-flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-control bg-agentos-ink px-3.5 text-[12px] font-medium text-agentos-inverseInk transition-colors hover:bg-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isRunning ? (
                    <ThinkingOrb state="working" size={20} label={t.agents.running} />
                  ) : (
                    <Play size={14} strokeWidth={2.2} aria-hidden="true" />
                  )}
                  {t.agents.preflight.submit}
                </button>
              </div>
            </footer>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
