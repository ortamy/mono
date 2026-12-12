import { createHash, timingSafeEqual } from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';

import {
  buildDigestGapMessage,
  buildIncidentMessage,
  buildRecoveryMessage,
  buildWatchdogReplyMarkup,
  buildWatchdogStatus,
  deriveRecoveries,
  hoursSinceLastDigest,
  listWatchdogIncidentMarks,
  markWatchdogIncident,
  markWatchdogRecovered,
  markWatchdogSent,
  shouldSendIncident,
  watchdogAlreadySentToday,
  WATCHDOG_DIGEST_GAP_HOURS,
  type WatchdogIncident,
} from '@/lib/admin/watchdog';
import { sendTelegram, type TelegramResult } from '@/lib/telegram';
import { tbilisiDateKey } from '@/lib/widget-metrics';

/**
 * POST /api/cron/watchdog — алерты Watchdog в Telegram.
 *
 * Два режима, потому что у них разная цена опоздания:
 *   • `digest` (по умолчанию) — ежедневная сводка в 09:00 по Тбилиси, один
 *     раз в сутки и с идемпотентностью по дате. Спокойный день тоже
 *     сообщается: тишина не должна означать «алерт сломался».
 *   • `incidents` — тик каждые 15 минут: только новые или ухудшившиеся красные
 *     события (провайдер без баланса, агент без результата). Повтор одного
 *     инцидента — не чаще `WATCHDOG_INCIDENT_REPEAT_HOURS` (4 ч).
 *
 * Каналы разделены, чтобы не терять важное в потоке:
 *   • инциденты → основной чат (`TELEGRAM_CHAT_ID`): их читают сразу;
 *   • плановые сводки и восстановления → `TELEGRAM_DIGEST_CHAT_ID`, если задан:
 *     рутина не конкурирует с аварией за внимание;
 *   • красные инциденты дублируются основателю (`TELEGRAM_FOUNDER_CHAT_ID`).
 *
 * Причина важнее следствия: если провайдер лежит, инциденты агентов не
 * отправляются отдельно — иначе один сломанный LLM превращается в поток
 * «агент X без результата» каждые 4 часа (в проде: 132 сообщения за 30 дней).
 *
 * Вызывается внешним cron (GitHub Actions) с заголовком `x-cron-secret`.
 * Секрет обязателен: без него роут ответил бы 503 (fail-closed), иначе любой
 * желающий мог бы дёргать чат админа.
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

function safeEqual(left: string, right: string): boolean {
  const a = createHash('sha256').update(left, 'utf8').digest();
  const b = createHash('sha256').update(right, 'utf8').digest();
  return timingSafeEqual(a, b);
}

/** Куда уходит плановая сводка: отдельный чат, если оператор его задал. */
function digestChat(): string | undefined {
  return process.env.TELEGRAM_DIGEST_CHAT_ID?.trim() || undefined;
}

/**
 * Отправить в основной чат и, для критического, продублировать основателю.
 *
 * Ошибка основателя не валит запуск: сообщение уже доставлено дежурному,
 * а второй чат — усилитель, не канал истины.
 */
async function deliver(
  text: string,
  replyMarkup: Record<string, unknown> | undefined,
  options: { founder: boolean; chat?: string },
): Promise<TelegramResult> {
  const primary = await sendTelegram(
    text,
    options.chat,
    replyMarkup ? { replyMarkup } : {},
  );
  if (!primary.ok) return primary;

  const founderChat = process.env.TELEGRAM_FOUNDER_CHAT_ID?.trim();
  const adminChat = process.env.TELEGRAM_CHAT_ID?.trim();
  if (options.founder && founderChat && founderChat !== adminChat) {
    const copy = await sendTelegram(text, founderChat, replyMarkup ? { replyMarkup } : {});
    if (!copy.ok) console.warn('[cron/watchdog] founder telegram failed:', copy.error);
  }
  return primary;
}

export async function POST(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return NextResponse.json(
      { ok: false, error: 'Watchdog не настроен: задайте CRON_SECRET' },
      { status: 503 },
    );
  }

  const provided = request.headers.get('x-cron-secret') || '';
  if (!provided || !safeEqual(provided, secret)) {
    return NextResponse.json({ ok: false, error: 'Нет доступа' }, { status: 403 });
  }

  // Тело необязательно: `curl --data '{}'` из workflow и ручной вызов без тела
  // должны вести себя одинаково.
  const body = (await request.json().catch(() => null)) as {
    force?: unknown;
    mode?: unknown;
  } | null;
  const force = body?.force === true;
  const mode = body?.mode === 'incidents' ? 'incidents' : 'digest';
  const now = new Date();
  const dateKey = tbilisiDateKey(now);

  try {
    if (mode === 'incidents') {
      const watchdog = await buildWatchdogStatus(now);
      const marks = await listWatchdogIncidentMarks();
      const due = watchdog.incidents.filter((incident) =>
        shouldSendIncident(incident, marks.get(incident.key), now),
      );
      // Восстановление — такая же новость, как инцидент: пришло раньше утра.
      const recoveries = deriveRecoveries(marks, watchdog, now);

      /**
       * Провайдер лежит — следствия не дублируем.
       *
       * Агенты без результата почти всегда означают «LLM не отвечает»; отдельное
       * сообщение на каждого агента каждые 4 часа — это один и тот же факт,
       * повторённый трижды. Причина уходит оператору, агенты ждут утреннего
       * дайджеста (там они видны с пометкой «не запускался»).
       */
      const providerDown = watchdog.incidents.some((incident) =>
        incident.key.startsWith('llm:'),
      );
      const suppressed = providerDown
        ? due.filter((incident) => incident.key.startsWith('agent:')).map((incident) => incident.key)
        : [];
      const dueToSend = due.filter((incident) => !suppressed.includes(incident.key));

      /**
       * Пропущенный дайджест важнее любого одиночного инцидента: если суточный
       * запуск не состоялся, «всё спокойно» в чате — это молчание мониторинга,
       * а не состояние системы.
       */
      const digestGap = await hoursSinceLastDigest(now);
      const digestAlarm: WatchdogIncident | null =
        digestGap !== null && digestGap >= WATCHDOG_DIGEST_GAP_HOURS
          ? {
              key: 'digest:missing',
              checkId: 'critical-errors',
              severity: 'red',
              title: `Дайджест не приходил ${Math.round(digestGap)} ч`,
              hint: 'Проверьте GitHub Actions → watchdog и секрет CRON_SECRET.',
            }
          : null;
      const alarmDue =
        digestAlarm && shouldSendIncident(digestAlarm, marks.get(digestAlarm.key), now)
          ? digestAlarm
          : null;

      if (dueToSend.length === 0 && recoveries.length === 0 && alarmDue === null) {
        return NextResponse.json({
          ok: true,
          mode,
          skipped: watchdog.incidents.length === 0 ? 'no-incidents' : 'already-alerted',
          suppressed,
          date: dateKey,
        });
      }

      const sentKeys: string[] = [];
      const toSend = alarmDue ? [alarmDue, ...dueToSend] : dueToSend;
      for (const incident of toSend) {
        const text =
          incident.key === 'digest:missing'
            ? buildDigestGapMessage(digestGap ?? 0, now, watchdog.adminUrl)
            : buildIncidentMessage(incident, now, watchdog.adminUrl);
        const markup = buildWatchdogReplyMarkup(watchdog.providers, watchdog.adminUrl);
        const sent = await deliver(text, markup, { founder: incident.severity === 'red' });
        if (!sent.ok) {
          // Не помечаем инцидент: следующий тик попробует снова.
          console.warn('[cron/watchdog] incident telegram failed:', sent.error);
          return NextResponse.json(
            { ok: false, error: sent.error ?? 'telegram failed', date: dateKey, sent: sentKeys },
            { status: 502 },
          );
        }
        await markWatchdogIncident(incident, dateKey, now);
        sentKeys.push(incident.key);
      }

      const recoveredKeys: string[] = [];
      for (const recovery of recoveries) {
        const text = buildRecoveryMessage(recovery, now, watchdog.adminUrl);
        // Восстановление не будит основателя: это успокаивающая новость,
        // а не действие, которое требует человека. И идёт в плановый канал.
        const sent = await deliver(text, undefined, { founder: false, chat: digestChat() });
        if (!sent.ok) {
          console.warn('[cron/watchdog] recovery telegram failed:', sent.error);
          break;
        }
        await markWatchdogRecovered(recovery, now);
        recoveredKeys.push(recovery.key);
      }

      return NextResponse.json({
        ok: true,
        mode,
        date: dateKey,
        sent: sentKeys,
        recovered: recoveredKeys,
        suppressed,
        digestGapHours: digestGap === null ? null : Math.round(digestGap * 10) / 10,
      });
    }

    if (!force && (await watchdogAlreadySentToday(dateKey))) {
      return NextResponse.json({ ok: true, skipped: 'already-sent', date: dateKey });
    }

    const watchdog = await buildWatchdogStatus(now);
    // Кнопки — только для упавших провайдеров: «пополнить» у здорового
    // провайдера было бы шумом, а не действием.
    const replyMarkup = buildWatchdogReplyMarkup(watchdog.providers, watchdog.adminUrl);
    const sent = await deliver(watchdog.message, replyMarkup, {
      founder: watchdog.status === 'red',
      chat: digestChat(),
    });

    if (!sent.ok) {
      // День не помечаем: следующий запуск попробует отправить снова. Иначе
      // ошибка Telegram означала бы «алерта не было и не будет».
      console.warn('[cron/watchdog] telegram failed:', sent.error);
      return NextResponse.json(
        { ok: false, error: sent.error ?? 'telegram failed', date: dateKey },
        { status: 502 },
      );
    }

    await markWatchdogSent(watchdog);

    return NextResponse.json({
      ok: true,
      mode,
      date: dateKey,
      status: watchdog.status,
      items: watchdog.items.map((item) => ({ id: item.id, severity: item.severity })),
      providers: watchdog.providers
        .filter((provider) => provider.configured)
        .map((provider) => ({ id: provider.provider, state: provider.state })),
      downtime: watchdog.downtime.filter((entry) => entry.state !== 'ok').length,
      incidents: watchdog.incidents.length,
      warnings: watchdog.warnings,
      messageId: sent.messageId ?? null,
    });
  } catch (error) {
    console.warn(
      '[cron/watchdog] failed:',
      error instanceof Error ? error.message.slice(0, 240) : error,
    );
    return NextResponse.json({ ok: false, error: 'Watchdog упал' }, { status: 500 });
  }
}
