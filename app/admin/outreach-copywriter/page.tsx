'use client';

import { useState } from 'react';

import { useAdminI18n } from '@/components/admin/i18n';
import { ThinkingOrb } from '@/components/admin/ThinkingOrb';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { AUDIT_CHECK_META } from '@/data/ai-audit';

export default function OutreachCopywriterPage() {
  const { t } = useAdminI18n();
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<{
    ok: boolean;
    subject?: string;
    body?: string;
    score?: number | null;
    topIssues?: { id: string; points: number; severity: string }[];
    url?: string;
    targetName?: string;
    lang?: string;
  } | null>(null);

  const handleGenerate = async (url: string, targetName: string, lang: string) => {
    setSubmitting(true);
    setError('');

    try {
      const response = await fetch('/api/admin/outreach/generate-email', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ url, targetName, lang }),
      });

      const data = await response.json();

      if (!response.ok || !data.ok) {
        const msg = data.error ?? 'Не удалось сгенерировать письмо';
        setError(msg);
        throw new Error(msg);
      }

      setResult({
        ok: true,
        subject: data.subject,
        body: data.body,
        score: data.score,
        topIssues: Array.isArray(data.topIssues)
          ? (data.topIssues as { id: string; points: number; severity: string }[])
          : undefined,
        url,
        targetName,
        lang,
      });
    } catch (err) {
      console.error('Generate email error:', err);
      setError(err instanceof Error ? err.message : 'Неизвестная ошибка');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyToClipboard = (text: string) => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    alert(`${t.common.copy}: ${text.slice(0, 50)}${text.length > 50 ? '...' : ''}`);
  };

  return (
    <div className="container mx-auto px-4 py-8 min-h-screen">
      <div className="max-w-3xl mx-auto">
        <h1 className="text-2xl font-bold text-agentos-ink mb-4">
          {t.agents.outreachCopywriter.title}
        </h1>
        <p className="text-agentos-muted mb-8">
          {t.agents.outreachCopywriter.description}
        </p>

        {/* Form */}
        <div className="bg-agentos-card rounded-xl p-6 mb-8">
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              const urlInput = e.target.elements.namedItem('url') as HTMLInputElement;
              const nameInput = e.target.elements.namedItem('targetName') as HTMLInputElement;
              const langSelect = e.target.elements.namedItem('lang') as HTMLSelectElement;
              handleGenerate(urlInput.value, nameInput.value, langSelect.value);
            }}
          >
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="text-agentos-muted text-sm font-medium uppercase tracking-[0.08em] mb-1 block">
                  {t.agents.generateEmail.urlLabel}
                </label>
                <Input
                  type="text"
                  name="url"
                  placeholder={t.agents.generateEmail.urlPlaceholder}
                  required
                />
              </div>

              <div>
                <label className="text-agentos-muted text-sm font-medium uppercase tracking-[0.08em] mb-1 block">
                  {t.agents.generateEmail.targetNameLabel}
                </label>
                <Input
                  type="text"
                  name="targetName"
                  placeholder={t.agents.generateEmail.targetNamePlaceholder}
                  required
                />
              </div>
            </div>

            <div>
              <label className="text-agentos-muted text-sm font-medium uppercase tracking-[0.08em] mb-1 block">
                {t.agents.generateEmail.languageLabel}
              </label>
              <select
                name="lang"
                className="h-11 w-full rounded-control border bg-agentos-card px-3 py-2.5 text-[14px] text-agentos-ink placeholder:text-agentos-subtle outline-none transition-colors focus:border-agentos-ink border-agentos-line"
              >
                <option value="ru">{t.leadManager.locales.ru}</option>
                <option value="en">{t.leadManager.locales.en}</option>
              </select>
            </div>

            <Button
              type="submit"
              disabled={submitting}
              className="w-full justify-end"
            >
              {submitting ? (
                <>
                  <span role="status" aria-live="polite" className="sr-only">
                    Генерация письма…
                  </span>
                  <ThinkingOrb state="working" size={20} label="Генерация письма" decorative />
                </>
              ) : (
                t.agents.generateEmail.generate
              )}
            </Button>
          </form>
        </div>

        {/* Results */}
        {result && result.ok && (
          <div className="mt-8 p-6 bg-agentos-card rounded-xl border border-agentos-line">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xl font-semibold text-agentos-ink">
                {result.lang === 'en' ? 'Generated Email' : 'Сгенерированное письмо'}
              </h2>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => handleCopyToClipboard(result.body ?? '')}
                className="text-agentos-muted"
              >
                {t.common.copy}
              </Button>
            </div>

            {/* Score and issues */}
            {result.score !== undefined && result.score !== null && (
              <div className="mb-4">
                <p className="text-agentos-muted text-sm mb-1">
                  {result.lang === 'en'
                    ? `Visibility score: ${result.score}/100`
                    : `Оценка видимости: ${result.score}/100`}
                </p>
                {result.topIssues && result.topIssues.length > 0 && (
                  <div className="mt-2 text-agentos-muted text-xs">
                    <p>{result.lang === 'en' ? 'Top issues:' : 'Топ-проблемы:'}</p>
                    {result.topIssues.slice(0, 3).map((issue) => {
                      const meta = AUDIT_CHECK_META[issue.id as keyof typeof AUDIT_CHECK_META];
                      return (
                        <p key={issue.id} className="mt-0.5">
                          {meta ? meta.pain[result.lang === 'en' ? 'en' : 'ru'] : issue.id}
                        </p>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Generated email body */}
            <div className="mt-4 space-y-3">
              <p className="text-agentos-ink whitespace-pre-wrap break-words">
                {result.body}
              </p>

              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => handleCopyToClipboard(result.subject ?? '')}
                  className="text-agentos-muted"
                >
                  {t.common.subject}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => handleCopyToClipboard(result.body ?? '')}
                  className="text-agentos-muted"
                >
                  {t.common.body}
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* Error state */}
        {error && (
          <div className="mt-6 bg-agentos-red bg-agentos-red/10 border border-agentos-red rounded-md p-4 text-agentos-red">
            <p>{error}</p>
          </div>
        )}
      </div>
    </div>
  );
}