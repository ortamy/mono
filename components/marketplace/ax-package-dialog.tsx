'use client';

import * as Dialog from '@radix-ui/react-dialog';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Check, Copy, Download, Lock, X } from 'lucide-react';

import { GlassPanel } from '@/components/ui/glass';
import type { AgentArtifactDto, AgentArtifactsResponse, EntitlementDto } from '@/lib/marketplace/api-types';
import { cn } from '@/lib/utils';

import { axCopy, type AxCopyLang } from './ax-copy';

/**
 * «Пакет» агента: файлы, которые сгенерировал AX-дизайнер.
 *
 * Три карточки всегда на месте — JSON-LD, llms.txt и манифест. Если тариф не
 * включает файл, карточка остаётся, но заблокирована: клиент видит, что купил
 * бы, и куда идти за апгрейдом. Пустая сетка вместо объяснения выглядела бы как
 * ошибка.
 *
 * Содержимое приходит тем же ответом, что и метаданные (файлы маленькие), а
 * скачивание делает Blob на клиенте — без второго роута и второго контракта
 * доступа. Копирование и скачивание бесплатны: прогон уже оплачен.
 */
const KIND_ORDER = ['jsonld', 'llms_txt', 'capability_manifest'] as const;
type ArtifactKind = (typeof KIND_ORDER)[number];

const CAPABILITY_FOR_KIND: Record<ArtifactKind, string> = {
  jsonld: 'jsonld',
  llms_txt: 'llms-txt',
  capability_manifest: 'capability-manifest',
};

export default function AxPackageDialog({
  agent,
  lang,
  open,
  onOpenChange,
}: {
  agent: EntitlementDto;
  lang: AxCopyLang;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const copy = axCopy(lang);
  const [artifacts, setArtifacts] = useState<AgentArtifactDto[]>([]);
  const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();

    async function load() {
      setStatus('loading');
      try {
        const response = await fetch(
          `/api/dashboard/marketplace/artifacts?productId=${encodeURIComponent(agent.product.id)}`,
          { signal: controller.signal, headers: { accept: 'application/json' } },
        );
        const payload = (await response.json()) as AgentArtifactsResponse;
        if (!response.ok || !payload.ok || !Array.isArray(payload.artifacts)) {
          setStatus('error');
          return;
        }
        setArtifacts(payload.artifacts);
        setStatus('ready');
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return;
        setStatus('error');
      }
    }

    load();
    return () => controller.abort();
  }, [open, agent.product.id]);

  /** Свежая версия каждого вида: история версий живёт в базе, в карточке — last. */
  const latestByKind = useMemo(() => {
    const map = new Map<ArtifactKind, AgentArtifactDto>();
    for (const artifact of artifacts) {
      if (!KIND_ORDER.includes(artifact.kind)) continue;
      const kind = artifact.kind as ArtifactKind;
      const current = map.get(kind);
      if (!current || artifact.version > current.version) map.set(kind, artifact);
    }
    return map;
  }, [artifacts]);

  async function handleCopy(artifact: AgentArtifactDto) {
    try {
      await navigator.clipboard.writeText(artifact.content);
      setCopiedId(artifact.id);
      window.setTimeout(
        () => setCopiedId((current) => (current === artifact.id ? null : current)),
        2_000,
      );
    } catch {
      // Буфер обмена может быть запрещён политикой браузера — скачивание остаётся.
    }
  }

  function handleDownload(artifact: AgentArtifactDto) {
    const blob = new Blob([artifact.content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = artifact.path;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-[var(--mono-scrim)] backdrop-blur-[2px]" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 flex max-h-[calc(100dvh_-_2rem)] w-[calc(100vw-2rem)] max-w-[640px] -translate-x-1/2 -translate-y-1/2 flex-col focus:outline-none">
          <GlassPanel className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-agentos bg-agentos-card">
            <header className="flex items-start justify-between gap-4 border-b border-agentos-line/60 px-5 py-4">
              <div className="min-w-0">
                <p className="text-eyebrow font-medium uppercase text-agentos-subtle">
                  {agent.product.copy[lang]?.name ?? agent.product.copy.ru.name}
                </p>
                <Dialog.Title className="mt-1 text-h3 text-agentos-ink">{copy.packageTitle}</Dialog.Title>
                <Dialog.Description className="mt-1 max-w-[470px] text-small text-agentos-muted">
                  {copy.packageLead}
                </Dialog.Description>
              </div>
              <Dialog.Close asChild>
                <button
                  type="button"
                  aria-label={copy.close}
                  className="-mr-1 -mt-1 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-control text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
                >
                  <X size={16} strokeWidth={1.8} aria-hidden="true" />
                </button>
              </Dialog.Close>
            </header>

            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-5 py-4">
              {status === 'loading' ? (
                <p className="text-small text-agentos-muted" role="status" aria-live="polite">
                  {copy.packageLoading}
                </p>
              ) : null}

              {status === 'error' ? (
                <p
                  role="alert"
                  className="rounded-control border border-agentos-down/40 bg-agentos-down/5 px-3 py-2.5 text-meta text-agentos-down"
                >
                  {copy.packageError}
                </p>
              ) : null}

              {status === 'ready'
                ? KIND_ORDER.map((kind) => {
                    const artifact = latestByKind.get(kind) ?? null;
                    const allowed = agent.capabilities.includes(CAPABILITY_FOR_KIND[kind]);
                    return (
                      <section
                        key={kind}
                        className={cn(
                          'rounded-control border bg-agentos-card p-4',
                          allowed ? 'border-agentos-line' : 'border-agentos-line/60 opacity-80',
                        )}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="min-w-0">
                            <h3 className="text-ui font-medium text-agentos-ink">
                              {copy.packageKind[kind]}
                            </h3>
                            <p className="mt-0.5 text-meta text-agentos-subtle">
                              {copy.packageKindHint[kind]}
                            </p>
                          </div>

                          {allowed && artifact ? (
                            <span className="inline-flex items-center gap-1.5 text-meta text-agentos-muted">
                              <span className="tabular-nums">
                                {copy.packageVersion(artifact.version)}
                              </span>
                              <span className="h-1 w-1 rounded-full bg-agentos-faint" aria-hidden="true" />
                              {copy.packageStatus[artifact.status]}
                            </span>
                          ) : null}

                          {!allowed ? (
                            <span className="inline-flex items-center gap-1.5 rounded-full border border-agentos-line bg-agentos-bg px-2.5 py-1 text-meta text-agentos-muted">
                              <Lock size={11} strokeWidth={1.9} aria-hidden="true" />
                              {copy.packageLocked}
                            </span>
                          ) : null}
                        </div>

                        {!allowed ? (
                          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-control bg-agentos-bg px-3 py-2.5">
                            <p className="max-w-[360px] text-meta text-agentos-muted">
                              {copy.upgradeHint}
                            </p>
                            <Link
                              href={lang === 'en' ? '/en/marketplace' : '/marketplace'}
                              className="inline-flex h-8 items-center justify-center gap-1 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-2.5 text-meta font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
                            >
                              {copy.packageUpgrade}
                              <ArrowRight size={12} strokeWidth={1.8} aria-hidden="true" />
                            </Link>
                          </div>
                        ) : artifact ? (
                          <>
                            <pre className="mt-3 max-h-[180px] overflow-auto rounded-control bg-agentos-bg px-3 py-2.5 text-meta text-agentos-graphite">
                              {artifact.content.slice(0, 2_000)}
                            </pre>
                            <div className="mt-2 flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={() => void handleCopy(artifact)}
                                className="inline-flex h-8 items-center justify-center gap-1.5 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-bg px-2.5 text-meta font-medium text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
                              >
                                {copiedId === artifact.id ? (
                                  <>
                                    <Check size={12} strokeWidth={2.2} aria-hidden="true" />
                                    {copy.packageCopied}
                                  </>
                                ) : (
                                  <>
                                    <Copy size={12} strokeWidth={1.9} aria-hidden="true" />
                                    {copy.packageCopy}
                                  </>
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDownload(artifact)}
                                className="inline-flex h-8 items-center justify-center gap-1.5 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-bg px-2.5 text-meta font-medium text-agentos-muted transition-colors hover:bg-agentos-soft hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
                              >
                                <Download size={12} strokeWidth={1.9} aria-hidden="true" />
                                {copy.packageDownload}
                              </button>
                            </div>
                          </>
                        ) : (
                          <p className="mt-3 text-meta text-agentos-subtle">{copy.packageEmpty}</p>
                        )}
                      </section>
                    );
                  })
                : null}
            </div>

            <footer className="flex items-center justify-end border-t border-agentos-line/60 px-5 py-3">
              <Dialog.Close asChild>
                <button
                  type="button"
                  className="inline-flex h-9 items-center justify-center whitespace-nowrap rounded-control bg-agentos-ink px-3.5 text-ui font-medium text-agentos-inverseInk transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
                >
                  {copy.close}
                </button>
              </Dialog.Close>
            </footer>
          </GlassPanel>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
