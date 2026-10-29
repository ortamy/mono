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
  Link2,
  Megaphone,
  Percent,
  Wallet,
} from 'lucide-react';

import { PartnerRegisterForm } from '@/components/partners/partner-register-form';
import SiteFooter from '@/components/site-footer';
import SiteHeader from '@/components/site-header-server';
import { Card, Eyebrow } from '@/components/dashboard/ui';
import { buildMetadata } from '@/lib/meta';
import { REFERRAL_COOKIE_MAX_AGE } from '@/lib/affiliate';

/**
 * Лендинг партнёрской программы.
 *
 * Публичная страница без данных: партнёрские суммы и клиенты живут в
 * /partners/dashboard за авторизацией. Здесь только условия, объяснение
 * механики и форма регистрации — её можно безопасно отдавать статикой.
 *
 * Стиль — те же токены agentos, что у /pricing и кабинета: страница не должна
 * выглядеть чужой на фоне сайта. Форма — клиентский компонент, потому что
 * отправляет POST и делает редирект.
 */

export const metadata: Metadata = buildMetadata({
  title: 'Партнёрская программа — 20% с каждого клиента',
  description:
    'Приводите компании на AI-консьержа mono. и получайте 20% с каждого их платежа. Реферальная ссылка, cookie на 30 дней, выплаты после подтверждения.',
  path: '/partners',
});

const COOKIE_DAYS = REFERRAL_COOKIE_MAX_AGE / (24 * 60 * 60);

const AUDIENCE = [
  {
    icon: Building2,
    title: 'Веб-студиям',
    text: 'Делаете сайты компаниям — добавьте консьержа к сдаче проекта. Клиент платит за диалоги, вы получаете процент с каждого платежа.',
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
    text: 'С каждого платежа клиента начисляется 20%. В кабинете видно, сколько накоплено и сколько уже выплачено.',
  },
];

const RULES = [
  '20% с каждого платежа привлечённого клиента — не только с первого.',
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
    q: 'Как считается 20%?',
    a: 'От суммы каждого платежа за тариф. Например, компания оплачивает «Рост» за $99 — вам начисляется $19.80. Начисление появляется сразу после фиксации платежа в админке.',
  },
  {
    q: 'Когда и как платят?',
    a: 'Сумма копится в кабинете. Раз в месяц или по запросу мы сверяем начисления и отмечаем выплату в админке — после этого задолженность обнуляется, а начисления переходят в «Выплачено».',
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
              <Eyebrow>Партнёрская программа</Eyebrow>
              <h1 className="mt-3 max-w-[720px] text-[34px] font-semibold leading-[1.08] tracking-[-1.4px] text-agentos-ink sm:text-[46px]">
                Зарабатывайте 20% с каждым клиентом, которого приведете
              </h1>
              <p className="mt-5 max-w-[560px] text-[15px] leading-[1.65] text-agentos-muted sm:text-[17px]">
                Приводите компании на AI-консьержа mono. и получайте пятую часть с каждого их
                платежа. Без вложений, без минимального порога и без ограничения по числу компаний.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Link
                  href="#join"
                  className="inline-flex h-11 items-center gap-1.5 rounded-control bg-agentos-ink px-5 text-[14px] font-medium text-white transition-colors hover:bg-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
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
                  '20% с каждого платежа',
                  `Cookie на ${COOKIE_DAYS} дней`,
                  'Ставка закрепляется за клиентом',
                  'Выплата после подтверждения',
                ].map((item) => (
                  <li key={item} className="flex items-start gap-2 text-[13px] leading-[1.5] text-agentos-graphite">
                    <Check size={14} strokeWidth={2} aria-hidden="true" className="mt-[2px] shrink-0 text-agentos-up" />
                    {item}
                  </li>
                ))}
              </ul>
            </div>

            <Card className="p-5 sm:p-6">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <Eyebrow>Сколько это в деньгах</Eyebrow>
                  <p className="mt-2 text-[13px] leading-[1.55] text-agentos-muted">
                    Одна компания на тарифе «Рост» за год приносит партнёру больше, чем разовая
                    рекомендация.
                  </p>
                </div>
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-agentos border border-agentos-line bg-agentos-bg text-agentos-ink">
                  <Percent size={18} strokeWidth={1.7} aria-hidden="true" />
                </span>
              </div>

              <dl className="mt-5 space-y-3">
                {[
                  { plan: 'Старт', price: 49, fee: 9.8 },
                  { plan: 'Рост', price: 99, fee: 19.8 },
                  { plan: 'Премиум', price: 199, fee: 39.8 },
                ].map((row) => (
                  <div key={row.plan} className="flex items-baseline justify-between gap-3 border-b border-agentos-line pb-3 last:border-b-0 last:pb-0">
                    <dt className="text-[13px] text-agentos-muted">
                      {row.plan} · <span className="tabular-nums">${row.price}/мес</span>
                    </dt>
                    <dd className="text-[15px] font-semibold tabular-nums text-agentos-ink">${row.fee.toFixed(2)}</dd>
                  </div>
                ))}
              </dl>

              <p className="mt-5 rounded-control border border-agentos-line bg-agentos-bg px-3 py-2.5 text-[12px] leading-[1.55] text-agentos-subtle">
                Расчёт за один месяц. Пока компания платит — начисления продолжаются.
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
                Программа для тех, кто делает сайты, ведёт маркетинг или внедряет сервисы. Специально
                учиться продажам не нужно: достаточно показать работающий виджет.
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
          <div className="mx-auto grid max-w-[1100px] gap-8 px-5 py-14 sm:px-8 sm:py-16 lg:grid-cols-[minmax(0,1fr)_420px]">
            <div>
              <Eyebrow>Условия</Eyebrow>
              <h2 className="mt-3 text-[26px] font-semibold leading-[1.2] tracking-[-0.8px] text-agentos-ink sm:text-[32px]">
                Прозрачно и без мелкого шрифта
              </h2>
              <p className="mt-3 max-w-[560px] text-[14px] leading-[1.65] text-agentos-muted">
                20% — пожизненная ставка для клиента, которого вы привели: она сохраняется, пока
                компания платит за сервис. Ставка фиксируется в момент регистрации компании, поэтому
                изменения условий не затрагивают уже приведённых клиентов.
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
              <Eyebrow>Правила программы</Eyebrow>
              <ul className="mt-4 space-y-3">
                {RULES.map((rule) => (
                  <li key={rule} className="flex items-start gap-2.5 text-[13px] leading-[1.55] text-agentos-graphite">
                    <Check size={14} strokeWidth={2} aria-hidden="true" className="mt-[3px] shrink-0 text-agentos-up" />
                    {rule}
                  </li>
                ))}
              </ul>
            </Card>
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
