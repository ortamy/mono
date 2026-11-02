import type { VisualSignals } from '@/lib/agents/action-types';
import { normalizeWebsite } from '@/lib/outreach/prospects';
import type { OutreachProspect } from '@/lib/outreach/types';
import { runVisualAudit } from '@/lib/outreach/visual/audit';

import { normalizeVisualAudit, type ClientVisualAudit } from './artifacts';

/**
 * Визуальный аудит сайта клиента для кабинета.
 *
 * Переиспользует внутренний пайплайн аутрича (Playwright + vision), но не
 * сохраняет скриншоты: клиент получает только проверяемые наблюдения, а
 * внутренний бакет `outreach-shots` остаётся инструментом студии. Поэтому
 * `persistShots: false` и наружу уходит `findings`/`signals`, а не пути.
 *
 * Проспект собирается из аккаунта: у пайплайна нет отдельной модели «сайт
 * клиники», а дублировать захват и парсер ради другого типа входа — значит
 * чинить два пайплайна вместо одного.
 */
export async function runAccountVisualAudit(input: {
  accountId: string;
  clinicName: string;
  domain: string;
  deadlineAt?: number;
}): Promise<ClientVisualAudit> {
  const website = normalizeWebsite(input.domain);
  if (!website) {
    const now = new Date().toISOString();
    return {
      capturedAt: now,
      sourceUrl: '',
      findings: [],
      signals: [],
      error: 'У аккаунта не указан сайт — снимать нечего.',
    };
  }

  const prospect: OutreachProspect = {
    id: input.accountId,
    campaign: 'account-audit',
    companyName: input.clinicName.trim() || 'Клиент',
    city: 'Tbilisi',
    category: 'business',
    website,
    email: '',
    phone: '',
    instagram: '',
    locale: 'ru',
    siteTitle: '',
    siteDescription: '',
    notes: '',
    status: 'new',
    dedupeKey: '',
    createdAt: new Date().toISOString(),
    enrichedAt: null,
  };

  const outcome = await runVisualAudit({
    prospect,
    step: 1,
    deadlineAt: input.deadlineAt,
    // Наблюдения — да, скриншоты — нет: клиентский отчёт их не показывает.
    persistShots: false,
  });

  return (
    normalizeVisualAudit({
      capturedAt: outcome.audit?.capturedAt ?? new Date().toISOString(),
      sourceUrl: website,
      findings: outcome.audit?.findings ?? [],
      signals: signalLines(outcome.audit?.signals),
      error: outcome.audit?.error ?? outcome.error,
    }) ?? {
      capturedAt: new Date().toISOString(),
      sourceUrl: website,
      findings: [],
      signals: [],
      error: outcome.error ?? 'Аудит не вернул отчёт',
    }
  );
}

function signalLines(signals: VisualSignals | undefined): string[] {
  if (!signals) return [];
  const lines: string[] = [];
  if (signals.chatWidget === false) lines.push('Чат-виджет на сайте не найден');
  if (signals.bookingCta === false) lines.push('Нет заметной кнопки записи');
  if (signals.bookingAboveFoldDesktop === false) {
    lines.push('На десктопе запись не видна на первом экране');
  }
  if (signals.bookingAboveFoldMobile === false) {
    lines.push('На мобильном запись не видна на первом экране');
  }
  if (signals.phoneVisible === false) lines.push('Телефон не виден на первом экране');
  if (signals.ctaLabels.length > 0) {
    lines.push(`Кнопки на сайте: ${signals.ctaLabels.slice(0, 4).join(', ')}`);
  }
  return lines;
}
