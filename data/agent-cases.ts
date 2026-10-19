/**
 * Кейсы AI-агентов на /agents.
 *
 * Единый источник для сетки кейсов и страниц /agents/work/[slug]: карточка и
 * детальный вид читают один массив, поэтому описания не расходятся.
 *
 * Экраны кейсов рисует AGENT_SCREENS (Vercel/shadcn, светлая тема) из
 * components/agents/agent-screens.tsx; первые экраны в карточках — превью
 * из components/agents/previews/*. Ассетов-скриншотов нет: всё резкое
 * на любом DPI и не зависит от темы интерфейса.
 *
 * Палитра — строгий монохром: near-black / near-white без цветных акцентов.
 */
import type { DesignScreen, MockPalette } from './design-cases';
import type { AgentsLang } from '@/lib/locale';
import { AGENT_CASES_EN } from './agent-cases-en';

/** Светлая монохромная палитра макетов экранов. */
const P_LIGHT: MockPalette = {
  bg: '#FFFFFF',
  panel: '#F7F7F6',
  line: '#E6E6E3',
  ink: '#0A0A0B',
  muted: '#6C6C70',
  accent: '#0A0A0B',
  accentInk: '#FAFAFA',
};

/** Тёмная монохромная палитра макетов экранов. */
const P_DARK: MockPalette = {
  bg: '#0A0A0B',
  panel: '#141416',
  line: '#27272A',
  ink: '#FAFAFA',
  muted: '#9CA0A6',
  accent: '#FAFAFA',
  accentInk: '#0A0A0B',
};

/**
 * Ключ превью: ведёт на мини-макет в components/agents/agent-previews.tsx.
 * Ключи совпадают с реестром AGENT_REGISTRY и картой иконок
 * AGENT_CASE_ICONS. Два кейса делят одну визуальную схему (чат, метрики),
 * но контент внутри превью у каждого свой.
 */
export type AgentPreviewKey = 'support' | 'sales' | 'content' | 'analytics' | 'research';

export interface AgentMetric {
  /** Крупное значение: «−68%», «8 сек». */
  value: string;
  /** Подпись под значением. */
  label: string;
}

/** Подкатегория стека: заголовок + список чипов. */
export interface StackCategory {
  title: string;
  items: string[];
}

/** Экран кейса: hi-fi макет AGENT_SCREENS + описание под ним. */
export interface AgentScreen extends DesignScreen {
  /** Что показывает экран и какую задачу он закрывает. */
  desc: string;
}

export interface AgentCase {
  slug: string;
  title: string;
  /** Одна строка-лид для карточки и шапки страницы кейса. */
  subtitle: string;
  /** Тип агента: поддержка, продажи, контент… */
  agentType: string;
  /** Технологии и интеграции: подписи чипов на странице кейса. */
  stack: StackCategory[];
  /** Ровно три метрики: первая попадает в бейдж поверх превью. */
  metrics: AgentMetric[];
  /** Экономический эффект: «Экономия: X ₽/мес» в карточке и на странице. */
  savings: string;
  /** Срок окупаемости: «Окупаемость: Y мес» в карточке и на странице. */
  payback: string;
  /** Блок «До / После»: две колонки «Раньше» и «Сейчас». */
  before: string;
  after: string;
  /** Короткая цифра в колонке «Раньше»: «10–15 мин», «2–4 часа». */
  beforeStat: string;
  /** Короткая цифра в колонке «Сейчас»: «8 сек», «40 сек». */
  afterStat: string;
  /** Ровно четыре экрана с описаниями. */
  screens: AgentScreen[];
  /** Мини-макет первого экрана для превью карточки. */
  preview: AgentPreviewKey;
  /** Палитра макетов экранов кейса. */
  palette: MockPalette;
  /** Узлы схемы слева направо. В RAG-кейсах между инструментами и LLM стоит Jev. */
  architecture: { label: string; hint: string }[];
  /** Данные уникального превью sales-agent-b2b. Только у этого кейса. */
  salesPreview?: AgentSalesPreview;
  /** Данные уникального превью marketplace-analyst. Только у этого кейса. */
  analyticsPreview?: AgentAnalyticsPreview;
}

/** Сообщение в чате превью аналитика. */
export interface AgentAnalyticsMessage {
  /** 'user' — вопрос, 'agent' — ответ. */
  from: 'user' | 'agent';
  text: string;
  time: string;
}

/** Источник данных в правой колонке чата. */
export interface AgentAnalyticsSource {
  name: string;
  cabinet: string;
  updated: string;
  status: string;
}

/** Канал продаж в дашборде. */
export interface AgentAnalyticsChannel {
  name: string;
  value: string;
}

/** Этап воронки в превью sales-агента. */
export interface AgentSalesFunnelStage {
  label: string;
  value: number;
}

/** Диалог в работе: аватар, имя, ICP, последняя фраза. */
export interface AgentSalesDialogue {
  initials: string;
  name: string;
  icp: string;
  last: string;
}

/** Слот демо в календаре превью sales-агента. */
export interface AgentSalesDemo {
  time: string;
  name: string;
}

/** Структурированные данные превью sales-agent-b2b. */
export interface AgentSalesPreview {
  funnel: AgentSalesFunnelStage[];
  dialogues: AgentSalesDialogue[];
  weekDays: string[];
  /** true — в этот день недели есть демо (индекс совпадает с weekDays). */
  demoDays: boolean[];
  demos: AgentSalesDemo[];
}

/** KPI с контекстом прошлого периода. */
export interface AgentAnalyticsKpi {
  label: string;
  value: string;
  delta: string;
  up: boolean;
}

/** Проблемный SKU в таблице превью аналитика. */
export interface AgentAnalyticsSku {
  code: string;
  name: string;
  margin: string;
}

/** Структурированные данные превью marketplace-analyst. */
export interface AgentAnalyticsPreview {
  question: string;
  answer: string;
  sources: string;
  kpis: AgentAnalyticsKpi[];
  skus: AgentAnalyticsSku[];
  /** Диалоговые сообщения со временем. */
  messages: AgentAnalyticsMessage[];
  /** Источники для правой колонки «Источники». */
  sourceList: AgentAnalyticsSource[];
  /** Каналы продаж для дашборда. */
  channels: AgentAnalyticsChannel[];
  /** Строки блока «Ответ агента». */
  agentResponse: string[];
  /** Блок контекста запроса под чатом. */
  contextBlock: string;
}

/** Кейсы AI-агентов: от поддержки магазина до конкурентной разведки. */
export const AGENT_CASES: AgentCase[] = [
  {
    slug: 'support-furniture',
    title: 'Агент поддержки для интернет-магазина мебели',
    subtitle:
      'Отвечает клиентам 24/7 по базе знаний магазина: от статуса заказа до подбора ткани. Оператору отдаёт только спорные диалоги.',
    agentType: 'Поддержка',
    stack: [
      { title: 'LLM', items: ['GPT-4o'] },
      { title: 'Оркестрация', items: ['RAG + pgvector', 'PostgreSQL', 'API магазина'] },
      { title: 'Контроль качества', items: ['Jev (Rerank + Gate)'] },
    ],
    preview: 'support',
    palette: P_LIGHT,
    architecture: [
      { label: 'Источники данных', hint: '1С · база знаний' },
      { label: 'Инструменты', hint: 'RAG · API магазина' },
      { label: 'Jev', hint: 'Rerank · Gate' },
      { label: 'LLM', hint: 'GPT-4o' },
      { label: 'Каналы', hint: 'сайт · WhatsApp · TG' },
      { label: 'Мониторинг', hint: 'уверенность · эскалации' },
    ],
    metrics: [
      { value: '−68%', label: 'ручных ответов' },
      { value: '8 сек', label: 'первый ответ' },
      { value: '74%', label: 'диалогов без человека' },
    ],
    savings: '95 000 ₽/мес',
    payback: '1,6 мес',
    before: 'Два оператора отвечают по 10–15 минут, ночью и в выходные — тишина. Треть диалогов теряется до ответа.',
    after: 'Агент отвечает за 8 секунд 24/7. Оператор берёт только спорные 26% диалогов — с полным контекстом.',
    beforeStat: '10–15 мин',
    afterStat: '8 сек',
    screens: [
      {
        title: 'Чат на сайте и в мессенджерах',
        kind: 'chat',
        brand: 'Мебель-Дом',
        headline: 'Диалог с покупателем',
        sub: 'WhatsApp · первый ответ за 8 секунд',
        cta: 'Спросить о заказе…',
        links: ['Чат', 'База знаний', 'Отчёты'],
        items: [
          'Здравствуйте! Где мой заказ?',
          'Заказ #1842 у грузчиков — сегодня до 18:00.',
          'А диван точно тёмно-зелёный?',
          'Да, цвет «мокко» — присылаю фото из зала.',
        ],
        values: ['Статусы заказов из 1С', 'Условия доставки', 'Гарантия и возврат', 'Остатки склада'],
        filters: ['уверенность 0.94'],
        desc: 'Единый чат на сайте, в WhatsApp и Telegram. Агент отвечает по вашим инструкциям и ставит ссылку на источник — клиент ждёт секунды, а не до утра.',
      },
      {
        title: 'База знаний магазина',
        kind: 'grid',
        brand: 'Мебель-Дом',
        headline: 'База знаний: 842 статьи',
        cta: 'Открыть',
        links: ['Чат', 'База знаний', 'Отчёты'],
        filters: ['Заказы', 'Доставка', 'Гарантия', 'Товары', 'Возвраты'],
        items: ['Как отследить заказ', 'Сроки доставки', 'Сборка и монтаж', 'Гарантия 2 года', 'Возврат за 14 дней', 'Уход за тканью'],
        values: ['12 480', '8 210', '5 640', '4 915', '3 302', '1 870'],
        desc: 'Агент отвечает только тем, что написано в статье: база знаний — источник правды, а счётчик просмотров показывает, какие темы стоит закрыть точнее.',
      },
      {
        title: 'Журнал диалогов',
        kind: 'terminal',
        brand: 'Мебель-Дом',
        headline: 'диалоги в реальном времени',
        sub: '74% без оператора',
        items: [
          'заказ #1842: статус из 1С',
          'доставка: зона Краснодар',
          'возврат: правила 14 дней',
          'подбор ткана: букле vs велюр',
          'гарантия: сроки ремонта',
          'скидка вне политики → оператор',
        ],
        values: ['info', 'info', 'info', 'info', 'info', 'error'],
        desc: 'Каждый ответ логируется с источником и оценкой уверенности. Ниже порога диалог уходит оператору — качество видно, а не «просто доверяем модели».',
      },
      {
        title: 'Дашборд качества поддержки',
        kind: 'economics',
        brand: 'Мебель-Дом',
        headline: 'Качество поддержки',
        sub: 'Февраль 2026',
        summary: {
          title: 'Топ тем обращений',
          items: ['Статус заказа', 'Доставка', 'Возврат', 'Наличие ткани'],
          values: ['41%', '24%', '18%', '9%'],
        },
        items: ['Первый ответ', 'Оценка диалогов', 'Эскалации', 'Без оператора'],
        values: ['8 сек', '4,7', '6%', '74%'],
        desc: 'Еженедельная сводка: скорость, оценка клиентов и топ тем. По ней видно, какие статьи добавить в базу, чтобы агент отвечал ещё точнее.',
      },
    ],
  },
  {
    slug: 'sales-agent-b2b',
    title: 'Sales-агент для B2B SaaS',
    subtitle:
      'Квалифицирует входящих лидов по ICP, ведёт диалог по вашему скрипту и записывает на демо прямо в календарь менеджера.',
    agentType: 'Продажи',
    stack: [
      { title: 'LLM', items: ['Claude 3.5'] },
      { title: 'Оркестрация', items: ['n8n', 'amoCRM API', 'Google Calendar'] },
      { title: 'Данные', items: ['PostgreSQL'] },
    ],
    preview: 'sales',
    palette: P_DARK,
    architecture: [
      { label: 'Источники данных', hint: 'сайт · amoCRM' },
      { label: 'LLM', hint: 'Claude 3.5' },
      { label: 'Инструменты', hint: 'n8n · Calendar' },
      { label: 'Каналы', hint: 'чат · email' },
      { label: 'Мониторинг', hint: 'воронка · SLA' },
    ],
    metrics: [
      { value: '×3', label: 'квалифицированных демо' },
      { value: '−40%', label: 'времени SDR' },
      { value: '40 сек', label: 'до первого ответа' },
    ],
    savings: '120 000 ₽/мес',
    payback: '1,3 мес',
    before: 'SDR отвечает через 2–4 часа. Горячие лиды остывают, половина демо срывается на этапе «когда вам удобно».',
    after: 'Агент отвечает за 40 секунд, квалифицирует по ICP и сам ставит демо в календарь. Менеджер видит только готовых.',
    beforeStat: '2–4 часа',
    afterStat: '40 сек',
    salesPreview: {
      funnel: [
        { label: 'Заявка', value: 412 },
        { label: 'Ответ', value: 398 },
        { label: 'ICP', value: 174 },
        { label: 'Демо', value: 96 },
      ],
      dialogues: [
        { initials: 'АК', name: 'Анна К.', icp: '92', last: 'демо завтра 15:00' },
        { initials: 'ИМ', name: 'Игорь М.', icp: '81', last: 'какая CRM у вас?' },
        { initials: 'ЕС', name: 'Елена С.', icp: '74', last: 'слот на четверг' },
      ],
      weekDays: ['Пн', 'Вт', 'Ср', 'Чт', 'Пт'],
      demoDays: [false, true, false, true, true],
      demos: [
        { time: 'Вт 15:00', name: 'Север-Трейд' },
        { time: 'Чт 11:30', name: 'Орион Логистик' },
        { time: 'Пт 16:00', name: 'Альта Софт' },
      ],
    },
    screens: [
      {
        title: 'Квалификация входящего лида',
        kind: 'chat',
        brand: 'LeadBot',
        headline: 'Диалог с лидом',
        sub: 'Заявка с сайта · 40 сек до контакта',
        cta: 'Задать уточняющий вопрос…',
        links: ['Диалоги', 'Лиды', 'Воронка'],
        items: [
          'Интересует интеграция с нашей CRM.',
          'Сколько человек в команде и какая CRM?',
          '40 человек, работаем в Битрикс24.',
          'Покажу демо: завтра в 15:00 свободен?',
        ],
        values: ['ICP: совпадает', 'Компания: 40+ человек', 'CRM: Битрикс24', 'Демо: завтра, 15:00'],
        filters: ['лид квалифицирован'],
        desc: 'Очередь входящих с ICP-оценкой: агент квалифицирует лид по скрипту за 40 секунд и сразу предлагает слот в календаре менеджера.',
      },
      {
        title: 'Воронка в CRM',
        kind: 'funnel',
        brand: 'LeadBot',
        headline: 'Путь лида до демо',
        links: ['Диалоги', 'Лиды', 'Воронка'],
        sub: 'Последние 30 дней',
        items: ['Заявка', 'Ответ агента', 'Квалификация', 'Демо'],
        values: ['412', '398', '174', '96'],
        desc: 'Автоматизирован каждый шаг: лид не остаётся без ответа, а менеджер видит в CRM только те компании, с которыми есть смысл говорить.',
      },
      {
        title: 'Запись на демо',
        kind: 'form',
        brand: 'LeadBot',
        headline: 'Встреча с менеджером',
        links: ['Диалоги', 'Лиды', 'Воронка'],
        summary: {
          title: 'Встреча',
          items: ['Слот', 'Участники', 'Интеграция'],
          values: ['завтра, 15:00', '3 со стороны клиента', 'Битрикс24'],
        },
        sub: 'Подтверждено агентом',
        cta: 'Отправить приглашение',
        items: ['Контакт', 'Компания', 'Слот', 'Часовой пояс'],
        values: ['Анна К.', 'Север-Трейд', '15:00 MSK', 'UTC+3'],
        desc: 'Агент находит свободный слот в календаре менеджера, создаёт событие в CRM и рассылает приглашение — без переписки «когда вам удобно».',
      },
      {
        title: 'Дашборд эффективности',
        kind: 'economics',
        brand: 'LeadBot',
        headline: 'Продажи за месяц',
        sub: 'Февраль 2026',
        summary: {
          title: 'Источники лидов',
          items: ['Сайт', 'Telegram', 'Вебинар', 'Партнёры'],
          values: ['52%', '28%', '14%', '6%'],
        },
        items: ['Лиды', 'Демо', 'Конверсия', 'Цикл сделки'],
        values: ['412', '96', '23%', '11 дней'],
        desc: 'Считает вклад агента в цифрах: сколько лидов доведено до демо, сколько времени сэкономил SDR и откуда приходят сделки.',
      },
    ],
  },
  {
    slug: 'wb-content-agent',
    title: 'Контент-агент для селлера WB',
    subtitle:
      'Готовит карточки товаров и посты партиями: по ТЗ бренда, в едином тоне голоса, с проверкой фактов по спецификации.',
    agentType: 'Контент',
    stack: [
      { title: 'LLM', items: ['GPT-4o'] },
      { title: 'Интеграции', items: ['WB API', 'Telegram Bot', 'Redis', 'S3-хранилище'] },
      { title: 'Контроль качества', items: ['Jev (Rerank + Gate)'] },
    ],
    preview: 'content',
    palette: P_LIGHT,
    architecture: [
      { label: 'Источники данных', hint: 'ТЗ · спецификации' },
      { label: 'Инструменты', hint: 'WB API · Redis' },
      { label: 'Jev', hint: 'Rerank · Gate' },
      { label: 'LLM', hint: 'GPT-4o' },
      { label: 'Каналы', hint: 'Telegram · WB' },
      { label: 'Мониторинг', hint: 'CTR · охваты' },
    ],
    metrics: [
      { value: '20+', label: 'карточек в день' },
      { value: '−70%', label: 'времени копирайтера' },
      { value: '+18%', label: 'CTR карточек' },
    ],
    savings: '70 000 ₽/мес',
    payback: '2,1 мес',
    before: 'Копирайтер собирает 3–4 карточки в день. Описания разные по тону, запуск линейки занимает недели.',
    after: 'Агент готовит 20+ карточек в день в едином тоне бренда. Человек только проверяет партию за 30 минут.',
    beforeStat: '3–4 / день',
    afterStat: '20+ / день',
    screens: [
      {
        title: 'Задание контент-агенту',
        kind: 'chat',
        brand: 'ContentBot',
        headline: 'Партия карточек из 20 SKU',
        sub: 'Диалог в Telegram · 3 минуты',
        cta: 'Уточнить тон…',
        links: ['Задания', 'Черновики', 'Публикации'],
        items: [
          'Карточки для новой линейки белья.',
          'Готово: 20 карточек, по 5 слайдов.',
          'Добавь акцент: 100% хлопок.',
          'Обновил — проверьте черновики.',
        ],
        values: ['Тон: нейтральный, по гайду', 'Источник: ТЗ бренда', 'Факты: состав и размеры', '20 карточек готовы'],
        filters: ['черновиков: 20'],
        desc: 'Очередь из SKU: агент собирает карточку по спецификации, показывает слайды и текст на проверку и выгружает партию на Wildberries.',
      },
      {
        title: 'Контент-план недели',
        kind: 'feed',
        brand: 'ContentBot',
        headline: 'План: 12–18 февраля',
        links: ['Задания', 'Черновики', 'Публикации'],
        sub: 'Публикации по дням',
        items: ['Пн — карточка SKU-4821', 'Ср — пост «Как выбрать бельё»', 'Пт — карточка SKU-4018', 'Сб — ревизия заголовков'],
        values: ['10:00', '12:30', '10:00', '09:00'],
        desc: 'План с расписанием: агент расставляет публикации по пикам трафика, а перед стартом напоминает о ревизии слабых карточек.',
      },
      {
        title: 'Партия карточек в работе',
        kind: 'grid',
        brand: 'ContentBot',
        headline: 'Карточки в работе',
        cta: 'Экспорт',
        links: ['Задания', 'Черновики', 'Публикации'],
        filters: ['Статус', 'Категория', 'Слайды', 'Тон', 'SKU'],
        items: ['Бельё «Лофт»', 'Плед «Кашемир»', 'Подушка 70×70', 'Наволочки (набор)', 'Одеяло «Зима»', 'Плед детский'],
        values: ['готово', 'черновик', 'на проверке', 'готово', 'черновик', 'готово'],
        desc: 'Все карточки партии в одном окне: статус, слайды и тон голоса. Видно, что уже можно выгружать на витрину, а что дорабатывается.',
      },
      {
        title: 'Метрики контента',
        kind: 'economics',
        brand: 'ContentBot',
        headline: 'CTR и охваты',
        sub: 'Февраль 2026',
        summary: {
          title: 'На что смотрят',
          items: ['Заголовок', 'Слайд 2', 'Состав', 'Размер'],
          values: ['46%', '24%', '19%', '11%'],
        },
        items: ['CTR карточек', 'Просмотры', 'Конверсия', 'Возвраты'],
        values: ['+18%', '2,4 млн', '6,1%', '−2 п.п.'],
        desc: 'Замеряет эффект контента: какой заголовок кликается, где отваливаются покупатели. Для слабых карточек агент сразу предлагает новый вариант.',
      },
    ],
  },
  {
    slug: 'marketplace-analyst',
    title: 'Аналитик для маркетплейса',
    subtitle:
      'Отвечает на вопросы о продажах цифрами: подключается к кабинетам WB и Ozon, отвечает словами и показывает источники данных.',
    agentType: 'Аналитика',
    stack: [
      { title: 'LLM', items: ['GPT-4o'] },
      { title: 'Интеграции', items: ['Text-to-SQL', 'PostgreSQL', 'WB API', 'Ozon API'] },
      { title: 'Контроль качества', items: ['Jev (Rerank + Gate)'] },
    ],
    preview: 'analytics',
    palette: P_DARK,
    architecture: [
      { label: 'Источники данных', hint: 'WB API · Ozon API' },
      { label: 'Инструменты', hint: 'Text-to-SQL' },
      { label: 'Jev', hint: 'Rerank · Gate' },
      { label: 'LLM', hint: 'GPT-4o' },
      { label: 'Каналы', hint: 'чат · Telegram' },
      { label: 'Мониторинг', hint: 'выгрузки · ROI' },
    ],
    metrics: [
      { value: '1 мин', label: 'до готового отчёта' },
      { value: '6', label: 'источников данных' },
      { value: '−32%', label: 'ручных выгрузок' },
    ],
    savings: '60 000 ₽/мес',
    payback: '2,5 мес',
    before: 'Владелец ждёт выгрузку аналитика 2–3 дня. Решения по рекламе принимаются вслепую, убыточные SKU висят месяцами.',
    after: 'Ответ цифрами за минуту прямо в чате. Убыточные позиции подсвечены, утренняя сводка приходит до созвона.',
    beforeStat: '2–3 дня',
    afterStat: '1 мин',
    analyticsPreview: {
      question: 'Почему упали продажи SKU-4821?',
      answer: 'Реклама стояла 4 дня: ДРР выросла до 14%.',
      sources: 'WB API · Ozon API',
      kpis: [
        { label: 'Выручка', value: '4,1 млн ₽', delta: '+9%', up: true },
        { label: 'Заказы', value: '8 240', delta: '+6%', up: true },
        { label: 'Средний чек', value: '498 ₽', delta: '−0,8 п.п.', up: false },
        { label: 'ROI', value: '3,2%', delta: '', up: false },
      ],
      skus: [
        { code: '4821', name: 'Крем SPF', margin: '−4,2%' },
        { code: '4018', name: 'Коврик', margin: '−1,8%' },
        { code: '3390', name: 'Лампа', margin: '−0,6%' },
        { code: '0911', name: 'Кружка', margin: '−0,3%' },
      ],
      messages: [
        { from: 'user', text: 'Почему упали продажи SKU-4821?', time: '18:04' },
        { from: 'agent', text: 'Реклама стояла 4 дня: ДРР выросла до 14%.', time: '18:05' },
        { from: 'user', text: 'Что с органикой?', time: '18:06' },
        { from: 'agent', text: 'Органика +2% за неделю, растёт', time: '18:07' },
        { from: 'user', text: 'А реклама?', time: '18:08' },
        { from: 'agent', text: 'ДРР 14%, выше нормы на 4 п.п.', time: '18:09' },
        { from: 'user', text: 'Какие SKU в минусе?', time: '18:10' },
        { from: 'agent', text: 'SKU 4821 Крем SPF: −4.2%, SKU 3390 Лампа: −0.6%', time: '18:11' },
      ],
      sourceList: [
        { name: 'WB API', cabinet: 'кабинет 1', updated: '07:15', status: 'активно' },
        { name: 'Ozon API', cabinet: 'кабинет 2', updated: '07:15', status: 'активно' },
        { name: '1С', cabinet: 'товары', updated: '06:40', status: 'активно' },
        { name: 'Google Sheets', cabinet: 'отчёты', updated: 'вчера', status: 'архив' },
      ],
      channels: [
        { name: 'Органика', value: '38%' },
        { name: 'Реклама', value: '34%' },
        { name: 'Внешний трафик', value: '18%' },
        { name: 'Скидки', value: '10%' },
        { name: 'Прямые заходы', value: '6%' },
        { name: 'Email', value: '3%' },
        { name: 'Партнёры', value: '1%' },
      ],
      agentResponse: [
        'Реклама SKU-4821 стояла 4 дня без корректировки — ДРР выросла с 8% до 14%',
        'Органика держится, платный трафик теряется',
        'Рекомендация: снизить ставку на 20% или обновить креатив',
        'Проверить конверсию в корзину за 12–16 фев',
      ],
      contextBlock: 'Источники: WB API, Ozon API, 1С. Период: 12–16 фев. ROI окно: 30 дней',
    },
    screens: [
      {
        title: 'Вопрос к данным словами',
        kind: 'chat',
        brand: 'Analyst',
        headline: 'Аналитик отвечает цифрами',
        sub: 'Запрос на естественном языке',
        cta: 'Спросить про продажи…',
        links: ['Вопросы', 'Сводка', 'Выгрузки'],
        items: [
          'Почему упали продажи SKU-4821?',
          'Реклама стояла 4 дня: ДРР выросла до 14%.',
          'Что возобновить первым?',
          '«Крем SPF» — ROI 2,1, он в плюсе.',
        ],
        values: ['запрос к кабинетам МП', 'период: 12–16 фев', '5 кампаний', 'ROI за 30 дней'],
        filters: ['ответ подтверждён данными'],
        desc: 'Владелец выбирает запрос из списка: агент отвечает KPI, графиком по дням и ссылкой на выгрузку — без SQL и Excel.',
      },
      {
        title: 'Сводка продаж',
        kind: 'economics',
        brand: 'Analyst',
        headline: 'Продажи маркетплейса',
        sub: 'Февраль 2026',
        summary: {
          title: 'Доля каналов',
          items: ['Органика', 'Реклама', 'Внешний трафик', 'Скидки', 'Прямые заходы', 'Email', 'Партнёры'],
          values: ['38%', '34%', '18%', '10%', '6%', '3%', '1%'],
        },
        items: ['Выручка', 'Заказы', 'Средний чек', 'Возвраты'],
        values: ['4,1 млн ₽', '8 240', '498 ₽', '3,2%'],
        desc: 'Утренняя сводка по всем кабинетам в одном экране: выручка, каналы и возвраты — приходит в Telegram до первого созвона.',
      },
      {
        title: 'SKU под вниманием',
        kind: 'grid',
        brand: 'Analyst',
        headline: 'SKU под вниманием',
        cta: 'Выгрузить',
        links: ['Вопросы', 'Сводка', 'Выгрузки'],
        filters: ['Маржа', 'Оборачиваемость', 'Реклама', 'Возвраты', 'Остаток'],
        items: ['SKU 4821 Крем', 'SKU 4018 Коврик', 'SKU 3390 Лампа', 'SKU 2214 Подушка', 'SKU 1102 Плед', 'SKU 0911 Кружка'],
        values: ['−4,2%', '+1,8%', '−0,6%', '+2,4%', '+0,9%', '−0,3%'],
        desc: 'Агент сам находит убыточные и застойные позиции и объясняет причину — таблица вместо ручного экспорта из шести кабинетов.',
      },
      {
        title: 'Воронка карточки',
        kind: 'funnel',
        brand: 'Analyst',
        headline: 'Воронка карточки',
        links: ['Вопросы', 'Сводка', 'Выгрузки'],
        sub: 'От показа до заказа',
        items: ['Показы', 'Клики', 'В корзину', 'Заказ'],
        values: ['1,2 млн', '48 900', '6 480', '4 110'],
        desc: 'Где теряются заказы — по каждому SKU. Агент подсказывает, что чинить первым: контент, цену или рекламу.',
      },
    ],
  },
  {
    slug: 'competitive-research',
    title: 'Research-агент для конкурентной разведки',
    subtitle:
      'Каждый день обходит сайты конкурентов, ловит изменения цен и запуски и присылает дайджест на 4 минуты чтения.',
    agentType: 'Разведка',
    stack: [
      { title: 'Оркестрация', items: ['Python', 'Playwright'] },
      { title: 'LLM', items: ['GPT-4o'] },
      { title: 'Данные', items: ['PostgreSQL'] },
    ],
    preview: 'research',
    palette: P_DARK,
    architecture: [
      { label: 'Источники данных', hint: '12 сайтов' },
      { label: 'LLM', hint: 'GPT-4o' },
      { label: 'Инструменты', hint: 'Playwright · Postgres' },
      { label: 'Каналы', hint: 'Telegram · дайджест' },
      { label: 'Мониторинг', hint: 'ретраи · сигналы' },
    ],
    metrics: [
      { value: '12', label: 'сайтов под наблюдением' },
      { value: '9:00', label: 'дайджест каждый день' },
      { value: '−90%', label: 'ручного мониторинга' },
    ],
    savings: '50 000 ₽/мес',
    payback: '3 мес',
    before: 'Маркетолог вручную обходит 12 сайтов раз в неделю. Скидки конкурентов замечают через месяц — когда уже поздно.',
    after: 'Агент обходит сайты каждый час и присылает дайджест в 9:00. Ценовое давление видно в день изменения.',
    beforeStat: '1 раз / нед',
    afterStat: 'каждый час',
    screens: [
      {
        title: 'Утренний бриф по конкурентам',
        kind: 'chat',
        brand: 'MarketWatch',
        headline: 'Бриф по конкурентам',
        sub: 'Диалог · ответ за минуту',
        cta: 'Уточнить по конкуренту…',
        links: ['Дайджест', 'Конкуренты', 'Сигналы'],
        items: [
          'Что изменилось у «Лига Мебели»?',
          'Подняли цены на диваны на 8%, добавили рассрочку.',
          'А у «Столицы»?',
          'Новый раздел «Распродажа склада»: 40 позиций.',
        ],
        values: ['источник: сайт конкурента', 'парсинг: сегодня, 06:00', 'источник: сайт конкурента', '40 позиций'],
        filters: ['проверено: 12 источников'],
        desc: 'Утренний бриф по сайтам конкурентов: что изменилось за ночь, откуда взяты факты и кнопка отправить дайджест в Telegram.',
      },
      {
        title: 'Поток сбора данных',
        kind: 'terminal',
        brand: 'MarketWatch',
        headline: 'crawler · prod',
        sub: '12 сайтов · каждый час',
        items: [
          'olmebel.ru: цены обновлены',
          'stolica.ru: новые SKU (40)',
          'liga.ru: скидка −8%',
          'tb-market.ru: blog +1',
          'rate limit 429 → backoff',
          'retry ok: olmebel.ru',
        ],
        values: ['info', 'info', 'warn', 'info', 'warn', 'info'],
        desc: 'Сбор данных прозрачен: агент логирует каждый обход, ретраи и лимиты. Видно, что мониторинг работает, даже когда вы не смотрите.',
      },
      {
        title: 'Дайджест недели',
        kind: 'article',
        brand: 'MarketWatch',
        headline: 'Дайджест недели: рынок мебели',
        links: ['Дайджест', 'Конкуренты', 'Сигналы'],
        sub: '7 изменений · 4 минуты чтения',
        desc: 'Короткая статья вместо таблиц: что изменилось, зачем это вам и какой ход конкурентов стоит ожидать следующим.',
      },
      {
        title: 'Сигналы рынка',
        kind: 'economics',
        brand: 'MarketWatch',
        headline: 'Сигналы рынка',
        sub: 'Неделя 6, 2026',
        summary: {
          title: 'Триггеры недели',
          items: ['Скидки', 'Новинки', 'Вакансии', 'Реклама'],
          values: ['14', '9', '6', '5'],
        },
        items: ['Ценовое давление', 'Новые SKU', 'Поисковый спрос', 'Доля промо'],
        values: ['высокое', '+37', '+12%', '31%'],
        desc: 'Сводные индикаторы рынка: растёт ли промо-давление и спрос. По ним видно, когда менять цену, а когда — контент.',
      },
    ],
  },
];

/** Кейс по slug; undefined для неизвестного адреса. */
export function getAgentCase(slug: string, lang: AgentsLang = 'ru'): AgentCase | undefined {
  const item = AGENT_CASES.find((entry) => entry.slug === slug);
  if (!item) return undefined;
  return localizeAgentCase(item, lang);
}

export function getAgentCases(lang: AgentsLang = 'ru'): AgentCase[] {
  return AGENT_CASES.map((item) => localizeAgentCase(item, lang));
}

function localizeAgentCase(item: AgentCase, lang: AgentsLang): AgentCase {
  if (lang !== 'en') return item;
  const copy = AGENT_CASES_EN[item.slug];
  return copy ? { ...item, ...copy } : item;
}
