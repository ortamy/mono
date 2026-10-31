import { publicPath } from '@/lib/site';
import type { AgentOsCopy } from './copy';
import { PRIMARY_CTA } from './hero';
import Reveal from './motion';

/** Portrait lives in public/images; publicPath keeps deploy sub-path support. */
const FOUNDER_PHOTO = publicPath('/images/founder.jpg');

/**
 * Founder trust next to a mid-page demo CTA.
 *
 * Two equal cards: the person behind the OS on the left, one low-friction next
 * step on the right. It sits immediately before the final band so the decision
 * is made twice — once after the offer, once at the end of the page.
 */
export default function FounderDemo({ copy }: { copy: AgentOsCopy['founderDemo'] }) {
  return (
    <section aria-labelledby="agent-os-founder-title" className="border-b border-agentos-line">
      <div className="mx-auto max-w-[1100px] px-5 py-16 sm:px-8 sm:py-20">
        <div className="grid gap-3 lg:grid-cols-2">
          <Reveal className="min-w-0">
            <article className="flex h-full flex-col rounded-agentos border border-agentos-line bg-agentos-card p-5 sm:p-7">
              <div className="flex items-center gap-3">
                <span className="h-px w-6 bg-agentos-line" aria-hidden="true" />
                <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-agentos-subtle">
                  {copy.founder.label}
                </span>
              </div>

              {/* eslint-disable-next-line @next/next/no-img-element -- статика из public/: publicPath нужен для деплоя в подкаталог */}
              <img
                src={FOUNDER_PHOTO}
                alt={copy.founder.photoAlt}
                width={88}
                height={88}
                loading="lazy"
                decoding="async"
                className="mt-6 h-20 w-20 rounded-full border border-agentos-line object-cover grayscale sm:h-[88px] sm:w-[88px]"
              />

              <h2
                id="agent-os-founder-title"
                className="mt-5 max-w-[420px] text-balance text-[22px] font-semibold leading-[1.2] tracking-[-0.7px] text-agentos-ink sm:text-[24px]"
              >
                {copy.founder.title}
              </h2>
              <p className="mt-3 max-w-[520px] text-pretty text-[15px] leading-[1.65] text-agentos-muted">
                {copy.founder.text}
              </p>
            </article>
          </Reveal>

          <Reveal delay={0.06} className="min-w-0">
            <article className="flex h-full flex-col rounded-agentos border border-agentos-line bg-agentos-soft p-5 sm:p-7">
              <div className="flex items-center gap-3">
                <span className="h-px w-6 bg-agentos-line" aria-hidden="true" />
                <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-agentos-subtle">
                  {copy.demo.label}
                </span>
              </div>

              <h3 className="mt-6 max-w-[420px] text-balance text-[24px] font-semibold leading-[1.15] tracking-[-0.8px] text-agentos-ink sm:text-[30px] sm:tracking-[-1.1px]">
                {copy.demo.title}
              </h3>
              <p className="mt-3 max-w-[420px] text-pretty text-[15px] leading-[1.65] text-agentos-muted">
                {copy.demo.text}
              </p>

              <div className="mt-auto pt-8">
                <a
                  href={copy.demo.cta.href}
                  target="_blank"
                  rel="noreferrer"
                  className={PRIMARY_CTA}
                >
                  {copy.demo.cta.label}
                </a>
              </div>
            </article>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
