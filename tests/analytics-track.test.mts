// Шаг 7: публичный приёмник granular-событий.
//
// Проверяем схему без БД: новое ui-событие принимается, неизвестное — 400,
// пилотный ключ распознаётся. Запись в Supabase в тесте отключена.
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_KEY;
delete process.env.SUPABASE_SERVICE_ROLE_KEY;

const { POST } = await import('../app/api/analytics/track/route.ts');

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

async function track(payload: Record<string, unknown>, ip = '203.0.113.40'): Promise<{ status: number; body: any }> {
  const response = await POST(
    new Request('http://localhost:3000/api/analytics/track/', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-forwarded-for': ip,
      },
      body: JSON.stringify(payload),
    }),
  );
  return { status: response.status, body: await response.json() };
}

const uiEvent = await track({
  api_key: 'sk_demo_dental',
  event: 'ui_block_rendered',
  session_id: 'events-1',
  metadata: { block: 'booking_canvas', version: 1 },
});
check('ui block event accepted', uiEvent.status === 200, String(uiEvent.status));
check('ui block event ok', uiEvent.body?.ok === true);

const passAction = await track({
  api_key: 'sk_demo_dental',
  event: 'pass_action',
  session_id: 'events-1',
  metadata: { action: 'ics', reference: 'DH-ABCDE' },
});
check('pass action accepted', passAction.status === 200, String(passAction.status));

const handoff = await track({
  api_key: 'sk_demo_dental',
  event: 'handoff_shown',
  session_id: 'events-1',
  metadata: { reasonCategory: 'requested' },
});
check('handoff event accepted', handoff.status === 200, String(handoff.status));

const unknown = await track({
  api_key: 'sk_demo_dental',
  event: 'unknown_event',
  session_id: 'events-1',
});
check('unknown event rejected', unknown.status === 400, String(unknown.status));

const badMeta = await track({
  api_key: 'sk_demo_dental',
  event: 'slot_selected',
  metadata: { nested: { bad: true } },
});
check('nested metadata rejected', badMeta.status === 400, String(badMeta.status));

const unknownKey = await track({
  api_key: 'sk_unknown_event_key',
  event: 'ui_block_rendered',
});
check('unknown key returns 200 without writing', unknownKey.status === 200 && unknownKey.body?.ok === false);

console.log(`\npass=${pass} fail=${fail}`);
process.exit(fail === 0 ? 0 : 1);
