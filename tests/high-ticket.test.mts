// Блок «Внедрение под ключ» / «Turnkey implementation» на /concierge и /en/concierge.
//
// Проверяем то, что легко сломать правкой текста или перестановкой секций:
// блок стоит над тарифами на обеих языковых версиях, форма отправляет
// source=high_ticket (RU) / high_ticket_en (EN) в общий /api/lead, цена и CTA
// не разъехались с оффером, а английская копия не осталась с русским текстом
// или с подписью кнопки длиннее двух слов.
import { existsSync, readFileSync } from 'node:fs';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
const exists = (rel: string) => existsSync(new URL(`../${rel}`, import.meta.url));

const CYRILLIC = /[\u0400-\u04FF]/;

/** Все строковые значения языковой копии: в английской кириллицы быть не должно. */
function cyrillicIn(value: unknown, key = '$'): string | null {
  if (typeof value === 'string') {
    if (CYRILLIC.test(value)) return `${key}: ${value.slice(0, 60)}`;
    return null;
  }
  if (Array.isArray(value)) {
    for (let index = 0; index < value.length; index++) {
      const found = cyrillicIn(value[index], `${key}[${index}]`);
      if (found) return found;
    }
    return null;
  }
  if (value && typeof value === 'object') {
    for (const [childKey, child] of Object.entries(value)) {
      const found = cyrillicIn(child, `${key}.${childKey}`);
      if (found) return found;
    }
  }
  return null;
}

const BLOCK = 'components/concierge/high-ticket-block.tsx';
const COPY = 'components/concierge/high-ticket-copy.ts';
const page = read('app/concierge/page.tsx');
const enPage = read('app/en/concierge/page.tsx');
const block = read(BLOCK);
const api = read('app/api/lead/route.ts');
const { HIGH_TICKET_COPY } = await import('../components/concierge/high-ticket-copy.ts');
const { highTicketFormSchemaEn } = await import('../lib/validation-en.ts');

// --- 1. Место на страницах: над тарифами и после «Слова основателя» ---------
check('block file exists', exists(BLOCK));
check('bilingual copy file exists', exists(COPY));

// RU: /concierge
check('concierge imports the block', page.includes("import HighTicketBlock from '@/components/concierge/high-ticket-block'"));
const founderPos = page.indexOf('<FounderBlock />');
const blockPos = page.indexOf('<HighTicketBlock />');
const pricingPos = page.indexOf('{/* ТАРИФЫ */}');
check('block renders on /concierge', blockPos > 0);
check(
  'RU block sits between the founder block and pricing',
  founderPos > 0 && blockPos > founderPos && pricingPos > blockPos,
  `${founderPos}/${blockPos}/${pricingPos}`,
);

// EN: /en/concierge — раньше блок сюда не доехал, и англоязычная воронка
// продавала только подписку.
check('EN concierge imports the block', enPage.includes("import HighTicketBlock from '@/components/concierge/high-ticket-block'"));
const enFounderPos = enPage.indexOf('<FounderBlock lang="en" />');
const enBlockPos = enPage.indexOf('<HighTicketBlock lang="en" />');
const enPricingPos = enPage.indexOf('{/* PRICING */}');
check('EN block renders on /en/concierge', enBlockPos > 0);
check(
  'EN block sits between the founder block and pricing',
  enFounderPos > 0 && enBlockPos > enFounderPos && enPricingPos > enBlockPos,
  `${enFounderPos}/${enBlockPos}/${enPricingPos}`,
);

// --- 2. RU-оффер не изменился -------------------------------------------------
const ru = HIGH_TICKET_COPY.ru;
check('RU offer names turnkey implementation', ru.eyebrow.includes('Внедрение под ключ'));
check('RU offer says we do everything', ru.titleLine1 === 'Мы сделаем всё за вас.');
check('RU offer price starts at $800', ru.price === 'от $800');
check('RU offer explains subscription is separate', ru.ctaNote.includes('от $49/мес'));
check('RU offer keeps a plain-language brief', ru.steps.some((step) => step.title === '20 минут'));
check('RU primary CTA is consult', ru.ctaLabel === 'Получить консультацию');

// --- 3. EN-оффер: английский текст, продающий смысл, без кальки --------------
const en = HIGH_TICKET_COPY.en;
check('EN offer names turnkey implementation', en.eyebrow.includes('Turnkey implementation'));
check('EN title says we build, client takes leads', en.titleLine1.includes('build it for you') && en.titleLine2.includes('take the leads'));
check('EN offer price starts at $800', en.price.includes('$800'));
check('EN price is one-time', en.priceSuffix === 'one-time');
check('EN offer explains subscription is separate', en.ctaNote.includes('$49'));
check('EN keeps a 20-minute brief step', en.steps.some((step) => step.title === '20 minutes'));
check('EN has the same four benefits', en.benefits.length === ru.benefits.length);
check('EN has the same three steps', en.steps.length === ru.steps.length);
check('EN included list matches RU', en.included.length === ru.included.length);
check(
  'EN modal copy is translated',
  en.modal.idleTitle !== ru.modal.idleTitle &&
    en.modal.submit !== ru.modal.submit &&
    en.modal.consentLink === 'Privacy Policy',
);

// Английская схема должна ругаться по-английски: русское сообщение об ошибке
// видно только на неверном вводе, поэтому без этой проверки его легко пропустить.
const invalidEn = highTicketFormSchemaEn.safeParse({ name: '', phone: '', telegram: '', consent: 'false' });
const enMessages = invalidEn.success ? '' : invalidEn.error.issues.map((issue) => issue.message).join(' | ');
check('EN validation messages are returned', enMessages.length > 0);
check('EN validation messages are English', !CYRILLIC.test(enMessages), enMessages);
// Лимит подписи кнопки — два слова (docs/ui/RULES.md §1): «Get a quote» нельзя,
// «Book a call» тоже три слова, поэтому CTA сформулирован как Request quote.
check('EN CTA holds the two-word button limit', en.ctaLabel.split(/\s+/).length <= 2, en.ctaLabel);
check('EN submit holds the two-word button limit', en.modal.submit.split(/\s+/).length <= 2, en.modal.submit);
check('EN copy has no Cyrillic', cyrillicIn(en) === null, cyrillicIn(en) ?? '');
// Бренд-гайд §3.7: английский без штампов.
const EN_BUZZWORDS = ['seamless', 'cutting-edge', 'empower', 'leverage'];
const enCopyJson = JSON.stringify(en).toLowerCase();
check(
  'EN copy has no banned buzzwords',
  EN_BUZZWORDS.every((word) => !enCopyJson.includes(word)),
  EN_BUZZWORDS.filter((word) => enCopyJson.includes(word)).join(', '),
);
check(
  'EN copy has no emoji',
  !/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(JSON.stringify(en)),
);

// --- 4. Модалка и форма ------------------------------------------------------
check('block picks copy by lang', block.includes('HIGH_TICKET_COPY[lang]'));
check('block uses the shared RU form schema', block.includes('highTicketFormSchema'));
check('block uses the EN form schema', block.includes('highTicketFormSchemaEn'));
check('block localises validation messages by lang', block.includes("lang === 'en' ? highTicketFormSchemaEn : highTicketFormSchema"));
check('form sends to the lead route', block.includes("fetch('/api/lead/'"));
check('form tags the lead with the locale source', block.includes('source: copy.source'));
check('form sends the locale product label', block.includes('product: copy.productLabel'));
check('form asks for name', block.includes('name="name"'));
check('form asks for phone', block.includes('name="phone"'));
check('form asks for telegram', block.includes('name="telegram"'));
check('modal keeps a Telegram fallback', block.includes('https://t.me/'));
check('consent links the locale privacy page', block.includes('href={copy.privacyHref}'));
check('dialog keeps the page language for screen readers', block.includes('lang={lang}'));

// Источники заявок: один и тот же роут и таблица, разные теги воронки.
check('RU lead tag', ru.source === 'high_ticket');
check('EN lead tag', en.source === 'high_ticket_en');
check('RU privacy page', ru.privacyHref === '/privacy');
check('EN privacy page', en.privacyHref === '/en/privacy/');

// --- 5. Токены: инверсия, без HEX и dark: -----------------------------------
check('block uses the inverse surface token', block.includes('bg-agentos-inverse'));
check('block uses inverse text tokens', block.includes('text-agentos-inverseInk') && block.includes('text-agentos-inverseMuted'));
check('modal overlay uses the scrim token', block.includes('bg-[var(--mono-scrim)]'));
check('block avoids text-white on ink', !block.includes('text-white'));
check('block has no HEX colors', !/#[0-9a-fA-F]{3,8}/.test(block));
check('block has no dark: classes', !block.includes('dark:'));
check('block has no emoji', !/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(block));

// --- 6. API: оба источника живут в landing_leads -----------------------------
check('api accepts high_ticket', api.includes("'high_ticket'"));
check('api accepts high_ticket_en', api.includes("'high_ticket_en'"));
check('api branches on high_ticket', api.includes('isHighTicket'));
check('api marks the English branch', api.includes('isHighTicketEn'));
check('api treats both tags as high-ticket for the turnover rule', api.includes("data.source === 'high_ticket_en'"));
check('api still writes landing_leads', api.includes(".from('landing_leads')"));
check(
  'high_ticket skips marketplace savings',
  api.includes('|| isHighTicket || isMarketplace ? null : savings'),
);
// Магазин агентов — та же воронка лидов, но не маркетплейс-экономия: заявка на
// товар без цены не должна получать «потенциальную экономию» в уведомлении.
check('api accepts the marketplace source', api.includes("'marketplace'"));
// Точный заголовок, а не просто упоминание /en/concierge: строка встречается и
// в комментарии роута, и проверка по подстроке прошла бы вхолостую.
check('api title names the EN landing page', api.includes('High-ticket request (/en/concierge)'));

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
