// Контракт оффера /web: студия, не конструктор. Хелперы CTA/WhatsApp + JSON/страница.
import { readFileSync } from 'node:fs';
import { webHeroSecondaryCta, whatsappUrl } from '../lib/web-offer.ts';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');

check(
  'empty cases send hero to /design, not #cases',
  webHeroSecondaryCta(0).href === '/design' && webHeroSecondaryCta(0).label === 'Смотреть работы',
);
check(
  'with cases hero points to #cases',
  webHeroSecondaryCta(2).href === '#cases' && webHeroSecondaryCta(2).label === 'Смотреть кейсы',
);

check(
  'whatsappUrl keeps base without text',
  whatsappUrl('https://wa.me/995501442150') === 'https://wa.me/995501442150',
);
check(
  'whatsappUrl appends encoded prefill',
  whatsappUrl('https://wa.me/995501442150', 'Сайт /web') ===
    'https://wa.me/995501442150?text=%D0%A1%D0%B0%D0%B9%D1%82%20%2Fweb',
);

const pricing = JSON.parse(read('../content/web/web_pricing.json')) as {
  anchor: string;
  trust_triad?: { title: string; text: string }[];
  important_to_know?: { title: string; text: string }[];
  packages: { price: string }[];
  addons?: { name: string; price: string }[];
};
const pricingBlob = JSON.stringify(pricing);

check(
  'packages stay studio-priced 25/80/150k, not 299 GEL',
  pricing.packages.map((pkg) => pkg.price).join('|') === 'от 25 000 ₽|от 80 000 ₽|от 150 000 ₽',
);
check(
  'no GEL constructor offer in pricing',
  !pricingBlob.includes('GEL') && !pricingBlob.includes('₾') && !pricingBlob.includes('299'),
);
check(
  'hero anchor names constructor vs studio',
  /конструктор/i.test(pricing.anchor) && /25 000/.test(pricing.anchor),
);
check('trust triad has 3 items', Array.isArray(pricing.trust_triad) && pricing.trust_triad.length === 3);
const triadBlob = JSON.stringify(pricing.trust_triad ?? []).toLowerCase();
check('triad covers no subscription', triadBlob.includes('подписк'));
check('triad covers no hidden fees', triadBlob.includes('скрыт'));
check('triad covers site is yours', triadBlob.includes('ваш') || triadBlob.includes('исходник'));
check(
  'important_to_know has at least 3 honest caveats',
  Array.isArray(pricing.important_to_know) && pricing.important_to_know.length >= 3,
);
check(
  'addons are SKUs with price',
  Array.isArray(pricing.addons) &&
    pricing.addons.length >= 3 &&
    pricing.addons.every((addon) => Boolean(addon.name && addon.price && addon.price.includes('₽'))),
);

const faq = JSON.parse(read('../content/web/web_faq.json')) as { q: string; a: string }[];
const faqBlob = JSON.stringify(faq).toLowerCase();
check('FAQ mentions domain', faqBlob.includes('домен'));
check('FAQ mentions SEO', faqBlob.includes('seo') || faqBlob.includes('сео'));
check('FAQ mentions source/access', faqBlob.includes('исходник') || faqBlob.includes('доступ'));
check('FAQ mentions hosting after year', faqBlob.includes('хостинг') && faqBlob.includes('год'));
check('FAQ mentions refund', faqBlob.includes('возврат') || faqBlob.includes('деньги'));
check('FAQ vs constructor/tilda', faqBlob.includes('тильд') || faqBlob.includes('конструктор'));

const casesSrc = read('../components/web/cases.tsx');
check('empty cases has no placeholder quarter', !casesSrc.includes('[КВАРТАЛ/ГОД]'));
check('empty cases links to /design as proof of craft', casesSrc.includes('/design'));

const pageSrc = read('../app/web/page.tsx');
check('web page uses webHeroSecondaryCta', pageSrc.includes('webHeroSecondaryCta'));
check('web page renders trust triad', pageSrc.includes('trust_triad') || pageSrc.includes('TrustTriad'));
check('web page renders important_to_know', pageSrc.includes('important_to_know') || pageSrc.includes('ImportantToKnow'));
check('web page renders addons', pageSrc.includes('addons') || pageSrc.includes('Addons'));

const formSrc = read('../components/web/web-form.tsx');
check('web form has WhatsApp CTA', /whatsapp/i.test(formSrc));

const contactSrc = read('../app/contact/page.tsx');
check('contact page has WhatsApp', /whatsapp/i.test(contactSrc));

const site = JSON.parse(read('../data/site.json')) as { contacts: { whatsapp?: string } };
check('site.json still has Georgia WhatsApp number', site.contacts.whatsapp === 'https://wa.me/995501442150');

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
