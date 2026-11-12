import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';

import AutomationLevels from '@/components/home/automation-levels';
import HowItWorks from '@/components/home/how-it-works';
import Reviews from '@/components/home/reviews';
import RoleScenarios from '@/components/home/role-scenarios';
import AgentSearch from '@/components/marketplace/agent-search';
import FeaturedAgents from '@/components/marketplace/featured-agents';
import FounderBlock from '@/components/marketing/founder-block';
import RefCapture from '@/components/partners/ref-capture';
import { B2aOfferJsonLd, FaqJsonLd } from '@/components/seo/json-ld';
import ShopFooter from '@/components/shop/shop-footer';
import SiteHeader from '@/components/site-header-server';
import { buildMetadata } from '@/lib/meta';
import { listCatalog } from '@/lib/marketplace/catalog';
import { toCatalogProductDto } from '@/lib/marketplace/dto';

/**
 * Главная — маркетплейс AI-агентов, а не лендинг веб-студии.
 *
 * Композиция первого экрана: позиционирование → огромный поиск по агентам →
 * три факта. Ниже — полка «Топовые агенты», три шага запуска, уровни
 * автоматизации, отзывы, слово основателя и FAQ. Старые студийные блоки (услуги,
 * отраслевые сценарии, разбор консьержа) с главной убраны: они продавали
 * студию, а не каталог. AEO-сканер тоже живёт только на /ai-search — в hero
 * маркетплейса ему не место.
 *
 * Поиск — клиентский остров `AgentSearch`: пока человек печатает, под полем
 * раскрываются подходящие агенты из публичного каталога, а Enter и кнопка
 * «Найти» ведут на /agents?q=… — в каталог с фильтрами и ценами. Все тексты
 * витрины, кроме этой страницы, приходят из `components/marketplace/copy.ts`.
 */
export const metadata: Metadata = buildMetadata({
  title: 'Маркетплейс AI-агентов — наймите команду для бизнеса',
  description:
    'Сканер находит проблему, агент её исправляет: маркетплейс AI-агентов для аудита, продаж и поддержки. Agent OS — $29/мес, агенты — от $49/мес, запуск 24/7.',
  // Превью в Telegram/WhatsApp продаёт маркетплейс, а не цену Agent OS:
  // короткий брендовый заголовок и один понятный выбор — нанять агента или
  // бесплатно проверить видимость в ChatGPT. Длинный SEO-тайтл с ценами
  // остаётся в <title>, но в карточке мессенджера он не читается.
  ogTitle: 'Маркетплейс AI-агентов | mono.',
  ogDescription:
    'Наймите команду AI-агентов для бизнеса. Или проверьте бесплатно, рекомендует ли ChatGPT ваш сайт или конкурентов.',
  path: '/',
  languages: { ru: '/', en: '/en', 'x-default': '/' },
});

/**
 * Подпись большого перехода в каталог — утверждённая заказчиком формулировка.
 * Обычные кнопки не длиннее двух слов (docs/ui/RULES.md §1), поэтому здесь
 * узкое исключение для контента: подпись живёт константой, чтобы исключение
 * было видно в одном месте.
 */
const CATALOG_CTA = 'Смотреть всех агентов';

/**
 * FAQ главной: те же вопросы рендерит блок перед подвалом и FAQPage JSON-LD.
 * Ответы — факты из текущего прайса ($29 Agent OS, агенты от $49), а не
 * обещания: цифры обязаны совпадать с /pricing и /agents.
 */
const FAQ_ITEMS: { q: string; a: string }[] = [
  {
    q: 'Что такое Маркетплейс AI-агентов?',
    a: 'Каталог готовых AI-сотрудников: аудит, продажи, поддержка и маркетинг. У каждого агента видны цена, тарифы и лимиты — до покупки.',
  },
  {
    q: 'Что такое Agent OS?',
    a: 'База продукта: кабинет, 1000 кредитов в месяц и доступ к покупке агентов. Подписка стоит $29/мес; без неё агента не подключить.',
  },
  {
    q: 'Сколько стоит?',
    a: 'Agent OS — $29/мес. Готовые агенты — от $49/мес в зависимости от роли и тарифа. Enterprise — отдельный проект, смету считаем после разбора задачи.',
  },
  {
    q: 'Как купить агента?',
    a: 'Подключите Agent OS, выберите агента в каталоге и оплатите доступ. После подтверждения платежа агент появится в кабинете — запускать можно сразу.',
  },
  {
    q: 'Чем AI-агент отличается от чат-бота?',
    a: 'Чат-бот отвечает по скрипту, агент — по базе знаний (RAG), вызывает tools и API, а сложные случаи передаёт человеку вместе с контекстом диалога. Качество ответов проверяется на тестах, а не на глаз.',
  },
  {
    q: 'Можно ли подключить агента к CRM и 1C?',
    a: 'Да. Интегрируем amoCRM, Битрикс24, 1C и Altegio: заявки уходят в CRM, данные читаются по API, статусы и события передаются через webhooks.',
  },
  {
    q: 'Что если агент не знает ответ?',
    a: 'Он не выдумывает: если в базе знаний нет ответа или вопрос требует человека, диалог эскалируется оператору вместе с историей. Клиент не получает ложную информацию.',
  },
  {
    q: 'Можно ли отменить подписку?',
    a: 'Да, подписка отменяется в любой момент. Доступ к агенту остаётся до конца оплаченного периода, после чего продлевать не нужно.',
  },
  {
    q: 'Как быстро запускается агент?',
    a: 'Доступ выдаётся автоматически после подтверждения оплаты, запуск — из кабинета. Интеграции с CRM и 1С — отдельный проект, срок фиксируем в договоре.',
  },
];

export default async function HomePage() {
  // Полка «Топовые агенты» читается на сервере: карточки попадают в сырой HTML
  // (answer engine видит названия и цены без JS), а на первом экране нет
  // скелетона. Ошибка каталога не валит главную — компонент догрузит полку
  // тем же публичным API на клиенте.
  const catalog = await listCatalog().catch(() => []);
  const featured = catalog.map(toCatalogProductDto);

  return (
    <div lang="ru" className="min-h-screen bg-agentos-bg font-agentos text-agentos-ink antialiased">
      <SiteHeader />
      {/* Счётчик переходов по партнёрской ссылке: cookie ставит proxy.ts, здесь
          только клик. Ничего не рендерит. */}
      <RefCapture />

      <main id="main-content">
        {/* HERO — единственное действие первого экрана — поиск по агентам.
            Волосяная сетка с радиальной маской держит композицию без стекла и
            свечения (docs/ui/RULES.md §2): экран читается линией и воздухом. */}
        <section className="relative isolate border-b border-agentos-line">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 -z-10 [background-image:linear-gradient(to_right,var(--mono-grid)_1px,transparent_1px),linear-gradient(to_bottom,var(--mono-grid)_1px,transparent_1px)] [background-size:80px_80px] [mask-image:radial-gradient(ellipse_60%_55%_at_50%_38%,black,transparent_100%)]"
          />

          <div className="mx-auto flex max-w-[1100px] flex-col items-center px-5 pb-16 pt-20 text-center sm:px-8 sm:pb-20 sm:pt-28 lg:pt-32">
            <p className="text-eyebrow uppercase text-agentos-subtle">/ Маркетплейс AI-агентов</p>

            {/* Цвет задан явно у каждого span: legacy-правило `h1 span` в
                globals.css иначе делает muted всю первую строку. */}
            <h1 className="mt-6 max-w-[1040px] text-balance text-h2 font-semibold text-agentos-ink sm:text-h1 lg:text-display">
              <span className="block text-agentos-ink">Наймите команду AI-агентов</span>
              <span className="block text-agentos-muted">для вашего бизнеса</span>
            </h1>

            <p className="mt-6 max-w-[680px] text-balance text-body-lg text-agentos-muted sm:text-lead">
              Сканер находит проблему, агент её исправляет: готовые AI-сотрудники для продаж, поддержки и
              маркетинга. Выберите специалиста или соберите связку в Agent OS.
            </p>

            {/* Главный элемент первого экрана: поиск с автокомплитом по
                публичному каталогу. AEO-сканер сюда не возвращаем — он живёт на
                /ai-search и продаёт другой продукт. */}
            <div className="mt-10 w-full max-w-[760px]">
              <AgentSearch lang="ru" />
            </div>

            <p className="mt-5 flex flex-wrap items-center justify-center gap-x-2 gap-y-2 text-caption text-agentos-muted">
              <span className="whitespace-nowrap">Без регистрации</span>
              <span aria-hidden="true" className="text-agentos-faint">
                ·
              </span>
              <span className="whitespace-nowrap">Agent OS — $29/мес</span>
              <span aria-hidden="true" className="text-agentos-faint">
                ·
              </span>
              <span className="whitespace-nowrap">Агенты — от $49/мес</span>
              <span aria-hidden="true" className="text-agentos-faint">
                ·
              </span>
              <Link
                href="/agents"
                className="inline-flex items-center gap-1 rounded-[2px] font-medium text-agentos-ink underline decoration-agentos-line underline-offset-4 transition-colors hover:decoration-agentos-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agentos-ink"
              >
                Все агенты
                <ArrowRight size={12} strokeWidth={1.8} aria-hidden="true" />
              </Link>
            </p>
          </div>
        </section>

        {/* СЦЕНАРИИ ПО РОЛЯМ — под hero: посетитель узнаёт себя в продукте
            (маркетолог, SEO, основатель) и видит путь «находка → правка».
            Текст без вёрстки-конструктора: табы и два предложения на роль. */}
        <RoleScenarios lang="ru" />

        {/* ТОПОВЫЕ АГЕНТЫ — сразу под hero: три карточки из каталога и крупный
            переход в полный каталог. Порядок задаёт FeaturedAgents. */}
        <FeaturedAgents lang="ru" limit={3} ctaLabel={CATALOG_CTA} initialProducts={featured} />

        {/* КАК ЭТО РАБОТАЕТ — три шага горизонтально, без карточек. */}
        <HowItWorks lang="ru" />

        {/* УРОВНИ АВТОМАТИЗАЦИИ — Agent OS, агенты и Enterprise в одной
            таблице. Цены — текущий прайс витрины, а не студийная лестница. */}
        <AutomationLevels lang="ru" />

        {/* ОТЗЫВЫ — социальное доказательство перед словом основателя: три
            истории «нашли провал → исправили разметку → получили цитирование».
            Тот же массив уходит в Review JSON-LD, поэтому видимый блок и
            разметка не разъезжаются (проверка AEO `reviews`). */}
        <Reviews lang="ru" />

        {/* СЛОВО ОСНОВАТЕЛЯ — лицо и личная ответственность перед FAQ. */}
        <FounderBlock />

        {/* FAQ — возражения перед подвалом. Вопросы стоят в <h3>, чтобы answer
            engine видел их без JS; тот же набор уходит в FAQPage JSON-LD. */}
        <section id="faq" aria-labelledby="faq-title" className="scroll-mt-20 border-b border-agentos-line">
          <div className="mx-auto max-w-[1100px] px-5 py-16 sm:px-8 sm:py-20">
            <p className="text-eyebrow uppercase text-agentos-subtle">/ FAQ</p>

            <div className="mt-4 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
              <h2
                id="faq-title"
                className="max-w-[620px] text-balance text-h2 font-semibold text-agentos-ink sm:text-h2-lg"
              >
                Частые вопросы
              </h2>
              <p className="max-w-[440px] text-body leading-[1.65] text-agentos-muted">
                Что такое Agent OS, сколько стоит и как запустить агента. Если вопроса нет в списке — напишите в
                Telegram.
              </p>
            </div>

            <div className="mt-10 grid gap-x-12 md:grid-cols-2">
              {FAQ_ITEMS.map((item) => (
                <article key={item.q} className="border-t border-agentos-line py-6">
                  <h3 className="text-h3 text-agentos-ink">{item.q}</h3>
                  <p className="mt-2 max-w-[520px] text-body leading-[1.65] text-agentos-muted">{item.a}</p>
                </article>
              ))}
            </div>

            <FaqJsonLd items={FAQ_ITEMS} />
            {/* Оффер B2A-аудита ($149, USD) для автономных покупателей: сканер
                B2A читает цену из JSON-LD главной. Цена и URL товара —
                lib/b2a-offer.ts, чтобы разметка не расходилась с продуктом. */}
            <B2aOfferJsonLd />
          </div>
        </section>
      </main>

      <ShopFooter />
    </div>
  );
}
