// Интеграции: ICS-занятость и URL-политика.
//
// Тест на два обещания кабинета: «календарь убирает занятые слоты из
// предложений бота» и «в вебхук/календарь нельзя сохранить внутренний адрес».
// Даты фиксированы, сеть не используется: парсер получает строку ICS.
import { DEFAULT_WORKING_HOURS, getAvailableSlots } from '../lib/booking.ts';
import { parseIcsBusy } from '../lib/integrations/ics.ts';
import { normalizeIntegrationUrl } from '../lib/integrations/url-policy.ts';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const WINDOW = { from: '2026-11-01', to: '2026-11-20' };

const wrap = (body: string) => `BEGIN:VCALENDAR\nVERSION:2.0\n${body}\nEND:VCALENDAR`;

// ── 1. Обычное событие в зоне клиники ───────────────────────────────────────
{
  const ics = wrap(
    [
      'BEGIN:VEVENT',
      'DTSTART;TZID=Asia/Tbilisi:20261103T120000',
      'DTEND;TZID=Asia/Tbilisi:20261103T130000',
      'SUMMARY:Пациент — читать нельзя',
      'END:VEVENT',
    ].join('\n'),
  );
  const result = parseIcsBusy(ics, WINDOW);
  const day = result.byDate['2026-11-03'] ?? [];
  check('ICS: событие 12:00–13:00 попало в день', day.length === 1 && day[0].start === '12:00' && day[0].end === '13:00', JSON.stringify(day));
  check('ICS: SUMMARY не влияет на разбор', result.events === 1);
}

// ── 2. UTC-время переводится в Тбилиси (+04:00) ─────────────────────────────
{
  const ics = wrap(
    [
      'BEGIN:VEVENT',
      'DTSTART:20261104T080000Z',
      'DTEND:20261104T090000Z',
      'END:VEVENT',
    ].join('\n'),
  );
  const day = parseIcsBusy(ics, WINDOW).byDate['2026-11-04'] ?? [];
  check('ICS: 08:00Z = 12:00 в Тбилиси', day[0]?.start === '12:00' && day[0]?.end === '13:00', JSON.stringify(day));
}

// ── 3. Событие на весь день ─────────────────────────────────────────────────
{
  const ics = wrap(
    [
      'BEGIN:VEVENT',
      'DTSTART;VALUE=DATE:20261105',
      'DTEND;VALUE=DATE:20261106',
      'END:VEVENT',
    ].join('\n'),
  );
  const day = parseIcsBusy(ics, WINDOW).byDate['2026-11-05'] ?? [];
  check('ICS: весь день занят', day.length === 1 && day[0].start === '00:00' && day[0].end === '23:59', JSON.stringify(day));
}

// ── 4. Свёрнутые строки (folded lines) ──────────────────────────────────────
{
  const ics = wrap(
    [
      'BEGIN:VEVENT',
      'DTSTART;TZID=Asia/Tbi',
      ' lisi:20261106T100000',
      'DTEND;TZID=Asia/Tbilisi:20261106T110000',
      'END:VEVENT',
    ].join('\n'),
  );
  const day = parseIcsBusy(ics, WINDOW).byDate['2026-11-06'] ?? [];
  check('ICS: перенос строки склеен', day[0]?.start === '10:00', JSON.stringify(day));
}

// ── 5. Еженедельный повтор ──────────────────────────────────────────────────
{
  const ics = wrap(
    [
      'BEGIN:VEVENT',
      'DTSTART;TZID=Asia/Tbilisi:20261103T100000',
      'DTEND;TZID=Asia/Tbilisi:20261103T110000',
      'RRULE:FREQ=WEEKLY;BYDAY=TU;COUNT=3',
      'END:VEVENT',
    ].join('\n'),
  );
  const { byDate } = parseIcsBusy(ics, WINDOW);
  const dates = Object.keys(byDate).sort();
  check(
    'ICS: еженедельный повтор — 3 вторника',
    dates.join(',') === '2026-11-03,2026-11-10,2026-11-17',
    dates.join(','),
  );
}

// ── 6. Мусор не роняет разбор ───────────────────────────────────────────────
{
  const result = parseIcsBusy('это не календарь', WINDOW);
  check('ICS: мусор даёт пустой результат', Object.keys(result.byDate).length === 0 && result.events === 0);
}

// ── 7. Занятость реально убирает слот из сетки ──────────────────────────────
{
  const ics = wrap(
    [
      'BEGIN:VEVENT',
      'DTSTART;TZID=Asia/Tbilisi:20261103T120000',
      'DTEND;TZID=Asia/Tbilisi:20261103T130000',
      'END:VEVENT',
    ].join('\n'),
  );
  const busy = parseIcsBusy(ics, WINDOW).byDate['2026-11-03'] ?? [];
  const slots = getAvailableSlots('2026-11-03', DEFAULT_WORKING_HOURS, {
    now: new Date('2026-11-01T09:00:00+04:00'),
    taken: busy,
  });
  check('слоты: занятые 12:00 нет в предложении', !slots.includes('12:00'), slots.join(','));
  check('слоты: остальные окна на месте', slots.includes('11:00') && slots.includes('13:00'), slots.join(','));
}

// ── 8. URL-политика ─────────────────────────────────────────────────────────
{
  check('URL: пустая строка разрешена', normalizeIntegrationUrl('', 'webhook') === '');
  check(
    'URL: публичный https принимается',
    normalizeIntegrationUrl('https://api.clinic.ge/hook', 'webhook') === 'https://api.clinic.ge/hook',
  );

  const rejected = (value: string) => {
    try {
      normalizeIntegrationUrl(value, 'webhook');
      return false;
    } catch {
      return true;
    }
  };

  check('URL: http для публичного домена запрещён', rejected('http://api.clinic.ge/hook'));
  check('URL: localhost по http разрешён для разработки', normalizeIntegrationUrl('http://127.0.0.1:4000/hook', 'webhook') === 'http://127.0.0.1:4000/hook');
  check('URL: private IP запрещён', rejected('https://192.168.1.10/hook'));
  check('URL: metadata-хост запрещён', rejected('https://169.254.169.254/latest/meta-data'));
  check('URL: логин/пароль в ссылке запрещены', rejected('https://user:pass@clinic.ge/hook'));
  check('URL: ftp запрещён', rejected('ftp://clinic.ge/file'));

  let htmlRejected = false;
  try {
    normalizeIntegrationUrl('https://calendar.google.com/calendar/embed.html', 'ics');
  } catch {
    htmlRejected = true;
  }
  check('ICS: html-страница отклоняется', htmlRejected);
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
