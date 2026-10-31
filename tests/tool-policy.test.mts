// Политика вызова инструментов: allowlist имён, отказ на мусорных аргументах,
// предохранитель HITL и аудит решения без персональных данных.
//
// Тест фиксирует пять свойств lib/tool-policy.ts:
//   1. allowlist работает по списку из схем: чужое имя и имя с управляющими
//      символами отсекаются до побочного эффекта, а в журнал пишется безопасная
//      форма имени;
//   2. структурно битые аргументы (битый JSON, массив, число вместо строки,
//      лишний ключ, слишком длинное значение) отклоняются — модель получает текст
//      и повторяет вызов, а заявка не уходит с мусором;
//   3. `transfer_to_human` — предохранитель: политика вправе его отклонить, но
//      цикл обязан всё равно позвать менеджера (проверяется контрактом исходника);
//   4. семантика остаётся в lib/widget-agent.ts: «завтра» проходит форму и
//      отвергается прежним текстом про YYYY-MM-DD;
//   5. аудит `tool_call` пишет только безопасные имена полей: значения не
//      копируются, а ключи вне шаблона (`+995…`) видны только числом.
//
// Запуск: npx tsx tests/tool-policy.test.mts
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { appointmentFromArgs, runWidgetAgent } from '../lib/widget-agent.ts';
import {
  TOOL_ALLOWLIST,
  isAllowedTool,
  recordToolCall,
  salvageEscalationReason,
  toolCallAuditEvent,
  validateToolCall,
} from '../lib/tool-policy.ts';

/**
 * Аудит не должен ходить в сеть.
 *
 * Строки стоят ПОСЛЕ импортов намеренно: в ESM импорты выполняются раньше тела
 * модуля, и `delete` перед ними создавал бы ложное впечатление, что env вычищен
 * до загрузки `lib/admin/audit.ts`. Работает это потому, что `supabaseConfigured()`
 * читает env в момент вызова, а не на уровне модуля.
 *
 * Ограничение теста: он доказывает «не бросает и не висит», а не «запись
 * сделана» — файлового фолбэка у системных событий нет, перехватывать нечего.
 */
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_KEY;

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

const PHONE = '+995 555 11 22 33';
const NAME = 'Нино';

const goodBook = {
  name: NAME,
  phone: PHONE,
  date: '2026-11-05',
  time: '14:00',
  service: 'профессиональная чистка',
};

// ── 1. Allowlist ────────────────────────────────────────────────────────────

check(
  'allowlist: семь инструментов, ни одного лишнего',
  TOOL_ALLOWLIST.length === 7 &&
    TOOL_ALLOWLIST.includes('book_appointment') &&
    TOOL_ALLOWLIST.includes('transfer_to_human'),
  TOOL_ALLOWLIST.join(','),
);

check('allowlist: пустое имя не разрешено', !isAllowedTool(''));
check('allowlist: похожее имя не разрешено', !isAllowedTool('book_appointment_v2'));
check(
  'allowlist: унаследованные свойства Object не считаются инструментом',
  !isAllowedTool('constructor') && !isAllowedTool('toString') && !isAllowedTool('__proto__'),
);

// Каждый инструмент, кроме перевода на менеджера, требует хотя бы одно поле:
// иначе allowlist мог бы «разрешить» инструмент, который ничего не проверяет.
check(
  'allowlist: у каждого инструмента есть обязательные поля',
  TOOL_ALLOWLIST.filter((name) => name !== 'transfer_to_human').every(
    (name) => validateToolCall(name, '{}').ok === false,
  ),
);

const unknown = validateToolCall('charge_card', JSON.stringify({ amount: 100 }));
check(
  'allowlist: неизвестный инструмент отклонён политикой',
  !unknown.ok && unknown.rejection === 'unknown_tool',
  unknown.ok ? 'accepted' : unknown.rejection,
);
check(
  'allowlist: текст отказа прежний — диалог на него завязан',
  !unknown.ok && unknown.error.includes('Неизвестный инструмент') && unknown.error.includes('без вызова инструментов'),
  unknown.ok ? 'accepted' : unknown.error,
);

const longName = validateToolCall('x'.repeat(500), '{}');
check(
  'allowlist: имя инструмента обрезается в журнале до 64 символов',
  !longName.ok && longName.tool.length === 64,
  String(longName.tool.length),
);

// Имя проверяется как есть: иначе политика и аудит говорили бы «разрешён» про
// вызов, который в цикле не совпадёт ни с одной веткой `if`.
const noisyName = validateToolCall('book\u0000_appointment\n', JSON.stringify(goodBook));
check(
  'allowlist: имя с управляющими символами не проходит allowlist',
  !noisyName.ok && noisyName.rejection === 'unknown_tool',
  noisyName.ok ? 'accepted' : noisyName.rejection,
);
check(
  'allowlist: в журнал попадает безопасная форма имени',
  noisyName.tool === 'book_appointment',
  noisyName.tool,
);
check(
  'allowlist: управляющие символы не попадают в текст отказа',
  !noisyName.ok && !/[\u0000\n]/.test(noisyName.error),
);

// ── 2. Структурно битые аргументы отклоняются ───────────────────────────────

const brokenJson = validateToolCall('book_appointment', '{"name": ');
check(
  'аргументы: битый JSON отклонён, без исключения',
  !brokenJson.ok && brokenJson.rejection === 'invalid_arguments' && brokenJson.error.includes('JSON'),
  brokenJson.ok ? 'accepted' : brokenJson.error,
);
check(
  'аргументы: битый JSON не даёт ни полей, ни лишних ключей',
  brokenJson.fields.length === 0 && brokenJson.extraKeys.length === 0 && brokenJson.oddKeys === 0,
  `${brokenJson.fields.length}/${brokenJson.extraKeys.length}/${brokenJson.oddKeys}`,
);

check('аргументы: JSON-массив не считается объектом', !validateToolCall('book_appointment', '[]').ok);
check('аргументы: JSON-строка не считается объектом', !validateToolCall('book_appointment', '"name"').ok);
check('аргументы: null не считается объектом', !validateToolCall('book_appointment', null).ok);

const numberGuests = validateToolCall(
  'book_room',
  JSON.stringify({ check_in_date: '2026-11-05', check_out_date: '2026-11-07', guests: 2, phone: PHONE }),
);
check(
  'аргументы: число вместо строки отклонено с понятным текстом',
  !numberGuests.ok && numberGuests.rejection === 'invalid_arguments' && numberGuests.error.includes('число гостей'),
  numberGuests.ok ? 'accepted' : numberGuests.error,
);

check('аргументы: число вместо имени отклонено', !validateToolCall('book_appointment', JSON.stringify({ ...goodBook, name: 42 })).ok);

const missingTime = validateToolCall(
  'book_appointment',
  JSON.stringify({ name: NAME, phone: PHONE, date: '2026-11-05', service: 'чистка' }),
);
check(
  'аргументы: отсутствие обязательного поля отклонено',
  !missingTime.ok && missingTime.error.includes('Не хватает полей') && missingTime.error.includes('время'),
  missingTime.ok ? 'accepted' : missingTime.error,
);
check('аргументы: подсказка про свободные окна сохраняется', !missingTime.ok && missingTime.error.includes('свободные окна'));

const tooLong = validateToolCall('book_appointment', JSON.stringify({ ...goodBook, service: 'я'.repeat(161) }));
check(
  'аргументы: слишком длинное значение отклоняется, а не обрезается',
  !tooLong.ok && tooLong.error.includes('максимум 160'),
  tooLong.ok ? 'accepted' : tooLong.error,
);

const emptyField = validateToolCall('book_appointment', JSON.stringify({ ...goodBook, service: '   ' }));
check('аргументы: пустое обязательное поле отклонено', !emptyField.ok && emptyField.error.includes('услуга'));

const protoKey = validateToolCall(
  'book_appointment',
  '{"name":"Нино","phone":"+995 555 11 22 33","date":"2026-11-05","time":"14:00","service":"чистка","__proto__":{"admin":true}}',
);
check('аргументы: ключ __proto__ отклонён', !protoKey.ok, protoKey.ok ? 'accepted' : protoKey.error);

// ── 3. Классификация ключей для аудита ──────────────────────────────────────

const sneakyChat = validateToolCall(
  'transfer_to_human',
  JSON.stringify({ reason: 'клиент просит менеджера', chat_id: '999888777' }),
);
check(
  'ключи: лишний ключ отклонён (.strict)',
  !sneakyChat.ok && sneakyChat.error.includes('Лишние поля') && sneakyChat.error.includes('chat_id'),
  sneakyChat.ok ? 'accepted' : sneakyChat.error,
);
check(
  'ключи: лишний ключ попал в extraKeys',
  !sneakyChat.ok && sneakyChat.extraKeys.includes('chat_id'),
  JSON.stringify(sneakyChat.extraKeys),
);
check(
  'ключи: известное поле попало в fields',
  !sneakyChat.ok && sneakyChat.fields.includes('reason'),
  JSON.stringify(sneakyChat.fields),
);

// Ключ с управляющим символом: схема его отвергла. В журнале он не должен
// выдавать себя ни за известное поле, ни за «обычный» лишний ключ — такие ключи
// считаются отдельно (`oddKeys`), иначе непонятно, почему отказ случился.
const noisyKey = validateToolCall(
  'book_appointment',
  `{"name":"Нино","phone":"${PHONE}","date":"2026-11-05","time":"14:00","service":"чистка","comment\\u0000":"x"}`,
);
check(
  'ключи: отказ по управляющему символу виден счётчиком oddKeys',
  !noisyKey.ok && noisyKey.extraKeys.length === 0 && noisyKey.oddKeys === 1,
  `${JSON.stringify(noisyKey.extraKeys)}/${noisyKey.oddKeys}`,
);
check(
  'ключи: oddKeys доходит до журнала',
  toolCallAuditEvent(noisyKey).details?.oddKeys === 1,
  JSON.stringify(toolCallAuditEvent(noisyKey).details),
);

// Телефон в имени ключа не должен попадать в журнал: такие ключи считаются.
const phoneKey = validateToolCall(
  'book_appointment',
  JSON.stringify({ ...goodBook, '+995555112233': 'x' }),
);
check(
  'ключи: нестандартный ключ не пишется поимённо',
  !phoneKey.ok && phoneKey.extraKeys.length === 0 && phoneKey.oddKeys === 1,
  `${JSON.stringify(phoneKey.extraKeys)}/${phoneKey.oddKeys}`,
);
check(
  'ключи: телефон из имени ключа не попадает в журнал',
  !JSON.stringify(toolCallAuditEvent(phoneKey)).includes('9955'),
);

// ── 4. Валидный вызов проходит и нормализуется ──────────────────────────────

const accepted = validateToolCall('book_appointment', JSON.stringify({ ...goodBook, name: '  Нино  ' }));
check('принято: валидный вызов разрешён', accepted.ok, accepted.ok ? '' : accepted.error);
check(
  'принято: значения нормализованы trim-ом',
  accepted.ok && accepted.args.name === NAME,
  accepted.ok ? String(accepted.args.name) : '',
);
check(
  'принято: имена полей доступны аудиту',
  accepted.ok && accepted.fields.includes('phone') && accepted.extraKeys.length === 0,
  JSON.stringify(accepted.ok ? accepted.fields : []),
);
check('принято: объект вместо JSON-строки тоже работает (Canvas, тесты)', validateToolCall('book_appointment', { ...goodBook }).ok);

const nullOptionals = validateToolCall(
  'book_slot',
  JSON.stringify({
    service: 'дегустация',
    date: '2026-11-06',
    time: '18:00',
    name: NAME,
    phone: PHONE,
    resource: null,
    notes: null,
  }),
);
check('принято: null в необязательных полях допустим', nullOptionals.ok, nullOptionals.ok ? '' : nullOptionals.error);
check('принято: null превращён в пустую строку', nullOptionals.ok && nullOptionals.args.notes === '');

const emptyReason = validateToolCall('transfer_to_human', JSON.stringify({}));
check('принято: transfer_to_human без причины не блокируется', emptyReason.ok, emptyReason.ok ? '' : emptyReason.error);

// ── 5. Предохранитель HITL ──────────────────────────────────────────────────

// Политика вправе отклонить испорченный вызов, но спасатель обязан достать
// причину, а цикл — позвать менеджера. Иначе последний раунд теряет эскалацию.
const salvagedFromExtraKey = salvageEscalationReason(JSON.stringify({ reason: 'хочет человека', chat_id: '1' }));
check(
  'HITL: причина вытаскивается из отклонённых аргументов',
  salvagedFromExtraKey === 'хочет человека',
  salvagedFromExtraKey,
);
check('HITL: битый JSON не даёт причины — цикл подставит текст клиента', salvageEscalationReason('{"reason": ') === '');
check('HITL: массив аргументов не даёт причины', salvageEscalationReason('[]') === '');
check('HITL: пустой объект не даёт причины', salvageEscalationReason('{}') === '');
check('HITL: слишком длинная причина обрезается до 300', salvageEscalationReason(JSON.stringify({ reason: 'я'.repeat(400) })).length === 300);
check('HITL: нестроковая причина игнорируется', salvageEscalationReason(JSON.stringify({ reason: 42 })) === '');

// ── 6. Семантика остаётся у агента ──────────────────────────────────────────

const tomorrow = validateToolCall('book_appointment', JSON.stringify({ ...goodBook, date: 'завтра' }));
check('границы: «завтра» проходит проверку формы', tomorrow.ok, tomorrow.ok ? '' : tomorrow.error);
if (tomorrow.ok) {
  const semantic = appointmentFromArgs(tomorrow.args);
  check(
    'границы: «завтра» отвергается прежним текстом про YYYY-MM-DD',
    semantic.ok === false && /YYYY-MM-DD/.test(semantic.error),
    semantic.ok ? 'accepted' : semantic.error,
  );
}

const bookedSlot = validateToolCall('book_appointment', JSON.stringify(goodBook));
if (bookedSlot.ok) {
  const outsideGrid = appointmentFromArgs(bookedSlot.args, {
    days: [{ date: '2026-11-05', slots: ['09:00', '10:00'] }],
  });
  check(
    'границы: слот вне сетки отвергается валидатором, а не политикой',
    outsideGrid.ok === false && /занято|вне рабочих/.test(outsideGrid.error),
    outsideGrid.ok ? 'accepted' : outsideGrid.error,
  );
}

// ── 7. Аудит ────────────────────────────────────────────────────────────────

const okEvent = toolCallAuditEvent(accepted, { mode: 'booking', round: 1 });
check('аудит: action = tool_call', okEvent.action === 'tool_call', okEvent.action);
check('аудит: actor = system', okEvent.actor === 'system', okEvent.actor);
check('аудит: entityType = tool', okEvent.entityType === 'tool', String(okEvent.entityType));
check('аудит: entityId = имя инструмента', okEvent.entityId === 'book_appointment', String(okEvent.entityId));
check(
  'аудит: успех помечен ok и без причины отказа',
  okEvent.details?.ok === true && okEvent.details?.rejection === undefined,
  JSON.stringify(okEvent.details),
);
check(
  'аудит: сценарий и раунд попали в журнал',
  okEvent.details?.mode === 'booking' && okEvent.details?.round === 1,
  JSON.stringify(okEvent.details),
);

const failEvent = toolCallAuditEvent(sneakyChat, { mode: 'booking' });
check(
  'аудит: отказ помечен ok:false и причиной',
  failEvent.details?.ok === false && failEvent.details?.rejection === 'invalid_arguments',
  JSON.stringify(failEvent.details),
);
check(
  'аудит: лишние ключи видны администратору',
  Array.isArray(failEvent.details?.extraKeys) && (failEvent.details?.extraKeys as string[]).includes('chat_id'),
  JSON.stringify(failEvent.details?.extraKeys),
);
check(
  'аудит: вместо текста ошибки пишется только её длина',
  typeof failEvent.details?.errorChars === 'number' && failEvent.details?.error === undefined,
  String(failEvent.details?.errorChars),
);

const unknownEvent = toolCallAuditEvent(unknown);
check(
  'аудит: неизвестное имя пишется в entityId, причина — unknown_tool',
  unknownEvent.entityId === 'charge_card' && unknownEvent.details?.rejection === 'unknown_tool',
  `${String(unknownEvent.entityId)}/${String(unknownEvent.details?.rejection)}`,
);

const okJson = JSON.stringify(okEvent);
const failJson = JSON.stringify(failEvent);
check(
  'аудит: телефон и имя клиента не попадают в журнал',
  !okJson.includes('555') && !okJson.includes(NAME) && !failJson.includes('999888777'),
  okJson.slice(0, 120),
);
check(
  'аудит: в журнале только имена полей',
  Array.isArray(okEvent.details?.fields) && (okEvent.details?.fields as string[]).includes('service'),
  JSON.stringify(okEvent.details?.fields),
);

let auditThrew = false;
try {
  await recordToolCall(accepted, { mode: 'booking', round: 0 });
  await recordToolCall(sneakyChat, { mode: 'booking', round: 0 });
  await recordToolCall(phoneKey, { mode: 'booking', round: 0 });
} catch {
  auditThrew = true;
}
check('аудит: запись не бросает исключение без Supabase', !auditThrew);

// ── 8. Интеграция: предохранитель HITL внутри цикла ─────────────────────────
//
// Самый важный тест файла. На HEAD вызов transfer_to_human срабатывал при любых
// аргументах (parseArguments отдавал `{}` на битом JSON, лишние ключи не
// проверялись). Строгая схема это отсекает, и без предохранителя в runToolLoop
// последний раунд цикла заканчивался бы «оставьте контакт» — менеджер так и не
// узнал бы, что его позвали. Модель подменяется тем же приёмом, что в
// tests/widget-booking-slots.test.mts: подмена globalThis.fetch.

const realFetch = globalThis.fetch;
let scriptedArgs = '';
let modelCalls = 0;

globalThis.fetch = (async (input: string | URL | Request) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
  if (!url.includes('openrouter.ai')) throw new Error(`unexpected fetch: ${url}`);

  modelCalls += 1;
  return new Response(
    JSON.stringify({
      id: 'chatcmpl-test',
      object: 'chat.completion',
      created: 1,
      model: 'test-model',
      choices: [
        {
          index: 0,
          message: {
            role: 'assistant',
            content: null,
            // Именно сырая строка: битый JSON и массив схема обязана увидеть как есть.
            tool_calls: [
              {
                id: `call_${modelCalls}`,
                type: 'function',
                function: { name: 'transfer_to_human', arguments: scriptedArgs },
              },
            ],
          },
          finish_reason: 'tool_calls',
        },
      ],
      usage: { prompt_tokens: 10, completion_tokens: 10, total_tokens: 20 },
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } },
  );
}) as typeof fetch;

async function escalationFor(rawArgs: string) {
  scriptedArgs = rawArgs;
  modelCalls = 0;
  const reasons: string[] = [];
  const outcome = await runWidgetAgent(
    {
      name: 'Dental House',
      knowledge: 'Клиника в Тбилиси. Услуги: чистка, лечение кариеса.',
      message: 'Позовите администратора, пожалуйста',
      history: [],
      mode: 'booking',
      onBookAppointment: async () => ({ ok: true }),
      onTransferToHuman: async (reason: string) => {
        reasons.push(reason);
      },
    },
    'sk-or-test',
  );
  return { outcome, reasons };
}

const brokenTransfer = await escalationFor('{"reason": ');
check(
  'HITL-интеграция: битый JSON не отменяет перевод на менеджера',
  brokenTransfer.outcome.type === 'human_escalation' && brokenTransfer.reasons.length === 1,
  brokenTransfer.outcome.type,
);
check(
  'HITL-интеграция: при битом JSON причиной становится текст клиента',
  brokenTransfer.reasons[0]?.includes('Позовите администратора') === true,
  brokenTransfer.reasons[0],
);

const arrayTransfer = await escalationFor('[]');
check(
  'HITL-интеграция: массив вместо объекта не отменяет перевод',
  arrayTransfer.outcome.type === 'human_escalation' && arrayTransfer.reasons.length === 1,
  arrayTransfer.outcome.type,
);

const extraKeyTransfer = await escalationFor('{"reason":"хочет человека","chat_id":"999888777"}');
check(
  'HITL-интеграция: лишний ключ не отменяет перевод',
  extraKeyTransfer.outcome.type === 'human_escalation' && extraKeyTransfer.reasons.length === 1,
  extraKeyTransfer.outcome.type,
);
check(
  'HITL-интеграция: причина из отклонённых аргументов не теряется',
  extraKeyTransfer.reasons[0]?.includes('хочет человека') === true,
  extraKeyTransfer.reasons[0],
);
check(
  'HITL-интеграция: лишний ключ не попадает в причину',
  extraKeyTransfer.reasons[0]?.includes('999888777') !== true,
);

globalThis.fetch = realFetch;

// ── 9. Контракт внедрения ───────────────────────────────────────────────────

// Политика бесполезна, если цикл её не зовёт. Тест читает исходник (как
// widget-version.test.mts): дешёвая защита от отката правки.
const agentSource = readFileSync(join(process.cwd(), 'lib', 'widget-agent.ts'), 'utf8');
check(
  'внедрение: цикл передаёт аргументы через validateToolCall',
  /validateToolCall\(call\.function\.name, call\.function\.arguments\)/.test(agentSource),
);
check(
  'внедрение: решение политики пишется в аудит',
  /void recordToolCall\(decision, \{ mode, round \}\)/.test(agentSource),
);
check(
  'внедрение: отказ политики возвращается модели как role: tool',
  /role: 'tool', tool_call_id: call\.id, content: decision\.error/.test(agentSource),
);
check(
  'внедрение: отклонённый transfer_to_human всё равно зовёт менеджера',
  /call\.function\.name === 'transfer_to_human'[\s\S]{0,400}salvageEscalationReason/.test(agentSource),
);
check(
  'внедрение: схему аргументов цикл больше не разбирает сам',
  !/parseToolArgs\(/.test(agentSource),
);
check(
  'внедрение: лимиты полей объявлены модели в JSON Schema инструментов',
  (agentSource.match(/maxLength:/g) || []).length >= 6,
  String((agentSource.match(/maxLength:/g) || []).length),
);

// ── Итог ────────────────────────────────────────────────────────────────────

console.log(`\npass=${pass} fail=${fail}`);
process.exit(fail === 0 ? 0 : 1);
