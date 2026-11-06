/** Типы для конфигурационных данных сайта (data/*.json). */

export interface NavItem {
  label: string;
  href: string;
  end?: boolean;
}

export interface Cta {
  label: string;
  href: string;
}

export interface MetricItem {
  value: string;
  label: string;
}

export interface DirectionItem {
  id: string;
  num: string;
  tag: string;
  title: string;
  desc: string;
  href: string;
  includes: string[];
  price: string;
  term: string;
}

/** ИИ-услуга главной. Иконка выбирается в коде по `id`: JSON не хранит компоненты. */
export interface AiServiceItem {
  id: string;
  title: string;
  term: string;
  desc: string;
}

export interface AiServicesConfig {
  eyebrow: string;
  heading_a: string;
  heading_b: string;
  note: string;
  items: AiServiceItem[];
}

/** Компетенция студии. Иконка — тоже по `id` в коде. */
export interface CompetencyItem {
  id: string;
  title: string;
  tech: string;
  desc: string;
}

export interface CompetenciesConfig {
  eyebrow: string;
  heading_a: string;
  heading_b: string;
  lead: string;
  items: CompetencyItem[];
}

export interface ProcessStep {
  num: string;
  title: string;
  term: string;
  desc: string;
}

export interface ProcessConfig {
  eyebrow: string;
  heading: string;
  lead: string;
  steps: ProcessStep[];
}

export interface PricingPlan {
  name: string;
  price: string;
  term: string;
  popular: boolean;
  features: string[];
}

export interface PricingConfig {
  eyebrow: string;
  heading: string;
  lead: string;
  plans: PricingPlan[];
  note: string;
}

/** Пункт FAQ главной. */
export interface FaqItem {
  q: string;
  a: string;
}

/**
 * Карточка демо-лендинга: номер отеля или блюдо ресторана.
 *
 * Раньше единственным источником карточек были пакеты `package_*`, где ниша
 * продавалась по тарифам. Для реальных кейсов (номер, блюдо, бокал вина) такого
 * набора мало: нужны цена за единицу и короткая деталь вроде «2 гостя · завтрак
 * включён», поэтому появился отдельный список.
 */
export interface DemoCard {
  title: string;
  desc: string;
  price: string;
  /** Короткая деталь под заголовком: «2 гостя · завтрак включён», «150 мл». */
  meta?: string;
  /** Группа карточек: «Кухня», «Винная карта». Нет группы — один список. */
  group?: string;
}

/**
 * Тема демо-лендинга: цвета берутся из JSON ниши.
 *
 * Раньше палитра была зашита в Tailwind-классы страницы, поэтому новая ниша
 * выглядела как студия mono., а не как сайт клиента. Теперь фон и акцент
 * приходят из конфига, а страница накладывает их inline-стилями: Tailwind не
 * умеет собирать произвольные hex из JSON во время сборки.
 */
export interface DemoTheme {
  primaryColor: string;
  bgColor: string;
  textColor?: string;
}

/**
 * Услуга демо-ниши с ценой: «Подбор квартир», «Смартфоны», «Договоры».
 *
 * Отличие от DemoCard: карточка — номер отеля или блюдо (с фото-заглушкой),
 * а услуга — работа с ценой и сроком. Для сервисных ниш (недвижимость,
 * магазин, юристы) фото нет, поэтому сетка услуг — отдельный блок.
 */
export interface DemoService {
  name: string;
  price: string;
  /** «1–3 недели», «доставка 1 день». Нет — блок с ценой остаётся один. */
  duration?: string;
  description?: string;
}

/** Конфиг динамического демо-лендинга. */
export interface DemoConfig {
  niche: string;
  /** Название бизнеса для ниш без `brand` или ниши в витрине: «Бутик-отель». */
  name: string;
  eyebrow: string;
  heading: string;
  subtitle: string;
  /** Короткое описание бизнеса из конфига ниши; дублирует subtitle, если его нет. */
  description?: string;
  /** Телефон и часы работы: показываются в hero демо-сайта. */
  phone?: string;
  hours?: string;
  /** Вывеска бизнеса: «Vera Boutique Hotel». Название по умолчанию на странице. */
  brand?: string;
  /** Палитра демо-сайта: акцент кнопок и фон страницы. */
  theme?: DemoTheme;
  /** Услуги с ценами. Нет — страница показывает карточки или пакеты. */
  services?: DemoService[];
  /** Приветствие AI-консьержа: используется виджетом, не страницей. */
  greeting?: string;
  /** Заголовок блока карточек: «Наши номера» или «Меню». */
  cards_title?: string;
  /** Подпись заглушки вместо фото: «Фото номера», «Фото блюда». */
  card_placeholder?: string;
  /** Текст кнопки в карточке: «Забронировать», «Забронировать столик». */
  card_cta?: string;
  /** Карточки номеров/блюд. Нет карточек — блок собирается из пакетов ниже. */
  cards?: DemoCard[];
  /** Заголовок блока преимуществ. */
  advantages_title?: string;
  /** Преимущества списком. Нет — показываем стандартный набор отеля. */
  advantages?: string[];
  /** Подписи навигации и CTA в шапке — чтобы «Номера» не висели на ресторане. */
  nav?: { cards?: string; advantages?: string; booking?: string };
  /** Текст кнопки бронирования в шапке. */
  header_cta?: string;
  /** Заголовок блока бронирования. */
  booking_title?: string;
  /** Текст кнопки формы бронирования. */
  booking_cta?: string;
  /** Placeholder поля дат в форме. */
  booking_date_placeholder?: string;
  /* Пакеты старого формата: из них собираются карточки, если `cards` нет. */
  package_basic?: string;
  package_basic_title?: string;
  package_basic_desc?: string;
  package_pro?: string;
  package_pro_title?: string;
  package_pro_desc?: string;
  package_premium?: string;
  package_premium_title?: string;
  package_premium_desc?: string;
  faqs: { q: string; a: string }[];
}

/** Вариант hero-заголовка на /ai-agents: ротируется по дню недели (getHeroVariant). */
export interface AgentsHeroVariant {
  id: string;
  title: string;
  subtitle: string;
}

export interface SiteConfig {
  meta: {
    site_url: string;
    title: string;
    description: string;
    og_image: string;
  };
  /* Навигация живёт в lib/nav.ts: дублировать её в site.json больше не нужно. */
  contacts: {
    telegram: string;
    telegram_handle: string;
    /** Телефон/WhatsApp студии для показа на страницах контактов. */
    phone?: string;
    whatsapp?: string;
    email: string;
  };
  hero: {
    eyebrow: string;
    title_top: string;
    title_bottom: string;
    subtitle: string;
    primary_cta: Cta;
    secondary_cta: Cta;
    /** Чипы под hero: «Продуктовый дизайн», «ИИ-автоматизация» и т.д. */
    badges: string[];
    index: string;
    index_sub: string;
  };
  /* Динамические hero-заголовки /ai-agents: ротация по дню недели. */
  agents_hero_variants: AgentsHeroVariant[];
  ai_services: AiServicesConfig;
  competencies: CompetenciesConfig;
  process: ProcessConfig;
  pricing: PricingConfig;
  faq: FaqItem[];
  metrics: {
    source: string;
    items: MetricItem[];
  };
  directions: {
    eyebrow: string;
    heading_a: string;
    heading_b: string;
    items: DirectionItem[];
  };
  about: {
    eyebrow: string;
    heading_a: string;
    heading_b: string;
    text: string;
    tags: string[];
    stats: MetricItem[];
    /* Подпись про нейросети живёт в ai_services.note: одна мысль — одно место. */
    more_href: string;
    more_label: string;
  };
  cta: {
    eyebrow: string;
    heading_a: string;
    heading_b: string;
    offer_title: string;
    offer_text: string;
    /** Что будет после заявки — список шагов под заголовком. */
    audit_steps: string[];
    /** Итог для клиента: что он получает после разбора. */
    audit_outcome: string;
    telegram_label: string;
  };
  footer: {
    rights: string;
  };
}

export interface FormFieldOption {
  value: string;
  label: string;
}

export interface FormField {
  id: string;
  label: string;
  type: 'text' | 'url' | 'select';
  required?: boolean;
  placeholder?: string;
  autocomplete?: string;
  options?: FormFieldOption[];
}

export interface FormConfig {
  provider: 'telegram' | 'web3forms' | 'off';
  telegram_chat_id: string;
  telegram_handle: string;
  form_title: string;
  direction_note: string;
  submit_label: string;
  privacy_label: string;
  privacy_href: string;
  qualification: {
    threshold: string;
    message: string;
    back_label: string;
  };
  messages: {
    sending: string;
    success_title: string;
    success_text: string;
    error_title: string;
    error_text: string;
    fallback_cta: string;
  };
  fields: FormField[];
}

export interface DataCaseMetric {
  label: string;
  before: string;
  after: string;
  delta: string;
}

export interface DataCase {
  slug: string;
  direction: 'ecommerce' | 'web' | 'brand';
  client: string;
  niche: string;
  year: number;
  concept: boolean;
  task: string;
  summary: string;
  cover: string;
  metrics: DataCaseMetric[] | null;
  review: string | null;
  solutions: string[];
}

export interface PrivacySection {
  heading: string;
  body: string;
}

export interface PrivacyConfig {
  title: string;
  updated: string;
  intro: string;
  sections: PrivacySection[];
}

export interface AnalyticsConfig {
  enabled: boolean;
  ga_id: string;
  events: string[];
}

/* ------------------------------------------------------------------------- */
/* Английская главная (/en).                                                  */
/*                                                                            */
/* Отдельная форма, а не SiteConfig: русский site.json описывает старую       */
/* главную с блоками ai_services/competencies/directions, которых на текущей  */
/* главной студии уже нет. Английская страница повторяет то, что реально      */
/* рендерится, поэтому её JSON — самостоятельный контракт, а не перевод       */
/* устаревшей структуры. Иконки в JSON не хранятся: страница выбирает их по   */
/* `id` (agents / integrations / web, answers / leads / voice).              */
/* ------------------------------------------------------------------------- */

export interface SiteEnServiceItem {
  id: 'agents' | 'integrations' | 'web';
  title: string;
  desc: string;
  points: string[];
  href: string;
  cta: string;
}

export interface SiteEnProductFeature {
  id: 'answers' | 'leads' | 'voice';
  title: string;
  desc: string;
}

export interface SiteEnConfig {
  meta: {
    title: string;
    description: string;
  };
  hero: {
    /** Первая строка H1 — в цвете ink. */
    title_a: string;
    /** Вторая строка H1 — приглушённая (text-agentos-muted), та же роль, что на RU. */
    title_b: string;
    lead: string;
    /** Факты над полем аудита: «No sign-up», «24 checks». */
    badges: string[];
    /** Третий факт: средний балл калибровки, `{score}` подставляет компонент. */
    marketBadge: string;
    /** Подпись перед текстовой ссылкой на Telegram под полем аудита. */
    tertiary_prefix: string;
    tertiary_cta: Cta;
    /** Ссылка в полосе процесса («See cases» → /en/ai-agents#work). */
    secondary_cta: Cta;
  };
  process: {
    label: string;
    steps: { num: string; title: string; desc: string }[];
  };
  stats: {
    label: string;
    items: MetricItem[];
    note_before: string;
    link_label: string;
    link_href: string;
    note_after: string;
  };
  services: {
    eyebrow: string;
    title: string;
    lead: string;
    items: SiteEnServiceItem[];
  };
  product: {
    eyebrow: string;
    title: string;
    lead: string;
    badge: string;
    badge_secondary: string;
    article_title: string;
    article_text: string;
    bullets: string[];
    primary_cta: Cta;
    secondary_cta: Cta;
    side_label: string;
    side_status: string;
    features: SiteEnProductFeature[];
    note: string;
  };
  portfolio: {
    eyebrow: string;
    title: string;
    lead: string;
    all_label: string;
    all_href: string;
  };
  faq: {
    eyebrow: string;
    title: string;
    lead: string;
    items: { q: string; a: string }[];
  };
  cta: {
    eyebrow: string;
    title_a: string;
    title_b: string;
    lead: string;
    primary: Cta;
    secondary: Cta & { external?: boolean };
  };
}