import {
  ArrowRight,
  Briefcase,
  Megaphone,
  Plug,
  Rocket,
  Settings,
  ShieldCheck,
  TestTube,
  Users,
} from 'lucide-react';

const TIMELINE = [
  { day: 'День 1–2', title: 'Доступ к API WB/Ozon', desc: 'Получаем доступ к API маркетплейсов, настраиваем аутентификацию и лимиты.', icon: Plug },
  { day: 'День 3–5', title: 'Настройка ETL', desc: 'Настраиваем процессы извлечения, преобразования и загрузки данных из API в хранилище.', icon: Settings },
  { day: 'День 6–10', title: 'Обучение LLM на данных', desc: 'Обучаем модель на исторических данных маркетплейса для точного ответа на аналитические запросы.', icon: Settings },
  { day: 'День 11–12', title: 'Тест на 10 запросах', desc: 'Проверяем точность и скорость ответов на типичные аналитические вопросы.', icon: TestTube },
  { day: 'День 13–14', title: 'Запуск', desc: 'Выводим систему в эксплуатацию, настраиваем мониторинг и алерты.', icon: Rocket },
];

const COMPARE = [
  { label: 'Стоимость', agent: 'от 70К внедрение', analyst: 'от 120 000 ₽/мес', agency: 'от 150 000 ₽/мес' },
  { label: 'Скорость', agent: 'ответ за 10 сек, 24/7', analyst: '2–4 часа в день', agency: 'по ТЗ, с задержками' },
  { label: 'Работает', agent: 'всегда, без перерывов', analyst: '8 часов, 5/2', agency: 'по часам консультаций' },
  { label: 'Масштаб', agent: 'от 100 до 100 000 товаров без роста затрат', analyst: 'нужен новый специалист', agency: 'выше чек-лист — выше счёт' },
  { label: 'Окупаемость', agent: '1.5–2 месяца', analyst: '—', agency: '—' },
];

const TEAM = [
  {
    role: 'Руководитель',
    icon: Briefcase,
    points: [
      'Быстрые данные для решений: ответ за 10 секунд',
      'Снижение затрат на аналитический отдел',
      'Прогнозирование спроса и оптимизация закупок',
    ],
  },
  {
    role: 'Аналитик',
    icon: Users,
    points: [
      'Освобождается от рутины: сбор данных и отчеты — за системой',
      'Фокус на интерпретации и стратегические рекомендации',
      'Повышение точности за счет исключения human error',
    ],
  },
  {
    role: 'Маркетолог',
    icon: Megaphone,
    points: [
      'Актуальные данные о трендах и спросе',
      'Быстрая проверка гипотез и A/B тестов',
    ],
  },
  {
    role: 'Руководитель закупок',
    icon: Settings,
    points: [
      'Автоматическое обновление остатков и цен',
      'Оптимизация заказов на основе прогнозного спроса',
    ],
  },
];

const FLOW = [
  { t: 'Запрос', d: 'Пользователь отправляет аналитический вопрос в систему.' },
  { t: 'Парсинг API', d: 'Система извлекает данные из WB API или Ozon API с учетом лимитов.' },
  { t: 'SQL-агрегация', d: 'Выполняется агрегация данных в PostgreSQL для подготовки к анализу.' },
  { t: 'LLM-ответ', d: 'LLM генерирует точный ответ на основе агрегированных данных и контекста.' },
];

export function MarketplaceAnalystTech() {
  return (
    <section aria-labelledby="ma-tech-title" className="border-b border-[var(--d-line)] py-5">
      <h2 id="ma-tech-title" className="text-[16px] font-semibold tracking-[-0.2px] text-[var(--d-ink)] sm:text-[17px]">
        Как работает агент: технический путь
      </h2>
      <ol className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {FLOW.map((s, i) => (
          <li key={s.t} className="d-card p-4">
            <p className="text-[12px] font-semibold tabular-nums d-faint">Шаг {i + 1}</p>
            <p className="mt-1 text-[14px] font-semibold text-[var(--d-ink)]">{s.t}</p>
            <p className="mt-1 text-[13px] leading-[1.55] d-muted">{s.d}</p>
          </li>
        ))}
      </ol>
      <p className="mt-3 font-mono text-[12px] leading-[1.6] d-faint">
        Запрос → Парсинг API → SQL-агрегация → LLM-ответ → Telegram
      </p>
    </section>
  );
}

export function MarketplaceAnalystTimeline() {
  return (
    <section aria-labelledby="ma-tl-title" className="border-b border-[var(--d-line)] py-5">
      <h2 id="ma-tl-title" className="text-[16px] font-semibold tracking-[-0.2px] text-[var(--d-ink)] sm:text-[17px]">
        Внедрение за две недели
      </h2>
      <ol className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {TIMELINE.map((s) => (
          <li key={s.day} className="d-card p-4">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--d-line)] text-[var(--d-ink)]" aria-hidden>
              <s.icon size={17} strokeWidth={1.6} />
            </span>
            <p className="mt-3 text-[12px] font-semibold uppercase tracking-[0.06em] d-faint tabular-nums">{s.day}</p>
            <p className="mt-1 text-[14px] font-semibold text-[var(--d-ink)]">{s.title}</p>
            <p className="mt-1 text-[13px] leading-[1.55] d-muted">{s.desc}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}
export function MarketplaceAnalystTeam() {
  return (
    <section aria-labelledby="ma-team-title" className="border-b border-[var(--d-line)] py-5">
      <h2 id="ma-team-title" className="text-[16px] font-semibold tracking-[-0.2px] text-[var(--d-ink)] sm:text-[17px]">
        Кто получит выгоду
      </h2>
      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {TEAM.map((member) => (
          <article key={member.role} className="d-card p-4">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--d-line)] text-[var(--d-ink)]" aria-hidden>
              <member.icon size={17} strokeWidth={1.6} />
            </span>
            <h3 className="mt-3 text-[14px] font-semibold text-[var(--d-ink)]">{member.role}</h3>
            <ul className="mt-2 space-y-1.5 border-t border-[var(--d-line)] pt-2.5">
              {member.points.map((point) => (
                <li key={point} className="flex items-start gap-2 text-[13px] leading-[1.55] d-muted">
                  <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-[var(--d-faint)]" aria-hidden />
                  {point}
                </li>
              ))}
            </ul>
          </article>
        ))}
      </div>
    </section>
  );
}

export function MarketplaceAnalystGuarantee() {
  return (
    <section aria-labelledby="ma-guarantee-title" className="border-b border-[var(--d-line)] py-5">
      <h2 id="ma-guarantee-title" className="text-[16px] font-semibold tracking-[-0.2px] text-[var(--d-ink)] sm:text-[17px]">
        Гарантия результата
      </h2>
      <ul className="mt-3 grid gap-3 sm:grid-cols-3">
        <li className="d-card p-4">
          <p className="text-[14px] font-semibold text-[var(--d-ink)]">Расхождения видны в отчёте</p>
          <p className="mt-1 text-[13px] leading-[1.55] d-muted">
            Агент проверяет расхождения с API и корректирует модели каждую неделю.
          </p>
        </li>
        <li className="d-card p-4">
          <p className="text-[14px] font-semibold text-[var(--d-ink)]">Еженедельный отчёт о росте продаж</p>
          <p className="mt-1 text-[13px] leading-[1.55] d-muted">
            Автоматический дайджест с insights и рекомендациями по ассортименту.
          </p>
        </li>
        <li className="d-card p-4">
          <p className="text-[14px] font-semibold text-[var(--d-ink)]">Доступ к исходному коду и данным</p>
          <p className="mt-1 text-[13px] leading-[1.55] d-muted">
            История запросов и ответов в PostgreSQL остаётся у вас после проекта.
          </p>
        </li>
      </ul>
    </section>
  );
}

export function MarketplaceAnalystCompare() {
  return (
    <section aria-labelledby="ma-compare-title" className="border-b border-[var(--d-line)] py-5">
      <h2 id="ma-compare-title" className="text-[16px] font-semibold tracking-[-0.2px] text-[var(--d-ink)] sm:text-[17px]">
        Сравнение с альтернативами
      </h2>
      <div className="mt-3 overflow-x-auto">
        <table className="min-w-full border-separate border-[var(--d-line)] text-left">
          <thead>
            <tr>
              <th className="px-4 py-3 text-[11px] uppercase tracking-[0.06em] d-faint">Показатель</th>
              <th className="border-l border-[var(--d-line)] px-4 py-3 text-[11px] uppercase tracking-[0.06em] d-faint">AI‑агент</th>
              <th className="border-l border-[var(--d-line)] px-4 py-3 text-[11px] uppercase tracking-[0.06em] d-faint">Фрилансер‑аналитик</th>
              <th className="border-l border-[var(--d-line)] px-4 py-3 text-[11px] uppercase tracking-[0.06em] d-faint">Штатный отдел</th>
            </tr>
          </thead>
          <tbody>
            {COMPARE.map((row) => (
              <tr key={row.label} className="border-t border-[var(--d-line)]">
                <td className="px-4 py-3 font-semibold text-[var(--d-ink)]">{row.label}</td>
                <td className="border-l border-[var(--d-line)] px-4 py-3 font-semibold text-[var(--d-ink)]">{row.agent}</td>
                <td className="border-l border-[var(--d-line)] px-4 py-3 d-muted">{row.analyst}</td>
                <td className="border-l border-[var(--d-line)] px-4 py-3 d-muted">{row.agency}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <a
        href="/agents/#contact"
        className="d-btn d-btn-ghost mt-4 inline-flex h-12 min-h-[48px] items-center gap-2 whitespace-nowrap px-6 py-3 text-[15px] font-semibold"
      >
        <ShieldCheck size={16} strokeWidth={1.5} aria-hidden /> Обсудить задачу <ArrowRight size={15} strokeWidth={1.5} aria-hidden />
      </a>
    </section>
  );
}