import { FOUNDER_NAME, FOUNDER_ROLE } from '@/lib/founder';
import { publicPath } from '@/lib/site';
import type { AgentOsCopy } from './copy';
import { PRIMARY_CTA } from './hero';
import Reveal from './motion';

/** Portrait lives in public/images; publicPath keeps deploy sub-path support. */
const FOUNDER_PHOTO = publicPath('/images/founder.jpg');

/**
 * Founder trust next to a mid-page demo CTA.
 *
 * The left card is a testimonial, not a bio: a large grayscale portrait, the
 * founder quote set as display type (no quotation marks — the signature below
 * is the attribution) and the same name/role signature as the /about hero.
 * The right card keeps the low-friction next step; both cards centre their
 * content so the pair reads as one composition rather than two unrelated boxes.
 */
export default function FounderDemo({ copy }: { copy: AgentOsCopy['founderDemo'] }) {
  return (
    <section aria-labelledby="agent-os-founder-title" className="border-b border-agentos-line">
      <div className="mx-auto max-w-[1100px] px-5 py-16 sm:px-8 sm:py-20">
        <div className="grid gap-3 lg:grid-cols-2">
          <Reveal className="min-w-0">
            <article className="flex h-full flex-col items-center rounded-agentos border border-agentos-line bg-agentos-card px-6 py-9 text-center sm:px-8 sm:py-11">
              <h2
                id="agent-os-founder-title"
                className="inline-flex items-center gap-3 font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-agentos-subtle"
              >
                <span className="h-px w-6 bg-agentos-line" aria-hidden="true" />
                {copy.founder.label}
                <span className="h-px w-6 bg-agentos-line" aria-hidden="true" />
              </h2>

              <figure className="mt-7 flex w-full flex-1 flex-col items-center">
                {/* eslint-disable-next-line @next/next/no-img-element -- статика из public/: publicPath нужен для деплоя в подкаталог */}
                <img
                  src={FOUNDER_PHOTO}
                  alt={copy.founder.photoAlt}
                  width={160}
                  height={160}
                  loading="lazy"
                  decoding="async"
                  className="h-32 w-32 rounded-full border border-agentos-line object-cover grayscale sm:h-40 sm:w-40"
                />

                <blockquote className="mt-7 max-w-[430px] text-balance text-[20px] font-semibold leading-[1.32] tracking-[-0.6px] text-agentos-ink sm:text-[23px] sm:leading-[1.3] sm:tracking-[-0.8px]">
                  {copy.founder.quote}
                </blockquote>

                <figcaption className="mt-auto pt-9">
                  <p className="font-mono text-[11px] uppercase leading-none tracking-[0.18em] text-agentos-ink">
                    {FOUNDER_NAME}
                  </p>
                  <p className="mt-2 font-mono text-[11px] uppercase leading-none tracking-[0.18em] text-agentos-subtle">
                    {FOUNDER_ROLE}
                  </p>
                </figcaption>
              </figure>
            </article>
          </Reveal>

          <Reveal delay={0.06} className="min-w-0">
            <article className="flex h-full flex-col items-center rounded-agentos border border-agentos-line bg-agentos-soft px-6 py-9 text-center sm:px-8 sm:py-11">
              <p className="inline-flex items-center gap-3 font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-agentos-subtle">
                <span className="h-px w-6 bg-agentos-line" aria-hidden="true" />
                {copy.demo.label}
                <span className="h-px w-6 bg-agentos-line" aria-hidden="true" />
              </p>

              <div className="my-auto flex flex-col items-center py-10">
                <h3 className="max-w-[380px] text-balance text-[26px] font-semibold leading-[1.15] tracking-[-0.9px] text-agentos-ink sm:text-[30px] sm:tracking-[-1.1px]">
                  {copy.demo.title}
                </h3>
                <p className="mt-3 max-w-[360px] text-pretty text-[15px] leading-[1.65] text-agentos-muted">
                  {copy.demo.text}
                </p>
              </div>

              <a
                href={copy.demo.cta.href}
                target="_blank"
                rel="noreferrer"
                className={PRIMARY_CTA}
              >
                {copy.demo.cta.label}
              </a>
            </article>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
