// Freemium, лид-магнит «Аудит сайта» и шаблон базы знаний.
// Проверяем то, что легко сломать правкой текста: цифру лимита, наличие полей
// формы, ссылку на /audit и сам файл шаблона (он лежит статикой в public/).
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { AGENT_PACKAGES, FREEMIUM_COPY, FREE_TRIAL_MESSAGES, WIDGET_PLANS } from '../data/agent-packages.ts';
import { FREE_TRIAL, FREE_TRIAL_EXHAUSTED } from '../lib/dashboard-mock.ts';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
const root = (rel: string) => new URL(`../${rel}`, import.meta.url);

// --- 1. Freemium ----------------------------------------------------------
const start = WIDGET_PLANS.find((plan) => plan.id === 'start');
check('Старт has free_messages', start?.free_messages === 200, String(start?.free_messages));
check('FREE_TRIAL_MESSAGES derives from Старт', FREE_TRIAL_MESSAGES === 200, String(FREE_TRIAL_MESSAGES));
check('only Старт carries free_messages', WIDGET_PLANS.filter((p) => p.free_messages).length === 1);
check('growth/enterprise keep no free tier', !WIDGET_PLANS.find((p) => p.id === 'growth')?.free_messages && !WIDGET_PLANS.find((p) => p.id === 'enterprise')?.free_messages);

check('3 subscription plans', WIDGET_PLANS.length === 3, String(WIDGET_PLANS.length));
check('plans keep ids', WIDGET_PLANS.map((p) => p.id).join(',') === 'start,growth,enterprise');
check('plans price in USD', WIDGET_PLANS.every((p) => p.price.startsWith('$') && !p.term.includes('GEL')));
check(
  'USD price matrix is 49/99/199',
  WIDGET_PLANS.map((p) => p.price).join(',') === '$49,$99,$199',
  WIDGET_PLANS.map((p) => p.price).join(','),
);
check('one popular plan', WIDGET_PLANS.filter((p) => p.popular).length === 1);
check('every plan has CTA', WIDGET_PLANS.every((p) => p.cta.label.length > 0 && p.cta.href.startsWith('/')));

check('freemium copy names 200 free dialogues', FREEMIUM_COPY.title.includes('200 бесплатных диалогов'));
check('freemium copy says no card', FREEMIUM_COPY.title.includes('без карты'));
check('freemium CTA goes to dashboard', FREEMIUM_COPY.cta.href === '/dashboard/');
check('freemium exhausted label', FREEMIUM_COPY.exhausted === 'Подключите тариф');
check(
  'agent packages untouched by freemium',
  AGENT_PACKAGES.ru.length === 4 && AGENT_PACKAGES.en.length === 4,
  String(AGENT_PACKAGES.ru.length),
);

// Кабинет: мок показывает 142 из 200 и ещё не исчерпан.
check('dashboard mock shows 142 used', FREE_TRIAL.used === 142, String(FREE_TRIAL.used));
check('dashboard mock limit is 200', FREE_TRIAL.limit === 200, String(FREE_TRIAL.limit));
check('dashboard mock is not exhausted', FREE_TRIAL_EXHAUSTED === false);

// Freemium-блок переехал вместе с лендингом продукта: после разделения бренда
// главная страница (app/page.tsx) — студия, а AI-консьерж живёт на /concierge.
const pageSrc = read('app/concierge/page.tsx');
check('product landing imports freemium copy', pageSrc.includes('FREEMIUM_COPY'));
check('product landing renders freemium headline', pageSrc.includes('FREEMIUM_COPY.title'));
check('product landing uses shared plan catalog', pageSrc.includes('WIDGET_PLANS.map'));
check('product landing dropped local PLANS array', !/const PLANS = \[/.test(pageSrc));
check('product landing renders audit lead magnet', pageSrc.includes('<SiteAuditForm'));
check('freemium badge on Старт card', pageSrc.includes('plan.free_messages'));

const cardSrc = read('components/dashboard/free-trial-card.tsx');
// Тексты карточки переехали в словарь RU/EN кабинета (lib/dashboard-i18n.ts,
// коммит про i18n). Компонент печатает их через t.trial.*, поэтому проверки
// копии смотрят в словарь, а проверки разметки — в сам компонент.
const cardCopySrc = read('lib/dashboard-i18n.ts');
check('progress bar has role', cardSrc.includes('role="progressbar"'));
check('progress bar reports aria values', cardSrc.includes('aria-valuenow') && cardSrc.includes('aria-valuemax'));
check('card prints used/limit sentence', cardCopySrc.includes('Использовано ${used} из ${limit} бесплатных диалогов'));
check('card shows the sentence from the dictionary', cardSrc.includes('t.trial.usedOfFree'));
check('card switches to «Подключите тариф»', cardCopySrc.includes("connectTitle: 'Подключите тариф'"));
check('card uses shared limit', cardSrc.includes('FREE_TRIAL_MESSAGES'));
check('card exports its usage shape', cardSrc.includes('export interface FreeTrialUsage'));
check('card keeps a usable fallback', cardSrc.includes('FALLBACK_USAGE'));
// Апселл открывает модалку оплаты прямо в кабинете (P0-02): отдельный переход
// на /pricing больше не нужен — крипто-checkout создаёт счёт на месте.
check('card opens the checkout modal for the upsell', cardSrc.includes('<CryptoCheckout'));
// Карточка не должна тянуть за собой слой аккаунтов: иначе она собирается
// только вместе с ним, хотя лендинг и кабинет деплоятся независимо.
check('card has no account-layer import', !cardSrc.includes('@/lib/accounts'));
// Платный тариф не показывает «Осталось 0 из 200»: у него своя ветка с
// «Безлимит» и без прогресс-бара бесплатного лимита.
check(
  'card keeps paid-state copy',
  cardCopySrc.includes('Тариф активен: пробный лимит больше не применяется.') &&
    cardCopySrc.includes("unlimited: 'Безлимит'"),
);

// --- 2. Лид-магнит «Аудит сайта» -------------------------------------------
const formSrc = read('components/marketing/site-audit-form.tsx');
check('audit form is a client component', formSrc.startsWith("'use client';"));
check('audit form labels the URL field', formSrc.includes('Введите URL сайта'));
check('audit form normalizes bare domains', formSrc.includes('function normalizeUrl'));
check('audit form keeps the mock summary', formSrc.includes('Ваш сайт теряет клиентов: нет онлайн-записи, медленная загрузка. AI-консьерж решает это.'));
check('audit form links to /audit', formSrc.includes("href=\"/audit\""));
// Правило UI (docs/ENGINEERING_RULES.md §5): подпись кнопки — максимум 2 слова.
check('audit form has the audit CTA', formSrc.includes('Получить аудит'));
check('audit form can reset', formSrc.includes('Другой сайт'));
check('audit form has no emoji', !/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(formSrc));

// --- 3. Шаблон базы знаний ------------------------------------------------
const templatePath = 'public/templates/business-base.txt';
check('template file exists', existsSync(root(templatePath)), templatePath);
const template = read(templatePath);
check('template is a universal business example', /барбершоп|салон/i.test(template));
check('template lists services', template.includes('УСЛУГИ И ЦЕНЫ'));
check('template lists prices', /от \[\d+\] GEL/.test(template));
check('template lists working hours', template.includes('Режим работы'));
check('template lists booking rules', template.includes('ЗАПИСЬ И ПРАВИЛА'));
check('template is long enough to be useful', template.length > 3000, String(template.length));
check('template has no emoji', !/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(template));

// Блок фримиума переехал с /product в единый хаб решений: шаблон базы знаний
// продаётся там, поэтому проверяем компонент хаба, а не старую страницу.
const hubSrc = read('components/solutions/freemium-block.tsx');
check('solutions hub builds template path', hubSrc.includes('publicPath(\'/templates/business-base.txt\')'));
check('solutions hub has download button', hubSrc.includes('Скачать шаблон'));
check('solutions hub marks the link as download', hubSrc.includes('download={TEMPLATE_NAME}'));
check('solutions hub shows freemium block', hubSrc.includes('FREEMIUM_COPY.title'));
check('solutions hub mentions free dialogues', hubSrc.includes('бесплатных диалогов до оплаты'));

const siteSrc = read('lib/site.ts');
check('site.ts exposes publicPath', siteSrc.includes('export function publicPath'));
check('publicPath respects base path', siteSrc.includes('NEXT_PUBLIC_BASE_PATH'));

// --- 4. Статический экспорт кладёт шаблон рядом с HTML --------------------
const outTemplate = 'out/templates/business-base.txt';
if (existsSync(root('out'))) {
  check('static export ships the template', existsSync(root(outTemplate)), outTemplate);
  check(
    'exported template matches source',
    existsSync(root(outTemplate)) && read(outTemplate).length === template.length,
  );
} else {
  console.log('skip  static export not built (out/ is missing)');
}

try {
  assert.equal(start?.free_messages, 200);
} catch (error) {
  fail++;
  console.log('FAIL unexpected', error);
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
