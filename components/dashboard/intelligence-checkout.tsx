'use client';

import { useEffect, useState } from 'react';

import type { AddonLevel } from '@/lib/payments/addons';
import { CryptoCheckout } from './crypto-checkout';
import { useDashboardI18n } from './i18n';

/**
 * Покупка аддона интеллекта в настройках кабинета.
 *
 * Цены и доступность приходят с сервера (`/api/dashboard/intelligence/offer`),
 * а не из клиентского бандла: env-цена не должна утекать в JS и не должна
 * дублироваться. Компонент не рисует кнопку, если сервер сказал «нельзя»:
 * уровень уже входит в тариф или ниже активного.
 */

interface OfferLevel {
  level: AddonLevel;
  title: string;
  priceUsd: number;
  termDays: number;
  canBuy: boolean;
  renewal: boolean;
}

interface Offer {
  available: boolean;
  expiresAt: string | null;
  levels: OfferLevel[];
}

function priceLabel(amount: number): string {
  return `$${Number.isInteger(amount) ? amount : amount.toFixed(2)}`;
}

export function IntelligenceCheckout() {
  const { t } = useDashboardI18n();
  const [offer, setOffer] = useState<Offer | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;

    void (async () => {
      try {
        const response = await fetch('/api/dashboard/intelligence/offer', {
          cache: 'no-store',
          credentials: 'same-origin',
        });
        const payload: unknown = await response.json().catch(() => null);
        if (cancelled) return;

        if (!response.ok || !payload || typeof payload !== 'object') {
          setError(t.settings.intelligenceOfferError);
          return;
        }

        const data = payload as {
          available?: boolean;
          expiresAt?: unknown;
          levels?: Array<{
            level?: unknown;
            title?: unknown;
            priceUsd?: unknown;
            termDays?: unknown;
            canBuy?: unknown;
            renewal?: unknown;
          }>;
        };

        const levels = (data.levels ?? [])
          .filter(
            (item): item is {
              level: AddonLevel;
              title: string;
              priceUsd: number;
              termDays: number;
              canBuy: boolean;
              renewal: boolean;
            } =>
              (item.level === 'mindful' || item.level === 'super-smart') &&
              typeof item.title === 'string' &&
              typeof item.priceUsd === 'number' &&
              item.priceUsd > 0 &&
              typeof item.termDays === 'number' &&
              item.termDays > 0 &&
              typeof item.canBuy === 'boolean',
          )
          .map((item) => ({
            level: item.level,
            title: item.title,
            priceUsd: item.priceUsd,
            termDays: item.termDays,
            canBuy: item.canBuy,
            renewal: item.renewal === true,
          }));

        setOffer({
          available: data.available === true,
          expiresAt: typeof data.expiresAt === 'string' ? data.expiresAt : null,
          levels,
        });
      } catch {
        if (!cancelled) setError(t.settings.intelligenceOfferError);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [t.settings.intelligenceOfferError]);

  if (error) {
    return <p role="alert" className="text-[11px] text-agentos-down">{error}</p>;
  }

  if (!offer?.available) return null;

  const buyable = offer.levels.filter((level) => level.canBuy);
  if (buyable.length === 0) return null;

  return (
    <div className="mt-3 space-y-2 border-t border-agentos-line pt-3">
      {buyable.map((level) => (
        <div key={level.level} className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[12px] font-medium text-agentos-ink">
              {level.title}
              <span className="ml-2 font-normal tabular-nums text-agentos-muted">
                {t.settings.intelligenceOfferPrice(priceLabel(level.priceUsd), level.termDays)}
              </span>
            </p>
          </div>
          <CryptoCheckout
            addonLevel={level.level}
            addonRenewal={level.renewal}
            addonCurrentExpiry={offer.expiresAt}
            label={level.renewal ? t.settings.intelligenceRenew : t.settings.intelligenceBuy}
            ariaLabel={`${level.renewal ? t.settings.intelligenceRenew : t.settings.intelligenceBuy} · ${level.title}`}
          />
        </div>
      ))}
      <p className="text-[11px] leading-[1.5] text-agentos-subtle">{t.settings.intelligenceOfferNote}</p>
    </div>
  );
}
