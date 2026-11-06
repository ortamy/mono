'use client';

/**
 * Р­РєСЂР°РЅ СЃСЂР°РІРЅРµРЅРёСЏ В«Р’С‹ vs РљРѕРЅРєСѓСЂРµРЅС‚В» РїРѕСЃР»Рµ РѕРїР»Р°С‚С‹ $49.
 *
 * РљРѕРјРїРѕРЅРµРЅС‚ РЅРµ Р·РЅР°РµС‚, РєР°Рє СЃС‡РёС‚Р°Р»СЃСЏ РѕС‚С‡С‘С‚: РѕРЅ РїРѕР»Р»РёС‚ `/api/competitor-report`
 * РїРѕ РїСѓР±Р»РёС‡РЅРѕРјСѓ С‚РѕРєРµРЅСѓ С‡РµРєР°СѓС‚Р° Рё СЂРёСЃСѓРµС‚ С‚Рѕ, С‡С‚Рѕ РІРµСЂРЅСѓР» СЃРµСЂРІРµСЂ. Р­С‚Рѕ РІР°Р¶РЅРѕ:
 * СЃРєР°РЅ РєРѕРЅРєСѓСЂРµРЅС‚Р° РёРґС‘С‚ РІ С„РѕРЅРµ (`after()` РІ РІРµР±С…СѓРєРµ), Р° GET РµС‰С‘ Рё С‡РёРЅРёС‚ Р·Р°РІРёСЃС€РёР№
 * СЃРєР°РЅ, РїРѕСЌС‚РѕРјСѓ РєР»РёРµРЅС‚Сѓ РґРѕСЃС‚Р°С‚РѕС‡РЅРѕ РїРѕРІС‚РѕСЂСЏС‚СЊ Р·Р°РїСЂРѕСЃ, РїРѕРєР° `scanStatus` РЅРµ СЃС‚Р°РЅРµС‚
 * `completed` РёР»Рё `failed`.
 *
 * РџРѕС‡РµРјСѓ С€Р°Рі СЂРµРєСѓСЂСЃРёРІРЅРѕРіРѕ С‚Р°Р№РјР°СѓС‚Р°, Р° РЅРµ `setInterval`: СЃРєР°РЅ РјРѕР¶РµС‚ Р·Р°РЅСЏС‚СЊ
 * 20вЂ“40 СЃРµРєСѓРЅРґ, Рё РјРµРґР»РµРЅРЅС‹Р№ РѕС‚РІРµС‚ РЅРµ РґРѕР»Р¶РµРЅ РЅР°СЃР»Р°РёРІР°С‚СЊ Р·Р°РїСЂРѕСЃС‹ РґСЂСѓРі РЅР° РґСЂСѓРіР°.
 *
 * РўРµРєСЃС‚С‹ вЂ” `data/competitor-upsell.ts`; Р±РѕР»СЊ Рё С„РёРєСЃ РїСЂРѕР±Р»РµРј вЂ” `AUDIT_CHECK_META`,
 * С‡С‚РѕР±С‹ С„РѕСЂРјСѓР»РёСЂРѕРІРєРё СЃРѕРІРїР°РґР°Р»Рё СЃ Р±РµСЃРїР»Р°С‚РЅС‹Рј Р°СѓРґРёС‚РѕРј.
 */

import { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  ChevronRight,
  Loader2,
  RefreshCw,
  Globe,
} from 'lucide-react';

import {
  AUDIT_CHECK_META,
  type AuditLang,
} from '@/data/ai-audit';
import type { CompetitorUpsellCopy } from '@/data/competitor-upsell';
import type { ComparisonData } from '@/lib/competitor/types';
import { siteLabel } from '@/lib/competitor/url';
import { cn } from '@/lib/utils';

const POLL_INTERVAL_MS = 3000;
const STEP_INTERVAL_MS = 900;

const PRIMARY_CTA =
  'inline-flex h-11 w-full items-center justify-center gap-2 whitespace-nowrap rounded-control bg-agentos-ink px-4 text-ui font-medium text-agentos-inverseInk transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg';

const SECONDARY_CTA =
  'inline-flex h-10 w-full items-center justify-center gap-2 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-4 text-small font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg';

const TERTIARY_TEXT =
  'inline-flex h-9 w-full items-center justify-center rounded-control px-3 text-small text-agentos-muted underline underline-offset-4 transition-colors hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg';

interface ReportPayload {
  ok?: boolean;
  code?: string;
  scanStatus?: 'pending' | 'running' | 'completed' | 'failed';
  competitorUrl?: string;
  competitorScore?: number | null;
  userScore?: number | null;
  comparison?: ComparisonData | null;
}

type ViewState =
  | { status: 'loading' }
  | { status: 'ready'; comparison: ComparisonData }
  | { status: 'failed' };

interface CompetitorResultProps {
  lang: AuditLang;
  copy: CompetitorUpsellCopy;
  /** РџСѓР±Р»РёС‡РЅС‹Р№ С‚РѕРєРµРЅ С‡РµРєР°СѓС‚Р°: РїРѕ РЅРµРјСѓ GET РѕС‚РґР°С‘С‚ СЃС‚Р°С‚СѓСЃ Рё СЃСЂР°РІРЅРµРЅРёРµ. */
  token: string;
  /** URL РєРѕРЅРєСѓСЂРµРЅС‚Р° РёР· С„РѕСЂРјС‹ вЂ” РґР»СЏ РґРѕРјРµРЅР°, РїРѕРєР° СЃРµСЂРІРµСЂ РЅРµ РѕС‚РІРµС‚РёР». */
  competitorUrl: string;
  /** `$49` РІ РїРѕРґРїРёСЃРё В«РџРѕРІС‚РѕСЂРёС‚СЊВ» РЅРµ РЅСѓР¶РµРЅ, РЅРѕ РЅСѓР¶РµРЅ `$199` РІ Р°РїСЃРµР»Р»Рµ. */
  fixPriceLabel: string;
  onFix: () => void;
  onClose: () => void;
}

function LoadingBody({ copy }: { copy: CompetitorUpsellCopy }) {
  const [activeStep, setActiveStep] = useState(0);

  useEffect(() => {
    const last = copy.loadingSteps.length - 1;
    const timer = window.setInterval(() => {
      setActiveStep((current) => (current < last ? current + 1 : current));
    }, STEP_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [copy.loadingSteps.length]);

  return (
    <div role="status" aria-live="polite" className="mx-auto flex w-full max-w-[460px] flex-col items-center py-4 text-center">
      <Loader2
        size={24}
        strokeWidth={1.8}
        className="animate-spin text-agentos-ink motion-reduce:animate-none"
        aria-hidden="true"
      />
      <p className="mt-4 text-ui font-medium text-agentos-ink">{copy.loadingTitle}</p>

      <ol className="mt-5 w-full space-y-2 text-left">
        {copy.loadingSteps.map((step, index) => {
          const done = index < activeStep;
          const current = index === activeStep;
          return (
            <li key={step} className="flex items-center gap-2.5">
              <span
                aria-hidden="true"
                className={cn(
                  'inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border',
                  done && 'border-agentos-ink bg-agentos-ink text-agentos-inverseInk',
                  !done && current && 'border-agentos-ink text-agentos-ink',
                  !done && !current && 'border-agentos-line text-agentos-faint',
                )}
              >
                {done ? (
                  <Check size={16} strokeWidth={2} />
                ) : (
                  <span className="h-1 w-1 rounded-full bg-current" />
                )}
              </span>
              <span className={cn('text-small', done || current ? 'text-agentos-muted' : 'text-agentos-subtle')}>
                {step}
              </span>
            </li>
          );
        })}
      </ol>

      <p className="mt-5 text-meta text-agentos-subtle">{copy.loadingNote}</p>
    </div>
  );
}

/** РћРґРЅР° РїРѕР»РѕСЃР° СЃСЂР°РІРЅРµРЅРёСЏ: РїРѕРґРїРёСЃСЊ, Р±Р°Р»Р» Рё С€РєР°Р»Р°. `null` вЂ” СЃР°Р№С‚ РЅРµ РїСЂРѕС‡РёС‚Р°РЅ. */
function ScoreBar({
  label,
  score,
  tone,
}: {
  label: string;
  score: number | null;
  tone: 'you' | 'competitor';
}) {
  const safe = typeof score === 'number' ? Math.max(0, Math.min(100, score)) : 0;

  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-small text-agentos-muted">{label}</span>
        <span className="font-mono text-ui tabular-nums text-agentos-ink">
          {typeof score === 'number' ? score : 'вЂ”'}
          <span className="text-caption font-normal text-agentos-subtle">/100</span>
        </span>
      </div>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={typeof score === 'number' ? score : undefined}
        className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-agentos-soft"
      >
        <div
          className={cn(
            'h-full rounded-full transition-[width] duration-700 motion-reduce:transition-none',
            tone === 'you' ? 'bg-agentos-ink' : 'bg-agentos-muted',
          )}
          style={{ width: `${safe}%` }}
        />
      </div>
    </div>
  );
}

/** РЎРєР»РѕРЅРµРЅРёРµ РµРґРёРЅРёС†С‹: В«1 Р±Р°Р»Р»В», В«8 Р±Р°Р»Р»РѕРІВ», В«2 Р±Р°Р»Р»Р°В». */
function scoreUnit(lang: AuditLang, value: number): string {
  const n = Math.abs(value);
  if (lang === 'en') return n === 1 ? 'point' : 'points';

  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return 'Р±Р°Р»Р»';
  if (mod10 >= 2 && mod10 <= 4 && !(mod100 >= 12 && mod100 <= 14)) return 'Р±Р°Р»Р»Р°';
  return 'Р±Р°Р»Р»РѕРІ';
}

function deltaHeadline(
  lang: AuditLang,
  copy: CompetitorUpsellCopy,
  comparison: ComparisonData,
): string {
  const delta = comparison.delta;
  if (delta === null || delta === undefined) return copy.resultTitle;
  if (delta === 0) return copy.tie;

  const template = delta > 0 ? copy.leadCompetitor : copy.leadUser;
  return template
    .replace('{delta}', String(Math.abs(delta)))
    .replace('{unit}', scoreUnit(lang, delta));
}

function ReadyBody({
  lang,
  copy,
  comparison,
  competitorUrl,
  fixPriceLabel,
  onFix,
  onClose,
}: {
  lang: AuditLang;
  copy: CompetitorUpsellCopy;
  comparison: ComparisonData;
  competitorUrl: string;
  fixPriceLabel: string;
  onFix: () => void;
  onClose: () => void;
}) {
  const domain = siteLabel(competitorUrl);
  const gaps = comparison.competitorOnlyIssues;
  const scoreOnly = comparison.note !== null;

  return (
    <div className="mx-auto flex w-full max-w-[560px] flex-col gap-4">
      <div className="rounded-agentos border border-agentos-line bg-agentos-bg p-4 sm:p-5">
        <p className="text-eyebrow uppercase text-agentos-subtle">{copy.resultTitle}</p>
        <p className="mt-1 text-balance text-ui font-semibold text-agentos-ink">
          {deltaHeadline(lang, copy, comparison)}
        </p>

        {domain ? (
          <p className="mt-2 inline-flex max-w-full items-center gap-1.5 rounded-control border border-agentos-line bg-agentos-card px-2.5 py-1 text-agentos-muted">
            <Globe size={14} strokeWidth={1.8} className="shrink-0" aria-hidden="true" />
            <span className="break-all font-mono text-caption">{domain}</span>
          </p>
        ) : null}

        <div className="mt-4 space-y-4">
          <ScoreBar label={copy.youLabel} score={comparison.userScore} tone="you" />
          <ScoreBar label={copy.competitorLabel} score={comparison.competitorScore} tone="competitor" />
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-meta text-agentos-subtle">
          {comparison.sharedIssues.length > 0 ? (
            <span>{copy.sharedNote.replace('{count}', String(comparison.sharedIssues.length))}</span>
          ) : null}
          {scoreOnly ? <span>{copy.scoreOnlyNote}</span> : null}
        </div>
      </div>

      <div>
        <p className="text-eyebrow uppercase text-agentos-subtle">{copy.issuesTitle}</p>
        {gaps.length > 0 ? (
          <ul className="mt-2 space-y-1.5">
            {gaps.map((issue) => {
              const meta = AUDIT_CHECK_META[issue.id];
              return (
                <li
                  key={issue.id}
                  className="flex items-start justify-between gap-3 rounded-control border border-agentos-line bg-agentos-bg px-3 py-2"
                >
                  <div className="min-w-0">
                    <p className="text-small font-medium text-agentos-ink">{meta.pain[lang]}</p>
                    <p className="mt-0.5 text-caption text-agentos-muted">{meta.fix[lang]}</p>
                  </div>
                  <span className="whitespace-nowrap font-mono text-meta tabular-nums text-agentos-subtle">
                    +{issue.points}
                  </span>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="mt-2 rounded-control border border-agentos-line bg-agentos-bg px-3 py-2 text-small text-agentos-muted">
            {copy.noGaps}
          </p>
        )}
      </div>

      <div className="border-t border-agentos-line pt-4">
        <button type="button" onClick={onFix} className={PRIMARY_CTA}>
          {copy.fixCta.replace('{price}', fixPriceLabel)}
          <ArrowRight size={16} strokeWidth={1.7} aria-hidden="true" />
        </button>
        <div className="mt-2">
          <button type="button" onClick={onClose} className={SECONDARY_CTA}>
            {copy.close}
            <ChevronRight size={16} strokeWidth={1.8} aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}

function FailedBody({
  copy,
  onRetry,
  onClose,
}: {
  copy: CompetitorUpsellCopy;
  onRetry: () => void;
  onClose: () => void;
}) {
  return (
    <div role="alert" className="mx-auto flex w-full max-w-[460px] flex-col items-center py-4 text-center">
      <AlertCircle size={24} strokeWidth={1.8} className="text-agentos-ink" aria-hidden="true" />
      <p className="mt-3 text-ui font-medium text-agentos-ink">{copy.failedTitle}</p>
      <p className="mt-1 text-small text-agentos-muted">{copy.failedBody}</p>
      <div className="mt-5 flex w-full flex-col gap-2">
        <button type="button" onClick={onRetry} className={PRIMARY_CTA}>
          {copy.retry}
          <RefreshCw size={16} strokeWidth={1.8} aria-hidden="true" />
        </button>
        <button type="button" onClick={onClose} className={TERTIARY_TEXT}>
          {copy.close}
        </button>
      </div>
    </div>
  );
}

export default function CompetitorResult({
  lang,
  copy,
  token,
  competitorUrl,
  fixPriceLabel,
  onFix,
  onClose,
}: CompetitorResultProps) {
  const [state, setState] = useState<ViewState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    let timer: number | undefined;

    const tick = async () => {
      try {
        const response = await fetch(
          `/api/competitor-report?t=${encodeURIComponent(token)}`,
          { cache: 'no-store' },
        );
        const payload = (await response.json().catch(() => null)) as ReportPayload | null;

        if (cancelled) return;

        if (!response.ok || !payload?.ok) {
          // 409/404 РїРѕСЃР»Рµ РѕРїР»Р°С‚С‹ вЂ” Р°РЅРѕРјР°Р»РёСЏ (СЃС‡С‘С‚ РЅРµ РЅР°Р№РґРµРЅ РёР»Рё РµС‰С‘ РЅРµ paid):
          // РїРѕРєР°Р·С‹РІР°РµРј С‡РµСЃС‚РЅСѓСЋ РѕС€РёР±РєСѓ СЃ РїРѕРІС‚РѕСЂРѕРј, Р° РЅРµ Р±РµСЃРєРѕРЅРµС‡РЅС‹Р№ СЃРїРёРЅРЅРµСЂ.
          setState({ status: 'failed' });
          return;
        }

        if (payload.scanStatus === 'completed' && payload.comparison) {
          setState({ status: 'ready', comparison: payload.comparison });
          return;
        }

        if (payload.scanStatus === 'failed') {
          setState({ status: 'failed' });
          return;
        }

        timer = window.setTimeout(tick, POLL_INTERVAL_MS);
      } catch {
        // РЎРµС‚СЊ РјРѕСЂРіРЅСѓР»Р° вЂ” РїРѕРІС‚РѕСЂСЏРµРј, РїРѕРєР° РєРѕРјРїРѕРЅРµРЅС‚ СЃРјРѕРЅС‚РёСЂРѕРІР°РЅ.
        if (!cancelled) timer = window.setTimeout(tick, POLL_INTERVAL_MS);
      }
    };

    void tick();

    return () => {
      cancelled = true;
      if (timer) window.clearTimeout(timer);
    };
  }, [token, attempt]);

  function handleRetry() {
    setState({ status: 'loading' });
    setAttempt((current) => current + 1);
  }

  if (state.status === 'loading') return <LoadingBody copy={copy} />;

  if (state.status === 'failed') {
    return <FailedBody copy={copy} onRetry={handleRetry} onClose={onClose} />;
  }

  return (
    <ReadyBody
      lang={lang}
      copy={copy}
      comparison={state.comparison}
      competitorUrl={competitorUrl}
      fixPriceLabel={fixPriceLabel}
      onFix={onFix}
      onClose={onClose}
    />
  );
}

