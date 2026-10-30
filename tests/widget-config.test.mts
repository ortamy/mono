// White-label конфиг виджета: нормализация цветов, логотипа, кнопок и языка.
// Проверяем именно границу «пользовательский ввод -> CSS-переменные»: сюда
// приходит JSON из кабинета, и произвольная строка не должна попасть в style.
import {
  DEFAULT_WIDGET_THEME,
  MAX_QUICK_REPLIES,
  defaultWelcomeMessage,
  isHexColor,
  mergeWidgetAppearance,
  normalizeAvatarUrl,
  normalizeQuickReplies,
  normalizeWidgetLang,
  normalizeWidgetManager,
  normalizeWidgetUiV2,
  widgetAppearanceOf,
} from '../lib/widget-config.ts';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

// 1. Цвета: только hex, иначе умолчание. Инъекция в CSS-переменную невозможна.
check('hex accepts short form', isHexColor('#fff'));
check('hex accepts full form', isHexColor('#0D9488'));
check('hex rejects named color', !isHexColor('red'));
check('hex rejects css injection', !isHexColor('red;background:url(x)'));
check(
  'normalizeHexColor falls back',
  widgetAppearanceOf({ theme: { primaryColor: 'red' } }).theme.primaryColor === DEFAULT_WIDGET_THEME.primaryColor,
);

// 2. Язык: только ru/ka/en.
check('lang accepts en', normalizeWidgetLang('en') === 'en');
check('lang falls back to ru', normalizeWidgetLang('de') === 'ru');
check('appearance keeps en', widgetAppearanceOf({ lang: 'en' }).lang === 'en');

// 3. Приветствие по умолчанию зависит от языка и названия.
check(
  'default welcome uses clinic name',
  defaultWelcomeMessage('Dental House', 'ru').includes('Dental House'),
);
check('default welcome is georgian', defaultWelcomeMessage('Dental House', 'ka').includes('გამარჯობა'));
check('default welcome is english', defaultWelcomeMessage('Dental House', 'en').startsWith('Hello!'));

// 4. Логотип: http(s), data:image и путь от корня; javascript: отбрасывается.
check('avatar accepts https', normalizeAvatarUrl('https://clinic.ge/logo.png') !== '');
check('avatar accepts root path', normalizeAvatarUrl('/demo/logos/dental-house.svg') === '/demo/logos/dental-house.svg');
check('avatar accepts data image', normalizeAvatarUrl('data:image/svg+xml;base64,AAAA') !== '');
check('avatar rejects javascript', normalizeAvatarUrl('javascript:alert(1)') === '');
check('avatar trims empty', normalizeAvatarUrl('   ') === '');

// 5. Быстрые кнопки: трим, без пустых/дублей, с ограничением количества и длины.
const replies = normalizeQuickReplies(['  Записаться ', '', 'записаться', 'Цены', 42]);
check('quick replies cleaned', JSON.stringify(replies) === JSON.stringify(['Записаться', 'Цены']), replies.join('|'));
const many = normalizeQuickReplies(Array.from({ length: 20 }, (_, index) => `Кнопка ${index}`));
check('quick replies capped', many.length === MAX_QUICK_REPLIES, `count=${many.length}`);
check(
  'quick replies length capped',
  normalizeQuickReplies(['x'.repeat(200)])[0].length === 40,
  `len=${normalizeQuickReplies(['x'.repeat(200)])[0].length}`,
);

// 6. Частичный PATCH не сбрасывает остальные поля темы.
const base = widgetAppearanceOf({
  theme: { primaryColor: '#111111', bgColor: '#222222', textColor: '#333333' },
  quickReplies: ['Записаться'],
  lang: 'ka',
});
const patched = mergeWidgetAppearance(base, { theme: { primaryColor: '#0d9488' } });
check('patch keeps bg color', patched.theme.bgColor === '#222222');
check('patch keeps text color', patched.theme.textColor === '#333333');
check('patch applies primary', patched.theme.primaryColor === '#0d9488');
check('patch keeps lang', patched.lang === 'ka');
check('patch keeps quick replies', patched.quickReplies.length === 1);

// 7. Пустое приветствие заменяется формулой, а не остаётся пустым.
check(
  'empty welcome is filled',
  widgetAppearanceOf({ welcomeMessage: '   ' }, 'Kitchen Shop').welcomeMessage.includes('Kitchen Shop'),
);

// 8. Менеджер: непустые строки, обрезка, пустой объект исчезает.
const manager = normalizeWidgetManager({
  name: '  Нино  ',
  role: ' администратор ',
  responseTimeText: ' обычно за 2 минуты ',
});
check('manager name trimmed', manager?.name === 'Нино');
check('manager role trimmed', manager?.role === 'администратор');
check('manager eta kept', manager?.responseTimeText === 'обычно за 2 минуты');
check('manager empty is undefined', normalizeWidgetManager({ name: '   ' }) === undefined);
check('manager non-object is undefined', normalizeWidgetManager('Нина') === undefined);
check(
  'manager field is capped',
  normalizeWidgetManager({ name: 'x'.repeat(100) })?.name.length === 60,
  String(normalizeWidgetManager({ name: 'x'.repeat(100) })?.name.length),
);
check(
  'appearance keeps manager',
  widgetAppearanceOf({ manager: { name: 'Нино' } }).manager?.name === 'Нино',
);
check(
  'patch keeps manager',
  mergeWidgetAppearance(
    widgetAppearanceOf({ manager: { name: 'Нино' } }),
    { theme: { primaryColor: '#111111' } },
  ).manager?.name === 'Нино',
);

// 9. uiV2: только явный false выключает блоки; undefined — наследует true.
check('uiV2 false kept', normalizeWidgetUiV2(false) === false);
check('uiV2 true kept', normalizeWidgetUiV2(true) === true);
check('uiV2 non-boolean ignored', normalizeWidgetUiV2('false') === undefined);
check('appearance keeps uiV2 false', widgetAppearanceOf({ uiV2: false }).uiV2 === false);
check(
  'patch keeps uiV2',
  mergeWidgetAppearance(widgetAppearanceOf({ uiV2: false }), { lang: 'en' }).uiV2 === false,
);

console.log(`\npass=${pass} fail=${fail}`);
process.exit(fail === 0 ? 0 : 1);
