import type { Metadata } from 'next';
import {
  ArrowRight,
  CalendarClock,
  Check,
  Clock,
  MessageSquare,
  PhoneCall,
  PhoneOff,
  Play,
  Send,
  ShieldCheck,
} from 'lucide-react';

import SiteHeader from '@/components/site-header';
import SiteFooter from '@/components/site-footer';
import VoiceDemo from '@/components/voice/voice-demo';
import VoiceForm from '@/components/voice/voice-form';
import { buildMetadata } from '@/lib/meta';
import { TELEGRAM } from '@/lib/header-nav';

/**
 * Целевая страница голосового AI-администратора (/voice).
 *
 * Это тест спроса на новую услугу, а не публичная страница раздела: в главное
 * меню её не добавляем, ссылка уходит напрямую клиникам. Заявки идут на общий
 * POST /api/lead с source: 'voice' — по нему в админке и Telegram видно, что
 * клиент пришёл именно с этой страницы.
 *
 * Тема — светлая палитра agentos.* (в тёмной теме переключается через токены),
 * стиль — редакционный mono.: Inter, чернила и волосяные линии, без градиентов
 * и «AI-сфер». Единственный интерактив — демо-плеер и форма.
 */

export const metadata: Metadata = buildMetadata({
  title: 'Голосовой AI-администратор для клиник',
  description:
    'AI отвечает на звонки клиники 24/7 живым голосом: консультирует по ценам, записывает на приём и присылает расшифровку в Telegram. Пилот — от 150 GEL/мес.',
  path: '/voice',
});

const HERO_FACTS = [
  { label: 'Доступность', value: '24/7' },
  { label: 'Языки', value: 'KA · RU · EN' },
  { label: 'Первый ответ', value: '< 1 сек' },
];

const PROBLEM_TIMELINE = [
  { time: '13:10', text: 'Администратор на обеде — звонок не принят.' },
  { time: '20:40', text: 'Клиника закрыта, автоответчик предлагает перезвонить.' },
  { time: '21:05', text: 'Пациент записался к конкуренту.' },
];

const SOLUTION_POINTS = [
  'Отвечает в обед, в выходной и в праздники',
  'Называет цены из вашего прайса, а не из интернета',
  'Бронирует свободное время и фиксирует услугу',
  'Переводит сложный вопрос на администратора',
];

const STEPS = [
  {
    num: '01',
    icon: PhoneCall,
    title: 'Пациент звонит на ваш номер',
    text: 'Тот же номер, что стоит на сайте и в Google. На старте — переадресация, позже можно подключить SIP напрямую.',
  },
  {
    num: '02',
    icon: CalendarClock,
    title: 'AI отвечает и бронирует время',
    text: 'Здоровается, отвечает на вопросы по прайсу и правилам клиники, предлагает свободные слоты и записывает пациента.',
  },
  {
    num: '03',
    icon: MessageSquare,
    title: 'Запись приходит в Telegram',
    text: 'Имя, телефон, услуга, время и расшифровка звонка — сразу после разговора, без ручного ввода.',
  },
];

const TECH = [
  { name: 'Vapi.ai', role: 'Телефония и оркестрация', text: 'Принимает звонок, держит диалог и передаёт управление между сервисами.' },
  { name: 'Deepgram', role: 'Распознавание речи', text: 'Превращает речь пациента в текст — в том числе с грузинским акцентом.' },
  { name: 'ElevenLabs', role: 'Синтез голоса', text: 'Отвечает живым голосом с паузами и интонацией, а не роботом из автоответчика.' },
  { name: 'LLM + база клиники', role: 'Сценарий разговора', text: 'Отвечает только по вашему прайсу, часам и правилам записи. Не импровизирует.' },
];

const PIPELINE = ['Звонок', 'Vapi.ai', 'Deepgram', 'LLM', 'ElevenLabs', 'Ответ'];

const PLANS = [
  {
    id: 'pilot',
    kicker: 'Для теста',
    title: 'Голосовой пилот',
    price: '150',
    desc: 'Один номер и базовые сценарии: цены, часы, запись. Чтобы проверить спрос без большого контракта.',
    features: [
      'Номер и базовая телефония включены',
      'Сценарии: цены, часы, запись на приём',
      'Записи и расшифровки в Telegram',
      'Настройка под ваш прайс и правила',
    ],
    cta: 'Выбрать пилот',
    featured: true,
  },
  {
    id: 'all',
    kicker: 'Текст + голос',
    title: 'Всё включено',
    price: '300',
    desc: 'Голосовой администратор и текстовый консьерж на сайте работают по одной базе знаний.',
    features: [
      'Всё из тарифа «Голосовой пилот»',
      'Текстовый AI-консьерж на сайте',
      'Единая база знаний для голоса и текста',
      'Приоритетная настройка и поддержка',
    ],
    cta: 'Обсудить внедрение',
    featured: false,
  },
];

const FAQ = [
  {
    q: 'А он понимает грузинский?',
    a: 'Да. Грузинский, русский и английский. Язык определяется по первой фразе пациента; для номера можно зафиксировать основной язык.',
  },
  {
    q: 'Что если он не знает ответа?',
    a: 'Не выдумывает. В рабочие часы переводит на администратора, в нерабочие — записывает вопрос и отправляет его в Telegram, чтобы вы перезвонили.',
  },
  {
    q: 'Это будет звучать как робот?',
    a: 'Голос синтезирует ElevenLabs: с паузами и интонацией. В демо выше звучит браузерный синтезатор — в продукте голос заметно живее.',
  },
  {
    q: 'Что нужно для запуска?',
    a: 'Номер, прайс, часы работы и правила записи. Настройка занимает несколько дней; тестовые звонки делаем до того, как перевести на AI реальную линию.',
  },
];

const eyebrow = 'text-[11px] uppercase tracking-[0.1em] text-agentos-faint';
const heading = 'text-[28px] font-semibold leading-[1.12] tracking-[-1.2px] text-agentos-ink sm:text-[38px]';
const lead = 'text-[15px] leading-[1.65] text-agentos-muted';

export default function VoicePage() {
  return (
    <div className="min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased">
      <SiteHeader />

      <main id="main-content">
        {/* 1. ГЕРОЙ: обещание и два действия. Демо — якорь, форма — якорь. */}
        <section className="border-b border-agentos-line">
          <div className="mx-auto grid max-w-[1160px] gap-12 px-5 py-14 sm:px-8 sm:py-20 lg:grid-cols-[1.05fr_0.95fr] lg:items-center lg:gap-16 lg:py-24">
            <div>
              <span className="inline-flex items-center gap-2 rounded-full border border-agentos-line bg-agentos-card px-3 py-1.5 text-[12px] text-agentos-muted">
                <span className="h-1.5 w-1.5 rounded-full bg-agentos-ink" aria-hidden="true" />
                Пилот для клиник Тбилиси
              </span>

              <h1 className="mt-7 text-balance text-[36px] font-semibold leading-[1.05] tracking-[-1.8px] text-agentos-ink sm:text-[54px] lg:text-[58px]">
                Голосовой{' '}
                <span className="whitespace-nowrap max-[359px]:whitespace-normal">AI-администратор.</span>{' '}
                <span className="block text-agentos-muted">Отвечает на звонки, пока вы лечите.</span>
              </h1>

              <p className="mt-6 max-w-[560px] text-[15px] leading-[1.65] text-agentos-muted sm:text-[17px]">
                Пациенты звонят, даже когда клиника закрыта. Наш AI отвечает живым голосом,
                консультирует по ценам и записывает на приём 24/7.
              </p>

              <div className="mt-9 flex flex-col gap-3 sm:flex-row">
                <a
                  href="#demo"
                  className="inline-flex h-12 items-center justify-center gap-2 rounded-control bg-agentos-ink px-6 text-[15px] font-medium text-white transition-colors hover:bg-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
                >
                  <Play size={15} strokeWidth={2.2} fill="currentColor" aria-hidden="true" />
                  Послушать демо-звонок
                </a>
                <a
                  href="#voice-form"
                  className="inline-flex h-12 items-center justify-center gap-2 rounded-control border border-agentos-line bg-agentos-card px-6 text-[15px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
                >
                  Обсудить внедрение
                  <ArrowRight size={15} strokeWidth={1.8} aria-hidden="true" />
                </a>
              </div>

              <dl className="mt-10 grid grid-cols-2 gap-x-6 gap-y-4 border-t border-agentos-line pt-6 sm:grid-cols-3">
                {HERO_FACTS.map((fact) => (
                  <div key={fact.label}>
                    <dt className="text-[10px] uppercase tracking-[0.08em] text-agentos-subtle">{fact.label}</dt>
                    <dd className="mt-1 text-[14px] font-medium tabular-nums text-agentos-ink">{fact.value}</dd>
                  </div>
                ))}
              </dl>
            </div>

            {/* Правая колонка — не картинка, а макет звонка: что именно слышит
                пациент и что получает клиника. Никаких 3D-роботов. */}
            <div className="rounded-[12px] border border-agentos-line bg-agentos-card">
              <div className="flex items-center justify-between gap-3 border-b border-agentos-line px-5 py-4">
                <span className="text-[11px] uppercase tracking-[0.1em] text-agentos-subtle">Входящий звонок</span>
                <span className="font-mono text-[11px] tabular-nums text-agentos-muted">21:47</span>
              </div>

              <div className="px-5 py-6">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="text-[16px] font-medium tracking-[-0.2px] text-agentos-ink">+995 5•• ••• ••7</p>
                    <p className="mt-1 text-[12px] text-agentos-muted">Новый пациент · чистка</p>
                  </div>
                  <span className="rounded-[4px] border border-agentos-line px-2 py-1 text-[10px] uppercase tracking-[0.08em] text-agentos-muted">
                    AI
                  </span>
                </div>

                <div className="mt-6 flex h-14 items-end gap-[3px]" aria-hidden="true">
                  {[22, 38, 54, 72, 44, 86, 58, 34, 66, 96, 74, 42, 28, 52, 80, 62, 36, 50, 88, 68, 40, 26, 46, 70, 92, 60, 32, 48, 76, 56, 30, 20].map((height, index) => (
                    <span
                      key={index}
                      style={{ height: `${height}%` }}
                      className={index < 22 ? 'flex-1 rounded-[1px] bg-agentos-ink' : 'flex-1 rounded-[1px] bg-agentos-line'}
                    />
                  ))}
                </div>
                <div className="mt-2 flex items-center justify-between font-mono text-[10px] tabular-nums text-agentos-faint">
                  <span>00:12</span>
                  <span>00:38</span>
                </div>

                <div className="mt-6 space-y-4 border-t border-agentos-line pt-5">
                  <div>
                    <p className="text-[10px] uppercase tracking-[0.08em] text-agentos-subtle">AI-администратор</p>
                    <p className="mt-1.5 text-[14px] leading-[1.55] text-agentos-ink">
                      «Профессиональная чистка — от 100 лари. В четверг есть окно в 19:30 — записать вас?»
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase tracking-[0.08em] text-agentos-subtle">Пациент</p>
                    <p className="mt-1.5 text-[14px] leading-[1.55] text-agentos-muted">«Да, давайте в четверг.»</p>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-agentos-line px-5 py-4">
                <span className="inline-flex items-center gap-1.5 text-[12px] text-agentos-muted">
                  <Check size={13} strokeWidth={2.2} aria-hidden="true" />
                  Запись создана
                </span>
                <span className="font-mono text-[11px] tabular-nums text-agentos-muted">0.8 с до ответа</span>
              </div>
            </div>
          </div>
        </section>

        {/* 2. ПРОБЛЕМА / РЕШЕНИЕ — две колонки, без карточек с тенями. */}
        <section className="border-b border-agentos-line">
          <div className="mx-auto max-w-[1160px] px-5 py-20 sm:px-8 sm:py-24">
            <p className={eyebrow}>/ Проблема и решение</p>
            <div className="mt-10 grid gap-px overflow-hidden rounded-[12px] border border-agentos-line bg-agentos-line lg:grid-cols-2">
              <article className="bg-agentos-bg p-6 sm:p-9">
                <div className="flex items-center gap-2 text-agentos-muted">
                  <PhoneOff size={15} strokeWidth={1.8} aria-hidden="true" />
                  <p className="text-[11px] uppercase tracking-[0.1em]">Проблема</p>
                </div>
                <h2 className="mt-4 text-[26px] font-semibold leading-[1.15] tracking-[-1px] text-agentos-ink sm:text-[32px]">
                  Пропущенный звонок = потерянный пациент.
                </h2>
                <p className={`mt-4 ${lead}`}>
                  Администратор занят пациентом, ушёл на обед или у клиники выходной.
                  Пациент не ждёт — он набирает следующую клинику из списка.
                </p>

                <ol className="mt-8 space-y-4 border-t border-agentos-line pt-6">
                  {PROBLEM_TIMELINE.map((item) => (
                    <li key={item.time} className="grid grid-cols-[48px_1fr] gap-3">
                      <span className="font-mono text-[12px] tabular-nums text-agentos-faint">{item.time}</span>
                      <span className="text-[14px] leading-[1.55] text-agentos-muted">{item.text}</span>
                    </li>
                  ))}
                </ol>
              </article>

              <article className="bg-agentos-card p-6 sm:p-9">
                <div className="flex items-center gap-2 text-agentos-muted">
                  <PhoneCall size={15} strokeWidth={1.8} aria-hidden="true" />
                  <p className="text-[11px] uppercase tracking-[0.1em]">Решение</p>
                </div>
                <h2 className="mt-4 text-[26px] font-semibold leading-[1.15] tracking-[-1px] text-agentos-ink sm:text-[32px]">
                  AI берёт трубку на первом гудке.
                </h2>
                <p className={`mt-4 ${lead}`}>
                  Голос звучит естественно, понимает грузинский, русский и английский.
                  Отвечает по вашему прайсу, бронирует время и передаёт сложное администратору.
                </p>

                <ul className="mt-8 space-y-3 border-t border-agentos-line pt-6">
                  {SOLUTION_POINTS.map((point) => (
                    <li key={point} className="flex gap-2.5 text-[14px] leading-[1.55] text-agentos-muted">
                      <Check size={14} strokeWidth={2.2} className="mt-[3px] shrink-0 text-agentos-ink" aria-hidden="true" />
                      <span>{point}</span>
                    </li>
                  ))}
                </ul>
              </article>
            </div>
          </div>
        </section>

        {/* 3. ДЕМО-ЗВОНОК — якорь из героя. */}
        <section id="demo" className="scroll-mt-24 border-b border-agentos-line bg-agentos-card">
          <div className="mx-auto grid max-w-[1160px] gap-12 px-5 py-20 sm:px-8 sm:py-24 lg:grid-cols-[0.8fr_1.2fr] lg:items-start">
            <div>
              <p className={eyebrow}>/ Демо-звонок</p>
              <h2 className={`mt-4 ${heading}`}>Один звонок целиком.</h2>
              <p className={`mt-4 max-w-[440px] ${lead}`}>
                Пациент спрашивает цену, получает ответ и записывается на чистку.
                Ниже — сценарий с таймингами: запустите его и послушайте, как держится разговор.
              </p>

              <dl className="mt-10 grid grid-cols-2 gap-x-6 gap-y-6 border-t border-agentos-line pt-6">
                <div>
                  <dt className="text-[10px] uppercase tracking-[0.08em] text-agentos-subtle">Первый ответ</dt>
                  <dd className="mt-1 text-[24px] font-semibold tracking-[-0.8px] tabular-nums text-agentos-ink">0.8 с</dd>
                </div>
                <div>
                  <dt className="text-[10px] uppercase tracking-[0.08em] text-agentos-subtle">Длительность</dt>
                  <dd className="mt-1 text-[24px] font-semibold tracking-[-0.8px] tabular-nums text-agentos-ink">38 с</dd>
                </div>
                <div>
                  <dt className="text-[10px] uppercase tracking-[0.08em] text-agentos-subtle">Языки</dt>
                  <dd className="mt-1 text-[14px] font-medium text-agentos-ink">Грузинский · русский · английский</dd>
                </div>
                <div>
                  <dt className="text-[10px] uppercase tracking-[0.08em] text-agentos-subtle">Итог</dt>
                  <dd className="mt-1 text-[14px] font-medium text-agentos-ink">Запись и расшифровка в Telegram</dd>
                </div>
              </dl>

              <p className="mt-8 flex items-start gap-2 text-[12px] leading-[1.55] text-agentos-muted">
                <ShieldCheck size={14} strokeWidth={1.8} className="mt-0.5 shrink-0" aria-hidden="true" />
                Демо-сценарий, не запись реального пациента. Голос в демо — браузерный синтез.
              </p>
            </div>

            <VoiceDemo />
          </div>
        </section>

        {/* 4. КАК ЭТО РАБОТАЕТ — три шага, без одинаковых карточек. */}
        <section className="border-b border-agentos-line">
          <div className="mx-auto max-w-[1160px] px-5 py-20 sm:px-8 sm:py-24">
            <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className={eyebrow}>/ Как это работает</p>
                <h2 className={`mt-4 ${heading}`}>Три шага, без замены процесса.</h2>
              </div>
              <p className="max-w-[360px] text-[13px] leading-[1.6] text-agentos-muted">
                Новую CRM и обучение администраторов не внедряем. AI встраивается в текущий номер
                и отправляет записи туда, где вы уже работаете.
              </p>
            </div>

            <ol className="mt-12 grid gap-8 md:grid-cols-3 md:gap-6">
              {STEPS.map((step) => (
                <li key={step.num} className="border-t border-agentos-line pt-6">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-[40px] font-semibold leading-none tracking-[-1.8px] tabular-nums text-agentos-faint">
                      {step.num}
                    </span>
                    <step.icon size={18} strokeWidth={1.6} className="text-agentos-muted" aria-hidden="true" />
                  </div>
                  <h3 className="mt-5 text-[18px] font-semibold leading-[1.25] tracking-[-0.4px] text-agentos-ink">
                    {step.title}
                  </h3>
                  <p className="mt-2.5 text-[14px] leading-[1.6] text-agentos-muted">{step.text}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* 5. ТЕХНОЛОГИИ — компактный блок доверия. */}
        <section className="border-b border-agentos-line bg-agentos-card">
          <div className="mx-auto max-w-[1160px] px-5 py-20 sm:px-8 sm:py-24">
            <div className="grid gap-10 lg:grid-cols-[0.9fr_1.1fr] lg:items-start lg:gap-14">
              <div>
                <p className={eyebrow}>/ Технологии</p>
                <h2 className={`mt-4 ${heading}`}>Собрано на рабочем стеке.</h2>
                <p className={`mt-4 max-w-[460px] ${lead}`}>
                  Не конструктор и не скрипт-дерево: телефония, распознавание речи и синтез голоса —
                  отдельные компоненты. Любой можно заменить, если появятся лучше.
                </p>

                <div className="mt-8 rounded-agentos border border-agentos-line bg-agentos-bg p-5 sm:p-6">
                  <p className="text-[10px] uppercase tracking-[0.08em] text-agentos-subtle">Задержка ответа</p>
                  <p className="mt-2 text-[42px] font-semibold leading-none tracking-[-2px] tabular-nums text-agentos-ink">
                    &lt; 1 сек
                  </p>
                  <p className="mt-3 text-[12px] leading-[1.55] text-agentos-muted">
                    От последней фразы пациента до первого слова AI. Быстрее, чем человек успевает
                    сказать «Алло».
                  </p>
                </div>

                <div className="mt-6 flex flex-wrap items-center gap-x-2 gap-y-2 border-t border-agentos-line pt-5">
                  {PIPELINE.map((item, index) => (
                    <span key={item} className="flex items-center gap-2">
                      <span className="font-mono text-[10px] uppercase tracking-[0.06em] text-agentos-subtle">{item}</span>
                      {index < PIPELINE.length - 1 && (
                        <ArrowRight size={11} strokeWidth={1.8} className="text-agentos-faint" aria-hidden="true" />
                      )}
                    </span>
                  ))}
                </div>
              </div>

              <ul className="grid gap-px overflow-hidden rounded-agentos border border-agentos-line bg-agentos-line sm:grid-cols-2">
                {TECH.map((item) => (
                  <li key={item.name} className="bg-agentos-bg p-5 sm:p-6">
                    <p className="text-[14px] font-medium tracking-[-0.2px] text-agentos-ink">{item.name}</p>
                    <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.06em] text-agentos-subtle">{item.role}</p>
                    <p className="mt-3 text-[13px] leading-[1.55] text-agentos-muted">{item.text}</p>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        {/* 6. ТАРИФЫ — две опции, не три башни. */}
        <section id="pricing" className="scroll-mt-24 border-b border-agentos-line">
          <div className="mx-auto max-w-[1160px] px-5 py-20 sm:px-8 sm:py-24">
            <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className={eyebrow}>/ Тарифы</p>
                <h2 className={`mt-4 ${heading}`}>Цены на пилот.</h2>
              </div>
              <p className="max-w-[380px] text-[13px] leading-[1.6] text-agentos-muted">
                Пока тестируем спрос: подключаем вручную и фиксируем цену на первый месяц.
                Скрытых минут и обязательного годового контракта нет.
              </p>
            </div>

            <div className="mt-10 grid gap-4 lg:grid-cols-2">
              {PLANS.map((plan) => (
                <article
                  key={plan.id}
                  className={`flex flex-col rounded-agentos bg-agentos-card p-6 sm:p-8 ${
                    plan.featured ? 'border border-agentos-ink' : 'border border-agentos-line'
                  }`}
                >
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <p className="inline-flex rounded-[4px] border border-agentos-line px-2 py-1 text-[10px] uppercase tracking-[0.08em] text-agentos-muted">
                        {plan.kicker}
                      </p>
                      <h3 className="mt-3 text-[20px] font-semibold tracking-[-0.5px] text-agentos-ink">{plan.title}</h3>
                    </div>
                    <div className="text-right">
                      <p className="text-[10px] uppercase tracking-[0.08em] text-agentos-subtle">от</p>
                      <p className="text-[28px] font-semibold leading-none tracking-[-1px] tabular-nums text-agentos-ink">
                        {plan.price}
                      </p>
                      <p className="mt-1 text-[11px] text-agentos-muted">GEL/мес</p>
                    </div>
                  </div>

                  <p className="mt-4 min-h-[66px] text-[14px] leading-[1.6] text-agentos-muted sm:min-h-[48px]">{plan.desc}</p>

                  <ul className="mt-6 flex-1 space-y-2.5 border-t border-agentos-line pt-6">
                    {plan.features.map((feature) => (
                      <li key={feature} className="flex gap-2.5 text-[14px] leading-[1.55] text-agentos-muted">
                        <Check size={14} strokeWidth={2.2} className="mt-[3px] shrink-0 text-agentos-ink" aria-hidden="true" />
                        <span>{feature}</span>
                      </li>
                    ))}
                  </ul>

                  <a
                    href="#voice-form"
                    className={`mt-7 inline-flex h-11 items-center justify-center gap-2 rounded-control px-5 text-[14px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-card ${
                      plan.featured
                        ? 'bg-agentos-ink text-white hover:bg-agentos-graphite'
                        : 'border border-agentos-line bg-agentos-card text-agentos-ink hover:bg-agentos-soft'
                    }`}
                  >
                    {plan.cta}
                    <ArrowRight size={14} strokeWidth={1.8} aria-hidden="true" />
                  </a>
                </article>
              ))}
            </div>

            <p className="mt-5 text-[12px] leading-[1.55] text-agentos-muted">
              Цены — ориентир для теста, не публичная оферта. Финальный объём минут и условия
              фиксируем в переписке до запуска.
            </p>
          </div>
        </section>

        {/* 7. FAQ — списком, без аккордеона. */}
        <section className="border-b border-agentos-line bg-agentos-card">
          <div className="mx-auto grid max-w-[1160px] gap-10 px-5 py-20 sm:px-8 sm:py-24 lg:grid-cols-[0.8fr_1.2fr] lg:gap-14">
            <div>
              <p className={eyebrow}>/ FAQ</p>
              <h2 className={`mt-4 ${heading}`}>Коротко о главном.</h2>
              <p className={`mt-4 max-w-[360px] ${lead}`}>
                Если чего-то не хватает — напишите, добавлю в сценарий пилота.
              </p>
            </div>

            <dl className="divide-y divide-agentos-line border-t border-agentos-line">
              {FAQ.map((item) => (
                <div key={item.q} className="py-6">
                  <dt className="text-[16px] font-semibold tracking-[-0.3px] text-agentos-ink">{item.q}</dt>
                  <dd className="mt-2 max-w-[620px] text-[14px] leading-[1.65] text-agentos-muted">{item.a}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        {/* 8. ЗАЯВКА — форма отправляет source: 'voice'. */}
        <section id="voice-form" className="scroll-mt-24">
          <div className="mx-auto grid max-w-[1160px] gap-12 px-5 py-20 sm:px-8 sm:py-24 lg:grid-cols-[0.9fr_1.1fr] lg:items-start lg:gap-14">
            <div>
              <p className={eyebrow}>/ Внедрение</p>
              <h2 className={`mt-4 ${heading}`}>Обсудить внедрение.</h2>
              <p className={`mt-4 max-w-[460px] ${lead}`}>
                Оставьте телефон и клинику — пришлю пример звонка под ваш прайс, назову срок
                запуска и стоимость пилота. Без созвонов на час.
              </p>

              <ul className="mt-8 space-y-3 border-t border-agentos-line pt-6">
                {[
                  'Разберём поток звонков и часы работы',
                  'Покажу, как голос отвечает по вашему прайсу',
                  'Скажу, что нужно для запуска и сколько это стоит',
                ].map((point) => (
                  <li key={point} className="flex gap-2.5 text-[14px] leading-[1.55] text-agentos-muted">
                    <Check size={14} strokeWidth={2.2} className="mt-[3px] shrink-0 text-agentos-ink" aria-hidden="true" />
                    <span>{point}</span>
                  </li>
                ))}
              </ul>

              <div className="mt-8 border-t border-agentos-line pt-6">
                <p className="text-[10px] uppercase tracking-[0.08em] text-agentos-subtle">Напрямую</p>
                <a
                  href={TELEGRAM}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-2 inline-flex items-center gap-2 text-[14px] font-medium text-agentos-ink transition-colors hover:text-agentos-muted"
                >
                  <Send size={15} strokeWidth={1.8} aria-hidden="true" />
                  Telegram @mono_supporty
                </a>
                <p className="mt-2 flex w-fit items-center gap-1.5 text-[12px] text-agentos-muted">
                  <Clock size={12} strokeWidth={1.8} aria-hidden="true" />
                  Отвечаю в течение дня, Тбилиси (GMT+4)
                </p>
              </div>
            </div>

            <VoiceForm />
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
