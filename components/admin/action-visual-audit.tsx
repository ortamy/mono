'use client';

import { ImageOff } from 'lucide-react';

import type { OutreachVisualAudit, VisualShotMeta, VisualViewport } from '@/lib/agents/action-types';

import { useAdminI18n } from './i18n';

/**
 * Скриншоты сайта проспекта рядом с черновиком.
 *
 * Зачем отдельным компонентом: `action-queue.tsx` держит карточку целиком, и
 * добавление сюда ещё двух зависимостей (изображения + ссылка на роут) сделало
 * бы его нечитаемым. Здесь же вся логика «нет снимка / нет аудита / аудит
 * сломался» в одном месте.
 *
 * Картинки не грузятся из Storage напрямую: бакет приватный, поэтому `src` —
 * это админский роут `/api/admin/outreach/shot/...`, который проверяет куку и
 * берёт путь из payload. Браузер кэширует ответ (10 минут) и не запрашивает
 * повторно при каждом открытии очереди.
 *
 * Пустой аудит не рисуется вовсе: у проспекта без сайта и у запусков без зрения
 * карточка обязана выглядеть как раньше.
 */
export function ActionVisualAudit({
  draftId,
  audit,
}: {
  draftId: string;
  audit?: OutreachVisualAudit;
}) {
  const { t } = useAdminI18n();

  if (!audit) return null;

  const labels = t.actionQueue.battleCard.visual;
  const shots: Array<{ viewport: VisualViewport; label: string; meta: VisualShotMeta | null }> = [
    { viewport: 'desktop', label: labels.desktop, meta: audit.desktop },
    { viewport: 'mobile', label: labels.mobile, meta: audit.mobile },
  ];
  const hasShots = shots.some((shot) => shot.meta);
  const hasContent = hasShots || audit.findings.length > 0;

  if (!hasContent) return null;

  return (
    <div className="mt-3 rounded-control border border-agentos-line bg-agentos-soft px-3 py-2.5">
      <p className="text-[10px] font-medium uppercase tracking-[0.06em] text-agentos-muted">
        {labels.heading}
      </p>

      {hasShots && (
        <div className="mt-2 grid grid-cols-2 gap-2">
          {shots.map((shot) => (
            <figure key={shot.viewport} className="min-w-0">
              <figcaption className="mb-1 text-[9.5px] font-medium uppercase tracking-[0.06em] text-agentos-muted">
                {shot.label}
              </figcaption>
              {shot.meta ? (
                <a
                  href={`/api/admin/outreach/shot/${draftId}/${shot.viewport}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={`${labels.heading}: ${shot.label}`}
                  className="block overflow-hidden rounded-[5px] border border-agentos-line bg-agentos-card transition-colors hover:border-agentos-ink/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- приватный роут с кукой: next/image не умеет авторизованные src */}
                  <img
                    src={`/api/admin/outreach/shot/${draftId}/${shot.viewport}`}
                    alt={`${labels.heading}: ${shot.label}`}
                    width={shot.meta.width}
                    height={shot.meta.height}
                    loading="lazy"
                    decoding="async"
                    className="block h-auto max-h-[180px] w-full object-cover object-top"
                  />
                </a>
              ) : (
                <div className="flex h-[90px] flex-col items-center justify-center gap-1 rounded-[5px] border border-dashed border-agentos-line text-agentos-muted">
                  <ImageOff size={13} strokeWidth={1.8} aria-hidden="true" />
                  <span className="text-[10px]">{labels.missing}</span>
                </div>
              )}
            </figure>
          ))}
        </div>
      )}

      {audit.findings.length > 0 && (
        <ul className="mt-2.5 space-y-1">
          {audit.findings.map((finding) => (
            <li
              key={finding}
              className="text-[11.5px] leading-[1.5] text-agentos-ink before:mr-1.5 before:text-agentos-muted before:content-['—']"
            >
              {finding}
            </li>
          ))}
        </ul>
      )}

      {/* Причина деградации: оператор должен понимать, что аудит неполный, а не
          что на сайте всё хорошо. */}
      {audit.error && (
        <p className="mt-2 text-[10.5px] leading-[1.45] text-agentos-muted">{labels.failed}</p>
      )}
    </div>
  );
}
