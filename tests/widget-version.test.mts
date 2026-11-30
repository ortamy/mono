// Шаг 2: версионированный скрипт и реестр UI-блоков.
//
// Проверяем не поведение браузера (для этого есть Playwright), а контракт
// исходников: страница грузит `widget.js?v=2`, скрипт объявляет версию и умеет
// разбирать `ui`-конверт, а неизвестный блок деградирует в текст.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const read = (path: string) => readFileSync(join(root, path), 'utf8');

const widget = read('public/widget.js');
const launcher = read('components/widget/widget-launcher.tsx');
const testEmbed = read('public/test-embed.html');
const onboarding = read('docs/onboarding-client.md');
const e2e = read('tests/e2e/widget-embed.e2e.mjs');

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

// 1. Скрипт объявляет версию, которую может проверить сервер/хост.
check('widget sets __monoWidgetVersion = 3', /window\.__monoWidgetVersion = 3;/.test(widget));
check('MonoWidget exposes version 3', /version:\s*3,/.test(widget));
check('MonoWidget exposes uiVersion 1', /uiVersion:\s*1,/.test(widget));

// 2. Загрузчик страницы ставит версию и в preload, и в script.
check('launcher has WIDGET_SCRIPT_VERSION = 3', /WIDGET_SCRIPT_VERSION = 3;/.test(launcher));
check('launcher appends v= to the script URL', /withWidgetVersion/.test(launcher));
check('launcher sets data-widget-version', /data-widget-version/.test(launcher));
// /ai-search отключает тизер: атрибут ставит загрузчик, читает widget.js.
check('launcher passes the teaser flag to widget.js', /data-teaser/.test(launcher));
check('widget.js reads the teaser flag', /getAttribute\('data-teaser'\)/.test(widget));
check('widget.js gates the teaser by the flag', /if \(!teaserEnabled\) return;/.test(widget));
// Тизер один на страницу: общий владелец, очистка лишних хостов и уступка
// футеру. Без этого при пересоздании widget.js в углу оказывалось несколько
// одинаковых «Есть вопросы? Я онлайн!», а пузырь накрывал «Подписаться».
check(
  'widget keeps a single teaser owner',
  /TEASER_OWNER_KEY = '__monoWidgetTeaserHost'/.test(widget) &&
    /function otherTeaserOwner/.test(widget) &&
    /function pruneOtherHosts/.test(widget) &&
    /pruneOtherHosts\(\);/.test(widget),
);
check(
  'teaser yields to the site footer',
  /function footerRect/.test(widget) &&
    /function syncTeaserWithFooter/.test(widget) &&
    /teaser\.style\.bottom/.test(widget) &&
    /addEventListener\('scroll', syncTeaserWithFooter/.test(widget),
);
check(
  'launcher clears the teaser owner on teardown',
  /__monoWidgetTeaserHost/.test(launcher) && /delete win\.__monoWidgetTeaserHost/.test(launcher),
);
check('launcher preloads the versioned URL', /<link rel="preload" as="script" href=\{scriptSrc\}/.test(launcher));
check('launcher uses the versioned URL in the script tag', /script\.src = scriptSrc/.test(launcher));

// 3. Реестр блоков и мягкий разбор `ui`-конверта.
check('widget has UI block allowlist', /var UI_BLOCK_TYPES = \{/.test(widget));
check('widget guards allowlist prototype keys', /hasOwnProperty\.call\(UI_BLOCK_TYPES/.test(widget));
check('widget has a renderer registry', /var UI_BLOCK_RENDERERS = \{\};/.test(widget));
check('widget validates ui_version', /data\.ui_version !== 1/.test(widget));
check('widget caps UI blocks', /MAX_UI_BLOCKS = 4/.test(widget));
check('widget caps UI payload', /MAX_UI_PAYLOAD_BYTES = 32 \* 1024/.test(widget));
check('widget has readUiPayload', /function readUiPayload\(data\)/.test(widget));
check('widget has renderUiMessage', /function renderUiMessage\(m\)/.test(widget));
check('widget handles kind = ui', /m\.kind === 'ui'/.test(widget));
check('widget falls back to text when no renderer', /if \(!m\.text\) return;/.test(widget));
check('widget registers handoff renderer', /UI_BLOCK_RENDERERS\.handoff = buildHandoffCard;/.test(widget));
check('widget registers pass renderer', /UI_BLOCK_RENDERERS\.appointment_pass = buildAppointmentPassCard;/.test(widget));
check('pass renderer receives message state', /function buildAppointmentPassCard\(block, m\)/.test(widget));
check('widget registers canvas renderer', /UI_BLOCK_RENDERERS\.booking_canvas = buildBookingCanvasCard;/.test(widget));
check('widget sends booking_confirm action', /type: 'booking_confirm'/.test(widget));
check('widget handles canvas conflict', /handleCanvasResult/.test(widget));
check('widget has canvas styles', /\.canvas\{/.test(widget));
check('widget generates idempotency key', /function newIdempotencyKey/.test(widget));
check('widget has handoff card styles', /\.handoff-card\{/.test(widget));
check('widget has pass styles', /\.pass\{/.test(widget));
check('widget has confirmed pass note', /passConfirmedNote/.test(widget));
check('widget builds ics', /BEGIN:VCALENDAR/.test(widget));
check('widget validates qr png', /data:image\/png;base64/.test(widget));
check('widget stores pass summary', /writePassSummary\(uiPass\)/.test(widget));
check('widget restores pass summary', /buildPassSummaryBlock\(passSummary\)/.test(widget));
check('widget clears pass summary', /clearPassSummary\(\)/.test(widget));
check('widget reports ui block rendered', /reportEvent\('ui_block_rendered'/.test(widget));
check('widget reports ui block error', /reportEvent\('ui_block_error'/.test(widget));
check('widget reports slot viewed', /reportEvent\('slot_viewed'/.test(widget));
check('widget reports slot selected', /reportEvent\('slot_selected'/.test(widget));
check('widget reports pass viewed', /reportEvent\('pass_viewed'/.test(widget));
check('widget reports pass action', /reportEvent\('pass_action'/.test(widget));
check('widget has handoff timer', /data-handoff-started/.test(widget));
check('widget syncs visualViewport', /window\.visualViewport/.test(widget));
check('feedback starts after second assistant message', /assistantCount >= 2/.test(widget));

// 4. UI-сообщения не кладутся в localStorage: canvas/pass могут содержать PII.
check('history excludes ui messages', /m\.kind !== 'form' && m\.kind !== 'lead_form' && m\.kind !== 'ui'/.test(widget));

// 5. Версия в реальных сниппетах и тестовых страницах.
check('test-embed uses v=2', testEmbed.includes('/widget.js?v=2'));
check('onboarding snippet uses v=2', onboarding.includes('/widget.js?v=2'));
check('e2e recognises versioned widget URL', e2e.includes('/widget\\.js(?:\\?|$)/'));

// 6. Старые вставки без версии не должны остаться в тестовых страницах.
check('test-embed has no unversioned src', !/src="\/widget\.js"/.test(testEmbed));

console.log(`\npass=${pass} fail=${fail}`);
process.exit(fail === 0 ? 0 : 1);
