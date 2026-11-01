import { join } from 'node:path';

import { analysePortfolio, resolveAsOf, resolveCsDir } from './dataset';
import { clamp, hash01, hashRange, round } from './hash';
import { SKILL_BY_CAUSE } from './skills';
import { simulateOutcome } from './simulator';
import { writeJsonFile } from './store';
import type {
  AttendanceRecord,
  Client,
  HistoryOutcome,
  Seat,
  Segment,
} from './types';

/**
 * Deterministic mock portfolio generator.
 *
 * 40 clients × 5 seats = the requested 200 seat records, plus 10 weeks of
 * attendance per seat. The generator is seeded by ids only, so `npm run cs:seed`
 * produces byte-identical files on every machine. That is what makes the
 * learning loop testable: the same history always produces the same playbook.
 *
 * The data is synthetic. Client names are invented; no real company is implied.
 */

const CLIENTS = 40;
const SEATS_PER_CLIENT = 5;
const WEEKS = 10;
const AS_OF = '2026-11-01T00:00:00.000Z';

const NAMES = [
  'Aster Dental Studio',
  'Northline Physio',
  'Blue Door Dental',
  'Cedar Family Clinic',
  'Harbor Smile Center',
  'Willow Veterinary',
  'Marlow Dental Group',
  'Bright Lane Clinic',
  'Ridgeview Orthodontics',
  'Oak & Vine Wellness',
  'Copperleaf Dental',
  'Ashford Medical Center',
  'Bluebird Pediatrics',
  'Linden Eye Care',
  'Stonegate Dental',
  'Pinecrest Recovery',
  'Silverbrook Clinic',
  'Maple Court Dental',
  'Riverside Physiotherapy',
  'Elm Street Dermatology',
  'Meridian Dental Partners',
  'Atlas Hospitality Group',
  'Coral Bay Hotels',
  'Palm & Stone Resorts',
  'Northwind Stays',
  'Bastion Property Group',
  'Tamar Heights Realty',
  'Vela Boutique Hotels',
  'Crescent Dental Network',
  'Orion Health Partners',
  'Lantern Dental Collective',
  'Sable & Pine Agency',
  'Highline Marketing Studio',
  'Redwood Web Studio',
  'Kestrel Growth Lab',
  'Novus Commerce Group',
  'Vertex Property Partners',
  'Ardent Hospitality',
  'Meridian Care Group',
  'Summit Dental Holdings',
];

const CSMS = ['Nino Beridze', 'Luka Maisuradze', 'Ana Kiknadze'];

function segmentOf(index: number): Segment {
  if (index < 20) return 'smb';
  if (index < 32) return 'mid-market';
  return 'enterprise';
}

function planOf(segment: Segment, seed: string): Client['plan'] {
  if (segment === 'smb') return hash01(`plan:${seed}`) < 0.55 ? 'starter' : 'growth';
  if (segment === 'mid-market') return hash01(`plan:${seed}`) < 0.6 ? 'growth' : 'scale';
  return 'scale';
}

function planPrice(plan: Client['plan']): number {
  if (plan === 'starter') return 149;
  if (plan === 'growth') return 299;
  return 599;
}

function addDays(date: Date, days: number): string {
  return new Date(date.getTime() + days * 24 * 60 * 60 * 1000).toISOString();
}

function mondayOf(date: Date): Date {
  const copy = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const day = copy.getUTCDay();
  const offset = day === 0 ? 6 : day - 1;
  copy.setUTCDate(copy.getUTCDate() - offset);
  return copy;
}

export interface SeedResult {
  dir: string;
  asOf: string;
  clients: Client[];
  seats: Seat[];
  attendance: AttendanceRecord[];
  history: HistoryOutcome[];
  weeks: string[];
}

export function buildMockDataset(asOfInput?: string): Omit<SeedResult, 'dir' | 'asOf'> {
  const asOf = resolveAsOf(asOfInput ?? AS_OF);
  const lastMonday = mondayOf(new Date(asOf.getTime() - 6 * 24 * 60 * 60 * 1000));
  const weekStarts = Array.from({ length: WEEKS }, (_, index) =>
    new Date(lastMonday.getTime() - (WEEKS - 1 - index) * 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
  );

  const clients: Client[] = [];
  const seats: Seat[] = [];

  for (let index = 0; index < CLIENTS; index += 1) {
    const id = `cl_${String(index + 1).padStart(3, '0')}`;
    const segment = segmentOf(index);
    const plan = planOf(segment, id);
    const seed = hash01(`client:${id}`);
    const overdue = [3, 11, 17, 24, 31, 37].includes(index);
    const open = [6, 14, 22, 28, 35, 39].includes(index);
    const renewalDays = [12, 19, 27, 38, 44, 52, 61, 78, 96, 120][index % 10];
    const onboardingComplete = ![5, 13, 21, 30].includes(index) && seed > 0.08;

    clients.push({
      id,
      name: NAMES[index] ?? `Client ${index + 1}`,
      segment,
      plan,
      mrrUsd: planPrice(plan) + hashRange(`mrr:${id}`, 0, 60),
      seatCount: SEATS_PER_CLIENT,
      renewalDate: addDays(asOf, renewalDays).slice(0, 10),
      startedAt: addDays(asOf, -hashRange(`started:${id}`, 120, 700)).slice(0, 10),
      csm: CSMS[index % CSMS.length],
      invoiceStatus: overdue ? 'overdue' : open ? 'open' : 'paid',
      onboardingComplete,
    });

    const statusRoll = hash01(`status:${id}`);
    for (let seatIndex = 0; seatIndex < SEATS_PER_CLIENT; seatIndex += 1) {
      const seatId = `seat_${String(index * SEATS_PER_CLIENT + seatIndex + 1).padStart(3, '0')}`;
      const seatRoll = hash01(`seat-status:${seatId}`);
      const status: Seat['status'] =
        seatRoll < 0.07 ? 'paused' : seatRoll < 0.11 ? 'churned' : 'active';
      const inactiveDays =
        status === 'active'
          ? hashRange(`active:${seatId}`, 1, 12)
          : status === 'paused'
            ? hashRange(`paused:${seatId}`, 24, 45)
            : hashRange(`churned:${seatId}`, 50, 100);

      seats.push({
        id: seatId,
        clientId: id,
        label: `Seat ${seatIndex + 1}`,
        status,
        assignedAt: addDays(asOf, -hashRange(`assigned:${seatId}`, 90, 600)).slice(0, 10),
        lastActiveAt: addDays(asOf, -inactiveDays).slice(0, 10),
        onboardingComplete: onboardingComplete && !(hash01(`seat-onboarding:${seatId}`) < 0.06),
      });
    }

    // Keep the client-level onboarding flag consistent with its seats.
    const anyIncomplete = seats
      .filter((seat) => seat.clientId === id)
      .some((seat) => !seat.onboardingComplete);
    clients[clients.length - 1].onboardingComplete = !anyIncomplete;
  }

  const attendance: AttendanceRecord[] = [];
  for (const client of clients) {
    const base = 0.46 + hash01(`base:${client.id}`) * 0.46;
    const trend = -0.055 + hash01(`trend:${client.id}`) * 0.065;
    const clientSeats = seats.filter((seat) => seat.clientId === client.id);
    for (let weekIndex = 0; weekIndex < WEEKS; weekIndex += 1) {
      for (const seat of clientSeats) {
        const scheduled = 4 + hashRange(`scheduled:${seat.id}`, 0, 2);
        const jitter = (hash01(`jitter:${seat.id}:${weekIndex}`) - 0.5) * 0.16;
        const statusPenalty = seat.status === 'paused' ? 0.22 : seat.status === 'churned' ? 0.5 : 0;
        const churnedZero = seat.status === 'churned' && weekIndex >= 6 ? 1 : 0;
        const rate = clamp(base + trend * weekIndex + jitter - statusPenalty - churnedZero, 0, 1);
        attendance.push({
          seatId: seat.id,
          weekStart: weekStarts[weekIndex],
          scheduled,
          attended: Math.min(scheduled, Math.round(rate * scheduled)),
        });
      }
    }
  }

  const history = buildHistory({ asOf, clients, seats, attendance, weeks: weekStarts });
  return { clients, seats, attendance, history, weeks: weekStarts };
}

function buildHistory(input: {
  asOf: Date;
  clients: Client[];
  seats: Seat[];
  attendance: AttendanceRecord[];
  weeks: string[];
}): HistoryOutcome[] {
  const portfolio = analysePortfolio(
    {
      clients: input.clients,
      seats: input.seats,
      attendance: input.attendance,
      history: [],
      weeks: input.weeks,
      dir: '',
    },
    input.asOf,
  );
  const byId = new Map(portfolio.clients.map((client) => [client.clientId, client]));
  const history: HistoryOutcome[] = [];

  for (let index = 0; index < 24; index += 1) {
    const client = input.clients[(index * 7 + 3) % input.clients.length];
    const metrics = byId.get(client.id);
    if (!metrics) continue;
    const skill = SKILL_BY_CAUSE.get(metrics.cause);
    if (!skill) continue;
    const simulation = simulateOutcome({
      clientId: client.id,
      segment: client.segment,
      skillId: skill.id,
      action: skill.preferredAction,
      riskScore: metrics.riskScore,
      inferredCause: metrics.cause,
      cycle: 0,
    });
    history.push({
      id: `hist_${String(index + 1).padStart(2, '0')}`,
      at: addDays(input.asOf, -(70 - index * 2)).slice(0, 10),
      clientId: client.id,
      clientName: client.name,
      segment: client.segment,
      skillId: skill.id,
      action: skill.preferredAction,
      outcome: simulation.outcome,
      observedDelta: simulation.observedDelta,
      lesson:
        simulation.outcome === 'success'
          ? `${skill.preferredAction} (${simulation.hiddenCause}) moved ${client.name} in the right direction.`
          : `${skill.preferredAction} (${simulation.hiddenCause}) did not move ${client.name}; change the approach.`,
      source: 'synthetic-history',
    });
  }

  return history;
}

export function seedDataset(options: { dir?: string; asOf?: string } = {}): SeedResult {
  const dir = resolveCsDir(options.dir);
  const dataset = buildMockDataset(options.asOf);
  writeJsonFile(join(dir, 'clients.json'), dataset.clients);
  writeJsonFile(join(dir, 'seats.json'), dataset.seats);
  writeJsonFile(join(dir, 'attendance.json'), dataset.attendance);
  writeJsonFile(join(dir, 'history.json'), dataset.history);
  return {
    ...dataset,
    dir,
    asOf: resolveAsOf(options.asOf ?? AS_OF).toISOString().slice(0, 10),
  };
}

/** Re-exported so the CLI can print a useful summary without re-deriving it. */
export function seedSummary(result: SeedResult): string {
  const seatsByClient = new Map<string, number>();
  for (const seat of result.seats) {
    seatsByClient.set(seat.clientId, (seatsByClient.get(seat.clientId) ?? 0) + 1);
  }
  const badClients = result.clients.filter(
    (client) => (seatsByClient.get(client.id) ?? 0) !== client.seatCount,
  );
  return [
    `dir: ${result.dir}`,
    `clients: ${result.clients.length}`,
    `seats: ${result.seats.length}`,
    `attendance rows: ${result.attendance.length} (${result.weeks.length} weeks)`,
    `history rows: ${result.history.length}`,
    `seat-count mismatches: ${badClients.length}`,
    `mrr: $${result.clients.reduce((total, client) => total + client.mrrUsd, 0)}/month`,
    `current reference date: ${result.asOf}`,
  ].join('\n');
}

/** Kept for callers that want a rounded portrait of the seeded data. */
export function seedHealth(result: SeedResult, asOf?: string) {
  const portfolio = analysePortfolio(
    { ...result, history: [], dir: result.dir },
    resolveAsOf(asOf ?? AS_OF),
  );
  return {
    averageRisk: round(
      portfolio.clients.reduce((total, client) => total + client.riskScore, 0) /
        Math.max(1, portfolio.clients.length),
    ),
    byHealth: portfolio.byHealth,
  };
}
