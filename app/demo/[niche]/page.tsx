import type { Metadata } from 'next';
import Link from 'next/link';
import { useSearchParams, usePathname } from 'next/navigation';
import { loadDataJSON } from '@/lib/content';
import type { DemoConfig } from '@/lib/data-types';
import ContactForm from '@/components/shop/contact-form';

import { ArrowRight, Package, Shield, TrendingUp, MapPin, Clock } from 'lucide-react';

interface DemoPackage {
  name: string;
  title: string;
  desc: string;
}

export const dynamic = 'force-static';

export const generateStaticParams = () => {
  const niches = ['guesthouse', 'dentist', 'autoservice'];
  return niches.map((niche) => ({ niche }));
};
export const metadata = ({
  niche,
}: {
  niche: string;
}) => {
  const configs = {
    guesthouse: loadJSON<DemoConfig>('demos/guesthouse.json'),
    dentist: loadJSON<DemoConfig>('demos/dentist.json'),
    autoservice: loadJSON<DemoConfig>('demos/autoservice.json'),
  } as Record<string, DemoConfig>;

  const config = configs[niche];
  if (!config) {
    return {
      title: 'Демо не найдено',
      description: 'Ниша не найдена',
      path: `/demo/${niche}`,
    };
  }

  return {
    title: config.heading,
    description: config.subtitle,
    path: `/demo/${niche}`,
  };
};

type Niches = 'guesthouse' | 'dentist' | 'autoservice';

const nicheConfigs: Record<Niches, DemoConfig> = {
  guesthouse: {
    niche: 'guesthouse',
    name: 'Hotel',
    eyebrow: 'Премиальный лендинг',
    heading: 'Ваш отель в лучшем свете',
    subtitle: 'Привлекайте больше гостей с красивым сайтом, который показывает все преимущества вашего учреждения.',
    package_basic: 'Базовый',
    package_basic_title: 'Сайт-визитка',
    package_basic_desc: '5 страниц, galerie отелей, формуляр бронирования',

  dentist: {
    niche: 'dentist',
    package_pro: 'Профессиональный',
    package_pro_title: 'Полнофункциональный сайт',
    package_pro_desc: 'Все страницы + онлайн-запись, интеграция с Booking.com, отзывы гостей',
    package_premium: 'Премиум',
    package_premium_title: 'Корпоративный портал',
    package_premium_desc: 'Все функции + персональный менеджер, API интеграции,advanced analytics',
    faqs: [
      { q: 'Какой срок создания сайта?', a: 'От 2 недель до месяца в зависимости от пакета.' },
      { q: 'Есть ли интеграция с бросингом?', a: 'Да, в проффессиональном и премиум-пакетах.' },
      { q: 'Можно ли обновить контент позже?', a: 'Да, предоставляем доступ к простой админке.' },
    ],
  }

    eyebrow: 'Дентальный кабинет',
    heading: 'Преобразуйте свою стоматологию',
    subtitle: 'Привлекайте новых пациентов с профессиональным сайтом, который строит доверие еще до первой встречи.',
    package_basic: 'Базовый',
    package_basic_title: 'Визитка клиники',
    package_basic_desc: '3 страницы, galerie клиники, форма записи онлайн',
    package_pro: 'Профессиональный',
    package_pro_title: 'Полный цикл',
    package_pro_desc: 'Все страницы + онлайн-запись к врачу, стоимость услуг, карта проезда',
    package_premium: 'Премиум',
    package_premium_title: 'Бренд клиники',
    package_premium_desc: 'Все функции + автоматическое напоминание о визите, интеграция с 1C, аналитику пациентов',
    faqs: [
      { q: 'Можно ли записываться онлайн?', a: 'Да, на любой удобный час через форму на сайте.' },
      { q: 'Отображается ли стоимость услуг?', a: 'Да, в проффессиональном пакете указана цена каждого лечения.' },
      { q: 'Есть ли интеграция с приемным графиком?', a: 'Да, в премиум-пакете — полная синхронизация с 1C.' },
    ],
  }

    eyebrow: 'Автосервис',
    heading: 'Держите руку на пульсе клиентов',
    subtitle: 'Привлекайте больше автовладельцев с сайтом, который показывает экспертизу и упрощает запись на обслуживание.',
    package_basic: 'Базовый',
    package_basic_title: 'Сайт-визитка',
    package_basic_desc: '4 страницы, galerie услуг, контактные данные',
    package_pro: 'Профессиональный',
    package_pro_title: 'Авто-платформа',
    package_pro_desc: 'Все страницы + онлайн-запись на ремонт, калькулятор стоимости, интеграция с CRM',
    package_premium: 'Премиум',
    package_premium_title: 'Комплекный бренд',
    package_premium_desc: 'Все функции + запись по Season, уведомления о статусе заказа, личный кабинет клиента',
    faqs: [
      { q: 'Можно ли записываться онлайн?', a: 'Да, выбирайте дату и время через форму на сайте.' },
      { q: 'Показывается ли стоимость работ?', a: 'Да, в проффессиональном и премиум-пакетах есть калькулятор услуг.' },
      { q: 'Есть ли личный кабинет клиента?', a: 'Да, в премиум-пакете клиент видит историю заказов и статус ремонта.' },
    ],
};

export default function DemoNichePage() {