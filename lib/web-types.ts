export interface Positioning {
  eyebrow: string;
  h1: [string, string];
  sub: string;
}

export interface QualificationCard {
  label: string;
  min: string;
}

export interface Qualification {
  intro: string;
  ideal: QualificationCard[];
  not_fit: string;
}

export interface Package {
  id: string;
  name: string;
  price: string;
  badge: string | null;
  for: string;
  includes: string[];
  roi: string;
  term: string;
  cta: string;
}

export interface TrustItem {
  title: string;
  text: string;
}

export interface Addon {
  name: string;
  price: string;
  note: string;
}

export interface PricingContent {
  positioning: Positioning;
  anchor: string;
  qualification: Qualification;
  packages: Package[];
  price_drivers: string;
  trust_triad: TrustItem[];
  important_to_know: TrustItem[];
  addons: Addon[];
}

export interface FAQItem {
  q: string;
  a: string;
}

export interface Guarantee {
  title: string;
  text: string;
}

export interface CaseMetric {
  label: string;
  before: string;
  after: string;
  delta: string;
}

export interface Case {
  slug: string;
  client: string;
  niche: string;
  year: number;
  cover: string | null;
  metrics: CaseMetric[];
  quote: string | null;
  period: string;
}

export interface CalculatorField {
  id: string;
  type: 'select' | 'number';
  label: string;
  options?: string[];
  placeholder?: string;
}

export interface CalculatorConfig {
  fields: CalculatorField[];
  output_template: string;
  disclaimer: string;
  /** Цена пакета «Рост», на котором считается окупаемость. */
  growth_price: number;
}

export interface ProcessStep {
  num: string;
  title: string;
  term: string;
  artifact: string;
}

/* ===== Контент страницы /mono (карточки маркетплейсов) ===== */

export interface MonoService {
  num: string;
  title: string;
  desc: string;
}

export interface MonoPackage {
  id: string;
  name: string;
  price: string;
  desc: string;
  features: string[];
  cta: string;
  featured: boolean;
}

export interface MonoPricingContent {
  positioning: Positioning;
  anchor: string;
  packages: MonoPackage[];
  note: string;
}
