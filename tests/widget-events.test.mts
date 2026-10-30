// Шаг 7: granular-события привязаны к старым event_type без миграции CHECK.
import {
  WIDGET_TRACK_EVENTS,
  widgetEventStageFor,
  widgetEventTypeFor,
  type WidgetTrackEvent,
} from '../lib/widget-events.ts';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

check('events list is not empty', WIDGET_TRACK_EVENTS.length >= 10, String(WIDGET_TRACK_EVENTS.length));
check(
  'all old events kept',
  ['widget_opened', 'booking_started', 'booking_completed'].every((event) =>
    WIDGET_TRACK_EVENTS.includes(event as WidgetTrackEvent),
  ),
);
check(
  'all ui events added',
  ['ui_block_rendered', 'ui_block_error', 'slot_viewed', 'slot_selected', 'pass_viewed', 'pass_action', 'handoff_shown'].every(
    (event) => WIDGET_TRACK_EVENTS.includes(event as WidgetTrackEvent),
  ),
);
check('open maps to open', widgetEventTypeFor('widget_opened') === 'open');
check('booking started maps to booking', widgetEventTypeFor('booking_started') === 'booking');
check('booking completed maps to booking', widgetEventTypeFor('booking_completed') === 'booking');
check('canvas completed maps to booking', widgetEventTypeFor('canvas_completed') === 'booking');
check('pass viewed maps to booking', widgetEventTypeFor('pass_viewed') === 'booking');
check('pass action maps to booking', widgetEventTypeFor('pass_action') === 'booking');
check('ui block maps to message', widgetEventTypeFor('ui_block_rendered') === 'message');
check('ui error maps to message', widgetEventTypeFor('ui_block_error') === 'message');
check('slot viewed maps to message', widgetEventTypeFor('slot_viewed') === 'message');
check('slot selected maps to message', widgetEventTypeFor('slot_selected') === 'message');
check('handoff shown maps to message', widgetEventTypeFor('handoff_shown') === 'message');
check('handoff first reply maps to message', widgetEventTypeFor('handoff_first_reply') === 'message');
check('booking started stage', widgetEventStageFor('booking_started') === 'started');
check('booking completed stage', widgetEventStageFor('booking_completed') === 'completed');
check('canvas completed stage', widgetEventStageFor('canvas_completed') === 'completed');
check('pass has no stage', widgetEventStageFor('pass_viewed') === undefined);

for (const event of WIDGET_TRACK_EVENTS) {
  const type = widgetEventTypeFor(event);
  check(`event ${event} has valid event_type`, type === 'open' || type === 'message' || type === 'booking');
}

console.log(`\npass=${pass} fail=${fail}`);
process.exit(fail === 0 ? 0 : 1);
