// Шаг 5: серверная сборка Appointment Pass.
//
// QR генерируется здесь, поэтому проверяем реальный PNG data URL, отсутствие
// PII в QR-тексте и действия (календарь, звонок, перенос). .ics собирается в
// браузере и проверяется отдельным smoke-тестом.
import {
  buildAppointmentPass,
  type AppointmentPassInput,
} from '../lib/widget-ui.ts';
import { createAppointmentPassBlock } from '../lib/widget-pass.ts';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const appointment: AppointmentPassInput['appointment'] = {
  date: '2026-11-05, 14:00',
  time: '14:00',
  service: 'Профессиональная чистка',
  durationMin: 45,
  priceText: '100 GEL',
  specialist: 'Нино Беридзе',
  address: 'ул. Чавчавадзе 12',
  phone: '+995 555 11 22 33',
  callHref: 'tel:+995555112233',
};

const block = await createAppointmentPassBlock({
  reference: 'DH-7K3M',
  lang: 'ru',
  appointment,
  callHref: appointment.callHref,
  status: 'confirmed',
});

check('pass type', block.type === 'appointment_pass');
check('pass id format', /^pass_[a-z0-9]+$/.test(block.id), block.id);
check('pass confirmed', block.props.status === 'confirmed');
check('pass reference', block.props.reference === 'DH-7K3M');
check('pass date split', block.props.appointment.date === '2026-11-05');
check('pass time split', block.props.appointment.time === '14:00');
check('pass service', block.props.appointment.service === 'Профессиональная чистка');
check('pass phone masked', String(block.props.appointment.phoneMasked).includes('***'));
check(
  'pass phone hides digits',
  !String(block.props.appointment.phoneMasked).includes('555112233'),
  String(block.props.appointment.phoneMasked),
);
check('pass qr png', /^data:image\/png;base64,/.test(String(block.props.qr?.dataUrl)));
check('pass qr text has reference', String(block.props.qr?.text).includes('DH-7K3M'));
check('pass qr text has no phone', !String(block.props.qr?.text).includes('555112233'));
check(
  'pass actions include ics',
  block.props.actions.some((action) => action.id === 'ics'),
);
check(
  'pass actions include call',
  block.props.actions.some((action) => action.id === 'call' && action.href?.startsWith('tel:')),
);
check(
  'pass actions include reschedule',
  block.props.actions.some((action) => action.id === 'reschedule'),
);

const en = await createAppointmentPassBlock({
  reference: 'DH-ABCDE',
  lang: 'en',
  appointment: { date: '2026-11-05', time: '14:00', service: 'Cleaning' },
});
check('pass en ics label', en.props.actions.some((action) => action.id === 'ics' && action.label === 'Add to calendar'));

let badDateThrew = false;
try {
  await createAppointmentPassBlock({
    reference: 'DH-ABCDE',
    lang: 'ru',
    appointment: { date: 'завтра', service: 'Чистка' },
  });
} catch {
  badDateThrew = true;
}
check('pass rejects invalid date', badDateThrew);

// Схема не должна принимать произвольные URL в действия.
let unsafeThrew = false;
try {
  buildAppointmentPass({
    reference: 'DH-ABCDE',
    lang: 'ru',
    appointment: { date: '2026-11-05', time: '14:00', service: 'Чистка' },
    actions: [{ id: 'directions', label: 'Маршрут', href: 'javascript:alert(1)' }],
  });
} catch {
  unsafeThrew = true;
}
check('pass rejects unsafe action', unsafeThrew);

console.log(`\npass=${pass} fail=${fail}`);
process.exit(fail === 0 ? 0 : 1);
