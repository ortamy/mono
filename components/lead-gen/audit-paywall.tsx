'use client';

/**
 * Заблокированная вкладка «Технический отчёт» — витрина платного слоя.
 *
 * Вкладка остаётся видимой и кликабельной: это не «нет доступа», а «вот что
 * внутри и сколько стоит». Поэтому вместо таблицы — замок, одна фраза о
 * содержимом (24 проверки, причины, план правок) и кнопка покупки с ценой.
 *
 * Замок — `Lock` из lucide, а не эмодзи: `docs/ui/README.md` запрещает эмодзи
 * в UI, а `docs/ui/RULES.md` оставляет только lucide. Иконка декоративная
 * (`aria-hidden`), смысл несёт заголовок: скринридер не должен читать «замок».
 *
 * Действие кнопки не дублирует другие CTA, а получает адрес покупки от
 * модалки: на лендинге это ссылка на карточку товара, в карточке — действие,
 * которое закрывает отчёт и открывает checkout этого SKU (`AuditBuy` из
 * модалки). Второй машины состояний покупки здесь нет; копия кнопки живёт в
 * `AUDIT_PAYWALL_UI` и не дублируется в футере.
 *
 * Стили — только токены `agentos.*` и роль-рампа кеглей: пейволл живёт внутри
 * модалки и наследует её тему, поэтому своих цветов и размеров не заводит.
 */

import Link from 'next/link';
import { Lock } from 'lucide-react';

import type { AuditBuy } from '@/components/lead-gen/audit-result-modal';
import {
  AUDIT_PAYWALL_UI,
  type AuditLang,
  type AuditPaywallCopy,
} from '@/data/ai-audit';
import { cn } from '@/lib/utils';

/** Кнопка покупки: та же геометрия, что у главного CTA модалки. */
const BUY_CTA =
  'inline-flex h-12 w-full items-center justify-center gap-2 whitespace-nowrap rounded-control bg-agentos-ink px-5 text-ui font-medium text-agentos-inverseInk transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card';

export interface AuditPaywallProps {
  lang: AuditLang;
  /** Адрес покупки: лендинг — карточка товара, карточка — действие checkout. */
  buy: AuditBuy;
  /**
   * Product-specific offer. Без него — общий AEO-пейволл: лендинг и карточка
   * AEO не должны внезапно начать продавать B2A.
   */
  copy?: AuditPaywallCopy;
}

export default function AuditPaywall({ lang, buy, copy: override }: AuditPaywallProps) {
  const copy = override ?? AUDIT_PAYWALL_UI[lang];

  return (
    <section
      aria-label={copy.ariaLabel}
      data-audit-paywall
      className="flex flex-col items-center rounded-agentos border border-agentos-line bg-agentos-bg px-4 py-6 text-center"
    >
      <span
        aria-hidden="true"
        className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-agentos-line bg-agentos-card text-agentos-muted"
      >
        <Lock size={18} strokeWidth={1.8} />
      </span>

      <h3 className="mt-3 text-ui font-semibold text-agentos-ink">{copy.title}</h3>
      <p className="mt-1.5 max-w-[420px] text-small leading-[1.6] text-agentos-muted">
        {copy.text}
      </p>

      {buy.kind === 'link' ? (
        <Link id="audit-paywall-cta" href={buy.href} className={cn(BUY_CTA, 'mt-4')}>
          {copy.cta}
        </Link>
      ) : (
        <button
          id="audit-paywall-cta"
          type="button"
          onClick={buy.onClick}
          className={cn(BUY_CTA, 'mt-4')}
        >
          {copy.cta}
        </button>
      )}

      <p className="mt-2 text-meta text-agentos-subtle">{copy.priceNote}</p>
    </section>
  );
}
