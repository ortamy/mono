// Классификатор ниш по домену (lib/analytics/niches.ts).
//
// Тест без БД и без сети: правило — чистая функция от строки. Проверяем три
// вещи, которые ломаются чаще всего:
//   1. нормализация входа (схема, www, путь, порт, регистр);
//   2. приоритет правил (dental раньше medical, hotel раньше realestate);
//   3. ложные срабатывания на посторонних словах (media ≠ медицинa,
//      workshop ≠ магазин, marketing ≠ market).
//
// `unknown` и `other` — разные ответы, и это тоже закреплено здесь.

const { NICHE_HEURISTIC_VERSION, NICHE_IDS, classifyDomain, isNicheId, nicheOf, normalizeDomain } =
  await import('../lib/analytics/niches.ts');

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

/* ------------------------------ нормализация ------------------------------ */

check('www + схема срезаны', normalizeDomain('https://www.Clinic.GE/ru') === 'clinic.ge');
check('путь и query срезаны', normalizeDomain('https://shop.example/cart?x=1#y') === 'shop.example');
check('порт срезан', normalizeDomain('dental.ge:8080') === 'dental.ge');
check('учётные данные срезаны', normalizeDomain('https://user:pass@clinic.ge/') === 'clinic.ge');
check('уже нормализованный origin', normalizeDomain('a-clinic.ge') === 'a-clinic.ge');
check('пустая строка → пусто', normalizeDomain('   ') === '');
check('null → пусто', normalizeDomain(null) === '');
check('localhost без точки → пусто', normalizeDomain('localhost') === '');
check('IP → пусто (TLD не буквы)', normalizeDomain('127.0.0.1') === '');
check('мусор → пусто', normalizeDomain('__bad host__') === '');

/* -------------------------------- совпадения ------------------------------- */

check('clinic.ge → medical', nicheOf('clinic.ge') === 'medical', nicheOf('clinic.ge'));
check('dental-house.ge → dental', nicheOf('dental-house.ge') === 'dental', nicheOf('dental-house.ge'));
check('dentalclinic.ge → dental (приоритет)', nicheOf('dentalclinic.ge') === 'dental', nicheOf('dentalclinic.ge'));
check('stomatolog.clinic.ge → dental', nicheOf('stomatolog.clinic.ge') === 'dental', nicheOf('stomatolog.clinic.ge'));
check('shop.example → ecommerce', nicheOf('shop.example') === 'ecommerce', nicheOf('shop.example'));
check('ecommerce-brand.io → ecommerce', nicheOf('ecommerce-brand.io') === 'ecommerce', nicheOf('ecommerce-brand.io'));
check('saas.app → saas', nicheOf('saas.app') === 'saas', nicheOf('saas.app'));
check('cloud-api.dev → saas', nicheOf('cloud-api.dev') === 'saas', nicheOf('cloud-api.dev'));
check('hotel-tbilisi.ge → hotel', nicheOf('hotel-tbilisi.ge') === 'hotel', nicheOf('hotel-tbilisi.ge'));
check('booking.ge → hotel', nicheOf('booking.ge') === 'hotel', nicheOf('booking.ge'));
check('law-firm.ge → legal', nicheOf('law-firm.ge') === 'legal', nicheOf('law-firm.ge'));
check('realestate.ge → realestate', nicheOf('realestate.ge') === 'realestate', nicheOf('realestate.ge'));
check('academy.ge → education', nicheOf('academy.ge') === 'education', nicheOf('academy.ge'));
check('design-studio.ge → agency', nicheOf('design-studio.ge') === 'agency', nicheOf('design-studio.ge'));

/* --------------------------- приоритет и ложные --------------------------- */

check('hotel раньше realestate: villa', nicheOf('villa-booking.ge') === 'hotel', nicheOf('villa-booking.ge'));
check('media.agency → agency, не medical', nicheOf('media.agency') === 'agency', nicheOf('media.agency'));
check('media.ge → other, не medical', nicheOf('media.ge') === 'other', nicheOf('media.ge'));
check('workshop.ge → other, не ecommerce', nicheOf('workshop.ge') === 'other', nicheOf('workshop.ge'));
check('marketing.ge → agency, не market', nicheOf('marketing.ge') === 'agency', nicheOf('marketing.ge'));
check('med.ge → medical (точный токен)', nicheOf('med.ge') === 'medical', nicheOf('med.ge'));
check('dent.ge → dental (точный токен)', nicheOf('dent.ge') === 'dental', nicheOf('dent.ge'));

/* ------------------------------ other/unknown ------------------------------ */

check('валидный домен без маркеров → other', nicheOf('unknownbrand.ge') === 'other', nicheOf('unknownbrand.ge'));
check('нет домена → unknown', nicheOf('') === 'unknown');
check('null → unknown', nicheOf(null) === 'unknown');
check('unknown и other не совпадают', nicheOf('') !== nicheOf('unknownbrand.ge'));

/* ------------------------------ контракт DTO ------------------------------ */

check('все id из NICHE_IDS', NICHE_IDS.every((id) => isNicheId(id)));
check('isNicheId отвергает мусор', !isNicheId('dentistry') && !isNicheId(null));
check('версия словаря — целое', Number.isInteger(NICHE_HEURISTIC_VERSION) && NICHE_HEURISTIC_VERSION === 1);
check(
  'classifyDomain возвращает сработавший маркер',
  classifyDomain('dental-house.ge').matched === 'dental',
  String(classifyDomain('dental-house.ge').matched),
);
check('classifyDomain без совпадения не врёт маркером', classifyDomain('unknownbrand.ge').matched === null);

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
