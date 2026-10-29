// Блок «Внедрение под ключ» на /concierge.
//
// Проверяем то, что легко сломать правкой текста или перестановкой секций:
// блок стоит над тарифами, форма отправляет source=high_ticket в общий
// /api/lead, а цена и CTA не разъехались с оффером.
import { existsSync, readFileSync } from 'node:fs';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
const exists = (rel: string) => existsSync(new URL(`../${rel}`, import.meta.url));

const BLOCK = 'components/concierge/high-ticket-block.tsx';
const page = read('app/concierge/page.tsx');
const block = read(BLOCK);
const api = read('app/api/lead/route.ts');

// --- 1. Место на странице: над тарифами и после «Слова основателя» ----------
check('block file exists', exists(BLOCK));
check('concierge imports the block', page.includes("import HighTicketBlock from '@/components/concierge/high-ticket-block'"));
const founderPos = page.indexOf('<FounderBlock />');
const blockPos = page.indexOf('<HighTicketBlock />');
const pricingPos = page.indexOf('{/* ТАРИФЫ */}');
check('block renders on /concierge', blockPos > 0);
check(
  'block sits between the founder block and pricing',
  founderPos > 0 && blockPos > founderPos && pricingPos > blockPos,
  `${founderPos}/${blockPos}/${pricingPos}`,
);

// --- 2. Оффер и понятность ---------------------------------------------------
check('offer names turnkey implementation', block.includes('Внедрение под ключ'));
check('offer says we do everything', block.includes('Мы сделаем всё за вас.'));
check('offer price starts at $800', block.includes('от $800'));
check('offer explains subscription is separate', block.includes('от $49/мес'));
check('offer keeps a plain-language brief', block.includes('20 минут'));
check('primary CTA is consult', block.includes('Получить консультацию'));

// --- 3. Модалка и форма ------------------------------------------------------
check('block uses the shared form schema', block.includes('highTicketFormSchema'));
check('form sends to the lead route', block.includes("fetch('/api/lead/'"));
check('form tags the lead as high-ticket', block.includes("source: 'high_ticket'"));
check('form asks for name', block.includes('name="name"'));
check('form asks for phone', block.includes('name="phone"'));
check('form asks for telegram', block.includes('name="telegram"'));
check('form asks for consent', block.includes('Согласен на обработку персональных данных'));
check('modal keeps a Telegram fallback', block.includes('https://t.me/'));

// --- 4. Токены: инверсия, без HEX и dark: -----------------------------------
check('block uses the inverse surface token', block.includes('bg-agentos-inverse'));
check('block uses inverse text tokens', block.includes('text-agentos-inverseInk') && block.includes('text-agentos-inverseMuted'));
check('modal overlay uses the scrim token', block.includes('bg-[var(--mono-scrim)]'));
check('block avoids text-white on ink', !block.includes('text-white'));
check('block has no HEX colors', !/#[0-9a-fA-F]{3,8}/.test(block));
check('block has no dark: classes', !block.includes('dark:'));
check('block has no emoji', !/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(block));

// --- 5. API: новый источник живёт в landing_leads ---------------------------
check('api accepts high_ticket', api.includes("'high_ticket'"));
check('api branches on high_ticket', api.includes('isHighTicket'));
check('api still writes landing_leads', api.includes(".from('landing_leads')"));
check('high_ticket skips marketplace savings', api.includes('|| isHighTicket ? null : savings'));

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
