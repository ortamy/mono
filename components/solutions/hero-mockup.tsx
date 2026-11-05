import { Check, Send, Sparkles } from 'lucide-react';

import type { SolutionsHeroMockupCopy } from './copy';

/**
 * Hero visual for /for-small-business: a split mockup of the two artefacts the client
 * actually buys — a modern niche website on the left and the Telegram lead
 * notification with the one-click «Approve» action on the right.
 *
 * It is decorative: the value proposition is already stated in the hero copy,
 * so the whole group is hidden from assistive tech instead of asking a screen
 * reader to walk through fake UI. Colours come from tokens only, so the mockup
 * flips correctly between the light and dark theme.
 *
 * Takes the copy as a prop instead of a `lang`: the same mockup is a shared
 * piece of the hub, and reading a dictionary inside would tie the component to
 * the page that happens to render it first (the old /system had that coupling).
 */
export default function HeroMockup({ mockup }: { mockup: SolutionsHeroMockupCopy }) {
  const { website, chat } = mockup;

  return (
    <div className="grid gap-4 lg:grid-cols-[1.25fr_1fr]" aria-hidden="true">
      {/* ---------------------------- website card --------------------------- */}
      <div className="overflow-hidden rounded-agentos border border-agentos-line bg-agentos-card shadow-sm">
        <div className="flex items-center gap-3 border-b border-agentos-line px-4 py-2.5">
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-agentos-faint" />
            <span className="h-2 w-2 rounded-full bg-agentos-faint" />
            <span className="h-2 w-2 rounded-full bg-agentos-faint" />
          </span>
          <span className="mx-auto rounded-full border border-agentos-line bg-agentos-soft px-3 py-1 text-[10px] text-agentos-subtle">
            prime-realty.ge
          </span>
          <span className="text-[10px] font-medium text-agentos-faint">24/7</span>
        </div>

        <div className="p-4 sm:p-5">
          <div className="flex items-center justify-between gap-3">
            <p className="text-[13px] font-semibold tracking-[-0.2px] text-agentos-ink">
              {website.brand}
            </p>
            <nav className="hidden items-center gap-3 text-[10px] text-agentos-subtle sm:flex">
              {website.nav.map((item) => (
                <span key={item}>{item}</span>
              ))}
              <span className="rounded-control border border-agentos-line bg-agentos-card px-2 py-1 text-[10px] font-medium text-agentos-ink">
                {website.badge}
              </span>
            </nav>
          </div>

          <div className="mt-5">
            <p className="text-[10px] uppercase tracking-[0.12em] text-agentos-faint">
              {website.note}
            </p>
            <p className="mt-1.5 text-[19px] font-semibold leading-[1.15] tracking-[-0.6px] text-agentos-ink sm:text-[22px]">
              {website.title}
            </p>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {website.listings.map((listing) => (
              <div
                key={listing.title}
                className="overflow-hidden rounded-control border border-agentos-line bg-agentos-bg"
              >
                <div className="h-20 w-full border-b border-agentos-line bg-agentos-soft" />
                <div className="p-2.5">
                  <p className="text-[10.5px] font-medium text-agentos-ink">{listing.title}</p>
                  <div className="mt-1 flex items-center justify-between gap-2">
                    <p className="text-[11px] font-semibold tabular-nums text-agentos-ink">
                      {listing.price}
                    </p>
                    <span className="inline-flex items-center gap-1 rounded-full bg-agentos-soft px-1.5 py-0.5 text-[8.5px] font-medium text-agentos-subtle">
                      <Sparkles size={8} strokeWidth={1.8} />
                      {website.badge}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="mt-4 flex items-center gap-2 rounded-control border border-agentos-line bg-agentos-soft px-3 py-2">
            <Sparkles size={12} strokeWidth={1.7} className="shrink-0 text-agentos-subtle" />
            <p className="text-[10.5px] leading-snug text-agentos-muted">{website.note}</p>
          </div>
        </div>
      </div>

      {/* ---------------------------- telegram card -------------------------- */}
      <div className="flex flex-col overflow-hidden rounded-agentos border border-agentos-line bg-agentos-card shadow-sm">
        <div className="flex items-center gap-2.5 border-b border-agentos-line px-3.5 py-2.5">
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-agentos-ink text-agentos-inverseInk">
            <Send size={13} strokeWidth={1.8} />
          </span>
          <div className="min-w-0">
            <p className="truncate text-[11.5px] font-semibold text-agentos-ink">{chat.title}</p>
            <p className="flex items-center gap-1 text-[9px] text-agentos-subtle">
              <span className="h-1.5 w-1.5 rounded-full bg-agentos-up" />
              {chat.status}
            </p>
          </div>
        </div>

        <div className="flex flex-1 flex-col gap-2 p-3.5">
          <p className="max-w-[85%] self-start rounded-agentos rounded-tl-[2px] bg-agentos-soft px-2.5 py-2 text-[10.5px] leading-snug text-agentos-ink">
            {chat.client}
          </p>
          <p className="max-w-[88%] self-end rounded-agentos rounded-tr-[2px] bg-agentos-ink px-2.5 py-2 text-[10.5px] leading-snug text-agentos-inverseInk">
            {chat.assistant}
          </p>

          <div className="mt-1 rounded-control border border-agentos-line bg-agentos-bg p-2.5">
            <p className="text-[8.5px] font-medium uppercase tracking-[0.12em] text-agentos-faint">
              {chat.leadLabel}
            </p>
            <p className="mt-1 text-[11px] font-semibold leading-snug text-agentos-ink">
              {chat.leadName}
            </p>

            <div className="mt-2.5 flex items-center gap-2">
              <span className="inline-flex flex-1 items-center justify-center gap-1 whitespace-nowrap rounded-control bg-agentos-ink px-2 py-1.5 text-[10px] font-medium text-agentos-inverseInk">
                <Check size={10} strokeWidth={2.4} />
                {chat.approve}
              </span>
              <span className="inline-flex items-center justify-center whitespace-nowrap rounded-control border border-agentos-line px-2 py-1.5 text-[10px] font-medium text-agentos-muted">
                {chat.later}
              </span>
            </div>
          </div>

          <p className="mt-auto flex items-center gap-1 self-end pt-1 text-[9px] text-agentos-subtle">
            <Check size={10} strokeWidth={2.4} className="text-agentos-upText" />
            {chat.approved}
          </p>
        </div>
      </div>
    </div>
  );
}
