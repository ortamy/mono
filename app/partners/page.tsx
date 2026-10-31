import { Fragment } from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import {
  ArrowRight,
  ArrowUpRight,
  Building2,
  Check,
  Clock,
  Code2,
  Handshake,
  Info,
  Link2,
  Megaphone,
  Percent,
  Sparkles,
  Wallet,
} from 'lucide-react';

import { CommissionCalculator } from '@/components/partners/commission-calculator';
import { PartnerRegisterForm } from '@/components/partners/partner-register-form';
import SiteFooter from '@/components/site-footer';
import SiteHeader from '@/components/site-header-server';
import { Card, Eyebrow } from '@/components/dashboard/ui';
import {
  PARTNER_COMPARISON,
  PARTNER_TRACKS,
  formatTierPrice,
  formatUsd,
} from '@/lib/partner-tiers';
import { buildMetadata } from '@/lib/meta';
import { REFERRAL_COOKIE_MAX_AGE } from '@/lib/affiliate';
import { cn } from '@/lib/utils';

/**
 * Лендинг партнёрской программы.
 *
 * Публичная страница без данных: партнёрские суммы и клиенты живут в
 * /partners/dashboard за авторизацией. Здесь только условия, объяснение
 * механики и форма регистрации — её можно безопасно отдавать статикой.
 *
 * Стиль — те же токены agentos, что у /pricing и кабинета: страница не должна
 * выглядеть чужой на фоне сайта. Форма — клиентский компонент, потому что
 * отправляет POST и делает редирект. Калькулятор — тоже клиентский (вкладки
 * SaaS / Agent OS), остальные секции остаются серверной статикой.
 */

export const metadata: Metadata = buildMetadata({
  title: 'Партнёрская программа — до 30% с клиента и Agent OS',
  description:
    'Приводите компании на AI-консьержа mono. и получайте 20–30% с подписок. Для агентств — Agent OS: 15% с внедрения от $10k и 10% с ретейнера. Реферальная ссылка, cookie на 30 дней.',
  path: '/partners',
});

const COOKIE_DAYS = REFERRAL_COOKIE_MAX_AGE / (24 * 60 * 60);

/** Шкала не должна вылезать за 100% контейнера даже при правке конфига. */
const COMPARISON_MAX = Math.max(
  PARTNER_COMPARISON.widgets.annual,
  PARTNER_COMPARISON.agentOs.payout,
);
const WIDGET_BAR_WIDTH = Math.min(
  100,
  Math.round((PARTNER_COMPARISON.widgets.annual / COMPARISON_MAX) * 100),
);

const AGENT_OS_SPLIT = [
  {
    title: 'Мы берём на себя',
    items: ['Аудит процессов и данных', 'Архитектура и интеграции', 'Внедрение и запуск', 'Поддержка и развитие'],
  },
  {
    title: 'Ваша роль',
    items: ['Клиента с задачей', 'Один созвон с командой', 'Доверие на внедрении', '15% с внедрения и 10% с ретейнера'],
  },
];

const PROGRAM_TIMELINE = [
  {
    phase: 'Сейчас',
    title: 'SaaS и Agent OS',
    text: '20–30% с подписок, 15% с внедрения и 10% с ретейнера — шесть уровней в одной программе.',
  },
  {
    phase: 'Следующий уровень',
    title: 'AI-аудиты',
    text: 'Диагностика процессов и данных перед внедрением: отдельный продукт и своя ставка.',
  },
  {
    phase: 'Дальше',
    title: 'Голосовые агенты',
    text: 'Голосовые сценарии для продаж и поддержки: новый уровень и новый чек для партнёра.',
  },
];

const SCALE_NOTE =
  'Партнерская сеть масштабируется. По мере запуска новых продуктов (AI-аудиты, голосовые агенты), в этой таблице автоматически появятся новые, еще более прибыльные уровни.';

const AUDIENCE = [
  {
    icon: Building2,
    title: 'Веб-студиям',
    text: 'Делаете сайты компаниям — добавьте консьержа к сдаче проекта. А для крупных клиентов — Agent OS: 15% с контракта на внедрение.',
  },
  {
    icon: Megaphone,
    title: 'Маркетологам',
    text: 'Ведёте компании и отвечаете за заявки — предложите инструмент, который отвечает в чате 24/7, и получайте долю от подписки.',
  },
  {
    icon: Code2,
    title: 'Фрилансерам',
    text: 'Внедряете виджеты и интеграции — ссылка одна, а начисления идут, пока клиент пользуется сервисом. Без отчётов и переписки.',
  },
];

const STEPS = [
  {
    num: '01',
    icon: Handshake,
    title: 'Регистрация',
    text: 'Имя, email и пароль — кабинет создаётся сразу. Партнёрский код генерируется автоматически, его нельзя занять дважды.',
  },
  {
    num: '02',
    icon: Link2,
    title: 'Ссылка',
    text: `Копируете ссылку вида /?ref=КОД и отправляете компании. Переход сохраняется в cookie на ${COOKIE_DAYS} дней — клиент засчитается, даже если вернётся позже.`,
  },
  {
    num: '03',
    icon: Wallet,
    title: 'Выплаты',
    text: 'Ставка зависит от продукта: 20–30% с SaaS-подписок, 15% с внедрения Agent OS и 10% с ретейнера. В кабинете видно, сколько накоплено и сколько уже выплачено.',
  },
];

const RULES = [
  '20–30% с каждого платежа за SaaS-подписку — не только с первого.',
  '15% с внедрения Agent OS и 10% с ретейнера — пожизненно.',
  'Связка фиксируется при регистрации компании и не перепривязывается.',
  'Cookie хранит код 30 дней: возврат по прямой ссылке тоже засчитывается.',
  'Выплата — вручную после подтверждения; сумма к выплате видна в кабинете.',
  'Самопривлечение и накрутка кликов исключают партнёра из программы.',
];

const FAQ = [
  {
    q: 'Когда клиент считается моим?',
    a: 'В момент регистрации, если в cookie лежит ваш код (или клиент ввёл его вручную). После этого связка не меняется: клиент остаётся за партнёром, даже если позже перейдёт по чужой ссылке.',
  },
  {
    q: 'Как считается процент?',
    a: 'Ставка зависит от тарифа: Starter — 20%, Growth — 25%, Premium — 30%. Для Agent OS: 15% с Discovery и Implementation, 10% с ретейнера. Например, компания оплачивает Growth за $99 — вам начисляется $24.75 в месяц.',
  },
  {
    q: 'Когда и как платят?',
    a: 'Сумма копится в кабинете. Раз в месяц или по запросу мы сверяем начисления и отмечаем выплату в админке. Выплата за внедрение Agent OS приходит после закрытия этапа, ретейнер — ежемесячно, пока клиент пользуется сервисом.',
  },
];

export default function PartnersPage() {
  return (
    <div className="min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased">
      <SiteHeader />

      <main id="main-content">
        {/* HERO */}
        <section className="border-b border-agentos-line">
          <div className="mx-auto grid max-w-[1100px] gap-12 px-5 py-16 sm:px-8 sm:py-20 lg:grid-cols-[minmax(0,1fr)_420px] lg:items-start lg:py-24">
            <div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <Eyebrow>Партнёрская программа</Eyebrow>
                <span className="inline-flex items-center gap-1.5 rounded-control border border-agentos-line bg-agentos-card px-2 py-1 text-[10px] font-medium uppercase tracking-[0.08em] text-agentos-graphite">
                  <Sparkles size={11} strokeWidth={1.8} aria-hidden="true" className="text-agentos-ink" />
                  New: Agent OS Enterprise Tiers
                </span>
              </div>
              <h1 className="mt-4 max-w-[720px] text-[34px] font-semibold leading-[1.08] tracking-[-1.4px] text-agentos-ink sm:text-[46px]">
                Зарабатывайте 20% с каждым клиентом, которого приведете
              </h1>
              <p className="mt-5 max-w-[560px] text-[15px] leading-[1.65] text-agentos-muted sm:text-[17px]">
                Приводите компании на AI-консьержа mono. и получайте 20–30% с каждой подписки. А на
                Agent OS — 15% с внедрения контрактом от $10,000 и 10% с ретейнера. Без вложений, без
                минимального порога и без ограничения по числу компаний.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Link
                  href="#join"
                  className="inline-flex h-11 items-center gap-1.5 whitespace-nowrap rounded-control bg-agentos-ink px-5 text-[14px] font-medium text-agentos-inverseInk transition-colors hover:bg-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
                >
                  Стать партнёром
                  <ArrowRight size={15} strokeWidth={1.7} aria-hidden="true" />
                </Link>
                <Link
                  href="/partners/login"
                  className="inline-flex h-11 items-center gap-1.5 whitespace-nowrap rounded-control border border-agentos-line bg-agentos-card px-5 text-[14px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
                >
                  Войти
                </Link>
              </div>

              <ul className="mt-8 grid gap-2.5 sm:grid-cols-2">
                {[
                  '20–30% с SaaS-подписок',
                  '15% с внедрения Agent OS',
                  '10% с ретейнера — пожизненно',
                  `Cookie на ${COOKIE_DAYS} дней`,
                ].map((item) => (
                  <li key={item} className="flex items-start gap-2 text-[13px] leading-[1.5] text-agentos-graphite">
                    <Check size={14} strokeWidth={2} aria-hidden="true" className="mt-[2px] shrink-0 text-agentos-up" />
                    {item}
                  </li>
                ))}
              </ul>
            </div>

            <CommissionCalculator />
          </div>
        </section>

        {/* ENTERPRISE GOLDMINE */}
        <section
          aria-labelledby="agent-os-goldmine-title"
          className="border-b border-agentos-line bg-agentos-card"
        >
          <div className="mx-auto grid max-w-[1100px] gap-10 px-5 py-14 sm:px-8 sm:py-16 lg:grid-cols-[minmax(0,1fr)_440px] lg:items-center">
            <div>
              <Eyebrow>Enterprise Goldmine</Eyebrow>
              <h2
                id="agent-os-goldmine-title"
                className="mt-3 max-w-[620px] text-[26px] font-semibold leading-[1.2] tracking-[-0.8px] text-agentos-ink sm:text-[32px]"
              >
                Почему Agent OS — это ваш главный чек.
              </h2>
              <p className="mt-4 max-w-[560px] text-[14px] leading-[1.7] text-agentos-muted">
                Одна сделка по внедрению Agent OS приносит партнеру больше, чем год продаж обычных
                виджетов. Мы берем всю техническую работу на себя, вы просто приводите клиента и
                получаете % от контракта на $100,000+.
              </p>

              <div className="mt-6 grid gap-5 sm:grid-cols-2">
                {AGENT_OS_SPLIT.map((group) => (
                  <div key={group.title}>
                    <p className="text-[10px] font-medium uppercase tracking-[0.1em] text-agentos-subtle">
                      {group.title}
                    </p>
                    <ul className="mt-3 space-y-2">
                      {group.items.map((item) => (
                        <li
                          key={item}
                          className="flex items-start gap-2 text-[12px] leading-[1.5] text-agentos-graphite"
                        >
                          <Check
                            size={12}
                            strokeWidth={2}
                            aria-hidden="true"
                            className="mt-[3px] shrink-0 text-agentos-up"
                          />
                          {item}
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>

              <Link
                href="/agent-os"
                className="mt-6 inline-flex items-center gap-1 text-[13px] font-medium text-agentos-ink underline underline-offset-4 transition-colors hover:text-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card"
              >
                Agent OS
                <ArrowUpRight size={13} strokeWidth={1.7} aria-hidden="true" />
              </Link>
            </div>

            <Card className="bg-agentos-bg p-5 sm:p-6">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <Eyebrow>Сравнение дохода</Eyebrow>
                  <p className="mt-2 text-[12px] leading-[1.55] text-agentos-muted">
                    Одна сделка против года продаж виджетов.
                  </p>
                </div>
                <span className="shrink-0 rounded-control border border-agentos-line bg-agentos-card px-2 py-1 font-mono text-[10px] uppercase tracking-[0.08em] text-agentos-subtle">
                  1 vs {PARTNER_COMPARISON.widgets.count}
                </span>
              </div>

              <div className="mt-5 space-y-5">
                <div>
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="text-[13px] font-medium text-agentos-ink">
                      {PARTNER_COMPARISON.widgets.count} виджетов
                    </p>
                    <p className="text-[15px] font-semibold tabular-nums text-agentos-ink">
                      {formatUsd(PARTNER_COMPARISON.widgets.annual)}
                      <span className="ml-1 text-[10px] font-normal text-agentos-subtle">/год</span>
                    </p>
                  </div>
                  <p className="mt-0.5 text-[11px] tabular-nums text-agentos-subtle">
                    {PARTNER_COMPARISON.widgets.tierName} · {PARTNER_COMPARISON.widgets.rate}% ·{' '}
                    {formatUsd(PARTNER_COMPARISON.widgets.payoutPerWidget, { cents: true })} с подписки
                  </p>
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-agentos-soft" aria-hidden="true">
                    <div
                      className="h-full rounded-full bg-agentos-graphite"
                      style={{ width: `${WIDGET_BAR_WIDTH}%` }}
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="text-[13px] font-medium text-agentos-ink">1 внедрение Agent OS</p>
                    <p className="text-[15px] font-semibold tabular-nums text-agentos-ink">
                      {formatUsd(PARTNER_COMPARISON.agentOs.payout)}
                    </p>
                  </div>
                  <p className="mt-0.5 text-[11px] tabular-nums text-agentos-subtle">
                    {PARTNER_COMPARISON.agentOs.tierName} · {PARTNER_COMPARISON.agentOs.rate}% · разово
                  </p>
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-agentos-soft" aria-hidden="true">
                    <div className="h-full w-full rounded-full bg-agentos-ink" />
                  </div>
                </div>
              </div>

              <div className="mt-5 border-t border-agentos-line pt-4">
                <p className="text-[12px] leading-[1.55] text-agentos-muted">
                  Одна сделка приносит больше, чем {PARTNER_COMPARISON.widgets.count} подписок за год.
                  Клиентов — один.
                </p>
                <p className="mt-1.5 text-[12px] font-medium tabular-nums text-agentos-ink">
                  +{formatUsd(PARTNER_COMPARISON.delta)} к году виджетов
                </p>
              </div>

              <p className="mt-3 text-[10px] leading-[1.5] text-agentos-subtle">
                Расчёт: {PARTNER_COMPARISON.widgets.count} подписок {PARTNER_COMPARISON.widgets.tierName} ×{' '}
                {formatUsd(PARTNER_COMPARISON.widgets.payoutPerWidget, { cents: true })} × 12 месяцев.
              </p>
            </Card>
          </div>
        </section>

        {/* КОМУ ПОДХОДИТ */}
        <section className="border-b border-agentos-line">
          <div className="mx-auto max-w-[1100px] px-5 py-14 sm:px-8 sm:py-16">
            <div className="max-w-[640px]">
              <Eyebrow>Кому подходит</Eyebrow>
              <h2 className="mt-3 text-[26px] font-semibold leading-[1.2] tracking-[-0.8px] text-agentos-ink sm:text-[32px]">
                Тем, кто уже работает с бизнесами
              </h2>
              <p className="mt-3 text-[14px] leading-[1.65] text-agentos-muted">
                Программа для тех, кто делает сайты, ведёт маркетинг или внедряет сервисы. Начните
                с работающего виджета, а когда клиент дорос до автоматизации — продайте Agent OS:
                техническую часть берём на себя.
              </p>
            </div>

            <div className="mt-8 grid gap-4 md:grid-cols-3">
              {AUDIENCE.map((item) => {
                const Icon = item.icon;
                return (
                  <Card key={item.title} className="p-5">
                    <span className="flex h-9 w-9 items-center justify-center rounded-control border border-agentos-line bg-agentos-bg text-agentos-ink">
                      <Icon size={16} strokeWidth={1.7} aria-hidden="true" />
                    </span>
                    <h3 className="mt-4 text-[15px] font-semibold tracking-[-0.2px] text-agentos-ink">
                      {item.title}
                    </h3>
                    <p className="mt-2 text-[13px] leading-[1.6] text-agentos-muted">{item.text}</p>
                  </Card>
                );
              })}
            </div>
          </div>
        </section>

        {/* КАК ЭТО РАБОТАЕТ */}
        <section className="border-b border-agentos-line bg-agentos-card">
          <div className="mx-auto max-w-[1100px] px-5 py-14 sm:px-8 sm:py-16">
            <div className="max-w-[640px]">
              <Eyebrow>Как это работает</Eyebrow>
              <h2 className="mt-3 text-[26px] font-semibold leading-[1.2] tracking-[-0.8px] text-agentos-ink sm:text-[32px]">
                Три шага, без интеграций и отчётов
              </h2>
            </div>

            <ol className="mt-8 grid gap-4 md:grid-cols-3">
              {STEPS.map((step) => {
                const Icon = step.icon;
                return (
                  <li key={step.num} className="rounded-agentos border border-agentos-line bg-agentos-bg p-5">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-[11px] font-medium tabular-nums tracking-[0.1em] text-agentos-subtle">
                        {step.num}
                      </span>
                      <Icon size={16} strokeWidth={1.7} aria-hidden="true" className="text-agentos-subtle" />
                    </div>
                    <h3 className="mt-4 text-[15px] font-semibold tracking-[-0.2px] text-agentos-ink">
                      {step.title}
                    </h3>
                    <p className="mt-2 text-[13px] leading-[1.6] text-agentos-muted">{step.text}</p>
                  </li>
                );
              })}
            </ol>
          </div>
        </section>

        {/* УСЛОВИЯ */}
        <section className="border-b border-agentos-line">
          <div className="mx-auto max-w-[1100px] px-5 py-14 sm:px-8 sm:py-16">
            <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_420px]">
              <div>
                <Eyebrow>Условия программы</Eyebrow>
                <h2 className="mt-3 text-[26px] font-semibold leading-[1.2] tracking-[-0.8px] text-agentos-ink sm:text-[32px]">
                  Прозрачно и без мелкого шрифта
                </h2>
                <p className="mt-3 max-w-[560px] text-[14px] leading-[1.65] text-agentos-muted">
                  Процент зависит от продукта и уровня: 20–30% с SaaS-подписок, 15% с внедрения
                  Agent OS и 10% с ретейнера. Ставка фиксируется за клиентом в момент регистрации,
                  поэтому изменения условий не затрагивают уже приведённых клиентов.
                </p>

                <div className="mt-6 grid gap-3 sm:grid-cols-2">
                  <div className="rounded-agentos border border-agentos-line bg-agentos-card p-4">
                    <p className="flex items-center gap-2 text-[12px] font-medium text-agentos-ink">
                      <Clock size={14} strokeWidth={1.8} aria-hidden="true" />
                      Окно атрибуции
                    </p>
                    <p className="mt-1.5 text-[12px] leading-[1.55] text-agentos-muted">
                      {COOKIE_DAYS} дней с перехода по ссылке.
                    </p>
                  </div>
                  <div className="rounded-agentos border border-agentos-line bg-agentos-card p-4">
                    <p className="flex items-center gap-2 text-[12px] font-medium text-agentos-ink">
                      <Wallet size={14} strokeWidth={1.8} aria-hidden="true" />
                      Минимальная выплата
                    </p>
                    <p className="mt-1.5 text-[12px] leading-[1.55] text-agentos-muted">
                      Нет. Выплачиваем накопленное по запросу.
                    </p>
                  </div>
                </div>
              </div>

              <Card className="p-5 sm:p-6">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <Eyebrow>Ставки программы</Eyebrow>
                    <p className="mt-2 text-[13px] leading-[1.55] text-agentos-muted">
                      Сводная таблица по всем продуктам.
                    </p>
                  </div>
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-agentos border border-agentos-line bg-agentos-bg text-agentos-ink">
                    <Percent size={18} strokeWidth={1.7} aria-hidden="true" />
                  </span>
                </div>

                <table className="mt-4 w-full border-collapse text-left">
                  <caption className="sr-only">
                    Ставки партнёрской программы по продуктам и уровням
                  </caption>
                  <thead>
                    <tr className="border-b border-agentos-line">
                      <th
                        scope="col"
                        className="pb-2 text-[10px] font-medium uppercase tracking-[0.1em] text-agentos-subtle"
                      >
                        Уровень
                      </th>
                      <th
                        scope="col"
                        className="pb-2 text-right text-[10px] font-medium uppercase tracking-[0.1em] text-agentos-subtle"
                      >
                        Ставка
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {PARTNER_TRACKS.map((track) => (
                      <Fragment key={track.id}>
                        <tr>
                          <th
                            colSpan={2}
                            scope="colgroup"
                            className="pt-3 pb-1 text-left text-[10px] font-medium uppercase tracking-[0.1em] text-agentos-graphite"
                          >
                            {track.label}
                          </th>
                        </tr>
                        {track.tiers.map((item) => (
                          <tr key={item.id} className="border-b border-agentos-line last:border-b-0">
                            <td className="py-2 pr-3 text-[12px] text-agentos-muted">
                              <span className="font-medium text-agentos-ink">{item.name}</span>
                              <span className="ml-1.5 tabular-nums text-agentos-subtle">
                                {formatTierPrice(item)}
                                {item.priceSuffix ?? ''}
                              </span>
                            </td>
                            <td className="py-2 text-right text-[13px] font-semibold tabular-nums text-agentos-ink">
                              {item.rate}%
                            </td>
                          </tr>
                        ))}
                      </Fragment>
                    ))}
                  </tbody>
                </table>
              </Card>
            </div>

            <div className="mt-10">
              <div className="relative grid gap-6 sm:grid-cols-3">
                <span
                  aria-hidden="true"
                  className="absolute left-2 right-2 top-2 hidden h-px bg-agentos-line sm:block"
                />
                {PROGRAM_TIMELINE.map((stage, index) => (
                  <div key={stage.phase} className="relative">
                    <span className="relative z-10 flex h-4 w-4 items-center justify-center rounded-full border border-agentos-line bg-agentos-bg">
                      <span
                        className={cn(
                          'h-1.5 w-1.5 rounded-full',
                          index === 0 ? 'bg-agentos-ink' : 'bg-agentos-faint',
                        )}
                      />
                    </span>
                    <p className="mt-3 font-mono text-[10px] uppercase tracking-[0.1em] text-agentos-subtle">
                      {stage.phase}
                    </p>
                    <p className="mt-1 text-[14px] font-medium text-agentos-ink">{stage.title}</p>
                    <p className="mt-1.5 max-w-[340px] text-[12px] leading-[1.55] text-agentos-muted">
                      {stage.text}
                    </p>
                  </div>
                ))}
              </div>

              <p className="mt-6 flex items-start gap-2 rounded-control border border-agentos-line bg-agentos-card px-4 py-3 text-[12px] leading-[1.6] text-agentos-muted">
                <Info
                  size={14}
                  strokeWidth={1.8}
                  aria-hidden="true"
                  className="mt-0.5 shrink-0 text-agentos-subtle"
                />
                {SCALE_NOTE}
              </p>

              <Card className="mt-6 p-5 sm:p-6">
                <Eyebrow>Правила программы</Eyebrow>
                <ul className="mt-4 grid gap-3 sm:grid-cols-2">
                  {RULES.map((rule) => (
                    <li
                      key={rule}
                      className="flex items-start gap-2.5 text-[13px] leading-[1.55] text-agentos-graphite"
                    >
                      <Check
                        size={14}
                        strokeWidth={2}
                        aria-hidden="true"
                        className="mt-[3px] shrink-0 text-agentos-up"
                      />
                      {rule}
                    </li>
                  ))}
                </ul>
              </Card>
            </div>
          </div>
        </section>

        {/* РЕГИСТРАЦИЯ */}
        <section id="join" className="scroll-mt-20 border-b border-agentos-line bg-agentos-card">
          <div className="mx-auto grid max-w-[1100px] gap-10 px-5 py-14 sm:px-8 sm:py-16 lg:grid-cols-[minmax(0,1fr)_420px]">
            <div>
              <Eyebrow>Регистрация партнёра</Eyebrow>
              <h2 className="mt-3 text-[26px] font-semibold leading-[1.2] tracking-[-0.8px] text-agentos-ink sm:text-[32px]">
                Кабинет и ссылка — за минуту
              </h2>
              <p className="mt-3 max-w-[520px] text-[14px] leading-[1.65] text-agentos-muted">
                После регистрации сразу откроется кабинет: ссылка с вашим кодом, статистика по
                компаниям и начислениям. Пароль хранится только в виде хеша.
              </p>

              <ul className="mt-6 space-y-3">
                {[
                  'Ссылку можно отправлять в мессенджере, ставить на сайт или в подпись.',
                  'Клиент, вернувшийся в течение 30 дней, всё равно засчитается.',
                  'Одна компания — один партнёр: чужих клиентов перехватить нельзя.',
                ].map((item) => (
                  <li key={item} className="flex items-start gap-2.5 text-[13px] leading-[1.55] text-agentos-graphite">
                    <Check size={14} strokeWidth={2} aria-hidden="true" className="mt-[3px] shrink-0 text-agentos-up" />
                    {item}
                  </li>
                ))}
              </ul>

              <p className="mt-6 text-[13px] text-agentos-muted">
                Уже зарегистрированы?{' '}
                <Link href="/partners/login" className="font-medium text-agentos-ink underline underline-offset-4">
                  Войти в кабинет
                </Link>
              </p>
            </div>

            <Card className="p-5 sm:p-6">
              <PartnerRegisterForm />
            </Card>
          </div>
        </section>

        {/* FAQ */}
        <section>
          <div className="mx-auto max-w-[1100px] px-5 py-14 sm:px-8 sm:py-16">
            <div className="max-w-[640px]">
              <Eyebrow>Частые вопросы</Eyebrow>
              <h2 className="mt-3 text-[26px] font-semibold leading-[1.2] tracking-[-0.8px] text-agentos-ink sm:text-[32px]">
                Что обычно спрашивают
              </h2>
            </div>

            <div className="mt-8 grid gap-4 md:grid-cols-3">
              {FAQ.map((item) => (
                <Card key={item.q} className="p-5">
                  <h3 className="text-[14px] font-semibold leading-[1.4] tracking-[-0.2px] text-agentos-ink">
                    {item.q}
                  </h3>
                  <p className="mt-2 text-[13px] leading-[1.6] text-agentos-muted">{item.a}</p>
                </Card>
              ))}
            </div>

            <div className="mt-8 flex flex-wrap items-center gap-3 rounded-agentos border border-agentos-line bg-agentos-card px-5 py-4">
              <p className="text-[13px] leading-[1.55] text-agentos-muted">
                Остались вопросы по условиям или выплатам?
              </p>
              <a
                href="https://t.me/mono_supporty"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-[13px] font-medium text-agentos-ink underline underline-offset-4"
              >
                Написать в Telegram
                <ArrowUpRight size={13} strokeWidth={1.7} aria-hidden="true" />
              </a>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
