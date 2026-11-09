'use client';

/**
 * Документ, который уходит в PNG: логотип, адрес, оценка и список проблем.
 *
 * Это не экран приложения, а самостоятельная картинка для пересылки. Поэтому
 * палитра в `.audit-export-card` (`app/globals.css`) фиксированная светлая:
 * документ должен читаться вне темы сайта, в чужом чате и на печати. Тени,
 * градиенты и `backdrop-filter` здесь не используются — html2canvas их либо не
 * повторяет, либо повторяет грязно.
 *
 * Компонент всегда смонтирован в модалке (когда есть читаемый результат) и
 * скрыт `visibility: hidden` в `.audit-export-card` (`app/globals.css`):
 * html2canvas не снимает `display: none` и `visibility: hidden`, поэтому
 * скрытие снимается уже у клона документа (`onclone` в `lib/audit-export.ts`).
 * Узел стоит в координатах (0, 0), а не за левым краем экрана: отрицательное
 * смещение ломает кадрирование html2canvas. Офферных кнопок внутри нет вообще —
 * они остаются в футере модалки и помечены `no-export`.
 */

import type { Ref } from 'react';

import {
  AUDIT_CHECK_META,
  AUDIT_REPORT_UI,
  AUDIT_UI,
  AUDIT_VISIBILITY_META,
  auditVisibilityBand,
  type AuditLang,
} from '@/data/ai-audit';
import type { AuditResponse } from '@/lib/aeo-audit/types';
import { formatReportDate, shortDomain } from '@/lib/audit-report-format';

export interface AuditExportCardProps {
  lang: AuditLang;
  /** URL из виджета: запасной источник домена, если `result.url.final` пуст. */
  url: string;
  result: AuditResponse;
  /** Ссылка на корневой узел: её снимает html2canvas. */
  ref?: Ref<HTMLDivElement>;
}

export default function AuditExportCard({ lang, url, result, ref }: AuditExportCardProps) {
  const copy = AUDIT_UI[lang];
  const reportCopy = AUDIT_REPORT_UI[lang];

  const score = result.score ?? 0;
  const domain = shortDomain(result.url.final || url);
  const issues = result.topIssues.slice(0, 3).map((issue) => AUDIT_CHECK_META[issue.id].pain[lang]);
  const verdict = AUDIT_VISIBILITY_META[auditVisibilityBand(score)].headline[lang];

  return (
    <div ref={ref} className="audit-export-card" aria-hidden="true" data-audit-export-card>
      <div className="audit-export-head">
        <p className="audit-export-logo">
          mono<span>.</span>
        </p>
        <p className="audit-export-date">{formatReportDate(result.checkedAt, lang)}</p>
      </div>

      <h2 className="audit-export-title">{reportCopy.title}</h2>
      <p className="audit-export-subtitle">{reportCopy.subtitle}</p>
      <p className="audit-export-domain">{domain || '—'}</p>

      <div className="audit-export-rule" aria-hidden="true" />

      <p className="audit-export-score-label">{copy.export.cardScoreLabel}</p>
      <p className="audit-export-score">
        <span className="audit-export-score-value">{score}</span>
        <span className="audit-export-score-suffix">/100</span>
      </p>
      <p className="audit-export-verdict">{verdict}</p>

      <p className="audit-export-section">{copy.issuesTitle}</p>
      <ol className="audit-export-list">
        {issues.map((pain, index) => (
          <li key={pain} className="audit-export-item">
            <span className="audit-export-num" aria-hidden="true">
              {index + 1}
            </span>
            <p className="audit-export-pain">{pain}</p>
          </li>
        ))}
      </ol>

      <div className="audit-export-footer">
        <span>{copy.export.cardFooter}</span>
        <span>{copy.disclaimer}</span>
      </div>
    </div>
  );
}
