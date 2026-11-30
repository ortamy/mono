import type { Metadata } from 'next';
import Script from 'next/script';
import { headers } from 'next/headers';
import '@/components/ui/tokens.css';
import './globals.css';
import { canonicalPageUrl, siteUrl } from '@/lib/site';
import { OG_ALT, ogImageUrl, SITE_DESCRIPTION_DEFAULT, SITE_TITLE_DEFAULT } from '@/lib/meta';


import { METRIKA_ID, metrikaEnabled } from '@/lib/metrika';
import { AGENT_PRICE_RANGE } from '@/data/agent-packages';
import { THEME_INIT_SCRIPT } from '@/lib/theme';
import { LANG_INIT_SCRIPT } from '@/lib/locale';
import { ANNOUNCEMENT_INIT_SCRIPT } from '@/lib/announcement';
import { webmcpEnabled, webmcpOriginTrialToken } from '@/lib/webmcp/enabled';
import AnnouncementBanner from '@/components/layout/announcement-banner';
import DevAgentation from '@/components/dev/dev-agentation';
import HtmlLangSync from '@/components/html-lang-sync';
import { OrganizationJsonLd } from '@/components/seo/json-ld';
import GlobalWidget from '@/components/widget/global-widget';

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: { default: SITE_TITLE_DEFAULT, template: '%s | mono.' },
  description: SITE_DESCRIPTION_DEFAULT,
  // Страницы задают собственный title/description/OG через buildMetadata
  // (app/page.tsx), а эти значения — запасные для остальных разделов сайта.
  keywords: [
    'продуктовый дизайн',
    'ux/ui дизайн',
    'дизайн интерфейсов',
    'ии автоматизация',
    'дизайн для e-commerce',
    'saas дизайн',
    'дизайн-система',
    'лендинг под ключ',
    'next.js разработка',
  ],
  openGraph: {
    type: 'website',
    locale: 'ru_RU',
    siteName: 'mono.',
    // Заголовок, описание и адрес заданы явно: без них og:title/og:url
    // наследовались от <title> и canonical, и превью в Telegram/WhatsApp
    // собиралось из того, что случится в шаблоне, а не из позиционирования.
    title: SITE_TITLE_DEFAULT,
    description: SITE_DESCRIPTION_DEFAULT,
    url: canonicalPageUrl('/'),
    images: [{ url: ogImageUrl(), width: 1200, height: 630, alt: OG_ALT }],
  },
  twitter: {
    card: 'summary_large_image',
    title: SITE_TITLE_DEFAULT,
    description: SITE_DESCRIPTION_DEFAULT,
    images: [ogImageUrl()],
  },
  // Поля icons здесь нет намеренно: иконку задаёт файл app/icon.svg — Next сам
  // печатает <link rel="icon" href="/icon.svg?..."> с правильным basePath и
  // хешем для сброса кэша. Через metadata иконку приходилось собирать вручную
  // (assetUrl('/favicon.svg')) — получался абсолютный URL из siteUrl, поэтому на
  // локальной машине, в превью и на любом хостинге, кроме NEXT_PUBLIC_SITE_URL,
  // ссылка вела в никуда: браузер запрашивал иконку у чужого домена или получал
  // 404. app/icon.png, app/favicon.ico, app/apple-icon.png и public/favicon.svg
  // удалены 10.11.2026: иконка — векторная чёрная точка, растровых носителей у
  // неё нет. Робот-джентльмен остаётся знаком AI-консьержа, но не favicon.
};

/**
 * Язык документа на сервере.
 *
 * Proxy (proxy.ts) определяет локаль по pathname и передаёт её заголовком:
 * в App Router у layout нет прямого доступа к pathname, а `headers()` — самый
 * дешёвый серверный способ. В статическом экспорте (GitHub Pages) proxy не
 * исполняется и `headers()` недоступен, поэтому зеркало остаётся с lang="ru" —
 * оно закрыто robots.txt и не индексируется. Клиентский HtmlLangSync остаётся
 * страховкой для мягкой навигации между локалями.
 */
const LANG_HEADER = 'x-mono-lang';

async function documentLang(): Promise<'ru' | 'en' | 'ka'> {
  if (process.env.STATIC_EXPORT === 'true') return 'ru';
  try {
    const value = (await headers()).get(LANG_HEADER);
    return value === 'en' || value === 'ka' ? value : 'ru';
  } catch {
    return 'ru';
  }
}

/**
 * Разметка Schema.org для поиска и блока услуг.
 *
 * Экранируем «<» при сериализации: иначе значение с тегом в данных (например,
 * в описании) способно закрыть тег script и сломать страницу.
 *
 * Позиционирование — AI-агенты для e-commerce и SaaS: RAG, поддержка,
 * продажи и контент. Границы цен берутся из AGENT_PRICE_RANGE
 * (пилот от $600, enterprise от $4,000).
 */
const structuredData = JSON.stringify({
  '@context': 'https://schema.org',
  '@type': 'Service',
  name: 'AI-агенты для e-commerce и SaaS',
  provider: { '@type': 'Organization', name: 'mono', url: siteUrl },
  description: 'RAG-агенты и автоматизация поддержки, продаж и контента для e-commerce и SaaS',
  areaServed: 'RU',
  serviceType: 'Сборка AI-агентов',
  offers: {
    '@type': 'AggregateOffer',
    priceCurrency: AGENT_PRICE_RANGE.currency,
    lowPrice: AGENT_PRICE_RANGE.lowPrice,
    highPrice: AGENT_PRICE_RANGE.highPrice,
    offerCount: AGENT_PRICE_RANGE.offerCount,
  },
}).replace(/</g, '\\u003c');

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const lang = await documentLang();
  /**
   * Токен origin trial WebMCP. Только при включённом флаге: без него тег в
   * `<head>` ничего не открывает, а лишний `<meta>` — лишний шум в HTML.
   * Токен привязан к origin, поэтому на preview и на проде нужны разные
   * значения переменной; пустая строка — тега нет (пилот идёт за флагом).
   */
  const originTrial = webmcpEnabled() ? webmcpOriginTrialToken() : '';
  return (
    // data-theme="light" — тема по умолчанию для всех страниц. Тёмную ставит
    // переключатель; THEME_INIT_SCRIPT повторяет сохранённый выбор до отрисовки,
    // иначе при тёмной теме страница мигала бы белым. suppressHydrationWarning
    // нужен именно из-за этого: атрибут меняется до гидратации.
    <html lang={lang} data-theme="light" suppressHydrationWarning>
      <head>
        <script id="mono-theme-init" dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
        {/* Язык документа до отрисовки для мягкой навигации: серверный lang уже
            выставлен, но клиентский переход между /en/* и RU не перерисовывает
            <html>, поэтому скрипт повторяет язык по pathname. */}
        <script id="mono-lang-init" dangerouslySetInnerHTML={{ __html: LANG_INIT_SCRIPT }} />
        {/* Анонс магазина решает, показываться ли, до первой отрисовки. Иначе
            sticky-шапка сдвигалась бы уже после гидратации, а закрытый баннер
            успевал бы мигнуть. Правила показа — lib/announcement.ts. */}
        <script
          id="mono-announcement-init"
          dangerouslySetInnerHTML={{ __html: ANNOUNCEMENT_INIT_SCRIPT }}
        />
        {/* Origin trial WebMCP. Токен публичен по дизайну (он в HTML), но
            привязан к origin: для preview и прода нужны разные значения
            WEBMCP_ORIGIN_TRIAL_TOKEN. Без токена инструменты видят только те,
            кто включил chrome://flags/#enable-webmcp-testing вручную. */}
        {originTrial ? <meta httpEquiv="origin-trial" content={originTrial} /> : null}
        {/* Шрифты грузятся через @import в globals.css: прогреваем соединение
            с fonts.googleapis.com/gstatic, иначе первый рендер ждёт лишний
            round-trip. Полный self-host через next/font — отдельная задача. */}
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
      </head>
      <body>
        {/* Skip-link двуязычный: язык выбирает HtmlLangSync по pathname. В
            серверном HTML скрываем вариант, который не совпадает с локалью из
            proxy, — иначе LANG_INIT_SCRIPT переключает hidden до гидратации и
            React видит расхождение атрибутов на английских страницах. В
            статическом экспорте lang остаётся ru, а скрипт по-прежнему
            поправит ссылку на клиенте. */}
        <a className="skip-link" href="#main-content">
          <span data-skip-lang="ru" hidden={lang === 'en'}>Перейти к содержанию</span>
          <span data-skip-lang="en" hidden={lang !== 'en'}>Skip to content</span>
        </a>
        <HtmlLangSync />
        {/* Верхний анонс — над страницей (а значит, и над шапкой, которую
            рендерит страница): fixed-бар не входит в её layout-поток. */}
        <AnnouncementBanner />
        {children}
        {/* Виджет один на весь сайт: ключ клиента и брендинг выбираются по URL
            (lib/widget-route.ts), а на /admin и /dashboard его нет вовсе.
            Раньше каждая страница подключала WidgetLauncher сама, поэтому
            демо-контекст мог остаться на странице студии. */}
        <GlobalWidget />
        <DevAgentation />
        <OrganizationJsonLd />
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: structuredData }} />
        {metrikaEnabled && (
          <Script id="yandex-metrika" strategy="afterInteractive">
            {`(function(m,e,t,r,i,k,a){m[i]=m[i]||function(){(m[i].a=m[i].a||[]).push(arguments)};
m[i].l=1*new Date();
for (var j = 0; j < document.scripts.length; j++) {if (document.scripts[j].src === r) { return; }}
k=e.createElement(t),a=e.getElementsByTagName(t)[0],k.async=1,k.src=r,a.parentNode.insertBefore(k,a)})
(window, document, "script", "https://mc.yandex.ru/metrika/tag.js", "ym");
ym(${METRIKA_ID}, "init", { clickmap:true, trackLinks:true, accurateTrackBounce:true, webvisor:true });`}
          </Script>
        )}
        {metrikaEnabled && (
          <noscript>
            <div>
              <img
                src={`https://mc.yandex.ru/watch/${METRIKA_ID}`}
                style={{ position: 'absolute', left: '-9999px' }}
                alt=""
              />
            </div>
          </noscript>
        )}
      </body>
    </html>
  );
}