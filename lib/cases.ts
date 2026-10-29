/**
 * Карточки страницы /cases.
 *
 * Это не клиентские проекты, а живые демо и продуктовые сценарии: страница
 * честно называет их Industry Solutions и не показывает выдуманных логотипов,
 * метрик или отзывов. Ссылки ведут на реально работающие демо и продуктовые
 * лендинги, поэтому карточку можно проверить в один клик.
 */
export type CasesLang = 'ru' | 'en';

export interface CaseCard {
  slug: string;
  title: string;
  description: string;
  href: string;
  image: string;
  imageAlt: string;
}

const CARDS: Record<CasesLang, CaseCard[]> = {
  ru: [
    {
      slug: 'dental-clinic',
      title: 'AI-консьерж для стоматологий',
      description:
        'Отвечает на вопросы о ценах и записи, подбирает свободное время и записывает пациента 24/7 — даже когда клиника закрыта.',
      href: '/demo/dentist/',
      image: '/cases/dental.jpg',
      imageAlt: 'Демо-сайт стоматологии с AI-консьержем',
    },
    {
      slug: 'hotel-booking',
      title: 'Бронирование 24/7 для отелей',
      description:
        'Помогает гостю выбрать номер, отвечает про завтрак и парковку и оформляет прямой запрос на бронь без ожидания ресепшена.',
      href: '/demo/hotel/',
      image: '/cases/hotel.jpg',
      imageAlt: 'Демо-сайт бутик-отеля с AI-консьержем',
    },
    {
      slug: 'voice-ai-clinics',
      title: 'Голосовой AI для клиник',
      description:
        'Принимает звонки, консультирует по прайсу, записывает на приём и присылает расшифровку в Telegram — без пропущенных звонков.',
      href: '/voice/',
      image: '/cases/voice.jpg',
      imageAlt: 'Лендинг голосового AI-администратора',
    },
    {
      slug: 'high-ticket-turnkey',
      title: 'Внедрение под ключ для high-ticket',
      description:
        'Берём на себя сценарий, базу знаний, интеграции и запуск: команде остаётся принимать заявки, а не разбираться в SaaS.',
      href: '/concierge#turnkey',
      image: '/cases/concierge.jpg',
      imageAlt: 'Блок внедрения AI-консьержа под ключ',
    },
  ],
  en: [
    {
      slug: 'dental-clinic',
      title: 'AI Concierge for Dental Clinics',
      description:
        'Answers price and booking questions, finds an open slot and books the patient 24/7 — even when the clinic is closed.',
      href: '/demo/dentist/',
      image: '/cases/dental.jpg',
      imageAlt: 'Dental clinic demo site with an AI concierge',
    },
    {
      slug: 'hotel-booking',
      title: '24/7 Booking for Hotels',
      description:
        'Helps guests choose a room, answers breakfast and parking questions and captures a direct booking request without waiting for reception.',
      href: '/demo/hotel/',
      image: '/cases/hotel.jpg',
      imageAlt: 'Boutique hotel demo site with an AI concierge',
    },
    {
      slug: 'voice-ai-clinics',
      title: 'Voice AI for Clinics',
      description:
        'Answers calls, quotes prices, books appointments and sends a transcript to Telegram — no more missed calls.',
      href: '/en/voice/',
      image: '/cases/voice.jpg',
      imageAlt: 'Voice AI receptionist landing page',
    },
    {
      slug: 'high-ticket-turnkey',
      title: 'High-Ticket Turnkey Implementation',
      description:
        'We own the scenario, knowledge base, integrations and launch — your team only handles incoming leads instead of learning SaaS.',
      href: '/en/concierge#turnkey',
      image: '/cases/concierge.jpg',
      imageAlt: 'Turnkey AI concierge implementation block',
    },
  ],
};

export function caseCards(lang: CasesLang): CaseCard[] {
  return CARDS[lang];
}
