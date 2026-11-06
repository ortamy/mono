'use client';

import { useId, useState } from 'react';
import { Info, Percent } from 'lucide-react';

import { Card, Eyebrow } from '@/components/dashboard/ui';
import { PARTNER_COPY, type PartnerLang } from '@/components/partners/partner-copy';
import {
  PARTNER_OFFERS,
  formatUsd,
  offerModel,
  offerName,
  offerPrice,
  offerRate,
  partnerEarning,
  partnerOffersByCategory,
  revenuePlan,
  type PartnerOffer,
} from '@/lib/partners/offers';
import { cn } from '@/lib/utils';

/**
 * РљР°Р»СЊРєСѓР»СЏС‚РѕСЂ РґРѕС…РѕРґР° РЅР° /partners Рё /en/partners.
 *
 * РљР»РёРµРЅС‚СЃРєРёР№, РїРѕС‚РѕРјСѓ С‡С‚Рѕ СЃРµР»РµРєС‚ Рё РїРѕР»Р·СѓРЅРѕРє РјРµРЅСЏСЋС‚ С†РёС„СЂС‹ Р±РµР· РїРµСЂРµР·Р°РіСЂСѓР·РєРё.
 * Р”Р°РЅРЅС‹Рµ вЂ” РёР· `lib/partners/offers.ts`: С‚РѕС‚ Р¶Рµ РјР°СЃСЃРёРІ, С‡С‚Рѕ СЂРёСЃСѓРµС‚ РєР°С‚Р°Р»РѕРі Рё РїРѕ
 * РєРѕС‚РѕСЂРѕРјСѓ РїР»Р°С‚РёС‚ Р±РёР»Р»РёРЅРі, РїРѕСЌС‚РѕРјСѓ РЅРѕРІС‹Р№ Р°РіРµРЅС‚ РїРѕСЏРІР»СЏРµС‚СЃСЏ Р·РґРµСЃСЊ СЃР°Рј.
 *
 * РЎС‡РёС‚Р°РµРј РЅРµ В«СЃСЂРµРґРЅРёР№ MRRВ», Р° РїРѕС‚РѕРє РїРѕ РјРµСЃСЏС†Р°Рј (`revenuePlan`): РїРѕРґРїРёСЃРєР°
 * СЂР°Р·РіРѕРЅСЏРµС‚СЃСЏ 1 в†’ 2 в†’ 3 РєРѕРіРѕСЂС‚С‹ Рё РІС‹С…РѕРґРёС‚ РЅР° РїР»Р°С‚Рѕ РїРѕСЃР»Рµ РѕРєРЅР° РєРѕРјРёСЃСЃРёРё; СЂР°Р·РѕРІР°СЏ
 * СѓСЃР»СѓРіР° РїР»Р°С‚РёС‚ СЂРѕРІРЅРѕ РєР°Р¶РґС‹Р№ РјРµСЃСЏС†. РџРѕСЌС‚РѕРјСѓ РІ РёРЅС‚РµСЂС„РµР№СЃРµ С‚СЂРё KPI вЂ” Р±С‹СЃС‚СЂС‹Рµ
 * РґРµРЅСЊРіРё, СѓСЃС‚РѕР№С‡РёРІС‹Р№ РґРѕС…РѕРґ Рё РіРѕРґ, вЂ” Р° РїРѕРґ РЅРёРјРё С‚Рµ Р¶Рµ 12 РјРµСЃСЏС†РµРІ СЃС‚РѕР»Р±РёРєР°РјРё.
 *
 * РЎРµР»РµРєС‚ РЅР°С‚РёРІРЅС‹Р№: РІ РїСЂРѕРµРєС‚Рµ РЅРµС‚ Radix Select (С‚РѕР»СЊРєРѕ Dialog), Р° `<optgroup>`
 * Р±РµСЃРїР»Р°С‚РЅРѕ РґР°С‘С‚ РіСЂСѓРїРїРёСЂРѕРІРєСѓ РїРѕ РєР°С‚РµРіРѕСЂРёСЏРј, РјРѕР±РёР»СЊРЅС‹Р№ РїРёРєРµСЂ Рё РєР»Р°РІРёР°С‚СѓСЂСѓ.
 * Р¦РІРµС‚Р° вЂ” С‚РѕР»СЊРєРѕ С‚РѕРєРµРЅС‹ `agentos.*`, СЃС‚РѕР»Р±РёРєРё вЂ” `div`, Р±РµР· chart-Р±РёР±Р»РёРѕС‚РµРє.
 */
const MAX_CLIENTS = 20;
const DEFAULT_CLIENTS = 5;

/** РЎС‚Р°СЂС‚РѕРІР°СЏ РїРѕР·РёС†РёСЏ вЂ” РїРµСЂРІР°СЏ РїРѕРґРїРёСЃРєР°: РЅР° РЅРµР№ РІРёРґРЅРѕ СЂР°Р·РіРѕРЅ РґРѕС…РѕРґР°. */
function defaultOffer(): PartnerOffer {
  return PARTNER_OFFERS.find((offer) => offerModel(offer) === 'subscription') ?? PARTNER_OFFERS[0];
}

/** Р”РµРЅСЊРіРё Р±РµР· Р»РёС€РЅРёС… РЅСѓР»РµР№: `$2,000`, РЅРѕ `$39.80`. */
function money(amount: number): string {
  return Number.isInteger(amount) ? formatUsd(amount) : formatUsd(amount, { cents: true });
}

export function CommissionCalculator({ lang }: { lang: PartnerLang }) {
  const copy = PARTNER_COPY[lang];
  const [offerId, setOfferId] = useState(() => defaultOffer().id);
  const [clients, setClients] = useState(DEFAULT_CLIENTS);
  const agentFieldId = useId();
  const clientsFieldId = useId();
  const clientsHintId = useId();

  const offer = PARTNER_OFFERS.find((item) => item.id === offerId) ?? defaultOffer();
  const earning = partnerEarning(offer);
  const plan = revenuePlan(earning, clients);
  const groups = partnerOffersByCategory();
  const isSubscription = offerModel(offer) === 'subscription';

  // РџР»Р°С‚Рѕ РЅР° РіСЂР°С„РёРєРµ: Сѓ РїРѕРґРїРёСЃРєРё РїРѕРґСЃРІРµС‡РёРІР°РµРј РѕРєРЅРѕ РєРѕРјРёСЃСЃРёРё, Сѓ СЂР°Р·РѕРІРѕР№ СѓСЃР»СѓРіРё Рё
  // Р±РµСЃСЃСЂРѕС‡РЅРѕР№ РїРѕРґРїРёСЃРєРё вЂ” РІСЃРµ РјРµСЃСЏС†С‹ (РґРѕС…РѕРґ С‚Р°Рј СЂР°СЃС‚С‘С‚ РёР»Рё РїРѕСЃС‚РѕСЏРЅРµРЅ).
  const highlighted = earning.months === null || earning.months === 0
    ? plan.months.length
    : earning.months;
  const peak = Math.max(...plan.months, 1);

  const windowNote =
    earning.months === null
      ? copy.calculator.lifetimeNote
      : earning.months > 0
        ? copy.calculator.windowNote(earning.months)
        : copy.calculator.oneTimeNote;

  const math = copy.calculator.math({
    price: money(offerPrice(offer)),
    rate: offerRate(offer),
    payout: money(isSubscription ? earning.monthlyUsd : earning.oneTimeUsd),
    clients,
    months: earning.months,
    steady: money(plan.steadyMonthlyUsd),
  });

  return (
    <Card className="p-5 sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <Eyebrow>{copy.calculator.eyebrow}</Eyebrow>
          <p className="mt-2 text-[13px] leading-[1.55] text-agentos-muted">{copy.calculator.hint}</p>
        </div>
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-agentos border border-agentos-line bg-agentos-bg text-agentos-ink">
          <Percent size={18} strokeWidth={1.7} aria-hidden="true" />
        </span>
      </div>

      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        <div>
          <label
            htmlFor={agentFieldId}
            className="block text-[12px] font-medium text-agentos-graphite"
          >
            {copy.calculator.agentLabel}
          </label>
          <select
            id={agentFieldId}
            value={offer.id}
            onChange={(event) => setOfferId(event.target.value)}
            className="mt-1.5 h-10 w-full rounded-control border border-agentos-line bg-agentos-bg px-2.5 text-[13px] text-agentos-ink outline-none transition-colors hover:bg-agentos-soft focus-visible:ring-2 focus-visible:ring-agentos-ink/30"
          >
            {groups.map((group) => (
              <optgroup key={group.category} label={copy.catalog.categories[group.category]}>
                {group.offers.map((groupOffer) => (
                  <option key={groupOffer.id} value={groupOffer.id}>
                    {offerName(groupOffer, lang)}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </div>

        <div>
          <div className="flex items-baseline justify-between gap-2">
            <label
              htmlFor={clientsFieldId}
              className="text-[12px] font-medium text-agentos-graphite"
            >
              {copy.calculator.clientsLabel}
            </label>
            <span className="text-[13px] font-semibold tabular-nums text-agentos-ink">{clients}</span>
          </div>
          <input
            id={clientsFieldId}
            type="range"
            min={1}
            max={MAX_CLIENTS}
            step={1}
            value={clients}
            onChange={(event) => setClients(Number(event.target.value))}
            aria-describedby={clientsHintId}
            className="mt-2 h-5 w-full cursor-pointer accent-agentos-ink"
          />
          <p id={clientsHintId} className="text-[11px] leading-[1.5] text-agentos-subtle">
            {copy.calculator.clientsHint}
          </p>
        </div>
      </div>

      <div aria-live="polite">
        <div className="mt-4 grid gap-2 sm:grid-cols-3">
          <div className="rounded-control border border-agentos-line bg-agentos-bg px-3 py-2 sm:px-2.5">
            <div className="flex items-baseline justify-between gap-2 sm:block">
              <p className="text-[11px] leading-tight text-agentos-subtle">
                {copy.calculator.firstMonth}
              </p>
              <p className="whitespace-nowrap text-[16px] font-semibold leading-tight tabular-nums text-agentos-ink sm:mt-1">
                {money(plan.firstMonthUsd)}
              </p>
            </div>
            <p className="mt-1 text-[11px] leading-tight text-agentos-subtle sm:mt-0.5">
              {copy.calculator.firstMonthHint}
            </p>
          </div>

          <div className="rounded-control border border-agentos-line bg-agentos-bg px-3 py-2 sm:px-2.5">
            <div className="flex items-baseline justify-between gap-2 sm:block">
              <p className="text-[11px] leading-tight text-agentos-subtle">
                {copy.calculator.steady}
              </p>
              <p className="whitespace-nowrap text-[16px] font-semibold leading-tight tabular-nums text-agentos-ink sm:mt-1">
                {money(plan.steadyMonthlyUsd)}
                <span className="text-[11px] font-normal text-agentos-subtle">
                  {copy.calculator.perMonth}
                </span>
              </p>
            </div>
            <p className="mt-1 text-[11px] leading-tight text-agentos-subtle sm:mt-0.5">
              {copy.calculator.steadyHint(earning.months)}
            </p>
          </div>

          <div className="rounded-control border border-agentos-line bg-agentos-bg px-3 py-2 sm:px-2.5">
            <div className="flex items-baseline justify-between gap-2 sm:block">
              <p className="text-[11px] leading-tight text-agentos-subtle">{copy.calculator.year}</p>
              <p className="whitespace-nowrap text-[16px] font-semibold leading-tight tabular-nums text-agentos-ink sm:mt-1">
                {money(plan.totalUsd)}
              </p>
            </div>
            <p className="mt-1 text-[11px] leading-tight text-agentos-subtle sm:mt-0.5">
              {copy.calculator.yearHint}
            </p>
          </div>
        </div>

        <div className="mt-4">
          <div
            role="img"
            aria-label={copy.calculator.chartAria(
              money(plan.firstMonthUsd),
              money(plan.steadyMonthlyUsd),
            )}
            className="flex h-20 items-end gap-1"
          >
            {plan.months.map((value, index) => (
              <div
                key={index}
                className={cn(
                  'flex-1 rounded-t-sm transition-[height] duration-300 motion-reduce:transition-none',
                  index < highlighted ? 'bg-agentos-ink' : 'bg-agentos-soft',
                )}
                style={{ height: `${Math.max(8, Math.round((value / peak) * 100))}%` }}
              />
            ))}
          </div>
          <div
            className="mt-1.5 flex items-center justify-between gap-2 text-[10px] tabular-nums text-agentos-subtle"
            aria-hidden="true"
          >
            <span>1</span>
            <span>{copy.calculator.chartCaption}</span>
            <span>12</span>
          </div>
        </div>

        <p className="mt-3 text-[11px] leading-[1.5] tabular-nums text-agentos-subtle">{math}</p>
        <p className="mt-1.5 text-[11px] leading-[1.5] text-agentos-subtle">{windowNote}</p>
        <p className="mt-2 flex items-start gap-1.5 text-[11px] leading-[1.5] text-agentos-subtle">
          <Info size={12} strokeWidth={1.8} aria-hidden="true" className="mt-0.5 shrink-0" />
          {copy.calculator.fixedNote}
        </p>
      </div>
    </Card>
  );
}
