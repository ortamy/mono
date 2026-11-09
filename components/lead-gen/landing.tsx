import Link from 'next/link';
import {
  ArrowRight,
  Bot,
  Check,
  LayoutDashboard,
  Plus,
  Search,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

import {
  leadGenCopy,
  type LeadGenCopy,
  type LeadGenLang,
  type LeadGenPricingOffer,
} from '@/data/lead-gen';
import { AEO_AUDIT_PROOF } from '@/data/ai-audit';
import AuditWidget from '@/components/lead-gen/audit-widget';
import { cn } from '@/lib/utils';

/**
 * Тело страницы /ai-search и её EN-двойника /en/ai-search.
 *
 * Один компонент на два языка: страницы отличаются только словарём и <html lang>.
 * Секции и якоря (#problem, #how, #method, #proof, #pricing, #faq) стабильны,
 * чтобы ссылки из других страниц не расходились с разметкой.
 *
 * Сценарий страницы — одна задача на первом экране:
 *   hero (заголовок → бейджи → поле URL) → боль → процесс → методика → proof →
 *   тарифы (с переходом «Узнали оценку? Теперь исправим») → FAQ.
 * Методика и proof стоят ниже: они снимают возражения уже после того, как
 * человек увидел оценку, и не отвлекают от главного действия.
 *
 * Это не заглушка: AI Search (AEO) продаётся как настоящий продукт, поэтому
 * страница индексируется и получает общий хром сайта. Корневой `<main>` с
 * id main-content добавляет страница (как у /ai-audience), а не этот компонент:
 * хром и семантические landmark'и остаются ответственностью app/*\/page.tsx.
 *
 * Цвета — только agentos-токены, иконки — lucide-react, подписи кнопок не
 * длиннее двух слов (docs/ui/RULES.md §1; оффер тарифной карточки —
 * утверждённое исключение). Тексты и цены приходят из data/lead-gen.ts, чтобы
 * RU и EN не разъезжались.
 */

const STEP_ICONS: readonly LucideIcon[] = [Search, LayoutDashboard, Bot];

const PRIMARY_CTA =
  'inline-flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded-control bg-agentos-ink px-5 text-[13.5px] font-medium text-agentos-inverseInk transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg';

const SECONDARY_CTA =
  'inline-flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-bg px-5 text-[13.5px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg';

/** Серая пилюля-факт под заголовком hero: иконка + короткая подпись. */
const BADGE =
  'inline-flex items-center gap-1.5 rounded-full border border-agentos-line bg-agentos-soft px-3 py-1.5 text-small text-agentos-muted';

function SectionHead({
  label,
  title,
  lead,
}: {
  label: string;
  title: string;
  lead?: string;
}) {
  return (
    <div>
      <p className="text-[11px] uppercase tracking-[0.1em] text-agentos-faint">{label}</p>
      <h2 className="mt-3 max-w-[760px] text-[28px] font-semibold leading-[1.15] tracking-[-1.2px] text-agentos-ink sm:text-[38px]">
        {title}
      </h2>
      {lead ? (
        <p className="mt-4 max-w-[620px] text-[15px] leading-[1.65] text-agentos-muted">{lead}</p>
      ) : null}
    </div>
  );
}

/**
 * Одна широкая карточка вместо сетки разовых пакетов.
 *
 * Слева — оффер и две подписки SaaS-модели (Agent OS $29/мес и AEO-агент
 * $49/мес), справа — два действия. Планы показываются прямо в карточке, чтобы
 * человек видел полную стоимость владения, а не только цену агента. Никакого
 * мелкого текста про смету или крипту: только подписка.
 */
function PricingOfferCard({ offer }: { offer: LeadGenPricingOffer }) {
  return (
    <article className="overflow-hidden rounded-agentos border border-agentos-ink bg-agentos-card">
      <div className="grid gap-8 p-6 sm:p-10 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
        <div>
          <p className="text-[11px] uppercase tracking-[0.1em] text-agentos-subtle">{offer.eyebrow}</p>
          <h3 className="mt-3 max-w-[560px] text-[28px] font-semibold leading-[1.12] tracking-[-1px] text-agentos-ink sm:text-[36px]">
            {offer.title}
          </h3>
          <p className="mt-4 max-w-[620px] text-[15px] leading-[1.65] text-agentos-muted sm:text-[16px]">
            {offer.text}
          </p>

          <ul className="mt-7 grid gap-3 sm:grid-cols-2">
            {offer.plans.map((plan) => (
              <li
                key={plan.name}
                className="rounded-control border border-agentos-line bg-agentos-bg px-4 py-3"
              >
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-[13.5px] font-medium text-agentos-ink">{plan.name}</span>
                  <span className="whitespace-nowrap font-mono text-[12px] tabular-nums text-agentos-muted">
                    {plan.price}
                  </span>
                </div>
                <p className="mt-1 text-[12.5px] leading-[1.5] text-agentos-muted">{plan.note}</p>
              </li>
            ))}
          </ul>
        </div>

        <div className="flex flex-col gap-2.5 lg:min-w-[280px]">
          <Link href={offer.primary.href} className={cn(PRIMARY_CTA, 'w-full')}>
            {offer.primary.label}
            <ArrowRight size={15} strokeWidth={1.7} aria-hidden="true" />
          </Link>
          <Link href={offer.secondary.href} className={cn(SECONDARY_CTA, 'w-full')}>
            {offer.secondary.label}
          </Link>
        </div>
      </div>
    </article>
  );
}

function AnswerMapMockup({ mockup }: { mockup: LeadGenCopy['hero']['mockup'] }) {
  return (
    <div className="rounded-agentos border border-agentos-line bg-agentos-card p-5 sm:p-6">
      <div className="flex items-center justify-between gap-4">
        <p className="text-[11px] uppercase tracking-[0.1em] text-agentos-faint">{mockup.label}</p>
        <span className="rounded-full border border-agentos-line bg-agentos-bg px-2.5 py-1 text-[10px] text-agentos-subtle">
          {mockup.badge}
        </span>
      </div>

      <p className="mt-5 rounded-control border border-agentos-line bg-agentos-bg px-3 py-2 text-[12.5px] leading-[1.55] text-agentos-muted">
        {mockup.query}
      </p>

      <div className="mt-5 space-y-4">
        {mockup.rows.map((row) => (
          <div key={row.label}>
            <div className="flex items-baseline justify-between gap-4">
              <span className="text-[13px] font-medium text-agentos-ink">{row.label}</span>
              <span className="font-mono text-[12px] tabular-nums text-agentos-muted">{row.value}</span>
            </div>
            <div className="mt-2 h-1.5 w-full rounded-full bg-agentos-soft" aria-hidden="true">
              <div className="h-1.5 rounded-full bg-agentos-ink" style={{ width: `${row.width}%` }} />
            </div>
          </div>
        ))}
      </div>

      <p className="mt-5 text-[11px] leading-[1.5] text-agentos-subtle">{mockup.note}</p>
    </div>
  );
}

export default function LeadGenLanding({ lang }: { lang: LeadGenLang }) {
  const copy = leadGenCopy(lang);
  const proof = AEO_AUDIT_PROOF;
  const measuredAt = proof.calibration.measuredAt ? proof.calibration.measuredAt.slice(0, 10) : '';
  const marketAverage = proof.calibration.averageScore;

  return (
    <>
      {/* 1. HERO: одна задача — ввести URL. Заголовок, бейджи и поле аудита
          стоят по центру; здесь нет CTA на тарифы и длинных описаний. */}
      <section className="relative isolate overflow-hidden border-b border-agentos-line">
        {/* Свет композиции — волосяная сетка по токену --mono-grid, гаснущая к
            краям радиальной маской. Ни картинок, ни цветных градиентов: глубина
            держится линией и поверхностью (docs/ui/TOKENS.md §6). */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 -z-10 [background-image:linear-gradient(to_right,var(--mono-grid)_1px,transparent_1px),linear-gradient(to_bottom,var(--mono-grid)_1px,transparent_1px)] [background-size:80px_80px] [mask-image:radial-gradient(ellipse_60%_55%_at_50%_38%,black,transparent_100%)]"
        />

        <div className="mx-auto flex max-w-[1100px] flex-col items-center px-5 pb-20 pt-24 text-center sm:px-8 sm:pb-24 sm:pt-28 lg:pb-28 lg:pt-32">
          <h1 className="max-w-[880px] text-balance text-h2-lg font-semibold text-agentos-ink sm:text-h1 lg:text-display">
            {copy.hero.title}
          </h1>
          <p className="mt-5 max-w-[560px] text-balance text-body-lg text-agentos-muted sm:text-lead">
            {copy.hero.lead}
          </p>

          {/* Три факта за один взгляд: без регистрации, 24 проверки и реальный
              средний балл калибровки — не выдуманная цифра. */}
          <ul className="mt-7 flex flex-wrap items-center justify-center gap-2">
            {copy.hero.badges.map((badge) => (
              <li key={badge} className={BADGE}>
                <Check size={14} strokeWidth={2} className="shrink-0 text-agentos-ink" aria-hidden="true" />
                {badge}
              </li>
            ))}
            {marketAverage !== null ? (
              <li className={BADGE}>
                <Check size={14} strokeWidth={2} className="shrink-0 text-agentos-ink" aria-hidden="true" />
                {copy.hero.marketBadge.replace('{score}', String(marketAverage))}
              </li>
            ) : null}
          </ul>

          {/* Широкое поле аудита — единственное действие первого экрана. */}
          <div className="mt-10 w-full max-w-2xl">
            <AuditWidget lang={lang} />
          </div>
        </div>
      </section>

      {/* 2. ПРОБЛЕМА: AI рекомендует конкурентов, а бизнес теряет заявки и выручку. */}
      <section id="problem" className="scroll-mt-20 border-b border-agentos-line">
        <div className="mx-auto max-w-[1100px] px-5 py-14 sm:px-8 sm:py-20">
          <SectionHead label={copy.problem.label} title={copy.problem.title} />
          <ul className="mt-8 grid gap-4 md:grid-cols-3">
            {copy.problem.items.map((item, index) => (
              <li
                key={item}
                className="rounded-agentos border border-agentos-line bg-agentos-card p-5 sm:p-6"
              >
                <span className="font-mono text-[12px] tabular-nums text-agentos-faint">
                  0{index + 1}
                </span>
                <p className="mt-3 text-[14px] leading-[1.6] text-agentos-muted">{item}</p>
              </li>
            ))}
          </ul>
          <div className="mt-4">
            <AnswerMapMockup mockup={copy.hero.mockup} />
          </div>
        </div>
      </section>

      {/* 3. ТРИ ШАГА: бесплатный скан → подписка Agent OS → найм агента. */}
      <section id="how" className="scroll-mt-20 border-b border-agentos-line bg-agentos-card">
        <div className="mx-auto max-w-[1100px] px-5 py-14 sm:px-8 sm:py-20">
          <SectionHead label={copy.how.label} title={copy.how.title} lead={copy.how.lead} />
          <ol className="mt-10 grid gap-4 md:grid-cols-3">
            {copy.how.steps.map((step, index) => {
              const Icon = STEP_ICONS[index] ?? Search;

              return (
                <li
                  key={step.num}
                  className="flex flex-col rounded-agentos border border-agentos-line bg-agentos-bg p-5 sm:p-6"
                >
                  <div className="flex items-center justify-between gap-4">
                    <span className="font-mono text-[12px] tabular-nums text-agentos-faint">
                      {step.num}
                    </span>
                    <span
                      className="inline-flex h-10 w-10 items-center justify-center rounded-control border border-agentos-line text-agentos-ink"
                      aria-hidden="true"
                    >
                      <Icon size={18} strokeWidth={1.5} />
                    </span>
                  </div>
                  <h3 className="mt-5 text-[17px] font-semibold tracking-[-0.3px] text-agentos-ink">
                    {step.title}
                  </h3>
                  <p className="mt-3 text-[13.5px] leading-[1.6] text-agentos-muted">{step.desc}</p>
                  <ul className="mt-4 space-y-2 border-t border-agentos-line pt-4">
                    {step.bullets.map((bullet) => (
                      <li
                        key={bullet}
                        className="flex gap-2.5 text-[13px] leading-[1.5] text-agentos-muted"
                      >
                        <Check
                          size={14}
                          strokeWidth={2}
                          className="mt-0.5 shrink-0 text-agentos-ink"
                          aria-hidden="true"
                        />
                        <span>{bullet}</span>
                      </li>
                    ))}
                  </ul>
                </li>
              );
            })}
          </ol>
        </div>
      </section>

      {/* 4. МЕТОДИКА: 24 проверки в 7 категориях — почему оценке можно верить.
          Стоит ниже hero, чтобы не конкурировать с полем аудита. */}
      <section id="method" className="scroll-mt-20 border-b border-agentos-line">
        <div className="mx-auto max-w-[1100px] px-5 py-14 sm:px-8 sm:py-20">
          <SectionHead label={copy.method.label} title={copy.method.title} lead={copy.method.lead} />
          <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {copy.method.items.map((item) => (
              <li key={item.title} className="rounded-agentos border border-agentos-line bg-agentos-card p-5 sm:p-6">
                <div className="flex items-start justify-between gap-4">
                  <span className="font-mono text-xs uppercase tracking-wide text-agentos-faint">
                    {item.count}
                  </span>
                  <span
                    className="inline-flex h-8 w-8 items-center justify-center rounded-control border border-agentos-line text-agentos-ink"
                    aria-hidden="true"
                  >
                    <Check size={14} strokeWidth={2} />
                  </span>
                </div>
                <h3 className="mt-4 text-base font-semibold tracking-tight text-agentos-ink">
                  {item.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-agentos-muted">{item.desc}</p>
              </li>
            ))}
          </ul>
          <p className="mt-5 max-w-[760px] text-xs leading-relaxed text-agentos-faint">
            {copy.method.note}
          </p>
        </div>
      </section>

      {/* 5. PROOF: калибровка на публичных сайтах + client zero. */}
      {proof.enabled && proof.calibration.sites > 0 ? (
        <section id="proof" className="scroll-mt-20 border-b border-agentos-line bg-agentos-card">
          <div className="mx-auto max-w-[1100px] px-5 py-14 sm:px-8 sm:py-20">
            <SectionHead label={copy.proof.label} title={copy.proof.title} lead={copy.proof.lead} />
            <div className="mt-8 grid gap-4 md:grid-cols-3">
              <article className="rounded-agentos border border-agentos-line bg-agentos-bg p-5 sm:p-6">
                <p className="text-xs uppercase tracking-wide text-agentos-faint">
                  {copy.proof.calibrationLabel}
                </p>
                <p className="mt-3 text-3xl font-semibold leading-none tabular-nums tracking-tight text-agentos-ink">
                  {proof.calibration.sites}
                </p>
                <p className="mt-1 text-sm text-agentos-muted">{copy.proof.sitesLabel}</p>
                <dl className="mt-4 space-y-1.5 border-t border-agentos-line pt-3 text-sm text-agentos-muted">
                  <div className="flex justify-between gap-3">
                    <dt>{copy.proof.averageLabel}</dt>
                    <dd className="font-mono tabular-nums text-agentos-ink">
                      {proof.calibration.averageScore ?? '—'}/100
                    </dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt>{copy.proof.medianLabel}</dt>
                    <dd className="font-mono tabular-nums text-agentos-ink">
                      {proof.calibration.medianScore ?? '—'}/100
                    </dd>
                  </div>
                </dl>
                {measuredAt ? <p className="mt-2 text-xs text-agentos-faint">{measuredAt}</p> : null}
                <p className="mt-1 text-xs text-agentos-faint">
                  {copy.proof.readableLabel
                    .replace('{readable}', String(proof.calibration.sites))
                    .replace('{total}', String(proof.calibration.sampleSize || proof.calibration.sites))}
                </p>
              </article>

              <article className="rounded-agentos border border-agentos-line bg-agentos-bg p-5 sm:p-6">
                <p className="text-xs uppercase tracking-wide text-agentos-faint">
                  {copy.proof.clientZeroLabel}
                </p>
                <p className="mt-3 text-3xl font-semibold leading-none tabular-nums tracking-tight text-agentos-ink">
                  {proof.clientZero.after ?? '—'}
                </p>
                <p className="mt-1 text-sm text-agentos-muted">{proof.clientZero.domain}</p>
                <p className="mt-4 border-t border-agentos-line pt-3 text-sm leading-relaxed text-agentos-muted">
                  {copy.proof.clientZeroNote}
                </p>
              </article>

              <article className="rounded-agentos border border-agentos-line bg-agentos-bg p-5 sm:p-6">
                <p className="text-xs uppercase tracking-wide text-agentos-faint">
                  {copy.proof.methodTitle}
                </p>
                <p className="mt-4 text-sm leading-relaxed text-agentos-muted">{copy.proof.methodDesc}</p>
                <Link
                  href="#method"
                  className="mt-4 inline-flex text-sm font-medium text-agentos-ink underline underline-offset-4"
                >
                  {lang === 'ru' ? 'Методика' : 'Methodology'}
                </Link>
              </article>
            </div>
            <p className="mt-5 max-w-[760px] text-xs leading-relaxed text-agentos-faint">
              {copy.proof.disclaimer.replace('{date}', measuredAt || '—')}
            </p>
          </div>
        </section>
      ) : null}

      {/* 6. ТАРИФЫ: вместо трёх разовых пакетов — одна подписка.
          Заголовок ведёт от балла к исправлению, карточка продаёт AEO-агента
          как ежемесячную роль, а не как одноразовый аудит. */}
      <section id="pricing" className="scroll-mt-20 border-b border-agentos-line">
        <div className="mx-auto max-w-[1100px] px-5 py-16 sm:px-8 sm:py-24">
          <div className="mx-auto max-w-[720px] text-center">
            <p className="text-[11px] uppercase tracking-[0.1em] text-agentos-faint">
              {copy.pricing.label}
            </p>
            <h2 className="mt-4 text-balance text-[28px] font-semibold leading-[1.15] tracking-[-1.2px] text-agentos-ink sm:text-[38px]">
              {copy.pricing.transition}
            </h2>
          </div>

          <div className="mt-10">
            <PricingOfferCard offer={copy.pricing.offer} />
          </div>
        </div>
      </section>

      {/* 7. FAQ */}
      <section id="faq" className="scroll-mt-20 border-b border-agentos-line bg-agentos-card">
        <div className="mx-auto max-w-[900px] px-5 py-14 sm:px-8 sm:py-20">
          <SectionHead label={copy.faq.label} title={copy.faq.title} />
          <div className="mt-8 border-t border-agentos-line">
            {copy.faq.items.map((item) => (
              <details key={item.q} className="group border-b border-agentos-line py-4">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 rounded-[2px] text-[15px] font-medium text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card [&::-webkit-details-marker]:hidden">
                  <span>{item.q}</span>
                  <Plus
                    size={16}
                    strokeWidth={1.75}
                    aria-hidden="true"
                    className="shrink-0 text-agentos-subtle transition-transform duration-200 group-open:rotate-45"
                  />
                </summary>
                <p className="mt-3 max-w-[720px] text-[13.5px] leading-[1.65] text-agentos-muted">
                  {item.a}
                </p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* 8. ФИНАЛЬНЫЙ CTA */}
      <section className="border-b border-agentos-line pb-24 sm:pb-28">
        <div className="mx-auto max-w-[1100px] px-5 py-14 sm:px-8 sm:py-20">
          <div className="flex flex-col gap-6 rounded-agentos border border-agentos-line bg-agentos-card p-6 sm:p-10 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <h2 className="max-w-[620px] text-[24px] font-semibold leading-[1.2] tracking-[-0.8px] text-agentos-ink sm:text-[30px]">
                {copy.finalCta.title}
              </h2>
              <p className="mt-3 max-w-[560px] text-[14px] leading-[1.6] text-agentos-muted">
                {copy.finalCta.lead}
              </p>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row">
              <Link href={copy.finalCta.primaryHref} className={PRIMARY_CTA}>
                {copy.finalCta.primary}
                <ArrowRight size={15} strokeWidth={1.7} aria-hidden="true" />
              </Link>
              <Link href={copy.finalCta.secondaryHref} className={SECONDARY_CTA}>
                {copy.finalCta.secondary}
              </Link>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
