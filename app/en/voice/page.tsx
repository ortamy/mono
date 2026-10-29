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

import SiteHeader from '@/components/site-header-server';
import SiteFooter from '@/components/site-footer';
import VoiceDemo from '@/components/voice/voice-demo';
import VoiceForm from '@/components/voice/voice-form';
import { buildMetadata } from '@/lib/meta';
import { TELEGRAM } from '@/lib/header-nav';

/**
 * English copy of the voice AI landing (/en/voice).
 *
 * Same product and same B2B pricing as app/voice/page.tsx: a 14-day pilot for
 * 150 GEL ($50) with a hard minute cap, turnkey setup from $1,500 (one-time),
 * and a support plan for minutes and maintenance from $200/mo. The shared demo
 * player and form accept `lang="en"`, so no Russian text leaks into the page.
 */

export const metadata: Metadata = buildMetadata({
  title: 'Voice AI administrator for business',
  description:
    'AI answers calls 24/7 in a natural voice: quotes your prices, books appointments and sends the transcript to Telegram. 14-day pilot — $50 (≈ 150 GEL), turnkey setup — from $1,500.',
  path: '/en/voice',
  languages: { ru: '/voice', en: '/en/voice', 'x-default': '/voice' },
});

const HERO_FACTS = [
  { label: 'Availability', value: '24/7' },
  { label: 'Languages', value: 'KA · RU · EN' },
  { label: 'First response', value: '< 1 sec' },
];

const PROBLEM_TIMELINE = [
  { time: '13:10', text: 'The administrator is on lunch — the call goes unanswered.' },
  { time: '20:40', text: 'The office is closed; the answering machine asks to call back later.' },
  { time: '21:05', text: 'The client books with a competitor.' },
];

const SOLUTION_POINTS = [
  'Answers at lunch, on weekends and on public holidays',
  'Quotes prices from your price list, not from the internet',
  'Books the next free slot and records the service',
  'Passes complex questions to a human administrator',
];

const STEPS = [
  {
    num: '01',
    icon: PhoneCall,
    title: 'The client calls your number',
    text: 'The same number on your website and Google profile. We start with call forwarding; later you can connect SIP directly.',
  },
  {
    num: '02',
    icon: CalendarClock,
    title: 'AI answers and books the slot',
    text: 'Greets the client, answers questions about prices and company rules, offers free slots and books the appointment.',
  },
  {
    num: '03',
    icon: MessageSquare,
    title: 'The booking lands in Telegram',
    text: 'Name, phone, service, time and the call transcript — right after the call, without manual entry.',
  },
];

const TECH = [
  { name: 'Vapi.ai', role: 'Telephony and orchestration', text: 'Takes the call, runs the dialogue and hands control between services.' },
  { name: 'Deepgram', role: 'Speech recognition', text: 'Turns the client speech into text — including a Georgian accent.' },
  { name: 'ElevenLabs', role: 'Voice synthesis', text: 'Speaks in a natural voice with pauses and intonation, not like an IVR robot.' },
  { name: 'LLM + company knowledge', role: 'Conversation scenario', text: 'Answers only from your price list, hours and booking rules. It does not improvise.' },
];

const PIPELINE = ['Call', 'Vapi.ai', 'Deepgram', 'LLM', 'ElevenLabs', 'Answer'];

/**
 * B2B pricing. There is no 150 GEL subscription: the pilot is a one-off voice
 * test with a hard minute cap, the main offer is turnkey setup from $1,500
 * (one-time), and support/minutes are a separate $200/mo plan.
 */
const PLANS = [
  {
    id: 'pilot',
    kicker: 'Voice test',
    title: '14-day pilot',
    priceEyebrow: 'one-time',
    price: '$50',
    priceNote: '≈ 150 GEL · 14 days',
    desc: 'Test the voice quality and the scenario on your price list. Test only: a hard minute cap, no rollover and no auto-renewal.',
    features: [
      'One number and basic telephony',
      'Scenario: prices, hours, booking',
      'Hard cap: up to 100 minutes of calls',
      'Recordings and transcripts in Telegram',
      'Setup for your price list and rules',
    ],
    cta: 'Get pilot',
    featured: false,
  },
  {
    id: 'turnkey',
    kicker: 'Turnkey',
    title: 'Turnkey setup',
    priceEyebrow: 'from',
    price: '$1,500',
    priceNote: '≈ 4,500 GEL · one-time',
    desc: 'The full solution: scenario, number, integrations and the first month of support. A one-time fee instead of a subscription at launch.',
    features: [
      'Scenario built around your prices and rules',
      'Phone number and telephony connected',
      'CRM, calendar or Telegram integration',
      'Test calls before launch',
      'First month of support included',
      'Transcripts, recordings and lead handover',
    ],
    cta: 'Discuss setup',
    featured: true,
  },
];

/** Support and minutes after launch — a strip under the cards, not a third tower. */
const SUBSCRIPTION = {
  title: 'Support and call minutes',
  price: '$200',
  note: 'from · per month · ≈ 600 GEL',
  desc: 'Line monitoring, scenario updates and a package of call minutes. We size the exact package after the pilot, based on your call volume.',
  items: ['Support and line monitoring', 'Call minutes included', 'Scenario changes on request'],
};

const FAQ = [
  {
    q: 'Does it understand Georgian?',
    a: 'Yes. Georgian, Russian and English. The language is detected from the client first phrase; you can also pin the main language for a number.',
  },
  {
    q: 'What if it does not know the answer?',
    a: 'It does not invent one. During working hours it transfers the call to an administrator; outside hours it records the question and sends it to Telegram so you can call back.',
  },
  {
    q: 'Will it sound like a robot?',
    a: 'The voice is synthesized by ElevenLabs: with pauses and intonation. The demo above uses the browser synthesizer — in production the voice is noticeably more natural.',
  },
  {
    q: 'What does launch require?',
    a: 'A phone number, price list, working hours and booking rules. We launch the pilot by hand in 1–2 days; turnkey setup takes 1–2 weeks. Test calls happen before the AI takes over a real line.',
  },
  {
    q: 'Why is the pilot $50 and setup from $1,500?',
    a: 'The pilot is a voice test on a limited number of minutes: no integrations and no process rework. Turnkey setup covers the scenario for your prices and rules, the number, CRM integration, test calls and the first month of support. That is a one-time project, not a subscription.',
  },
  {
    q: 'What is included in the $200/mo subscription?',
    a: 'Support and call minutes: line monitoring, scenario updates and a minute package. We size the exact package based on your call volume after the pilot.',
  },
];

const eyebrow = 'text-[11px] uppercase tracking-[0.1em] text-agentos-faint';
const heading = 'text-[28px] font-semibold leading-[1.12] tracking-[-1.2px] text-agentos-ink sm:text-[38px]';
const lead = 'text-[15px] leading-[1.65] text-agentos-muted';

export default function EnVoicePage() {
  return (
    <div lang="en" className="min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased">
      <SiteHeader />

      <main id="main-content">
        {/* 1. HERO: the promise and two actions. Demo and form are anchors. */}
        <section className="border-b border-agentos-line">
          <div className="mx-auto grid max-w-[1160px] gap-12 px-5 py-14 sm:px-8 sm:py-20 lg:grid-cols-[1.05fr_0.95fr] lg:items-center lg:gap-16 lg:py-24">
            <div>
              <span className="inline-flex items-center gap-2 rounded-full border border-agentos-line bg-agentos-card px-3 py-1.5 text-[12px] text-agentos-muted">
                <span className="h-1.5 w-1.5 rounded-full bg-agentos-ink" aria-hidden="true" />
                B2B pilot for Tbilisi businesses
              </span>

              <h1 className="mt-7 text-balance text-[36px] font-semibold leading-[1.05] tracking-[-1.8px] text-agentos-ink sm:text-[54px] lg:text-[58px]">
                Voice{' '}
                <span className="whitespace-nowrap max-[359px]:whitespace-normal">AI administrator.</span>{' '}
                <span className="block text-agentos-muted">Answers calls while you work.</span>
              </h1>

              <p className="mt-6 max-w-[560px] text-[15px] leading-[1.65] text-agentos-muted sm:text-[17px]">
                Clients call even when the company is closed. Our AI answers in a natural voice,
                quotes prices and books appointments 24/7.
              </p>

              <div className="mt-9 flex flex-col gap-3 sm:flex-row">
                <a
                  href="#demo"
                  className="inline-flex h-12 items-center justify-center gap-2 rounded-control bg-agentos-ink px-6 text-[15px] font-medium text-white transition-colors hover:bg-agentos-graphite focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
                >
                  <Play size={15} strokeWidth={2.2} fill="currentColor" aria-hidden="true" />
                  Hear demo
                </a>
                <a
                  href="#voice-form"
                  className="inline-flex h-12 items-center justify-center gap-2 rounded-control border border-agentos-line bg-agentos-card px-6 text-[15px] font-medium text-agentos-ink transition-colors hover:bg-agentos-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-agentos-bg"
                >
                  Discuss setup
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

            {/* Right column — a call mockup, not a stock image: what the client
                hears and what the company receives. No 3D robots. */}
            <div className="rounded-[12px] border border-agentos-line bg-agentos-card">
              <div className="flex items-center justify-between gap-3 border-b border-agentos-line px-5 py-4">
                <span className="text-[11px] uppercase tracking-[0.1em] text-agentos-subtle">Incoming call</span>
                <span className="font-mono text-[11px] tabular-nums text-agentos-muted">21:47</span>
              </div>

              <div className="px-5 py-6">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="text-[16px] font-medium tracking-[-0.2px] text-agentos-ink">+995 5•• ••• ••7</p>
                    <p className="mt-1 text-[12px] text-agentos-muted">New client · cleaning</p>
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
                    <p className="text-[10px] uppercase tracking-[0.08em] text-agentos-subtle">AI administrator</p>
                    <p className="mt-1.5 text-[14px] leading-[1.55] text-agentos-ink">
                      &laquo;Professional cleaning starts at 100 lari. Thursday at 7:30 pm is open — shall I book you in?&raquo;
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase tracking-[0.08em] text-agentos-subtle">Client</p>
                    <p className="mt-1.5 text-[14px] leading-[1.55] text-agentos-muted">&laquo;Yes, Thursday works.&raquo;</p>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-agentos-line px-5 py-4">
                <span className="inline-flex items-center gap-1.5 text-[12px] text-agentos-muted">
                  <Check size={13} strokeWidth={2.2} aria-hidden="true" />
                  Booking created
                </span>
                <span className="font-mono text-[11px] tabular-nums text-agentos-muted">0.8 s to answer</span>
              </div>
            </div>
          </div>
        </section>

        {/* 2. PROBLEM / SOLUTION — two columns, no shadowed cards. */}
        <section className="border-b border-agentos-line">
          <div className="mx-auto max-w-[1160px] px-5 py-20 sm:px-8 sm:py-24">
            <p className={eyebrow}>/ Problem and solution</p>
            <div className="mt-10 grid gap-px overflow-hidden rounded-[12px] border border-agentos-line bg-agentos-line lg:grid-cols-2">
              <article className="bg-agentos-bg p-6 sm:p-9">
                <div className="flex items-center gap-2 text-agentos-muted">
                  <PhoneOff size={15} strokeWidth={1.8} aria-hidden="true" />
                  <p className="text-[11px] uppercase tracking-[0.1em]">Problem</p>
                </div>
                <h2 className="mt-4 text-[26px] font-semibold leading-[1.15] tracking-[-1px] text-agentos-ink sm:text-[32px]">
                  A missed call is a lost client.
                </h2>
                <p className={`mt-4 ${lead}`}>
                  The administrator is busy with a client, at lunch, or the company is closed.
                  Clients do not wait — they dial the next company on the list.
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
                  <p className="text-[11px] uppercase tracking-[0.1em]">Solution</p>
                </div>
                <h2 className="mt-4 text-[26px] font-semibold leading-[1.15] tracking-[-1px] text-agentos-ink sm:text-[32px]">
                  AI picks up on the first ring.
                </h2>
                <p className={`mt-4 ${lead}`}>
                  The voice sounds natural and understands Georgian, Russian and English.
                  It answers from your price list, books a slot and hands complex questions to an administrator.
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

        {/* 3. DEMO CALL — the anchor from the hero. */}
        <section id="demo" className="scroll-mt-24 border-b border-agentos-line bg-agentos-card">
          <div className="mx-auto grid max-w-[1160px] gap-12 px-5 py-20 sm:px-8 sm:py-24 lg:grid-cols-[0.8fr_1.2fr] lg:items-start">
            <div>
              <p className={eyebrow}>/ Demo call</p>
              <h2 className={`mt-4 ${heading}`}>One call, end to end.</h2>
              <p className={`mt-4 max-w-[440px] ${lead}`}>
                The client asks for a price, gets an answer and books a cleaning.
                Below is the script with timings: play it and hear how the conversation holds up.
              </p>

              <dl className="mt-10 grid grid-cols-2 gap-x-6 gap-y-6 border-t border-agentos-line pt-6">
                <div>
                  <dt className="text-[10px] uppercase tracking-[0.08em] text-agentos-subtle">First response</dt>
                  <dd className="mt-1 text-[24px] font-semibold tracking-[-0.8px] tabular-nums text-agentos-ink">0.8 s</dd>
                </div>
                <div>
                  <dt className="text-[10px] uppercase tracking-[0.08em] text-agentos-subtle">Duration</dt>
                  <dd className="mt-1 text-[24px] font-semibold tracking-[-0.8px] tabular-nums text-agentos-ink">38 s</dd>
                </div>
                <div>
                  <dt className="text-[10px] uppercase tracking-[0.08em] text-agentos-subtle">Languages</dt>
                  <dd className="mt-1 text-[14px] font-medium text-agentos-ink">Georgian · Russian · English</dd>
                </div>
                <div>
                  <dt className="text-[10px] uppercase tracking-[0.08em] text-agentos-subtle">Outcome</dt>
                  <dd className="mt-1 text-[14px] font-medium text-agentos-ink">Booking and transcript in Telegram</dd>
                </div>
              </dl>

              <p className="mt-8 flex items-start gap-2 text-[12px] leading-[1.55] text-agentos-muted">
                <ShieldCheck size={14} strokeWidth={1.8} className="mt-0.5 shrink-0" aria-hidden="true" />
                Demo scenario, not a recording of a real client. The voice in the demo is the browser synthesizer.
              </p>
            </div>

            <VoiceDemo lang="en" />
          </div>
        </section>

        {/* 4. HOW IT WORKS — three steps, not identical cards. */}
        <section className="border-b border-agentos-line">
          <div className="mx-auto max-w-[1160px] px-5 py-20 sm:px-8 sm:py-24">
            <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className={eyebrow}>/ How it works</p>
                <h2 className={`mt-4 ${heading}`}>Three steps, no process replacement.</h2>
              </div>
              <p className="max-w-[360px] text-[13px] leading-[1.6] text-agentos-muted">
                We do not introduce a new CRM or train your administrators. The AI plugs into your current
                number and sends bookings where you already work.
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

        {/* 5. TECHNOLOGY — a compact trust block. */}
        <section className="border-b border-agentos-line bg-agentos-card">
          <div className="mx-auto max-w-[1160px] px-5 py-20 sm:px-8 sm:py-24">
            <div className="grid gap-10 lg:grid-cols-[0.9fr_1.1fr] lg:items-start lg:gap-14">
              <div>
                <p className={eyebrow}>/ Technology</p>
                <h2 className={`mt-4 ${heading}`}>Built on a production stack.</h2>
                <p className={`mt-4 max-w-[460px] ${lead}`}>
                  Not a drag-and-drop builder or a script tree: telephony, speech recognition and voice
                  synthesis are separate components. Any of them can be replaced when something better appears.
                </p>

                <div className="mt-8 rounded-agentos border border-agentos-line bg-agentos-bg p-5 sm:p-6">
                  <p className="text-[10px] uppercase tracking-[0.08em] text-agentos-subtle">Response latency</p>
                  <p className="mt-2 text-[42px] font-semibold leading-none tracking-[-2px] tabular-nums text-agentos-ink">
                    &lt; 1 sec
                  </p>
                  <p className="mt-3 text-[12px] leading-[1.55] text-agentos-muted">
                    From the client last phrase to the AI first word. Faster than a human can say
                    &laquo;Hello&raquo;.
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

        {/* 6. PRICING — pilot and turnkey setup; the subscription is a strip. */}
        <section id="pricing" className="scroll-mt-24 border-b border-agentos-line">
          <div className="mx-auto max-w-[1160px] px-5 py-20 sm:px-8 sm:py-24">
            <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className={eyebrow}>/ Pricing</p>
                <h2 className={`mt-4 ${heading}`}>Pilot, setup, subscription.</h2>
              </div>
              <p className="max-w-[380px] text-[13px] leading-[1.6] text-agentos-muted">
                Start with a 14-day pilot with a hard minute cap to judge the voice. Then a one-time
                turnkey setup and a support plan for minutes and maintenance. All amounts are fixed
                before launch.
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
                      <p className="text-[10px] uppercase tracking-[0.08em] text-agentos-subtle">{plan.priceEyebrow}</p>
                      <p className="text-[28px] font-semibold leading-none tracking-[-1px] tabular-nums text-agentos-ink">
                        {plan.price}
                      </p>
                      <p className="mt-1 whitespace-nowrap text-[11px] text-agentos-muted">{plan.priceNote}</p>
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

            {/* The subscription is a line under the plans: after launch the
                client pays for support and minutes, not for access. */}
            <div className="mt-4 grid gap-5 rounded-agentos border border-agentos-line bg-agentos-card p-6 sm:p-8 lg:grid-cols-[1fr_auto] lg:items-center lg:gap-10">
              <div>
                <p className="text-[10px] uppercase tracking-[0.08em] text-agentos-subtle">After setup</p>
                <h3 className="mt-2 text-[20px] font-semibold tracking-[-0.5px] text-agentos-ink">{SUBSCRIPTION.title}</h3>
                <p className="mt-2 max-w-[560px] text-[14px] leading-[1.6] text-agentos-muted">{SUBSCRIPTION.desc}</p>
                <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-2 border-t border-agentos-line pt-4">
                  {SUBSCRIPTION.items.map((item) => (
                    <li key={item} className="flex gap-2 text-[13px] leading-[1.5] text-agentos-muted">
                      <Check size={13} strokeWidth={2.2} className="mt-[3px] shrink-0 text-agentos-ink" aria-hidden="true" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="lg:text-right">
                <p className="text-[10px] uppercase tracking-[0.08em] text-agentos-subtle">Subscription</p>
                <p className="mt-1 text-[32px] font-semibold leading-none tracking-[-1.2px] tabular-nums text-agentos-ink">
                  {SUBSCRIPTION.price}
                </p>
                <p className="mt-1 whitespace-nowrap text-[11px] text-agentos-muted">{SUBSCRIPTION.note}</p>
              </div>
            </div>

            <p className="mt-5 text-[12px] leading-[1.55] text-agentos-muted">
              Prices are indicative, not a public offer. The quote depends on the scenario, integrations
              and call volume — we fix it before launch, with no hidden fees and no annual contract.
            </p>
          </div>
        </section>

        {/* 7. FAQ — a list, not an accordion. */}
        <section className="border-b border-agentos-line bg-agentos-card">
          <div className="mx-auto grid max-w-[1160px] gap-10 px-5 py-20 sm:px-8 sm:py-24 lg:grid-cols-[0.8fr_1.2fr] lg:gap-14">
            <div>
              <p className={eyebrow}>/ FAQ</p>
              <h2 className={`mt-4 ${heading}`}>The short version.</h2>
              <p className={`mt-4 max-w-[360px] ${lead}`}>
                If something is missing, message me and I will add it to the pilot scenario.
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

        {/* 8. REQUEST — the form sends source: 'voice'. */}
        <section id="voice-form" className="scroll-mt-24">
          <div className="mx-auto grid max-w-[1160px] gap-12 px-5 py-20 sm:px-8 sm:py-24 lg:grid-cols-[0.9fr_1.1fr] lg:items-start lg:gap-14">
            <div>
              <p className={eyebrow}>/ Setup</p>
              <h2 className={`mt-4 ${heading}`}>Discuss the setup.</h2>
              <p className={`mt-4 max-w-[460px] ${lead}`}>
                Leave your phone and company — I will send a sample call for your price list and a quote:
                a 14-day pilot or the turnkey setup. No hour-long calls.
              </p>

              <ul className="mt-8 space-y-3 border-t border-agentos-line pt-6">
                {[
                  'We review your call flow and working hours',
                  'I show how the voice answers from your price list',
                  'I quote the pilot, setup and subscription',
                ].map((point) => (
                  <li key={point} className="flex gap-2.5 text-[14px] leading-[1.55] text-agentos-muted">
                    <Check size={14} strokeWidth={2.2} className="mt-[3px] shrink-0 text-agentos-ink" aria-hidden="true" />
                    <span>{point}</span>
                  </li>
                ))}
              </ul>

              <div className="mt-8 border-t border-agentos-line pt-6">
                <p className="text-[10px] uppercase tracking-[0.08em] text-agentos-subtle">Direct</p>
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
                  I reply within a day, Tbilisi (GMT+4)
                </p>
              </div>
            </div>

            <VoiceForm lang="en" />
          </div>
        </section>
      </main>

      <SiteFooter lang="en" />
    </div>
  );
}
