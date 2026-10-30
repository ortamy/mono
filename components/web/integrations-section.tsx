import {
  ArrowRight,
  Calendar,
  CalendarDays,
  CodeXml,
  Database,
  MessageCircle,
  Send,
  SquareKanban,
  UtensilsCrossed,
  Users,
  Webhook,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { TELEGRAM } from '@/lib/header-nav';

/**
 * Маркетинговый блок «Интеграции». Статусы описывают план продукта, а не
 * состояние кода: источник правды по готовности — docs/02-architecture/
 * INTEGRATIONS_ROADMAP.md. Не показываем неработающее как «активное»:
 * статуса всего три — работает / в разработке / по запросу.
 */

type StatusId = 'live' | 'dev' | 'request';

const STATUS: Record<StatusId, { label: string; dot: string }> = {
  // Зелёный берём из семантического токена: он переключается вместе с темой.
  live: { label: 'Работает', dot: 'var(--agentos-up)' },
  dev: { label: 'В разработке', dot: '#f59e0b' },
  request: { label: 'По запросу', dot: 'var(--agentos-faint)' },
};

type Integration = {
  name: string;
  desc: string;
  icon: LucideIcon;
  /** Цвет логотипа — только для иконки, текст остаётся монохромным. */
  brand: string;
};

type Group = {
  id: StatusId;
  title: string;
  note: string;
  items: Integration[];
};

const GROUPS: Group[] = [
  {
    id: 'live',
    title: 'Уже работает',
    note: 'Работает сразу после установки виджета.',
    items: [
      {
        name: 'Telegram',
        desc: 'Уведомления о заявках в чат.',
        icon: Send,
        brand: '#2AABEE',
      },
      {
        name: 'Supabase',
        desc: 'База знаний для ответов агента.',
        icon: Database,
        brand: '#3ECF8E',
      },
      {
        name: 'Наш виджет',
        desc: 'JS-скрипт на любой сайт.',
        icon: CodeXml,
        brand: 'var(--agentos-ink)',
      },
    ],
  },
  {
    id: 'dev',
    title: 'В разработке',
    note: 'Roadmap Q1 2027. Напишите, если нужно раньше.',
    items: [
      {
        name: 'Webhook',
        desc: 'Приём заявок на ваш API.',
        icon: Webhook,
        brand: '#7C3AED',
      },
      {
        name: 'Google Calendar',
        desc: 'Синхронизация занятости.',
        icon: CalendarDays,
        brand: '#4285F4',
      },
      {
        name: 'WhatsApp Business API',
        desc: 'Приём заявок в WhatsApp.',
        icon: MessageCircle,
        brand: '#25D366',
      },
      {
        name: 'Apple Calendar / iCal',
        desc: 'Чтение занятости.',
        icon: Calendar,
        brand: '#8E8E93',
      },
    ],
  },
  {
    id: 'request',
    title: 'По запросу',
    note: 'Делаем индивидуально. Срок — от 2 недель.',
    items: [
      {
        name: 'amoCRM',
        desc: 'Сделки и контакты.',
        icon: Users,
        brand: '#339DCB',
      },
      {
        name: 'Bitrix24',
        desc: 'CRM и воронки продаж.',
        icon: SquareKanban,
        brand: '#2FC7F7',
      },
      {
        name: 'iiko / Poster',
        desc: 'Для ресторанов: меню и стоп-листы.',
        icon: UtensilsCrossed,
        brand: '#E4002B',
      },
    ],
  },
];

function StatusDot({ id }: { id: StatusId }) {
  return (
    <span
      className="h-1.5 w-1.5 shrink-0 rounded-full"
      style={{ backgroundColor: STATUS[id].dot }}
      aria-hidden="true"
    />
  );
}

export default function IntegrationsSection() {
  return (
    <section id="integrations" className="scroll-mt-20 border-b border-agentos-line bg-agentos-card">
      <div className="mx-auto max-w-[1100px] px-5 py-20 sm:px-8 sm:py-24">
        <p className="text-[11px] uppercase tracking-[0.1em] text-agentos-faint">/ Интеграции</p>
        <h2 className="mt-4 text-[30px] font-semibold leading-[1.12] tracking-[-1.4px] text-agentos-ink sm:text-[42px]">
          Интеграции с вашими инструментами
        </h2>
        <p className="mt-5 max-w-[620px] text-[15px] leading-[1.65] text-agentos-muted sm:text-[17px]">
          Что-то уже работает, что-то в разработке. Мы честно показываем, что вы получите сегодня.
        </p>

        <div className="mt-12 grid gap-4 lg:grid-cols-3">
          {GROUPS.map((group) => (
            <article
              key={group.id}
              className="flex flex-col overflow-hidden rounded-agentos border border-agentos-line bg-agentos-bg"
            >
              <header className="flex items-center justify-between gap-3 border-b border-agentos-line px-5 py-4">
                <div className="flex items-center gap-2">
                  <StatusDot id={group.id} />
                  <h3 className="text-[13px] font-semibold text-agentos-ink">{group.title}</h3>
                </div>
                <span className="text-[11px] tabular-nums text-agentos-faint" aria-hidden="true">
                  {String(group.items.length).padStart(2, '0')}
                </span>
              </header>

              <ul className="flex-1 divide-y divide-agentos-line">
                {group.items.map((item) => (
                  <li key={item.name} className="flex items-start gap-3 px-5 py-4">
                    <span
                      className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-control border border-agentos-line bg-agentos-card"
                      aria-hidden="true"
                    >
                      <item.icon size={15} strokeWidth={1.7} style={{ color: item.brand }} />
                    </span>

                    <div className="min-w-0 flex-1">
                      <p className="text-[14px] font-medium leading-[1.35] text-agentos-ink">
                        {item.name}
                      </p>
                      <p className="mt-1 text-[12.5px] leading-[1.5] text-agentos-muted">
                        {item.desc}
                      </p>
                    </div>

                    <span className="mt-0.5 flex shrink-0 items-center gap-1.5">
                      <StatusDot id={group.id} />
                      <span className="text-[11px] font-medium text-agentos-subtle">
                        {STATUS[group.id].label}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>

              <p className="border-t border-agentos-line bg-agentos-soft px-5 py-3 text-[12px] leading-[1.5] text-agentos-subtle">
                {group.note}
              </p>
            </article>
          ))}
        </div>

        <div className="mt-6 flex justify-end border-t border-agentos-line pt-6">
          <a
            href={TELEGRAM}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-control bg-agentos-ink px-5 text-[14px] font-medium text-white transition-colors hover:bg-agentos-graphite focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-agentos-ink sm:w-auto"
          >
            Запросить интеграцию
            <ArrowRight size={14} strokeWidth={1.5} aria-hidden="true" />
          </a>
        </div>
      </div>
    </section>
  );
}
