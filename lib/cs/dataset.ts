import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { clamp, round } from './hash';
import {
  attendanceSchema,
  clientSchema,
  historyOutcomeSchema,
  seatSchema,
  type AttendanceRecord,
  type Client,
  type ClientMetrics,
  type Driver,
  type HealthBand,
  type HistoryOutcome,
  type Portfolio,
  type Seat,
} from './types';

/**
 * Dataset loading and portfolio analytics.
 *
 * The mock portfolio is the officer's only source of truth. Everything the
 * officer says about a client must be derivable from these files: the model
 * never sees a record it cannot cite, and every number in a plan can be traced
 * back to `clients.json` / `seats.json` / `attendance.json`.
 *
 * Reference date. The mock data ends on 2026-10-26, so the officer runs with a
 * fixed `asOf` of 2026-11-01 unless `--as-of` is passed. Using `new Date()`
 * would silently make the portfolio look stale months later.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
export const DEFAULT_AS_OF = '2026-11-01T00:00:00.000Z';

export interface Dataset {
  clients: Client[];
  seats: Seat[];
  attendance: AttendanceRecord[];
  history: HistoryOutcome[];
  weeks: string[];
  dir: string;
}

export function resolveCsDir(dir?: string): string {
  return dir ?? process.env.MONO_CS_STORE_DIR ?? join(process.cwd(), 'data/cs');
}

export function resolveAsOf(input?: string): Date {
  const raw = input ?? process.env.CS_AS_OF ?? DEFAULT_AS_OF;
  const parsed = new Date(raw);
  if (!Number.isFinite(parsed.getTime())) {
    throw new Error(`Invalid --as-of value: ${raw}. Expected an ISO date.`);
  }
  return parsed;
}

function readArray<T>(
  file: string,
  schema: { safeParse: (value: unknown) => { success: true; data: T } | { success: false; error: { message: string } } },
  label: string,
): T[] {
  if (!existsSync(file)) {
    throw new Error(
      `Missing ${label} at ${file}. Run \`npm run cs:seed\` to generate the mock portfolio.`,
    );
  }
  const parsed: unknown = JSON.parse(readFileSync(file, 'utf8'));
  if (!Array.isArray(parsed)) throw new Error(`${label} must be a JSON array`);
  return parsed.map((row, index) => {
    const result = schema.safeParse(row);
    if (!result.success) {
      throw new Error(`${label}[${index}] is invalid: ${result.error.message}`);
    }
    return result.data;
  });
}

export function loadDataset(dir?: string): Dataset {
  const root = resolveCsDir(dir);
  const clients = readArray(join(root, 'clients.json'), clientSchema, 'clients.json');
  const seats = readArray(join(root, 'seats.json'), seatSchema, 'seats.json');
  const attendance = readArray(join(root, 'attendance.json'), attendanceSchema, 'attendance.json');
  const historyPath = join(root, 'history.json');
  const history = existsSync(historyPath)
    ? readArray(historyPath, historyOutcomeSchema, 'history.json')
    : [];

  const clientIds = new Set(clients.map((client) => client.id));
  const seatIds = new Set(seats.map((seat) => seat.id));
  for (const seat of seats) {
    if (!clientIds.has(seat.clientId)) {
      throw new Error(`seat ${seat.id} points at unknown client ${seat.clientId}`);
    }
  }
  for (const record of attendance) {
    if (!seatIds.has(record.seatId)) {
      throw new Error(`attendance points at unknown seat ${record.seatId}`);
    }
    if (record.attended > record.scheduled) {
      throw new Error(`attendance for ${record.seatId} has attended > scheduled`);
    }
  }

  const weeks = Array.from(new Set(attendance.map((record) => record.weekStart))).sort();
  return { clients, seats, attendance, history, weeks, dir: root };
}

/* -------------------------------------------------------------------------- */
/* Analytics                                                                   */
/* -------------------------------------------------------------------------- */

function mean(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((total, value) => total + value, 0) / values.length;
}

function ratioOf(records: AttendanceRecord[]): number | null {
  const scheduled = records.reduce((total, record) => total + record.scheduled, 0);
  if (scheduled === 0) return null;
  return records.reduce((total, record) => total + record.attended, 0) / scheduled;
}

function daysBetween(later: Date, earlierIso: string): number {
  const earlier = Date.parse(earlierIso);
  if (!Number.isFinite(earlier)) return 0;
  return Math.ceil((later.getTime() - earlier) / DAY_MS);
}

/** Days until a future date; negative means the date has already passed. */
function daysUntil(laterIso: string, asOf: Date): number {
  const later = Date.parse(laterIso);
  if (!Number.isFinite(later)) return 0;
  return Math.ceil((later - asOf.getTime()) / DAY_MS);
}

function healthOf(riskScore: number): HealthBand {
  if (riskScore >= 70) return 'critical';
  if (riskScore >= 50) return 'at-risk';
  if (riskScore >= 30) return 'watch';
  return 'healthy';
}

function causeOf(input: {
  riskScore: number;
  avgAttendancePct: number;
  attendanceDeltaPp: number;
  idleSeatPct: number;
  onboardingGapPct: number;
  invoiceStatus: Client['invoiceStatus'];
  renewalInDays: number;
}): ClientMetrics['cause'] {
  const expansionReady =
    input.riskScore < 25 &&
    input.avgAttendancePct >= 75 &&
    input.idleSeatPct === 0 &&
    input.onboardingGapPct === 0 &&
    input.invoiceStatus === 'paid' &&
    input.renewalInDays > 60;

  if (expansionReady) return 'expansion';
  if (input.invoiceStatus === 'overdue') return 'billing_risk';
  if (input.onboardingGapPct >= 20) return 'onboarding_gap';
  if (input.attendanceDeltaPp <= -10 || input.avgAttendancePct < 60) return 'attendance_decline';
  if (input.idleSeatPct >= 30) return 'seat_idle';
  if (input.renewalInDays <= 45 && input.riskScore >= 30) return 'renewal_risk';
  return 'attendance_decline';
}

export function analyseClient(
  client: Client,
  seats: Seat[],
  attendance: AttendanceRecord[],
  weeks: string[],
  asOf: Date,
): ClientMetrics {
  const recentWeeks = weeks.slice(-4);
  const previousWeeks = weeks.slice(-8, -4);
  const recentSet = new Set(recentWeeks);
  const previousSet = new Set(previousWeeks);

  const bySeat = new Map<string, AttendanceRecord[]>();
  for (const record of attendance) {
    if (!recentSet.has(record.weekStart) && !previousSet.has(record.weekStart)) continue;
    const list = bySeat.get(record.seatId);
    if (list) list.push(record);
    else bySeat.set(record.seatId, [record]);
  }

  const seatRatios: { seat: Seat; recent: number | null; previous: number | null }[] = seats.map(
    (seat) => {
      const records = bySeat.get(seat.id) ?? [];
      return {
        seat,
        recent: ratioOf(records.filter((record) => recentSet.has(record.weekStart))),
        previous: ratioOf(records.filter((record) => previousSet.has(record.weekStart))),
      };
    },
  );

  // Churned seats are excluded from the attendance average: their zeros describe
  // a closed seat, not a behavior change in a live team.
  const liveRatios = seatRatios
    .filter((row) => row.seat.status !== 'churned' && row.recent !== null)
    .map((row) => row.recent as number);
  const previousRatios = seatRatios
    .filter((row) => row.seat.status !== 'churned' && row.previous !== null)
    .map((row) => row.previous as number);

  const avgAttendancePct = round(mean(liveRatios) * 100);
  const prevAttendancePct = round(mean(previousRatios) * 100);
  const attendanceDeltaPp = round(avgAttendancePct - prevAttendancePct);

  const idleDays = 21;
  const idleSeats = seatRatios.filter((row) => {
    if (row.seat.status !== 'active') return true;
    if (row.seat.lastActiveAt) {
      const inactiveDays = daysBetween(asOf, row.seat.lastActiveAt);
      if (inactiveDays >= idleDays) return true;
    }
    return row.recent !== null && row.recent < 0.4;
  });

  const seatsTotal = seats.length;
  const seatsActive = seats.filter((seat) => seat.status === 'active').length;
  const idleSeatPct = seatsTotal > 0 ? round((idleSeats.length / seatsTotal) * 100) : 0;
  const onboardingGapPct =
    seatsTotal > 0
      ? round((seats.filter((seat) => !seat.onboardingComplete).length / seatsTotal) * 100)
      : 0;

  const renewalInDays = daysUntil(client.renewalDate, asOf);

  const attendancePoints = (clamp(0.8 - avgAttendancePct / 100, 0, 0.8) / 0.8) * 40;
  const trendPoints = clamp(Math.max(0, -attendanceDeltaPp) / 25, 0, 1) * 25;
  const idlePoints = (idleSeatPct / 100) * 20;
  const onboardingPoints = (onboardingGapPct / 100) * 5;
  const renewalPoints =
    renewalInDays <= 45 ? clamp((45 - Math.max(0, renewalInDays)) / 45, 0, 1) * 10 : 0;  const billingPoints =
    client.invoiceStatus === 'overdue' ? 12 : client.invoiceStatus === 'open' ? 4 : 0;

  const riskScore = Math.round(
    clamp(
      attendancePoints + trendPoints + idlePoints + onboardingPoints + renewalPoints + billingPoints,
      0,
      100,
    ),
  );

  const cause = causeOf({
    riskScore,
    avgAttendancePct,
    attendanceDeltaPp,
    idleSeatPct,
    onboardingGapPct,
    invoiceStatus: client.invoiceStatus,
    renewalInDays,
  });

  const drivers: Driver[] = [
    {
      signal: 'attendance',
      value: `${avgAttendancePct}% last 4 weeks`,
      points: Math.round(attendancePoints),
    },
    {
      signal: 'attendance trend',
      value: `${attendanceDeltaPp >= 0 ? '+' : ''}${attendanceDeltaPp}pp vs previous 4 weeks`,
      points: Math.round(trendPoints),
    },
    {
      signal: 'idle seats',
      value: `${idleSeats.length} of ${seatsTotal} seats`,
      points: Math.round(idlePoints),
    },
    {
      signal: 'onboarding',
      value: `${onboardingGapPct}% of seats incomplete`,
      points: Math.round(onboardingPoints),
    },
    {
      signal: 'renewal',
      value: `renewal in ${renewalInDays} days`,
      points: Math.round(renewalPoints),
    },
    {
      signal: 'billing',
      value: `invoice ${client.invoiceStatus}`,
      points: billingPoints,
    },
  ]
    .filter((driver) => driver.points > 0)
    .sort((left, right) => right.points - left.points);

  const evidence: string[] = [
    `Attendance ${avgAttendancePct}% over the last 4 weeks (${attendanceDeltaPp >= 0 ? '+' : ''}${attendanceDeltaPp}pp vs the previous 4 weeks).`,
    `${seatsActive} of ${seatsTotal} seats active; ${idleSeats.length} idle (${idleSeatPct}%).`,
    `Onboarding incomplete for ${seats.filter((seat) => !seat.onboardingComplete).length} of ${seatsTotal} seats (${onboardingGapPct}%).`,
    `Renewal in ${renewalInDays} days (${client.renewalDate.slice(0, 10)}); invoice ${client.invoiceStatus}.`,
    `MRR $${client.mrrUsd}/month; segment ${client.segment}; plan ${client.plan}.`,
  ];

  const riskySeats = [...seatRatios]
    .sort((left, right) => {
      const rank = (row: (typeof seatRatios)[number]) =>
        row.seat.status === 'churned' ? 0 : row.seat.status === 'paused' ? 1 : 2;
      const rankDelta = rank(left) - rank(right);
      if (rankDelta !== 0) return rankDelta;
      return (left.recent ?? 0) - (right.recent ?? 0);
    })
    .slice(0, 3)
    .map((row) => row.seat.id);

  return {
    clientId: client.id,
    clientName: client.name,
    segment: client.segment,
    plan: client.plan,
    mrrUsd: client.mrrUsd,
    csm: client.csm,
    invoiceStatus: client.invoiceStatus,
    renewalDate: client.renewalDate.slice(0, 10),
    renewalInDays,
    seatsTotal,
    seatsActive,
    seatsIdle: idleSeats.length,
    avgAttendancePct,
    prevAttendancePct,
    attendanceDeltaPp,
    idleSeatPct,
    onboardingGapPct,
    riskScore,
    health: healthOf(riskScore),
    cause,
    drivers,
    evidence,
    seatIds: riskySeats,
  };
}

export function analysePortfolio(dataset: Dataset, asOf: Date): Portfolio {
  const seatsByClient = new Map<string, Seat[]>();
  for (const seat of dataset.seats) {
    const list = seatsByClient.get(seat.clientId);
    if (list) list.push(seat);
    else seatsByClient.set(seat.clientId, [seat]);
  }

  const attendanceByClient = new Map<string, AttendanceRecord[]>();
  const seatToClient = new Map(dataset.seats.map((seat) => [seat.id, seat.clientId]));
  for (const record of dataset.attendance) {
    const clientId = seatToClient.get(record.seatId);
    if (!clientId) continue;
    const list = attendanceByClient.get(clientId);
    if (list) list.push(record);
    else attendanceByClient.set(clientId, [record]);
  }

  const byHealth: Record<HealthBand, number> = {
    critical: 0,
    'at-risk': 0,
    watch: 0,
    healthy: 0,
  };

  const clients = dataset.clients.map((client) => {
    const metrics = analyseClient(
      client,
      seatsByClient.get(client.id) ?? [],
      attendanceByClient.get(client.id) ?? [],
      dataset.weeks,
      asOf,
    );
    byHealth[metrics.health] += 1;
    return metrics;
  });

  const atRiskMrrUsd = clients
    .filter((client) => client.health === 'critical' || client.health === 'at-risk')
    .reduce((total, client) => total + client.mrrUsd, 0);

  return {
    clients,
    totalClients: clients.length,
    totalSeats: dataset.seats.length,
    mrrUsd: clients.reduce((total, client) => total + client.mrrUsd, 0),
    atRiskMrrUsd,
    byHealth,
  };
}

/* -------------------------------------------------------------------------- */
/* Prompt formatting                                                           */
/* -------------------------------------------------------------------------- */

/** Human-readable facts for the model. Every line is dataset-derived. */
export function formatClientFacts(metrics: ClientMetrics): string {
  return [
    `Client: ${metrics.clientName} (${metrics.segment}, ${metrics.plan} plan, CSM ${metrics.csm})`,
    `MRR: $${metrics.mrrUsd}/month; renewal: ${metrics.renewalDate} (in ${metrics.renewalInDays} days)`,
    `Seats: ${metrics.seatsActive} active of ${metrics.seatsTotal}; ${metrics.seatsIdle} idle (${metrics.idleSeatPct}%)`,
    `Attendance: ${metrics.avgAttendancePct}% last 4 weeks (previous ${metrics.prevAttendancePct}%, change ${metrics.attendanceDeltaPp >= 0 ? '+' : ''}${metrics.attendanceDeltaPp}pp)`,
    `Onboarding incomplete: ${metrics.onboardingGapPct}% of seats`,
    `Invoice: ${metrics.invoiceStatus}`,
    `Risk: ${metrics.riskScore}/100 (${metrics.health}); inferred root cause: ${metrics.cause}`,
  ].join('\n');
}

export function formatPortfolioTable(portfolio: Portfolio): string {
  return portfolio.clients
    .slice()
    .sort((left, right) => right.riskScore - left.riskScore)
    .map(
      (client) =>
        `- ${client.clientName} (${client.segment}): risk ${client.riskScore}/100, attendance ${client.avgAttendancePct}% (${client.attendanceDeltaPp >= 0 ? '+' : ''}${client.attendanceDeltaPp}pp), idle ${client.seatsIdle}/${client.seatsTotal}, renewal in ${client.renewalInDays}d, invoice ${client.invoiceStatus}`,
    )
    .join('\n');
}
