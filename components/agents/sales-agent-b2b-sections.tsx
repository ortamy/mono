import {
  ArrowRight,
  Briefcase,
  FileSearch,
  Megaphone,
  Plug,
  Quote,
  Rocket,
  Settings,
  ShieldCheck,
  TestTube,
  Users,
} from 'lucide-react';

const TIMELINE = [
  {
    day: 'День 1–3',
    title: 'Аудит ICP, сбор базы знаний',
    desc: 'Определяем идеального клиента, сценарии квалификации и скрипт разговора.',
    icon: FileSearch,
  },
  {
    day: 'День 4–7',
    title: 'Интеграция с CRM (amoCRM/Битрикс24)',
    desc: 'Вебхуки, поля сделок и воронка — лиды попадают в CRM с полным контекстом диалога.',
    icon: Plug,
  },
  {
    day: 'День 8–12',
    title: 'Обучение агента на ваших лидах',
    desc: 'Агент отрабатывает возражения и учится бронировать слот демо в календаре менеджера.',
    icon: Settings,
  },
  {
    day: 'День 13–14',
    title: 'Тестирование на 50 лидах',
    desc: 'Сверяем квалификацию агента с ручной, фиксируем точность и приёмку.',
    icon: TestTube,
  },
  {
    day: 'День 15',
    title: 'Запуск + мониторинг',
    desc: 'Ответ за 40 секунд, запись в календарь, отчёт по воронке и SLA.',
    icon: Rocket,
  },
];

const COMPARE = [
  {
    label: 'Стоимость',
    agent: 'от 200К внедрение + абонемент',
    sdr: 'от 80 000 ₽/мес плюс налоги',
    agency: 'от 150 000 ₽/мес',
  },
  {
    label: 'Скорость',
    agent: 'ответ за 40 сек, 24/7',
    sdr: '2–4 часа, 5/2',
    agency: 'по брайфингу, не мгновенно',
  },
  {
    label: 'Работает',
    agent: 'всегда, без отпусков и больничных',
    sdr: '8 часов в день',
    agency: 'по часам сделки',
  },
  {
    label: 'Масштаб',
    agent: 'от 100 до 10 000 лидов/мес без роста затрат',
    sdr: 'нужен новый сотрудник',
    agency: 'выше чек-лист — выше счёт',
  },
  {
    label: 'Окупаемость',
    agent: 'до 2 месяцев',
    sdr: '—',
    agency: '—',
  },
];

const TEAM = [
  {
    role: 'Основатель',
    icon: Briefcase,
    points: [
      'Лиды не простаивают: ответ за 40 секунд, демо в календаре',
      'Видимая воронка: сколько лидов стало демо, а демо — сделкой',
      'Проект 200–500К окупается за счёт экономии времени SDR',
    ],
  },
  {
    role: 'SDR',
    icon: Users,
    points: [
      'Работает только с тёплыми лидами после квалификации агентом',
      'Меньше рутины: анкетирование и запись на демо — за агентом',
      'Конверсия в демо растёт — больше закрытых сделок',
    ],
  },
  {
    role: 'Маркетолог',
    icon: Megaphone,
    points: [
      'Ни один лид с сайта и рекламы не теряется',
      'Обратная связь по качеству лидов по каждому каналу',
    ],
  },
  {
    role: 'Sales-ops',
    icon: Settings,
    points: [
      'Данные в CRM всегда актуальны: сделка, поля, слот — без ручного ввода',
      'Отчёт по воронке и SLA без сборки таблиц вручную',
    ],
  },
];

const FLOW = [
  { t: 'Триггер', d: 'Заявка с сайта, из чата или по email попадает в CRM.' },
  { t: 'Квалификация', d: 'Агент ведёт диалог по скрипту и проверяет соответствие ICP.' },
  { t: 'Запись в CRM', d: 'Лид, ответы и статус сделки сохраняются через amoCRM API / Битрикс24.' },
  { t: 'Уведомление', d: 'Менеджеру приходит уведомление с готовым слотом демо.' },
  { t: 'Мониторинг', d: 'Воронка и SLA на дашборде — видно, где лид «застрял».' },
];

export function SalesAgentB2bQuote() {
  return (
    <figure className="d-card mt-3 p-4 sm:p-6">
      <span className="flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--d-line)] text-[var(--d-ink)]" aria-hidden>
        <Quote size={19} strokeWidth={1.6} />
      </span>
      <blockquote className="mt-4 max-w-[62ch] text-[15px] leading-[1.65] text-[var(--d-ink)]">
        «Раньше SDR тратил 4 часа в день на квалификацию. Теперь агент делает это за 40 секунд, а SDR занимается только тёплыми лидами. Конверсия в демо выросла на 40%.»
      </blockquote>
      <figcaption className="mt-3 text-[13px] d-muted">
        — Иван К., Head of Sales, SaaS-компания ·{' '}
        <span className="d-faint">пример из практики (концепт)</span>
      </figcaption>
    </figure>
  );
}

export function SalesAgentB2bTimeline() {
  return (
    <section aria-labelledby="b2b-tl-title" className="border-b border-[var(--d-line)] py-5">
      <h2 id="b2b-tl-title" className="text-[16px] font-semibold tracking-[-0.2px] text-[var(--d-ink)] sm:text-[17px]">
        Внедрение за 15 дней
      </h2>
      <ol className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {TIMELINE.map((s) => (
          <li key={s.day} className="d-card p-4">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--d-line)] text-[var(--d-ink)]" aria-hidden>
              <s.icon size={17} strokeWidth={1.6} />
            </span>
            <p className="mt-3 text-[12px] font-semibold uppercase tracking-[0.06em] d-faint tabular-nums">
              {s.day}
            </p>
            <p className="mt-1 text-[14px] font-semibold text-[var(--d-ink)]">{s.title}</p>
            <p className="mt-1 text-[13px] leading-[1.55] d-muted">{s.desc}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

export function SalesAgentB2bGuarantee() {
  return (
    <section aria-labelledby="b2b-g-title" className="border-b border-[var(--d-line)] py-5">
      <h2 id="b2b-g-title" className="text-[16px] font-semibold tracking-[-0.2px] text-[var(--d-ink)] sm:text-[17px]">
        Гарантия: риск — на мне
      </h2>
      <ul className="mt-3 grid gap-3 sm:grid-cols-3">
        <li className="d-card p-4">
          <p className="text-[14px] font-semibold text-[var(--d-ink)]">
            Метрику фиксируем в договоре
          </p>
          <p className="mt-1 text-[13px] leading-[1.55] d-muted">
            целевую долю квалифицированных лидов согласуем до старта пилота.
          </p>
        </li>
        <li className="d-card p-4">
          <p className="text-[14px] font-semibold text-[var(--d-ink)]">Первый месяц поддержки — бесплатно</p>
          <p className="mt-1 text-[13px] leading-[1.55] d-muted">настройка и правки скриптов включены.</p>
        </li>
        <li className="d-card p-4">
          <p className="text-[14px] font-semibold text-[var(--d-ink)]">Данные и код — ваши</p>
          <p className="mt-1 text-[13px] leading-[1.55] d-muted">
            история в CRM и сценарии агента остаются у вас.
          </p>
        </li>
      </ul>
    </section>
  );
}


export function SalesAgentB2bCompare() {
  return (
    <section aria-labelledby="b2b-cmp-title" className="border-b border-[var(--d-line)] py-5">
      <h2 id="b2b-cmp-title" className="text-[16px] font-semibold tracking-[-0.2px] text-[var(--d-ink)] sm:text-[17px]">
        Sales-агент vs SDR и агентство
      </h2>
      <div className="mt-3 overflow-x-auto rounded-lg border border-[var(--d-line)]">
        <table className="w-full min-w-[640px] border-collapse text-left text-[13px] leading-[1.55]">
          <thead>
            <tr className="bg-[var(--d-soft)]">
              <th className="px-4 py-3 text-[11px] uppercase tracking-[0.06em] d-faint">Критерий</th>
              <th className="border-l border-[var(--d-line)] px-4 py-3 text-[11px] uppercase tracking-[0.06em] d-faint">Sales-агент</th>
              <th className="border-l border-[var(--d-line)] px-4 py-3 text-[11px] uppercase tracking-[0.06em] d-faint">SDR</th>
              <th className="border-l border-[var(--d-line)] px-4 py-3 text-[11px] uppercase tracking-[0.06em] d-faint">Агентство</th>
            </tr>
          </thead>
          <tbody>
            {COMPARE.map((row) => (
              <tr key={row.label} className="border-t border-[var(--d-line)]">
                <td className="px-4 py-3 font-semibold text-[var(--d-ink)]">{row.label}</td>
                <td className="border-l border-[var(--d-line)] px-4 py-3 font-semibold text-[var(--d-ink)]">
                  {row.agent}
                </td>
                <td className="border-l border-[var(--d-line)] px-4 py-3 d-muted">{row.sdr}</td>
                <td className="border-l border-[var(--d-line)] px-4 py-3 d-muted">{row.agency}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <a
        href="/agents/#contact"
        className="d-btn d-btn-ghost mt-4 inline-flex h-12 min-h-[48px] items-center gap-2 px-6 py-3 text-[15px] font-semibold"
      >
        <ShieldCheck size={16} strokeWidth={1.5} aria-hidden /> Обсудить проект <ArrowRight size={15} strokeWidth={1.5} aria-hidden />
      </a>
    </section>
  );
}

export function SalesAgentB2bTeam() {
  return (
    <section aria-labelledby="b2b-team-title" className="border-b border-[var(--d-line)] py-5">
      <h2 id="b2b-team-title" className="text-[16px] font-semibold tracking-[-0.2px] text-[var(--d-ink)] sm:text-[17px]">
        Ценность для команды
      </h2>
      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {TEAM.map((c) => (
          <article key={c.role} className="d-card p-4">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--d-line)] text-[var(--d-ink)]" aria-hidden>
              <c.icon size={17} strokeWidth={1.6} />
            </span>
            <h3 className="mt-3 text-[14px] font-semibold text-[var(--d-ink)]">{c.role}</h3>
            <ul className="mt-2 space-y-1.5 border-t border-[var(--d-line)] pt-2.5">
              {c.points.map((p) => (
                <li key={p} className="flex items-start gap-2 text-[13px] leading-[1.55] d-muted">
                  <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-[var(--d-faint)]" aria-hidden />
                  {p}
                </li>
              ))}
            </ul>
          </article>
        ))}
      </div>
    </section>
  );
}

export function SalesAgentB2bTechProof() {
  return (
    <section aria-labelledby="b2b-tech-title" className="border-b border-[var(--d-line)] py-5">
      <h2 id="b2b-tech-title" className="text-[16px] font-semibold tracking-[-0.2px] text-[var(--d-ink)] sm:text-[17px]">
        Как работают продажи внутри: технический путь
      </h2>
      <ol className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {FLOW.map((s, i) => (
          <li key={s.t} className="d-card p-4">
            <p className="text-[12px] font-semibold tabular-nums d-faint">Шаг {i + 1}</p>
            <p className="mt-1 text-[14px] font-semibold text-[var(--d-ink)]">{s.t}</p>
            <p className="mt-1 text-[13px] leading-[1.55] d-muted">{s.d}</p>
          </li>
        ))}
      </ol>
      <p className="mt-3 font-mono text-[12px] leading-[1.6] d-faint">
        CRM API → LLM → Redis → Calendar → CRM
      </p>
    </section>
  );
}

