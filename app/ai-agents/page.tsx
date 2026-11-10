import { ArrowRight, Award, BarChart3, Bot, Calculator, CheckCircle, Mail, MessageCircle, PenTool, Play, Rocket, Search, Send, Settings, ShieldCheck, Sparkles, Target, TrendingUp, UserCheck, XCircle, Zap } from 'lucide-react';
import Link from 'next/link';
import { getAgentCases } from '@/data/agent-cases';
import { AGENT_PRICING_FAQ } from '@/data/agent-packages';
import AgentCaseCard from '@/components/agents/agent-case-card';
import AgentContactForm from '@/components/agents/agent-contact-form';
import AgentPackagesSection from '@/components/agents/agent-packages-section';
import AgentRoiCalculator from '@/components/agents/agent-roi-calculator';
import FounderBlock from '@/components/marketing/founder-block';
import { loadDataJSON } from '@/lib/content';
import { EMAIL } from '@/lib/header-nav';
import { StackIcon } from '@/components/agents/agent-stack-logos';
import type { AgentsHeroVariant, SiteConfig } from '@/lib/data-types';
import { connection } from 'next/server';

/* ---------- Динамический hero /ai-agents ---------- */

const site = loadDataJSON<SiteConfig>('site.json');

/** Варианты hero-заголовка /ai-agents: 5 вариантов, ротация по дню недели. */
const HERO_VARIANTS: AgentsHeroVariant[] = site.agents_hero_variants;

/**
 * Выбирает вариант hero по номеру дня недели (0 — воскресенье … 6 — суббота):
 * `variants[dayOfWeek % variants.length]` — циклически, без границы длины массива.
 * Без аргумента берёт текущий день недели на сервере.
 */
function getHeroVariant(dayOfWeek?: number): AgentsHeroVariant {
  const day = dayOfWeek ?? new Date().getDay();
  const index = ((day % HERO_VARIANTS.length) + HERO_VARIANTS.length) % HERO_VARIANTS.length;
  return HERO_VARIANTS[index];
}

/** Цифры и метрики в hero-заголовке: жирнее, tabular-nums, цвет --d-ink. */
const TITLE_METRIC_SPLIT = /(\d[\d\s]*%|\$[\d,]+\/мес|\d+\s+(?:часов|секунд(?:ы)?|недели))/;
const TITLE_METRIC_FULL = /^(?:\d[\d\s]*%|\$[\d,]+\/мес|\d+\s+(?:часов|секунд(?:ы)?|недели))$/;

function renderTitleWithMetrics(title: string) {
  return title.split(TITLE_METRIC_SPLIT).map((part, i) => {
    if (!part) return null;
    if (TITLE_METRIC_FULL.test(part)) {
      return (
        <span
          key={i}
          className="font-extrabold tabular-nums !text-[var(--d-ink)]"
        >
          {part}
        </span>
      );
    }
    return part;
  });
}

/* ---------- Данные секций ---------- */

/** Сводные ориентиры и примеры из демо-сценариев — не результаты клиентов. */
const METRICS = [
  { value: '−68%', label: 'цель: меньше ручных операций' },
  { value: '×3', label: 'цель: быстрее ответ клиенту' },
  { value: '24/7', label: 'агент не уходит на обед' },
  { value: '14 дней', label: 'цель: первый агент в проде' },
  { value: '74%', label: 'цель: обращений без человека' },
];

/** Сравнение «проблема чат-бота → решение агента». */
const CHATBOT_PROBLEMS = [
  {
    problem: '«Я вас не понял. Выберите пункт меню»',
    title: 'Понимает естественный язык',
    desc: 'даже с ошибками и опечатками',
  },
  {
    problem: 'Отвечает, но ничего не делает',
    title: 'Выполняет действия',
    desc: 'оформляет заказы, обновляет CRM, отправляет письма',
  },
  {
    problem: 'Не помнит предыдущий диалог',
    title: 'Помнит всю историю',
    desc: 'возвращается к клиенту через месяц с контекстом',
  },
  {
    problem: 'Работает только в одном канале',
    title: 'Работает в сайт-виджете и Telegram',
    desc: 'WhatsApp — в разработке; каналы честно помечены в блоке интеграций',
  },
  {
    problem: 'Приводит к оператору в 40% случаев',
    title: 'Цель — 74% диалогов без человека',
    desc: 'в демо-сценарии; остальные 26% идут с полным контекстом',
  },
];

/** Боли клиентов: блок «Знакомо?» сразу под Hero. */
const PAINS = [
  'Менеджеры тонут в одинаковых вопросах «где мой заказ?» каждый день.',
  'Клиенты уходят к конкурентам, потому что ждут ответа 2–3 часа.',
  'Ночью и в выходные поддержка не работает — лиды остывают.',
  'Чат-бот на сайте бесит клиентов фразой «я вас не понял».',
];

/** Кому агент подходит. */
const FIT_FOR = [
  'E-commerce с большим потоком однотипных вопросов',
  'SaaS с onboarding-задачами',
  'Услуги (барбершопы, салоны, юристы) с записью и квалификацией',
  'Бизнесы с чат-ботом, который не справляется',
  'Компании с базой знаний, которую нужно обслуживать',
];

/** Кому агент не подходит. */
const FIT_AGAINST = [
  'Стартапы на pre-seed (нет бюджета и данных)',
  'Бизнесы без digital-процессов',
  'Задачи, требующие только человеческого суждения',
  'Разовые задачи (не окупятся)',
];

/** Типы агентов: шесть карточек с иконками Lucide. */
const AGENT_TYPES = [
  {
    icon: MessageCircle,
    title: 'Агент поддержки',
    desc: 'Отвечает клиентам 24/7 по вашей базе знаний, а спорное передаёт оператору.',
    points: ['Статусы заказа и возвраты', 'Подбор товара', 'Эскалация оператору'],
  },
  {
    icon: Target,
    title: 'Sales-агент',
    desc: 'Квалифицирует лиды по вашему ICP, ведёт диалог по скрипту и записывает на встречу.',
    points: ['Первый ответ за 40 секунд', 'Скрипт продаж', 'Запись в календарь'],
  },
  {
    icon: PenTool,
    title: 'Контент-агент',
    desc: 'Генерирует карточки, описания и посты партиями — в тоне голоса бренда.',
    points: ['Карточки WB и Ozon', 'Посты и рассылки', 'Проверка фактов по ТЗ'],
  },
  {
    icon: BarChart3,
    title: 'Аналитик',
    desc: 'Отвечает на вопросы о продажах цифрами и присылает сводки по расписанию.',
    points: ['Вопрос словами вместо SQL', 'Утренние сводки', 'Алерты по метрикам'],
  },
  {
    icon: Settings,
    title: 'Операционный агент',
    desc: 'Закрывает рутину между системами: CRM, 1С, таблицы, почта.',
    points: ['Перенос данных', 'Отчёты по расписанию', 'Согласование заявок'],
  },
  {
    icon: Search,
    title: 'Research-агент',
    desc: 'Следит за конкурентами, ценами и новостями рынка, готовит дайджест.',
    points: ['Мониторинг цен', 'Ежедневный дайджест', 'Сигналы о запусках'],
  },
];

/** Сравнение «найм оператора vs агент»: таблица под тарифами. */
const HIRE_VS_AGENT = [
  { label: 'Расходы в месяц', hire: '$900–$1,300 + налоги', agent: '$600, смета фиксируется до старта' },
  { label: 'Скорость ответа', hire: '5–15 минут в рабочее время', agent: '8 секунд, 24/7 без выходных' },
  { label: 'Масштаб', hire: 'Один человек — один диалог', agent: 'Сотни диалогов параллельно' },
  { label: 'Память о клиенте', hire: 'Забывает, уходит вместе с сотрудником', agent: 'Помнит всю историю в CRM' },
  { label: 'Рост потока ×2', hire: 'Нанимать и обучать второго', agent: 'Тот же агент, ноль найма' },
];

/**
 * Условия пилота. Прежняя формулировка «возврат 50%, если пилот не закроет 40%
 * обращений» снята: гарантировать долю закрытия без первого пилота нельзя.
 *
 * TODO(после пилота): вернуться к возврату 50% при непопадании в согласованную
 * метрику — формулировка была такой:
 *   «Возврат 50% за 30 дней — если агент не обрабатывает 40% обращений,
 *    возвращаю половину оплаты» (перенесено из блока гарантий).
 */
const GUARANTEES = [
  {
    icon: ShieldCheck,
    title: 'Метрику фиксируем в договоре',
    desc: 'Целевую долю обращений без человека и критерии приёмки пилота согласуем до старта и фиксируем в договоре.',
  },
  {
    icon: Settings,
    title: 'Первый месяц поддержки — бесплатно',
    desc: 'Держу агента в форме: мониторю качество, обновляю базу знаний. Платите только со второго месяца.',
  },
  {
    icon: UserCheck,
    title: 'Данные и код — ваши',
    desc: 'Уйти можно в любой момент: база знаний, сценарии и интеграции остаются у вас. Без заложников.',
  },
];

/** Пять шагов внедрения. */
const STEPS = [
  { num: '01', title: 'Сценарий', desc: 'Разбираем процесс и данные, выбираем метрику успеха агента.' },
  { num: '02', title: 'Прототип', desc: 'Собираем диалог и логику на ваших реальных кейсах за 3 дня.' },
  { num: '03', title: 'Интеграции', desc: 'Подключаем CRM, сайт, мессенджеры и базу знаний.' },
  { num: '04', title: 'Тесты', desc: 'Гоняем на живых ситуациях и считаем долю правильных ответов.' },
  { num: '05', title: 'Запуск', desc: 'Выкатываем, следим за качеством и дообучаем на ошибках.' },
];

/** Жизненный цикл агента после запуска: четыре этапа. */
const LIFECYCLE = [
  {
    icon: Rocket,
    period: 'День 0–30',
    action: 'Запуск, обучение, мониторинг',
    result: 'Работающий агент + бесплатная поддержка',
  },
  {
    icon: TrendingUp,
    period: 'Месяц 2–3',
    action: 'Обновление базы знаний, добавление сценариев',
    result: 'Агент обрабатывает больше запросов',
  },
  {
    icon: Zap,
    period: 'Месяц 4–6',
    action: 'Обновление LLM, оптимизация промптов',
    result: 'Качество растёт, стоимость токенов падает',
  },
  {
    icon: Award,
    period: 'Месяц 7–12',
    action: 'Интеграция с новыми системами, масштабирование',
    result: 'Агент становится центральным инструментом',
  },
];

/** Частые вопросы. */
const FAQ = [
  {
    q: 'Сколько времени занимает запуск агента?',
    a: 'Пилот — 2 недели, продакшен-агент с интеграциями — 3–4 недели. Первый прототип диалога вы видите на 3-й день.',
  },
  {
    q: 'На каких данных работает агент?',
    a: 'На ваших: база знаний, CRM, сайт, 1С, таблицы. Данные не уходят в публичные обучающие выборки — модель получает только контекст запроса.',
  },
  {
    q: 'Что если агент ошибётся?',
    a: 'У каждого сценария есть порог уверенности: ниже него ответ уходит оператору. Все диалоги логируются, качество видно на дашборде.',
  },
  {
    q: 'А что, если агент ошибётся и скажет клиенту неверное?',
    a: 'Ошибки ограничены четырьмя уровнями контроля. Ответы собираются только из ваших документов и базы знаний: если данных нет, агент честно говорит «не знаю», а не выдумывает. Формат и содержание ответа проходят проверку: запрещённые темы и неверные цифры блокируются. Для критичных сценариев агент готовит черновик, а финальное решение принимает человек. Я не обещаю 100% точности — так не работает ни одна LLM. Я обещаю контролируемую систему: ошибки ограничены, видны на дашборде и исправимы.',
  },
  {
    q: 'Нужен ли свой разработчик?',
    a: 'Нет: я отвечаю за сценарии, сборку, интеграции и запуск. От вас — доступы и эксперт, который проверяет ответы на старте.',
  },
  {
    q: 'Интегрируетесь с нашей CRM и сайтом?',
    a: 'В кастомных проектах — да: Telegram, WhatsApp, amoCRM, Битрикс24, WordPress, самописные сайты, 1С и API с документацией. В самом виджете консьержа сейчас работают сайт и Telegram, WhatsApp — в разработке.',
  },
  {
    q: AGENT_PRICING_FAQ.ru.q,
    a: AGENT_PRICING_FAQ.ru.a,
  },
  {
    q: 'А что, если я захочу уйти от вас?',
    a: 'Код, база знаний и данные — ваши. Передаю репозиторий, сценарии и доступы: уйти можно в любой момент, агент продолжит работать без меня.',
  },
  {
    q: 'А если агент не справится?',
    a: 'Возвращаю 50% оплаты в течение 30 дней, если агент не обрабатывает 40% обращений. Плюс первый месяц поддержки — бесплатно.',
  },
  {
    q: 'Что будет, если я не возьму поддержку?',
    a: 'Агент продолжит работать, но через 2–3 месяца начнёт ошибаться: база знаний устареет, модели обновятся, новые сценарии не будут обработаны. Перезапуск после простоя обойдётся дороже, чем год поддержки.',
  },
];

/**
 * Видео-демо скрыто, пока нет записи Loom.
 * JSX блока не удалять: включить SHOW_VIDEO_DEMO = true, когда ролик готов.
 * См. HANDOFF.md §11.
 */
const SHOW_VIDEO_DEMO = false;

/* ---------- Страница ---------- */

interface AgentsPageProps {
  /** Тестовый оверрайд: /ai-agents?day=2 — эмуляция конкретного дня недели (0–6). */
  searchParams?: Promise<{ day?: string | string[] }>;
}

export default async function AgentsPage({ searchParams }: AgentsPageProps) {
  // В статическом экспорте (STATIC_EXPORT=true, GitHub Pages) страница рендерится
  // статически на сборке: вариант hero — по дате сборки, а доступ к searchParams
  // делает страницу динамической и роняет output: 'export'. В обычной серверной
  // сборке (dev / next start) принудительно делаем рендер динамическим: вариант
  // и `?day=` считаются на каждый запрос.
  if (process.env.STATIC_EXPORT !== 'true') {
    await connection();
  }
  // Тестовый оверрайд: /ai-agents?day=2 — эмуляция конкретного дня недели (0–6).
  let dayOverride: string | undefined;
  if (process.env.STATIC_EXPORT !== 'true' && searchParams) {
    const params = await searchParams.catch(() => null);
    const raw = params?.day;
    dayOverride = Array.isArray(raw) ? raw[0] : raw;
  }
  const hero =
    dayOverride !== undefined && /^[0-6]$/.test(dayOverride)
      ? getHeroVariant(Number(dayOverride))
      : getHeroVariant();

  return (
    <>
      {/* HERO */}
      <section className="mx-auto max-w-[1100px] px-5 pb-10 pt-10 sm:px-8 sm:pb-16 sm:pt-16">
        <span className="inline-flex items-center gap-2 rounded-full border border-[var(--d-line)] px-3 py-1 text-[12px] d-muted">
          <span className="h-1.5 w-1.5 rounded-full bg-[var(--d-ink)]" aria-hidden />
          Открыт для проектов — октябрь 2026
        </span>

        <h1 className="mt-6 text-balance text-3xl font-bold leading-[1.15] tracking-[-1px] text-[var(--d-ink)] sm:text-4xl lg:text-5xl lg:leading-[1.06] lg:tracking-[-1.8px]">
          {renderTitleWithMetrics(hero.title)}
        </h1>

        <p className="mt-6 max-w-[36rem] text-lg leading-[1.45] text-[var(--d-muted)] max-sm:text-[14.5px] max-sm:tracking-[-0.02em] sm:text-xl">
          {hero.subtitle}
        </p>
        <p className="mt-4 text-sm text-[var(--d-muted)] break-words max-w-[36rem]">
          <ShieldCheck size={16} className="inline mr-1.5 text-[var(--d-ink)]" aria-hidden /> Метрику и условия пилота фиксируем в договоре.
        </p>

        <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
          <a href="#roi" className="d-btn d-btn-primary h-14 min-h-[56px] w-full whitespace-nowrap px-8 py-4 text-base font-semibold sm:w-auto sm:min-w-[240px]">
            <Calculator size={16} strokeWidth={1.5} aria-hidden /> Посчитать экономию
          </a>
          <a href="#contact" className="d-btn d-btn-ghost h-14 min-h-[56px] w-full whitespace-nowrap px-8 py-4 text-base font-semibold sm:w-auto sm:min-w-[240px]">
            <Send size={16} strokeWidth={1.5} aria-hidden /> Обсудить
          </a>
        </div>
      </section>

      {/* ЗНАКОМО? — боли клиентов сразу под Hero */}
      <section className="mx-auto max-w-[1100px] px-5 pb-10 sm:px-8 sm:pb-16">
        <p className="text-[11px] uppercase tracking-[0.08em] d-faint">Знакомо?</p>
        <h2 className="mt-3 text-[clamp(26px,4vw,36px)] font-bold tracking-[-1px] text-[var(--d-ink)]">
          Если узнали себя — агент это решает
        </h2>

        <div className="mt-8 sm:mt-10 grid gap-5 sm:grid-cols-2">
          {PAINS.map((pain) => (
            <article key={pain} className="d-card p-6 sm:p-7">
              <p className="text-[15px] leading-[1.6] text-[var(--d-ink)]">{pain}</p>
            </article>
          ))}
        </div>
      </section>

      <AgentRoiCalculator lang="ru" />

      {/* У ВАС УЖЕ ЕСТЬ ЧАТ-БОТ? */}
      <section id="chatbot" className="mx-auto max-w-[1100px] scroll-mt-20 px-5 py-10 sm:px-8 sm:py-16">
        <span className="flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--d-line)] text-[var(--d-ink)]" aria-hidden>
          <Bot size={19} strokeWidth={1.6} />
        </span>
        <h2 className="mt-4 text-[clamp(26px,4vw,36px)] font-bold tracking-[-1px] text-[var(--d-ink)]">
          У вас уже есть чат-бот? Тогда вы знаете, что не работает.
        </h2>
        <p className="mt-3 max-w-[560px] text-[14px] leading-[1.6] d-muted">
          Каждый бизнес, который приходит ко мне с чат-ботом, называет одни и те же
          проблемы. Агент решает их все.
        </p>

        <div className="mt-8 space-y-4 sm:mt-10 sm:space-y-0 sm:overflow-hidden sm:rounded-xl sm:border sm:border-[var(--d-line)]">
          <div className="hidden border-b border-[var(--d-line)] bg-[var(--d-soft)] sm:grid sm:grid-cols-2">
            <div className="px-5 py-3 text-[11px] uppercase tracking-[0.08em] d-faint">
              Проблема с чат-ботом
            </div>
            <div className="border-l border-[var(--d-line)] px-5 py-3 text-[11px] uppercase tracking-[0.08em] d-faint">
              Что делает агент
            </div>
          </div>
          {CHATBOT_PROBLEMS.map((row) => (
            <div
              key={row.problem}
              className="grid gap-0 rounded-xl border border-[var(--d-line)] sm:grid-cols-2 sm:rounded-none sm:border-0 sm:border-b sm:last:border-b-0"
            >
              <div className="flex items-start gap-3 px-5 py-4">
                <XCircle size={16} strokeWidth={1.6} className="mt-0.5 shrink-0 d-faint" aria-hidden />
                <span className="text-[14px] leading-[1.55] d-muted">
                  <span className="font-semibold text-[var(--d-ink)] sm:hidden">Проблема: </span>
                  {row.problem}
                </span>
              </div>
              <div className="flex items-start gap-3 border-t border-[var(--d-line)] px-5 py-4 sm:border-l sm:border-t-0">
                <CheckCircle size={16} strokeWidth={1.6} className="mt-0.5 shrink-0 text-[var(--d-ink)]" aria-hidden />
                <span className="text-[14px] leading-[1.55] text-[var(--d-ink)]">
                  <span className="font-semibold sm:hidden">Решение: </span>
                  <strong className="font-semibold">{row.title}</strong> — {row.desc}
                </span>
              </div>
            </div>
          ))}
        </div>

        <p className="mt-6 text-[14px] leading-[1.6] d-muted">
          Не нужно выбрасывать то, что есть. Агент встраивается поверх вашего чат-бота
          и превращает его в работающий инструмент.
        </p>

        <div className="mt-8 flex flex-col items-stretch gap-3 sm:flex-row sm:flex-wrap sm:items-center">
          <a href="#contact" className="d-btn d-btn-primary h-14 min-h-[56px] w-full whitespace-nowrap px-8 py-4 text-base font-semibold sm:w-auto sm:min-w-[240px]">
            Показать демо
            <ArrowRight size={16} strokeWidth={1.5} aria-hidden />
          </a>
          <p className="max-w-[420px] text-[13px] d-faint">
            Короткий разбор сценария — где чат-бот теряет клиентов и что
            исправить.
          </p>
        </div>
      </section>

      {/* БОТ НЕ ВЫДУМЫВАЕТ ОТВЕТОВ — простым языком */}
      <section id="anti-hallucination" className="d-surface scroll-mt-20 border-y border-[var(--d-line)]">
        <div className="mx-auto max-w-[1100px] px-5 py-10 sm:px-8 sm:py-16">
          <span className="flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--d-line)] text-[var(--d-ink)]" aria-hidden>
            <ShieldCheck size={19} strokeWidth={1.6} />
          </span>
          <h2 className="mt-4 text-[clamp(26px,4vw,36px)] font-bold tracking-[-1px] text-[var(--d-ink)]">
            Бот не выдумывает ответы
          </h2>
          <p className="mt-3 max-w-[620px] text-[15px] leading-[1.65] d-muted">
            Наш агент отвечает только по вашей базе знаний. Если уверенности нет — он честно
            передает диалог оператору. Никаких выдуманных цен и условий.
          </p>
          <Link href="/stack" className="mt-6 inline-flex items-center gap-2 text-[15px] font-semibold text-[var(--d-ink)] underline decoration-[var(--d-line)] underline-offset-4 transition-colors hover:decoration-[var(--d-ink)]">
            Как это работает технически <ArrowRight size={16} strokeWidth={1.5} aria-hidden />
          </Link>
        </div>
      </section>

      {/* МЕТРИКИ */}
      <section className="d-surface border-y border-[var(--d-line)]">
        <div className="mx-auto max-w-[1100px] px-5 py-10 sm:px-8 sm:py-16">
          <p className="text-[11px] uppercase tracking-[0.08em] d-faint">Метрики</p>
          <h2 className="mt-3 text-[clamp(26px,4vw,36px)] font-bold tracking-[-1px] text-[var(--d-ink)]">
            Что дают агенты в цифрах
          </h2>
          <dl className="mt-8 grid grid-cols-2 gap-5 sm:mt-10 sm:grid-cols-3 lg:grid-cols-5">
            {METRICS.map((m) => (
              <div key={m.label} className="d-card p-5">
                <dt className="text-[11px] uppercase tracking-[0.05em] d-faint">{m.label}</dt>
                <dd className="mt-2 text-3xl font-bold tabular-nums text-[var(--d-ink)] sm:text-4xl">{m.value}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-5 text-[12px] d-faint">Демо-сценарии: цифры — целевые ориентиры и примеры, а не результаты клиентов.</p>
        </div>
      </section>

      {/* ТИПЫ АГЕНТОВ */}
      <section id="types" className="mx-auto max-w-[1100px] scroll-mt-20 px-5 py-10 sm:px-8 sm:py-16">
        <p className="text-[11px] uppercase tracking-[0.08em] d-faint">Возможности</p>
        <h2 className="mt-3 text-[clamp(26px,4vw,36px)] font-bold tracking-[-1px] text-[var(--d-ink)]">
          Каких агентов я собираю
        </h2>
        <p className="mt-3 max-w-[560px] text-[14px] leading-[1.6] d-muted">
          Один агент — один сценарий с измеримым результатом. Начать можно с пилота
          и расширяться: следующий агент подключается к уже собранной базе знаний.
        </p>

        <div className="mt-8 sm:mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {AGENT_TYPES.map((t) => (
            <article key={t.title} className="d-card d-hover-line p-6 sm:p-7">
              <span className="flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--d-line)] text-[var(--d-ink)]" aria-hidden>
                <t.icon size={19} strokeWidth={1.6} />
              </span>
              <h3 className="mt-4 text-[17px] font-semibold text-[var(--d-ink)]">{t.title}</h3>
              <p className="mt-2 text-[14px] leading-[1.6] d-muted">{t.desc}</p>
              <ul className="mt-4 space-y-2 border-t border-[var(--d-line)] pt-4">
                {t.points.map((p) => (
                  <li key={p} className="flex items-center gap-2 text-[13px] d-muted">
                    <span className="h-1 w-1 shrink-0 rounded-full bg-[var(--d-faint)]" aria-hidden />
                    {p}
                  </li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      </section>

      {/* ПРИМЕРЫ СЦЕНАРИЕВ */}
      <section id="work" className="d-surface scroll-mt-20 border-y border-[var(--d-line)]">
        <div className="mx-auto max-w-[1100px] px-5 py-10 sm:px-8 sm:py-16">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-[11px] uppercase tracking-[0.08em] d-faint">Примеры сценариев</p>
              <h2 className="mt-3 text-[clamp(26px,4vw,36px)] font-bold tracking-[-1px] text-[var(--d-ink)]">
                Сценарии агентов, а не кейсы клиентов
              </h2>
            </div>
            <p className="max-w-[380px] text-[14px] leading-[1.6] d-muted">
              Пять демонстрационных сценариев: поддержка, продажи, контент, аналитика и разведка.
              У каждого — свои данные, интеграции и метрика, ради которой он собирается.
              Это не подписанные результаты клиентов: платящих клиентов у студии пока нет.
            </p>
          </div>

          <div className="mt-8 grid items-stretch gap-5 sm:mt-10 sm:grid-cols-2 lg:grid-cols-3">
            {getAgentCases('ru').map((item) => (
              <AgentCaseCard key={item.slug} item={item} lang="ru" />
            ))}
          </div>
        </div>
      </section>

      {/* ПРОЦЕСС */}
      <section id="process" className="mx-auto max-w-[1100px] scroll-mt-20 px-5 py-10 sm:px-8 sm:py-16">
        <p className="text-[11px] uppercase tracking-[0.08em] d-faint">Процесс</p>
        <h2 className="mt-3 text-[clamp(26px,4vw,36px)] font-bold tracking-[-1px] text-[var(--d-ink)]">
          Как проходит внедрение
        </h2>
        <div className="mt-8 sm:mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-5">
          {STEPS.map((s) => (
            <div key={s.num} className="d-card p-5">
              <div className="text-[13px] font-semibold tabular-nums d-faint">{s.num}</div>
              <h3 className="mt-3 text-[16px] font-semibold text-[var(--d-ink)]">{s.title}</h3>
              <p className="mt-2 text-[13px] leading-[1.6] d-muted">{s.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* СТЕК — одна строка с логотипами внизу страницы */}
      <section aria-label="Стек" className="mx-auto max-w-[1100px] px-5 pb-10 pt-10 sm:px-8 sm:pb-16 sm:pt-16">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <StackIcon tech="OpenAI" size="22px" />
            <StackIcon tech="Telegram" size="22px" />
            <StackIcon tech="Supabase" size="22px" />
          </div>
          <p className="text-[14px] d-muted">
            Работает на надежном стеке.{' '}
            <Link href="/stack" className="font-semibold text-[var(--d-ink)] underline decoration-[var(--d-line)] underline-offset-4 transition-colors hover:decoration-[var(--d-ink)]">
              Подробнее
            </Link>
            {' · '}
            <Link href="/ai-agents/pipeline" className="font-semibold text-[var(--d-ink)] underline decoration-[var(--d-line)] underline-offset-4 transition-colors hover:decoration-[var(--d-ink)]">
              SEO-пайплайн
            </Link>
          </p>
        </div>
      </section>

      {/* ВИДЕО-ДЕМО: 60 секунд — как агент закрывает диалог без человека */}
      {SHOW_VIDEO_DEMO ? (
      <section aria-labelledby="demo-title" className="mx-auto max-w-[1100px] px-5 py-10 sm:px-8 sm:py-16">
        <span className="flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--d-line)] text-[var(--d-ink)]" aria-hidden>
          <Play size={19} strokeWidth={1.6} />
        </span>
        <h2 id="demo-title" className="mt-4 text-[clamp(26px,4vw,36px)] font-bold tracking-[-1px] text-[var(--d-ink)]">
          Смотрите, как агент работает
        </h2>
        <p className="mt-3 max-w-[560px] text-[14px] leading-[1.6] d-muted">
          60 секунд: клиент пишет в чат — агент отвечает по базе знаний, оформляет заявку и передаёт оператору только сложное.
        </p>
        <div className="d-card mt-8 sm:mt-10 flex aspect-video flex-col items-center justify-center gap-3 p-8 text-center">
          <span className="flex h-14 w-14 items-center justify-center rounded-full border border-[var(--d-line)] text-[var(--d-ink)]" aria-hidden>
            <Play size={22} strokeWidth={1.6} />
          </span>
          <p className="text-[15px] font-semibold text-[var(--d-ink)]">Видео-демо — 60 секунд</p>
          <p className="max-w-[420px] text-[13px] leading-[1.6] d-muted">
            Записываю через Loom: живой диалог агента поддержки — от первого сообщения до закрытой заявки. Видео появится здесь.
          </p>
        </div>
      </section>
      ) : null}

      {/* СЛОВО ОСНОВАТЕЛЯ — до тарифов: человек, который собирает агента,
          важнее для решения, чем таблица с ценами. */}
      <FounderBlock />

      <AgentPackagesSection lang="ru" />

      {/* НАЙМ VS АГЕНТ */}
      <section className="d-surface scroll-mt-20 border-b border-[var(--d-line)]">
        <div className="mx-auto max-w-[1100px] px-5 py-10 sm:px-8 sm:py-16">
          <div className="overflow-hidden rounded-xl border border-[var(--d-line)]">
            <div className="hidden border-b border-[var(--d-line)] bg-[var(--d-soft)] sm:grid sm:grid-cols-3">
              <div className="px-5 py-3 text-[11px] uppercase tracking-[0.08em] d-faint">Критерий</div>
              <div className="border-l border-[var(--d-line)] px-5 py-3 text-[11px] uppercase tracking-[0.08em] d-faint">Найм оператора</div>
              <div className="border-l border-[var(--d-line)] px-5 py-3 text-[11px] uppercase tracking-[0.08em] d-faint">Агент</div>
            </div>
            {HIRE_VS_AGENT.map((row) => (
              <div key={row.label} className="grid gap-0 border-b border-[var(--d-line)] last:border-b-0 sm:grid-cols-3">
                <div className="px-5 py-4 text-[14px] font-semibold text-[var(--d-ink)]">{row.label}</div>
                <div className="border-t border-[var(--d-line)] px-5 py-4 text-[14px] leading-[1.55] d-muted sm:border-l sm:border-t-0">{row.hire}</div>
                <div className="border-t border-[var(--d-line)] px-5 py-4 text-[14px] font-semibold leading-[1.55] text-[var(--d-ink)] sm:border-l sm:border-t-0">{row.agent}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ГАРАНТИЯ — снимает риск чека 250–500К */}
      <section aria-labelledby="guarantee-title" className="mx-auto max-w-[1100px] px-5 pb-10 pt-10 sm:px-8 sm:pb-16 sm:pt-16">
        <p className="text-[11px] uppercase tracking-[0.08em] d-faint">Гарантия</p>
        <h2 id="guarantee-title" className="mt-3 text-[clamp(26px,4vw,36px)] font-bold tracking-[-1px] text-[var(--d-ink)]">
          Риск — на мне, а не на вас
        </h2>
        <div className="mt-8 sm:mt-10 grid gap-5 sm:grid-cols-3">
          {GUARANTEES.map((g) => (
            <article key={g.title} className="d-card p-6">
              <span className="flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--d-line)] text-[var(--d-ink)]" aria-hidden>
                <g.icon size={19} strokeWidth={1.6} />
              </span>
              <h3 className="mt-4 text-[16px] font-semibold text-[var(--d-ink)]">{g.title}</h3>
              <p className="mt-2 text-[13px] leading-[1.6] d-muted">{g.desc}</p>
            </article>
          ))}
        </div>
      </section>

      {/* ПОСЛЕ ЗАПУСКА */}
      <section id="lifecycle" className="mx-auto max-w-[1100px] scroll-mt-20 px-5 py-10 sm:px-8 sm:py-16">
        <p className="text-[11px] uppercase tracking-[0.08em] d-faint">После запуска</p>
        <h2 className="mt-3 text-[clamp(26px,4vw,36px)] font-bold tracking-[-1px] text-[var(--d-ink)]">
          Что происходит после запуска
        </h2>
        <p className="mt-3 max-w-[560px] text-[14px] leading-[1.6] d-muted">
          AI-агент — это не сайт. Он живёт, обучается и развивается.
        </p>

        <div className="mt-8 sm:mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {LIFECYCLE.map((s) => (
            <article key={s.period} className="d-card p-5">
              <div className="flex items-center justify-between gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--d-line)] text-[var(--d-ink)]" aria-hidden>
                  <s.icon size={19} strokeWidth={1.6} />
                </span>
                <span className="text-[13px] font-semibold tabular-nums d-faint">{s.period}</span>
              </div>
              <dl className="mt-5 space-y-3 border-t border-[var(--d-line)] pt-4">
                <div>
                  <dt className="text-[11px] uppercase tracking-[0.06em] d-faint">Что делаю</dt>
                  <dd className="mt-1 text-[13px] leading-[1.55] d-muted">{s.action}</dd>
                </div>
                <div>
                  <dt className="text-[11px] uppercase tracking-[0.06em] d-faint">Что получает клиент</dt>
                  <dd className="mt-1 text-[13px] leading-[1.55] text-[var(--d-ink)]">{s.result}</dd>
                </div>
              </dl>
            </article>
          ))}
        </div>
      </section>

      {/* КОМУ ПОДХОДИТ */}
      <section id="fit" className="d-surface scroll-mt-20 border-y border-[var(--d-line)]">
        <div className="mx-auto max-w-[1100px] px-5 py-10 sm:px-8 sm:py-16">
          <p className="text-[11px] uppercase tracking-[0.08em] d-faint">Кому подходит</p>
          <h2 className="mt-3 text-[clamp(26px,4vw,36px)] font-bold tracking-[-1px] text-[var(--d-ink)]">
            Когда агент уместен, а когда — нет
          </h2>
          <p className="mt-3 max-w-[560px] text-[14px] leading-[1.6] d-muted">
            Честно: агент окупается не в каждом бизнесе. Ниже — где он приносит
            результат и где браться не стоит.
          </p>

          <div className="mt-8 sm:mt-10 grid gap-5 lg:grid-cols-2">
            <div className="d-card p-6 sm:p-7">
              <div className="flex items-center gap-2">
                <Sparkles size={18} strokeWidth={1.6} className="text-[var(--d-ink)]" aria-hidden />
                <h3 className="text-[17px] font-semibold text-[var(--d-ink)]">Кому подходит</h3>
              </div>
              <ul className="mt-4 space-y-2 border-t border-[var(--d-line)] pt-4">
                {FIT_FOR.map((p) => (
                  <li key={p} className="flex items-start gap-2 text-[14px] leading-[1.55] d-muted">
                    <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-[var(--d-faint)]" aria-hidden />
                    {p}
                  </li>
                ))}
              </ul>
            </div>

            <div className="d-card p-6 sm:p-7">
              <div className="flex items-center gap-2">
                <XCircle size={18} strokeWidth={1.6} className="d-faint" aria-hidden />
                <h3 className="text-[17px] font-semibold text-[var(--d-ink)]">Кому не подходит</h3>
              </div>
              <ul className="mt-4 space-y-2 border-t border-[var(--d-line)] pt-4">
                {FIT_AGAINST.map((p) => (
                  <li key={p} className="flex items-start gap-2 text-[14px] leading-[1.55] d-muted">
                    <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-[var(--d-faint)]" aria-hidden />
                    {p}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="d-surface scroll-mt-20 border-y border-[var(--d-line)]">
        <div className="mx-auto max-w-[1100px] px-5 py-10 sm:px-8 sm:py-16">
          <p className="text-[11px] uppercase tracking-[0.08em] d-faint">FAQ</p>
          <h2 className="mt-3 text-[clamp(26px,4vw,36px)] font-bold tracking-[-1px] text-[var(--d-ink)]">
            Частые вопросы
          </h2>
          <div className="mt-8 max-w-[800px] space-y-3">
            {FAQ.map((item) => (
              <details key={item.q} className="d-card group px-5 py-4">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-[15px] font-semibold text-[var(--d-ink)] [&::-webkit-details-marker]:hidden">
                  {item.q}
                  <span className="d-faint transition-transform group-open:rotate-45" aria-hidden>+</span>
                </summary>
                <p className="mt-3 text-[14px] leading-[1.65] d-muted">{item.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* ОБО МНЕ */}
      <section id="about" className="mx-auto max-w-[800px] scroll-mt-20 px-5 py-10 text-center sm:px-8 sm:py-16">
        <p className="text-[11px] uppercase tracking-[0.08em] d-faint">Обо мне</p>
        <h2 className="mt-3 text-[clamp(26px,4vw,32px)] font-bold tracking-[-1px] text-[var(--d-ink)]">
          Собираю агентов, которые закрывают рутину
        </h2>
        <p className="mt-5 text-[16px] leading-[1.65] d-muted">
          Один специалист: сценарии, стек, интеграции и запуск. Без команды
          подрядчиков и без «давайте ещё подумаем».
        </p>
        <div className="mt-8 grid grid-cols-3 gap-6 border-t border-[var(--d-line)] pt-8">
          <div>
            <div className="text-[clamp(24px,4vw,32px)] font-bold tabular-nums text-[var(--d-ink)]">14 дней</div>
            <div className="mt-1 text-[12px] uppercase tracking-[0.05em] d-faint">до прода</div>
          </div>
          <div>
            <div className="text-[clamp(24px,4vw,32px)] font-bold tabular-nums text-[var(--d-ink)]">5</div>
            <div className="mt-1 text-[12px] uppercase tracking-[0.05em] d-faint">агентов в сценариях</div>
          </div>
          <div>
            <div className="text-[clamp(24px,4vw,32px)] font-bold tabular-nums text-[var(--d-ink)]">1</div>
            <div className="mt-1 text-[12px] uppercase tracking-[0.05em] d-faint">специалист</div>
          </div>
        </div>
      </section>

      {/* КОНТАКТЫ */}
      <section id="contact" className="scroll-mt-20 border-t border-[var(--d-line)]">
        <div className="mx-auto max-w-[1100px] px-5 py-10 sm:px-8 sm:py-16">
          <div className="grid gap-10 lg:grid-cols-2">
            <div>
              <p className="text-[11px] uppercase tracking-[0.08em] d-faint">Заявка</p>
              <h2 className="mt-3 text-[clamp(26px,4vw,36px)] font-bold tracking-[-1px] text-[var(--d-ink)]">
                Расскажите, какую рутину закрыть
              </h2>
              <p className="mt-4 max-w-[420px] text-[15px] leading-[1.65] d-muted">
                Отвечу в течение дня: предложу сценарий агента, метрику успеха и оценку
                пилота. Можно написать напрямую в Telegram или WhatsApp — там быстрее.
              </p>
              <div className="mt-6 flex flex-col gap-3">
                <a href="https://t.me/mono_supporty" target="_blank" rel="noreferrer" className="d-btn d-btn-ghost flex h-14 min-h-[56px] w-full items-center gap-2 whitespace-nowrap px-8 py-4 text-base font-semibold sm:w-auto sm:min-w-[240px]">
                  <Send size={16} strokeWidth={1.5} aria-hidden /> Telegram
                </a>
                <a href={site.contacts.whatsapp ?? 'https://wa.me/995501442150'} target="_blank" rel="noreferrer" className="d-btn d-btn-ghost flex h-14 min-h-[56px] w-full items-center gap-2 whitespace-nowrap px-8 py-4 text-base font-semibold sm:w-auto sm:min-w-[240px]">
                  <MessageCircle size={16} strokeWidth={1.5} aria-hidden /> WhatsApp
                </a>
                <a href={`mailto:${EMAIL}`} className="d-btn d-btn-ghost flex h-14 min-h-[56px] w-full items-center gap-2 whitespace-nowrap px-8 py-4 text-base font-semibold sm:w-auto sm:min-w-[240px]">
                  <Mail size={16} strokeWidth={1.5} aria-hidden /> {EMAIL}
                </a>
              </div>
            </div>
            <AgentContactForm lang="ru" />
          </div>
        </div>
      </section>
    </>
  );
}
