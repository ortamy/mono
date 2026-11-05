import type { AdminLead } from '@/lib/leads/server';

import { isDemoLead } from '@/lib/leads/demo';
import type { AdminLeadProductOption, AdminLeadRow } from './types';

/**
 * Один маппер `AdminLead → AdminLeadRow` для чтения и правки.
 *
 * Раньше таблица собиралась в двух местах (GET и update) и уже разъехалась:
 * добавление `segment`/`agentInterest` в тип сломало update-роут на typecheck.
 * Теперь новая колонка добавляется здесь один раз.
 */
export function toAdminLeadRow(
  lead: AdminLead,
  account: { clinicName?: string; email?: string } | undefined,
  product: AdminLeadProductOption | undefined,
): AdminLeadRow {
  return {
    id: lead.id,
    accountId: lead.accountId || null,
    accountName: account?.clinicName ?? lead.clientName ?? '',
    accountEmail: account?.email ?? '',
    name: lead.name,
    phone: lead.phone,
    service: lead.service ?? '',
    goal: lead.goal ?? '',
    visitDate: lead.visitDate ?? '',
    source: lead.source,
    segment: lead.segment,
    segmentSource: lead.segmentSource,
    agentInterest: lead.agentInterest ?? '',
    productId: lead.productId,
    productSlug: product?.slug ?? lead.agentInterest ?? '',
    productNameRu: product?.nameRu ?? '',
    productNameEn: product?.nameEn ?? '',
    pagePath: lead.pagePath ?? '',
    isDemo: isDemoLead(lead),
    status: lead.status as AdminLeadRow['status'],
    notes: lead.notes ?? '',
    createdAt: lead.createdAt,
  };
}

/** Товар каталога → опция фильтра. Названия берём из локализованного `copy`. */
export function productOptionOf(product: {
  id: string;
  slug: string;
  copy: { ru: { name: string }; en: { name: string } };
}): AdminLeadProductOption {
  return {
    id: product.id,
    slug: product.slug,
    nameRu: product.copy.ru.name,
    nameEn: product.copy.en.name,
  };
}
