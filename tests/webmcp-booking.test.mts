// WebMCP, шаг Б: контракт инструмента подготовки записи.
//
// Проверяем то, что в плане названо обязательным для шага Б:
//   • инструмент НЕ пишет: в ответе нет pass/booking_card, только canvas;
//   • поля и валидация совпадают с JSON Schema, которую видит агент;
//   • панель открывается на выбранном слоте (selection), а не заставляет
//     человека искать время заново;
//   • вывод агента укладывается в 1.5K и честно говорит «панель открыта»,
//     а не «записано»;
//   • пустая сетка — не исключение и не выдуманный слот, а просьба оставить
//     телефон.
//
// Сеть и БД не трогаем: prepare-роут собирает ответ из готовой сетки, её и
// подставляем. Это тот же приём, что в tests/webmcp.test.mts.
import {
  PREPARE_ANNOTATIONS,
  PREPARE_INPUT_SCHEMA,
  PREPARE_MAX_DAYS,
  PREPARE_MAX_OUTPUT_CHARS,
  PREPARE_MAX_TIMES,
  PREPARE_TOOL_DESCRIPTION,
  PREPARE_TOOL_NAME,
  buildPreparePayload,
  compactPrepareOutput,
  prepareArgsSchema,
  prepareToolDescriptor,
  type PrepareArgs,
} from '../lib/webmcp/booking-tool';
import { PILOT_CLIENTS } from '../lib/pilot-clients';
import type { Availability } from '../lib/booking';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

/** Сетка с запасом: проверяем, что вывод режется, а не отдаётся целиком. */
function availabilityFixture(): Availability {
  return {
    days: [
      { date: '2026-11-23', slots: ['09:00', '10:00', '11:00', '12:00', '15:00', '16:00', '17:00'] },
      { date: '2026-11-24', slots: ['09:00', '10:00'] },
      { date: '2026-11-25', slots: ['11:00'] },
      { date: '2026-11-26', slots: ['12:00'] },
    ],
  };
}

function emptyAvailability(): Availability {
  return { days: [] };
}

const args: PrepareArgs = { service: 'Профессиональная чистка' };

/* -------------------------------------------------------------------------- */
/* Контракт                                                                    */
/* -------------------------------------------------------------------------- */

check(
  'tool name is namespaced, ascii and within 30 chars',
  /^mono_[a-z0-9_]+$/.test(PREPARE_TOOL_NAME) && PREPARE_TOOL_NAME.length <= 30,
  PREPARE_TOOL_NAME,
);

check(
  'description is ascii and within 500 chars',
  PREPARE_TOOL_DESCRIPTION.length <= 500 && /^[\x20-\x7e]+$/.test(PREPARE_TOOL_DESCRIPTION),
  `${PREPARE_TOOL_DESCRIPTION.length} chars`,
);

check(
  'description says it does not book',
  /does NOT create a booking/i.test(PREPARE_TOOL_DESCRIPTION),
);

const propertyNames = Object.keys(PREPARE_INPUT_SCHEMA.properties);

check(
  'json schema requires only service and rejects extra fields',
  PREPARE_INPUT_SCHEMA.type === 'object' &&
    JSON.stringify(PREPARE_INPUT_SCHEMA.required) === JSON.stringify(['service']) &&
    PREPARE_INPUT_SCHEMA.additionalProperties === false,
);

check(
  'json schema and zod agree on field names',
  JSON.stringify(propertyNames.sort()) ===
    JSON.stringify(Object.keys(prepareArgsSchema.shape).sort()),
);

check(
  'every parameter description fits 150 chars',
  Object.values(PREPARE_INPUT_SCHEMA.properties).every(
    (property) => property.description.length <= 150,
  ),
);

check(
  'annotations: read-only, no consequential action',
  PREPARE_ANNOTATIONS.readOnlyHint === true &&
    PREPARE_ANNOTATIONS.consequentialHint === false &&
    PREPARE_ANNOTATIONS.untrustedContentHint === false,
);

/* -------------------------------------------------------------------------- */
/* Валидация аргументов                                                        */
/* -------------------------------------------------------------------------- */

check('accepts the minimal argument set', prepareArgsSchema.safeParse({ service: 'Чистка' }).success);
check(
  'trims the service name',
  prepareArgsSchema.safeParse({ service: '  Чистка  ' }).data?.service === 'Чистка',
);
check('rejects a missing service', !prepareArgsSchema.safeParse({}).success);
check(
  'rejects a free-form extra field',
  !prepareArgsSchema.safeParse({ service: 'Чистка', api_key: 'sk_demo_dental' }).success,
);
check(
  'rejects a non-ISO date',
  !prepareArgsSchema.safeParse({ service: 'Чистка', date: 'завтра' }).success,
);
check(
  'rejects a non-clock time',
  !prepareArgsSchema.safeParse({ service: 'Чистка', time: '3pm' }).success,
);
check(
  'accepts a full argument set',
  prepareArgsSchema.safeParse({
    service: 'Чистка',
    date: '2026-11-23',
    time: '11:00',
    name: 'Анна',
    phone: '+995 555 11 22 33',
  }).success,
);

/* -------------------------------------------------------------------------- */
/* Сборка панели                                                               */
/* -------------------------------------------------------------------------- */

const payload = buildPreparePayload({
  availability: availabilityFixture(),
  mode: 'booking',
  lang: 'ru',
  args: { ...args, date: '2026-11-23', time: '11:00', name: 'Анна', phone: '+995 555 11 22 33' },
});

check('payload contains exactly one ui block', payload.ui.length === 1);
check('block is a booking canvas', payload.ui[0]?.type === 'booking_canvas');
check(
  'block is never a pass or a booking card (no write)',
  payload.ui.every((block) => block.type !== 'appointment_pass') &&
    !('appointment' in payload.ui[0].props),
);
check(
  'service and prefill reach the panel',
  payload.ui[0].props.service?.name === 'Профессиональная чистка' &&
    payload.ui[0].props.prefill?.name === 'Анна' &&
    payload.ui[0].props.prefill?.phone === '+995 555 11 22 33',
);
check(
  'selected date and time are highlighted',
  payload.ui[0].props.selection?.date === '2026-11-23' &&
    payload.ui[0].props.selection?.time === '11:00',
);
check(
  'agent gets capped slots',
  payload.slots.length === PREPARE_MAX_DAYS &&
    payload.slots.every((day) => day.times.length <= PREPARE_MAX_TIMES),
  `${payload.slots.length} days`,
);
check('reply is not empty for the visible panel', payload.reply.trim().length > 0);

const invalidSelection = buildPreparePayload({
  availability: availabilityFixture(),
  mode: 'booking',
  lang: 'ru',
  args: { ...args, date: 'не дата', time: '25:99' },
});

check(
  'invalid selection is dropped instead of breaking the panel',
  invalidSelection.ui.length === 1 && !invalidSelection.ui[0].props.selection,
);

const noSlots = buildPreparePayload({
  availability: emptyAvailability(),
  mode: 'booking',
  lang: 'ru',
  args,
});

check(
  'empty availability does not throw and does not open a canvas',
  noSlots.ui.length === 0 && noSlots.slots.length === 0 && noSlots.reply.trim().length > 0,
);

/* -------------------------------------------------------------------------- */
/* Вывод агента                                                                */
/* -------------------------------------------------------------------------- */

const outputText = compactPrepareOutput({
  args: { ...args, date: '2026-11-23', time: '11:00' },
  payload,
});
const output = JSON.parse(outputText) as Record<string, unknown>;

check('output is valid json within the budget', outputText.length <= PREPARE_MAX_OUTPUT_CHARS);
check(
  'output says the panel opened, not that the visit was booked',
  output.ok === true && output.panel === 'opened' && !('appointment' in output) && !('reference' in output),
);
check(
  'output tells the agent that the visitor must confirm',
  typeof output.note === 'string' && /confirm/i.test(output.note),
);
check(
  'output carries the selected slot',
  (output.selected as { date?: string; time?: string } | undefined)?.time === '11:00',
);

const emptyOutput = JSON.parse(
  compactPrepareOutput({ args, payload: noSlots }),
) as Record<string, unknown>;
check(
  'empty grid output is honest about the closed panel',
  emptyOutput.panel === 'not_opened' && Array.isArray(emptyOutput.days) && emptyOutput.days.length === 0,
);

/* -------------------------------------------------------------------------- */
/* Дескриптор для /api/widget/config                                           */
/* -------------------------------------------------------------------------- */

const descriptor = prepareToolDescriptor();
check(
  'config descriptor exports exactly the contract',
  descriptor.enabled === true &&
    descriptor.tools.length === 1 &&
    descriptor.tools[0].name === PREPARE_TOOL_NAME &&
    descriptor.tools[0].description === PREPARE_TOOL_DESCRIPTION &&
    descriptor.tools[0].annotations.readOnlyHint === true,
);

const dental = PILOT_CLIENTS.find((client) => client.api_key === 'sk_demo_dental');
check('pilot demo has webmcp enabled', dental?.webmcp === true);
check(
  'other pilot clients stay without webmcp',
  PILOT_CLIENTS.filter((client) => client.api_key !== 'sk_demo_dental').every(
    (client) => client.webmcp !== true,
  ),
);

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
