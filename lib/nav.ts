export interface NavItem {
  label: string;
  href: string;
  /** end: пункт считается активным только при точном совпадении пути. */
  end?: boolean;
}

export const NAV: NavItem[] = [
  { label: 'Главная', href: '/', end: true },
  // Прежний лендинг студии (сайты и ИИ-агенты под ключ) переехал на /product.
  { label: 'Услуги', href: '/product' },
  { label: 'E-commerce', href: '/mono' },
  { label: 'Web', href: '/web' },
  { label: 'Brand', href: '/brand' },
  { label: 'Аудит', href: '/audit' },
  { label: 'AI-агенты', href: '/agents' },
  { label: 'Стек', href: '/stack' },
  { label: 'Блог', href: '/blog' },
  { label: 'Обо мне', href: '/about' },
  { label: 'Контакты', href: '/contact' },
  // Личный кабинет клиента (демо на моковых данных): отдельный раздел, не лендинг.
  { label: 'Кабинет', href: '/dashboard' },
];

export const KA_NAV: NavItem[] = [
  { label: 'მთავარი', href: '/ka', end: true },
  { label: 'E-commerce', href: '/ka/mono' },
  { label: 'Web', href: '/ka/web' },
  { label: 'Brand', href: '/ka/brand' },
  { label: 'აუდიტი', href: '/ka/audit' },
  { label: 'AI აგენტები', href: '/ka/agents' },
  { label: 'სტეკი', href: '/stack' },
  { label: 'შესახებ', href: '/ka/about' },
  { label: 'კონტაქტი', href: '/ka/contact' },
];