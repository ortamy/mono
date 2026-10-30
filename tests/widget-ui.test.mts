// Контракт UI-блоков виджета: allowlist, лимиты, безопасные ссылки и сборка
// трёх блоков первой волны. Тест держит границу «серверные данные -> JSON для
// старого/нового widget.js»: старый виджет должен получать только текст, новый —
// проверенную структуру.
import {
  MAX_CANVAS_DAYS,
  MAX_CANVAS_SLOTS,
  MAX_UI_BLOCKS,
  appointmentPassBlockSchema,
  bookingCanvasBlockSchema,
  buildAppointmentPass,
  buildBookingCanvas,
  buildHandoff,
  buildUiPayload,
  isSafeWidgetHref,
  isUiPayloadWithinBudget,
  parseUiBlocks,
  parseWidgetUiPayload,
  uiBlocksSchema,
  type UiBlock,
} from '../lib/widget-ui.ts';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const availability = {
  days: [
    { date: '2026-11-05', slots: ['10:00', '11:00', '14:00'] },
    { date: '2026-11-06', slots: ['15:00'] },
  ],
};

// 1. Безопасные ссылки: только https и tel.
check('href https accepted', isSafeWidgetHref('https://maps.google.com/?q=Tbilisi'));
check('href tel accepted', isSafeWidgetHref('tel:+995555112233'));
check('href http rejected', !isSafeWidgetHref('http://example.com'));
check('href javascript rejected', !isSafeWidgetHref('javascript:alert(1)'));
check('href data rejected', !isSafeWidgetHref('data:text/html,<script>'));
check('href relative rejected', !isSafeWidgetHref('/privacy'));
check('href empty rejected', !isSafeWidgetHref('  '));

// 2. Canvas: сетка урезается, сервис нормализуется, prefill и ошибка проходят.
const canvas = buildBookingCanvas({
  availability,
  mode: 'booking',
  lang: 'ru',
  service: { name: '  Профессиональная чистка  ', durationMin: 3, priceText: ' от 100 GEL ' },
  prefill: { name: '  Нино ', phone: '+995 555 11 22 33' },
  error: { code: 'slot_taken', message: 'Это время уже заняли' },
});

check('canvas type', canvas.type === 'booking_canvas');
check('canvas version', canvas.version === 1);
check('canvas id format', /^bc_[a-z0-9]+$/.test(canvas.id), canvas.id);
check('canvas policy confirmed', canvas.props.policy === 'confirmed');
check('canvas days', canvas.props.days.length === 2);
check('canvas slots', canvas.props.days[0].slots.length === 3);
check('canvas label localized', canvas.props.days[0].label.includes('05.11'), canvas.props.days[0].label);
check('canvas service trimmed', canvas.props.service?.name === 'Профессиональная чистка');
check('canvas duration clamped', canvas.props.service?.durationMin === 5);
check('canvas price trimmed', canvas.props.service?.priceText === 'от 100 GEL');
check('canvas prefill name trimmed', canvas.props.prefill?.name === 'Нино');
check('canvas error kept', canvas.props.error?.code === 'slot_taken');

// 3. Лимиты: 12 дней и 30 слотов превращаются в 10 и 24, а не в бесконечный блок.
const bigAvailability = {
  days: Array.from({ length: 12 }, (_, day) => ({
    date: `2026-11-${String(day + 1).padStart(2, '0')}`,
    slots: Array.from({ length: 30 }, (_, slot) => `${String(slot % 24).padStart(2, '0')}:00`),
  })),
};
const bigCanvas = buildBookingCanvas({ availability: bigAvailability, mode: 'beauty', lang: 'en' });
check('canvas days capped', bigCanvas.props.days.length === MAX_CANVAS_DAYS, String(bigCanvas.props.days.length));
check(
  'canvas slots capped',
  bigCanvas.props.days[0].slots.length === MAX_CANVAS_SLOTS,
  String(bigCanvas.props.days[0].slots.length),
);

// Схема тоже не принимает больше лимита — даже если билдер обойдут.
const tooManyDays = bookingCanvasBlockSchema.safeParse({
  ...bigCanvas,
  props: { ...bigCanvas.props, days: Array.from({ length: 11 }, () => bigCanvas.props.days[0]) },
});
check('schema rejects 11 days', !tooManyDays.success);

// 4. Пустая сетка — не canvas: вызывающий должен отдать текст.
let emptyThrew = false;
try {
  buildBookingCanvas({ availability: { days: [] }, mode: 'booking', lang: 'ru' });
} catch {
  emptyThrew = true;
}
check('canvas rejects empty availability', emptyThrew);

// 5. Pass: разбирает legacy «дата, время», маскирует телефон, собирает actions.
const qrDataUrl = 'data:image/png;base64,AAAA';
const appointmentPass = buildAppointmentPass({
  reference: 'DH-7K3M',
  lang: 'ru',
  status: 'requested',
  qr: { dataUrl: qrDataUrl },
  appointment: {
    date: '2026-11-05, 14:00',
    service: '  Профессиональная чистка  ',
    durationMin: 45,
    priceText: 'от 100 GEL',
    specialist: 'Нино Беридзе',
    address: 'ул. Чавчавадзе 12',
    phone: '+995 555 11 22 33',
    callHref: 'tel:+995555112233',
  },
});

check('pass type', appointmentPass.type === 'appointment_pass');
check('pass id format', /^pass_[a-z0-9]+$/.test(appointmentPass.id), appointmentPass.id);
check('pass status requested', appointmentPass.props.status === 'requested');
check('pass reference', appointmentPass.props.reference === 'DH-7K3M');
check('pass date split', appointmentPass.props.appointment.date === '2026-11-05');
check('pass time split', appointmentPass.props.appointment.time === '14:00');
check('pass service trimmed', appointmentPass.props.appointment.service === 'Профессиональная чистка');
check('pass phone masked', Boolean(appointmentPass.props.appointment.phoneMasked), String(appointmentPass.props.appointment.phoneMasked));
check(
  'pass phone hides digits',
  !String(appointmentPass.props.appointment.phoneMasked).includes('555112233'),
  String(appointmentPass.props.appointment.phoneMasked),
);
check('pass phone mask marker', String(appointmentPass.props.appointment.phoneMasked).includes('***'));
check('pass qr alt default', appointmentPass.props.qr?.alt === 'QR-код записи', String(appointmentPass.props.qr?.alt));
check('pass actions max 5', appointmentPass.props.actions.length <= 5, String(appointmentPass.props.actions.length));
check(
  'pass actions include ics and reschedule',
  appointmentPass.props.actions.some((action) => action.id === 'ics') &&
    appointmentPass.props.actions.some((action) => action.id === 'reschedule'),
);
check(
  'pass directions is https',
  appointmentPass.props.actions.every((action) => action.id !== 'directions' || String(action.href).startsWith('https://')),
);
check(
  'pass call is tel',
  appointmentPass.props.actions.every((action) => action.id !== 'call' || String(action.href).startsWith('tel:')),
);

// 6. Pass отклоняет опасные ссылки, SVG-QR и битую дату.
let badHrefThrew = false;
try {
  buildAppointmentPass({
    reference: 'DH-7K3M',
    lang: 'ru',
    appointment: { date: '2026-11-05', time: '14:00', service: 'Чистка' },
    actions: [{ id: 'directions', label: 'Маршрут', href: 'javascript:alert(1)' }],
  });
} catch {
  badHrefThrew = true;
}
check('pass rejects javascript action', badHrefThrew);

let svgQrThrew = false;
try {
  buildAppointmentPass({
    reference: 'DH-7K3M',
    lang: 'ru',
    appointment: { date: '2026-11-05', time: '14:00', service: 'Чистка' },
    qr: { dataUrl: 'data:image/svg+xml;base64,AAAA' },
  });
} catch {
  svgQrThrew = true;
}
check('pass rejects non-png qr', svgQrThrew);

let badDateThrew = false;
try {
  buildAppointmentPass({
    reference: 'DH-7K3M',
    lang: 'ru',
    appointment: { date: 'завтра', service: 'Чистка' },
  });
} catch {
  badDateThrew = true;
}
check('pass rejects non-iso date', badDateThrew);

// 7. Handoff: менеджер опционален; typing всегда false.
const handoff = buildHandoff({
  lang: 'en',
  reasonCategory: 'knowledge_gap',
  startedAt: '2026-10-30T09:00:00.000Z',
  manager: { name: ' Nina ', role: 'administrator', responseTimeText: ' usually 2 min ' },
});
check('handoff type', handoff.type === 'handoff');
check('handoff status', handoff.props.status === 'waiting_manager');
check('handoff reason', handoff.props.reasonCategory === 'knowledge_gap');
check('handoff manager trimmed', handoff.props.manager?.name === 'Nina');
check('handoff typing false', handoff.props.typing === false);
check('handoff startedAt kept', handoff.props.startedAt === '2026-10-30T09:00:00.000Z');

const handoffNoManager = buildHandoff({ lang: 'ru', reasonCategory: 'requested' });
check('handoff manager omitted', handoffNoManager.props.manager === undefined);

// 8. Payload: пустой не отдаём, больше четырёх блоков — ошибка, бюджет считается.
check('empty payload undefined', buildUiPayload([]) === undefined);
const payload = buildUiPayload([canvas, appointmentPass, handoff]);
check('payload version', payload?.ui_version === 1);
check('payload blocks', payload?.ui.length === 3, String(payload?.ui.length));
check('payload within budget', payload ? isUiPayloadWithinBudget(payload) : false);

let fiveBlocksThrew = false;
try {
  const five: UiBlock[] = Array.from({ length: 5 }, () =>
    buildHandoff({ lang: 'ru', reasonCategory: 'requested' }),
  );
  buildUiPayload(five);
} catch {
  fiveBlocksThrew = true;
}
check('payload rejects five blocks', fiveBlocksThrew);

const tooManyBlocks = uiBlocksSchema.safeParse([canvas, appointmentPass, handoff, canvas, appointmentPass]);
check('schema rejects five blocks', !tooManyBlocks.success);

// 9. Мягкий разбор: один неизвестный блок не должен ронять весь массив.
check('parse valid blocks', parseUiBlocks([canvas, appointmentPass]).length === 2);
check('parse unknown block returns empty', parseUiBlocks([{ type: 'unknown' }]).length === 0);
check('parse malformed returns empty', parseUiBlocks('not-an-array').length === 0);
check('parse payload valid', parseWidgetUiPayload(payload)?.ui.length === 3);
check('parse payload invalid', parseWidgetUiPayload({ ui_version: 2, ui: [] }) === null);

// 10. Блок-ID и reference не пропускают uppercase/мусор.
const badId = appointmentPassBlockSchema.safeParse({
  ...appointmentPass,
  id: 'PASS_BAD',
});
check('schema rejects uppercase block id', !badId.success);
const badReference = appointmentPassBlockSchema.safeParse({
  ...appointmentPass,
  props: { ...appointmentPass.props, reference: 'dh-7k3m' },
});
check('schema rejects lowercase reference', !badReference.success);

console.log(`\npass=${pass} fail=${fail}`);
process.exit(fail === 0 ? 0 : 1);
