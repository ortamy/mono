import type { Metadata } from 'next';
import SiteHeader from '@/components/site-header-server';
import SiteFooter from '@/components/site-footer';
import PageHero from '@/components/page-hero';
import Qualification from '@/components/web/qualification';
import Packages from '@/components/web/packages';
import Calculator from '@/components/web/calculator';
import FAQ from '@/components/web/faq';
import Process from '@/components/web/process';
import Guarantees from '@/components/web/guarantees';
import Cases from '@/components/web/cases';
import WebForm from '@/components/web/web-form';
import TrustTriad from '@/components/web/trust-triad';
import ImportantToKnow from '@/components/web/important';
import Addons from '@/components/web/addons';
import { loadDataJSON, loadJSON } from '@/lib/content';
import { buildMetadata } from '@/lib/meta';
import { FaqJsonLd } from '@/components/seo/json-ld';
import { webHeroSecondaryCta, whatsappUrl } from '@/lib/web-offer';
import type { AnalyticsConfig, FormConfig, SiteConfig } from '@/lib/data-types';
import type { CalculatorConfig, Case, FAQItem, Guarantee, PricingContent, ProcessStep } from '@/lib/web-types';

export const metadata: Metadata = buildMetadata({
  title: 'Сайты и лендинги с результатом в заявках',
  description: 'Система привлечения клиентов с измеримым результатом. Пакеты, ROI-калькулятор и прозрачный процесс.',
  path: '/web',
  languages: { ru: '/web', en: '/en/web', 'x-default': '/web' },
});

export default function WebPage() {
  const pricing = loadJSON<PricingContent>('web/web_pricing.json');
  const faq = loadJSON<FAQItem[]>('web/web_faq.json');
  const guarantees = loadJSON<Guarantee[]>('web/web_guarantees.json');
  const cases = loadJSON<Case[]>('web/web_cases.json');
  const calculator = loadJSON<CalculatorConfig>('web/web_calculator.json');
  const process = loadJSON<ProcessStep[]>('web/web_process.json');
  const form = loadDataJSON<FormConfig>('form.json');
  const analytics = loadDataJSON<AnalyticsConfig>('analytics.json');
  const site = loadDataJSON<SiteConfig>('site.json');
  const secondaryCta = webHeroSecondaryCta(cases.length);
  const whatsappHref = whatsappUrl(site.contacts.whatsapp ?? 'https://wa.me/995501442150', 'Заявка с /web');

  return (
    <>
      {/* Шапка — вне контейнера страницы: иначе она уже вьюпорта, её бордер
          обрывается в 122px от краёв, а sticky ограничен <main>. */}
      <SiteHeader />
      <main id="main-content" className="mx-auto max-w-[1100px] px-5 sm:px-8">
        <PageHero
          eyebrow={pricing.positioning.eyebrow}
          title={<>{pricing.positioning.h1[0]}<br /><span>{pricing.positioning.h1[1]}</span></>}
          sub={pricing.positioning.sub}
          anchor={pricing.anchor}
          cta={{ href: '#calculator', label: 'Подобрать пакет', primary: true }}
          secondaryCta={secondaryCta}
        />
        <TrustTriad items={pricing.trust_triad} />
        <Qualification data={pricing.qualification} />
        <Packages packages={pricing.packages} priceDrivers={pricing.price_drivers} />
        <Addons items={pricing.addons} />
        <ImportantToKnow items={pricing.important_to_know} />
        <Calculator config={calculator} analyticsEnabled={analytics.enabled} />
        <Process steps={process} />
        <Guarantees items={guarantees} />
        <FAQ items={faq} analyticsEnabled={analytics.enabled} />
        <FaqJsonLd items={faq} />
        <Cases cases={cases} />
        <WebForm config={form} analyticsEnabled={analytics.enabled} whatsappHref={whatsappHref} />
      </main>
      <SiteFooter />
    </>
  );
}
