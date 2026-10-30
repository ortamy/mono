import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft, ArrowUpRight, Check, MessageSquare } from 'lucide-react';
import SiteHeader from '@/components/site-header-server';
import { FREE_TRIAL_MESSAGES, WIDGET_PLANS } from '@/data/agent-packages';
import { Card, Eyebrow } from '@/components/dashboard/ui';
import { CryptoCheckout } from '@/components/dashboard/crypto-checkout';
import { buildMetadata } from '@/lib/meta';

/**
 * Тарифы для клиента: сюда ведёт кнопка «Подключить тариф» из кабинета, когда
 * бесплатные диалоги закончились, и кнопка «Все тарифы» с лендинга продукта
 * (/concierge).
 *
 * Цифры и описания берутся из WIDGET_PLANS (data/agent-packages.ts) — того же
 * каталога, из которого считается лимит в кабинете и промо-блок на лендинге.
 * Поэтому цена здесь не может разъехаться с той, что клиент видел раньше.
 *
 * Страница серверная: статический экспорт отдаёт её как обычный HTML, а
 * интерактивности, кроме ссылок, здесь нет.
 *
 * Canonical строится через buildMetadata: раньше у страницы был только title,
 * и /pricing оставался без canonical и og:url — а после разделения бренда на
 * него ссылается лендинг продукта, то есть страница стала точкой входа.
 */
export const metadata: Metadata = buildMetadata({
  title: 'Тарифы AI-консьержа — Starter $49, Growth $99, Premium $199',
  description: `Тарифы AI-консьержа mono. в USD: Старт — $49/мес, Рост — $99/мес, Премиум — $199/мес. Бесплатный старт на ${FREE_TRIAL_MESSAGES} диалогов, дальше — подписка под поток обращений.`,
  path: '/pricing',
  languages: { ru: '/pricing', en: '/en/pricing', 'x-default': '/pricing' },
});

/**
 * Тарифы подключаются вручную — счёт, оплата и активация в кабинете. Но CTA
 * берём из каталога (`plan.cta`): «Старт»/«Рост» ведут на регистрацию, где есть
 * бесплатные диалоги, «Премиум» — на форму связи. Раньше все кнопки вели в
 * Telegram, и человек не мог начать бесплатно с этой страницы.
 */
const CONTACT_URL = 'https://t.me/mono_supporty';

export default function PricingPage() {
  return (
    <div className="min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased">
      {/* Страница тарифов — публичная: раньше у неё не было ни шапки, ни футера,
          и человек, которому скинули ссылку, не мог вернуться на сайт. */}
      <SiteHeader />
      <main id="main-content" className="mx-auto w-full max-w-[1120px] px-5 py-10 sm:px-8 sm:py-14">
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-1.5 text-[12px] font-medium text-agentos-muted transition-colors hover:text-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-4 focus-visible:ring-offset-agentos-bg"
        >
          <ArrowLeft size={14} strokeWidth={1.8} aria-hidden="true" />
          В кабинет
        </Link>

        <div className="mx-auto mt-8 max-w-[640px] text-center">
          <Eyebrow>Тарифы</Eyebrow>
          <h1 className="mt-3 text-[32px] font-semibold leading-[1.1] tracking-[-1.2px] text-agentos-ink sm:text-[40px]">
            Выберите тариф для бизнеса
          </h1>
          <p className="mt-4 text-[15px] leading-[1.65] text-agentos-muted">
            Бесплатный старт — {FREE_TRIAL_MESSAGES} диалогов без карты. Когда лимит
            заканчивается, консьерж останавливается: тариф возвращает его в работу и снимает
            ограничение.
          </p>
        </div>

        <div className="mt-12 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {WIDGET_PLANS.map((plan) => (
            <Card
              key={plan.id}
              className={
                plan.popular
                  ? 'flex flex-col border-agentos-ink ring-1 ring-agentos-ink/25'
                  : 'flex flex-col border-agentos-line'
              }
            >
              <div className="flex items-start justify-between gap-3 px-5 pt-5">
                <div>
                  <Eyebrow>{plan.popular ? 'Рекомендуем' : 'Тариф'}</Eyebrow>
                  <h2 className="mt-2 text-[18px] font-semibold tracking-[-0.3px] text-agentos-ink">
                    {plan.title}
                  </h2>
                </div>
                <div className="text-right">
                  <p className="text-[24px] font-semibold leading-none tracking-[-0.8px] text-agentos-ink">
                    {plan.price}
                  </p>
                  <p className="mt-1 text-[11px] leading-tight text-agentos-subtle">{plan.term}</p>
                </div>
              </div>

              <p className="mt-3 px-5 text-[13px] leading-[1.55] text-agentos-muted">{plan.desc}</p>

              {typeof plan.free_messages === 'number' && (
                <p className="mt-3 px-5 text-[12px] font-medium text-agentos-graphite">
                  {plan.free_messages} диалогов бесплатно до оплаты
                </p>
              )}

              <ul className="mt-4 flex-1 space-y-2 px-5 pb-1">
                {plan.features.map((feature) => (
                  <li
                    key={feature}
                    className="flex items-start gap-2 text-[13px] leading-[1.55] text-agentos-graphite"
                  >
                    <Check
                      size={14}
                      strokeWidth={2}
                      aria-hidden="true"
                      className="mt-[3px] shrink-0 text-agentos-up"
                    />
                    <span>{feature}</span>
                  </li>
                ))}
              </ul>

              <div className="mt-6 px-5 pb-5">
                <Link
                  href={plan.cta.href}
                  className={
                    plan.popular
                      ? 'flex h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-control bg-agentos-ink text-[13px] font-medium text-white transition-colors hover:bg-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card'
                      : 'flex h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card text-[13px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card'
                  }
                >
                  {plan.cta.label}
                  <ArrowUpRight size={14} strokeWidth={1.8} aria-hidden="true" />
                </Link>
              </div>
            </Card>
          ))}
        </div>

        {/*
          Self-serve checkout: основной способ — крипта через BlockBee
          (USDT/USDC). Счёт создаётся сервером и привязывается к аккаунту,
          поэтому без сессии модалка предлагает войти. Рядом — ручной путь
          «по счёту» для тех, кому нужен TBC/банк.
        */}
        <Card className="mt-8">
          <div className="flex flex-col gap-5 px-5 py-6 sm:flex-row sm:items-center sm:justify-between sm:px-7">
            <div className="max-w-[520px]">
              <Eyebrow>Оплата</Eyebrow>
              <h2 className="mt-2 text-[17px] font-semibold tracking-[-0.3px] text-agentos-ink">
                Оплатите сразу — тариф включится сам
              </h2>
              <p className="mt-2 text-[13px] leading-[1.65] text-agentos-muted">
                Криптовалюта USDT/USDC через BlockBee. Счёт привязывается к аккаунту, поэтому нужен вход;
                тариф включается после подтверждения сети. Карты не подключаем — если нужен счёт на
                компанию, оплата через TBC/банк.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <CryptoCheckout defaultPlanId="start" variant="solid" />
              <a
                href="https://t.me/mono_supporty"
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-3.5 text-[13px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
              >
                Оплатить счёт
              </a>
            </div>
          </div>
        </Card>

        <div className="mt-10 flex flex-wrap items-center justify-center gap-3 text-[13px]">
          <Link
            href="/dashboard"
            className="inline-flex h-10 items-center gap-1.5 rounded-control border border-agentos-line bg-agentos-card px-3.5 text-[13px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
          >
            <ArrowLeft size={14} strokeWidth={1.8} aria-hidden="true" />
            К кабинету
          </Link>
          <a
            href="https://t.me/mono_supporty"
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-3.5 text-[13px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
          >
            <MessageSquare size={14} strokeWidth={1.8} aria-hidden="true" />
            Задать вопрос
          </a>
        </div>

        <Card className="mt-14">
          <div className="max-w-[640px] px-5 py-6 sm:px-7">
            <Eyebrow>Как подключить</Eyebrow>
            <h2 className="mt-2 text-[17px] font-semibold tracking-[-0.3px] text-agentos-ink">
              Счёт, оплата и активация вручную
            </h2>
            <p className="mt-3 text-[13px] leading-[1.65] text-agentos-muted">
              Напишите в Telegram: подтвердим тариф, выставим счёт на компанию или ИП и
              после оплаты включим тариф в кабинете. Ограничение бесплатного лимита снимется
              само — скрипт на сайте менять не нужно. Оплата — переводом по счёту в USD;
              картой — по ссылке банка, которую пришлём вместе со счётом. Или оплатите
              криптовалютой (USDT/USDC) в кабинете: платёж проверяется автоматически.
            </p>
          </div>
        </Card>
      </main>
    </div>
  );
}
