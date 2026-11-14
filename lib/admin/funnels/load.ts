import { isDemoCabinetAccount } from '@/lib/accounts/demo';
import type { AccountPlan } from '@/lib/accounts/types';
import { listAccountsForAdmin } from '@/lib/accounts/server';
import { listPayments, type PaymentListResult } from '@/lib/admin/payments';
import { ADMIN_PAID_PLANS } from '@/lib/admin/types';
import { emailConfigured } from '@/lib/email/config';
import { isDemoLead } from '@/lib/leads/demo';
import { listCatalog } from '@/lib/marketplace/catalog';
import { listMarketplaceOrders } from '@/lib/marketplace/orders';
import { serviceClient, storageMode, supabaseConfigured } from '@/lib/store/supabase';

import type {
  AeoRow,
  FunnelSources,
  IntentRow,
  LeadRow,
  OrderRow,
  ProductRow,
  ProjectRow,
  RunRow,
  X402ChallengeRow,
  X402Row,
} from './types';

/**
 * Чтение источников воронки: один проход, каждый источник — один запрос.
 *
 * Почему не SQL-вью: единого ключа в схеме нет (email есть только у `accounts`
 * и `aeo_checkout_sessions`, у остальных — id), а миграции в проекте применяет
 * человек. Здесь нормализация и склейка живут в коде, который проверяется
 * тестами без базы; когда появится второй потребитель или объём вырастет,
 * этот файл заменяется одним запросом к вью, а агрегатор и UI не меняются.
 *
 * Ошибка одного источника не роняет страницу: она попадает в `warnings`, а
 * воронка честно показывает пробел, а не нулевую конверсию.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

/** Кэпы чтения: PostgREST всё равно не отдаст больше своего лимита. */
const LIMITS = {
  aeo: 5000,
  leads: 20000,
  orders: 500,
  runs: 5000,
  projects: 2000,
  products: 200,
  x402: 5000,
  x402Challenges: 5000,
} as const;

/** Окна чтения: больше максимума воронки, с запасом на «предыдущие 7 дней». */
const LOOKBACK_DAYS = {
  aeo: 180,
  leads: 120,
  orders: 90,
  runs: 90,
  projects: 180,
  intents: 30,
  payments: 30,
  x402: 120,
} as const;

const PLAN_PRICES: Record<AccountPlan, number> = {
  free: 0,
  start: ADMIN_PAID_PLANS.find((plan) => plan.id === 'start')?.amount ?? 49,
  growth: ADMIN_PAID_PLANS.find((plan) => plan.id === 'growth')?.amount ?? 99,
  enterprise: ADMIN_PAID_PLANS.find((plan) => plan.id === 'enterprise')?.amount ?? 199,
};

/** Цена тарифа для денежной стадии воронки подписки (MRR, не выручка). */
export function planPriceUsd(plan: AccountPlan): number {
  return PLAN_PRICES[plan] ?? 0;
}

function sinceIso(now: Date, days: number): string {
  return new Date(now.getTime() - days * DAY_MS).toISOString();
}

/** Ошибка чтения не должна валить страницу — только честно попасть в warnings. */
async function safe<T>(
  label: string,
  task: () => Promise<T>,
  fallback: T,
  warnings: string[],
): Promise<T> {
  try {
    return await task();
  } catch (error) {
    const message = error instanceof Error ? error.message : 'ошибка чтения';
    warnings.push(`${label}: ${message}`);
    return fallback;
  }
}

function tableHint(message: string): string {
  return /does not exist|schema cache|Could not find the table/i.test(message)
    ? ' (таблица не найдена — примените миграцию)'
    : '';
}

/**
 * Чтение строк из таблицы по времени.
 *
 * `select` — явный список колонок, а не `*`: воронке нужны поля, а не весь
 * ряд. У `landing_leads` в `payload` лежит согласие и UTM — они читаются
 * только чтобы отличить демо-заявку и сразу выбрасываются.
 */
async function readRowsSince(
  table: string,
  select: string,
  since: string,
  limit: number,
  warnings: string[],
  label: string,
  filter?: { column: string; value: string },
  fallbackSelect?: string,
): Promise<Record<string, unknown>[]> {
  const client = serviceClient();
  if (!client) return [];

  let query = client
    .from(table)
    .select(select)
    .gte('created_at', since)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (filter) query = query.eq(filter.column, filter.value);

  const { data, error } = await query;
  if (error) {
    // Колонка 128 может отсутствовать до миграции: читаем без неё, а не
    // теряем весь журнал. Остальные ошибки — как раньше, в warnings.
    if (fallbackSelect && /column .* does not exist|could not find the '.*' column/i.test(error.message)) {
      return readRowsSince(table, fallbackSelect, since, limit, warnings, label, filter);
    }
    warnings.push(`${label}: ${error.message}${tableHint(error.message)}`);
    return [];
  }

  return (data ?? []) as unknown as Record<string, unknown>[];
}

function str(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function num(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
}

function nullableStr(value: unknown): string | null {
  return typeof value === 'string' && value !== '' ? value : null;
}

function nullableNum(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const parsed = num(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function mapAeoRow(row: Record<string, unknown>): AeoRow | null {
  const id = str(row.id);
  const email = str(row.email);
  if (!id || !email) return null;
  return {
    id,
    email,
    plan: str(row.plan),
    amount_usd: num(row.amount_usd),
    paid_amount_usd: nullableNum(row.paid_amount_usd),
    status: str(row.status),
    created_at: str(row.created_at),
    paid_at: nullableStr(row.paid_at),
    email_sent_at: nullableStr(row.email_sent_at),
    fulfilled_at: nullableStr(row.fulfilled_at),
    email_last_error: nullableStr(row.email_last_error),
    email_attempts: num(row.email_attempts),
    address_in: str(row.address_in),
  };
}

function mapLeadRow(row: Record<string, unknown>): LeadRow | null {
  const id = str(row.id);
  const source = str(row.source);
  if (!id || !source) return null;
  const payload =
    row.payload && typeof row.payload === 'object'
      ? (row.payload as Record<string, unknown>)
      : null;
  return {
    id,
    email: nullableStr(row.email),
    account_id: nullableStr(row.account_id),
    source,
    status: str(row.status),
    created_at: str(row.created_at),
    segment: nullableStr(row.segment),
    payload,
  };
}

function mapProjectRow(row: Record<string, unknown>): ProjectRow | null {
  const id = str(row.id);
  if (!id) return null;
  return {
    id,
    status: str(row.status),
    total_value_usd: num(row.total_value_usd),
    created_at: str(row.created_at),
  };
}

function mapRunRow(row: Record<string, unknown>): RunRow | null {
  const createdAt = str(row.created_at);
  if (!createdAt) return null;
  return {
    account_id: nullableStr(row.account_id),
    product_id: nullableStr(row.product_id),
    status: str(row.status),
    created_at: createdAt,
  };
}

function mapX402Row(row: Record<string, unknown>): X402Row | null {
  const id = str(row.id);
  const createdAt = str(row.created_at);
  if (!id || !createdAt) return null;
  return {
    id,
    status: str(row.status),
    amount: num(row.amount),
    asset: str(row.asset) || 'USDC',
    tx_hash: nullableStr(row.tx_hash),
    payer: nullableStr(row.payer),
    error_reason: nullableStr(row.error_reason),
    created_at: createdAt,
    request_id: nullableStr(row.request_id),
  };
}

function mapX402ChallengeRow(row: Record<string, unknown>): X402ChallengeRow | null {
  const id = str(row.id);
  const createdAt = str(row.created_at);
  if (!id || !createdAt) return null;
  return {
    id,
    kind: str(row.kind),
    has_signature: row.has_signature === true,
    request_id: nullableStr(row.request_id),
    created_at: createdAt,
  };
}

function mapOrder(row: {
  id: string;
  accountId: string;
  productId: string;
  status: string;
  amountUsd: number;
  requestedAt: string;
  paidAt: string | null;
  grantedAt: string | null;
  createdAt: string;
  error: string | null;
}): OrderRow {
  return {
    id: row.id,
    account_id: row.accountId,
    product_id: row.productId,
    status: row.status,
    amount_usd: row.amountUsd,
    requested_at: row.requestedAt,
    paid_at: row.paidAt,
    granted_at: row.grantedAt,
    created_at: row.createdAt,
    error: row.error,
  };
}

function copyName(copy: unknown, slug: string): string {
  if (copy && typeof copy === 'object') {
    const record = copy as Record<string, unknown>;
    const ru = record.ru;
    const en = record.en;
    for (const locale of [ru, en]) {
      if (locale && typeof locale === 'object') {
        const name = (locale as Record<string, unknown>).name;
        if (typeof name === 'string' && name.trim() !== '') return name.trim();
      }
    }
  }
  return slug;
}

/**
 * Прочитать всё, что нужно воронкам. Порядок не важен, запросы параллельные.
 * `list*`-функции уже умеют файловый fallback и сами глотают ошибки; прямые
 * запросы обёрнуты в `safe` и возвращают `warnings`.
 */
export async function loadFunnelSources(now: Date = new Date()): Promise<FunnelSources> {
  const warnings: string[] = [];
  const storage = await storageMode();

  if (!supabaseConfigured()) {
    warnings.push('Supabase не настроен: доступна только книга платежей из файлового стора.');
  }

  const [
    aeoRows,
    leadRows,
    projectRows,
    runRows,
    productItems,
    accounts,
    paymentResult,
    intentRows,
    orders,
    x402Rows,
    x402ChallengeRows,
  ] = await Promise.all([
    safe(
      'AEO-счета',
      () =>
        readRowsSince(
          'aeo_checkout_sessions',
          'id, email, plan, amount_usd, paid_amount_usd, status, created_at, paid_at, email_sent_at, fulfilled_at, email_last_error, email_attempts, address_in',
          sinceIso(now, LOOKBACK_DAYS.aeo),
          LIMITS.aeo,
          warnings,
          'AEO-счета',
        ),
      [],
      warnings,
    ),
    safe(
      'Заявки',
      () =>
        readRowsSince(
          'landing_leads',
          'id, email, account_id, source, status, created_at, segment, payload',
          sinceIso(now, LOOKBACK_DAYS.leads),
          LIMITS.leads,
          warnings,
          'Заявки',
        ),
      [],
      warnings,
    ),
    safe(
      'Проекты',
      () =>
        readRowsSince(
          'projects',
          'id, status, total_value_usd, created_at',
          sinceIso(now, LOOKBACK_DAYS.projects),
          LIMITS.projects,
          warnings,
          'Проекты',
        ),
      [],
      warnings,
    ),
    safe(
      'Прогоны агентов',
      () =>
        readRowsSince(
          'agent_runs',
          'account_id, product_id, status, created_at',
          sinceIso(now, LOOKBACK_DAYS.runs),
          LIMITS.runs,
          warnings,
          'Прогоны агентов',
          { column: 'source', value: 'marketplace' },
        ),
      [],
      warnings,
    ),
    safe(
      'Каталог агентов',
      async () => {
        const items = (await listCatalog()).filter(
          (item) => item.kind === 'agent' && item.status === 'live',
        );
        if (items.length > LIMITS.products) {
          warnings.push(
            `Каталог агентов: показаны первые ${LIMITS.products} продуктов из ${items.length}.`,
          );
        }
        return items.slice(0, LIMITS.products);
      },
      [],
      warnings,
    ),
    safe(
      'Аккаунты',
      async () =>
        (await listAccountsForAdmin()).filter(
          (row) => !isDemoCabinetAccount({ email: row.email, clinicName: row.clinicName }),
        ),
      [],
      warnings,
    ),
    safe<PaymentListResult>(
      'Платежи',
      () => listPayments({ days: LOOKBACK_DAYS.payments, limit: 1000 }),
      { payments: [], totals: { count: 0, byCurrency: [] } },
      warnings,
    ),
    safe(
      'Счета',
      () =>
        readRowsSince(
          'payment_intents',
          'id, status, created_at, settled_at, amount_usd',
          sinceIso(now, LOOKBACK_DAYS.intents),
          2000,
          warnings,
          'Счета',
        ),
      [],
      warnings,
    ),
    safe('Заказы маркетплейса', () => listMarketplaceOrders({ limit: LIMITS.orders }), [], warnings),
    // B2A: журнал x402. Отдельное чтение, потому что у него своя таблица и своя
    // семантика (сеттл в USDC), а не заказ в USD.
    safe(
      'x402-платежи',
      () =>
        readRowsSince(
          'x402_payments',
          'id, status, amount, asset, tx_hash, payer, error_reason, created_at, request_id',
          sinceIso(now, LOOKBACK_DAYS.x402),
          LIMITS.x402,
          warnings,
          'x402-платежи',
          undefined,
          // До 128 колонки request_id нет: читаем legacy-набор, а не теряем всё.
          'id, status, amount, asset, tx_hash, payer, error_reason, created_at',
        ),
      [],
      warnings,
    ),
    // Верх воронки B2A: 402-челленджи. До 128 таблицы нет — пусто и warning.
    safe(
      'x402-челленджи',
      () =>
        readRowsSince(
          'x402_challenges',
          'id, kind, has_signature, request_id, created_at',
          sinceIso(now, LOOKBACK_DAYS.x402),
          LIMITS.x402Challenges,
          warnings,
          'x402-челленджи',
        ),
      [],
      warnings,
    ),
  ]);

  const aeo: AeoRow[] = [];
  for (const row of aeoRows) {
    const mapped = mapAeoRow(row);
    if (mapped) aeo.push(mapped);
  }

  // Потолок выборки не должен молча занижать цифры: если строк ровно столько,
  // сколько просили, часть данных могла не поместиться.
  if (aeoRows.length >= LIMITS.aeo) {
    warnings.push(`AEO-счета: выборка урезана до ${LIMITS.aeo} строк — цифры могут быть занижены.`);
  }
  if (leadRows.length >= LIMITS.leads) {
    warnings.push(`Заявки: выборка урезана до ${LIMITS.leads} строк — цифры могут быть занижены.`);
  }
  if (projectRows.length >= LIMITS.projects) {
    warnings.push(`Проекты: выборка урезана до ${LIMITS.projects} строк.`);
  }
  if (runRows.length >= LIMITS.runs) {
    warnings.push(`Прогоны агентов: выборка урезана до ${LIMITS.runs} строк.`);
  }
  if (intentRows.length >= 2000) {
    warnings.push('Счета: выборка урезана до 2000 строк.');
  }
  if (orders.length >= LIMITS.orders) {
    warnings.push(`Заказы маркетплейса: выборка урезана до ${LIMITS.orders} строк.`);
  }
  if (x402Rows.length >= LIMITS.x402) {
    warnings.push(`x402-платежи: выборка урезана до ${LIMITS.x402} строк.`);
  }
  if (x402ChallengeRows.length >= LIMITS.x402Challenges) {
    warnings.push(`x402-челленджи: выборка урезана до ${LIMITS.x402Challenges} строк.`);
  }

  const leads: LeadRow[] = [];
  for (const row of leadRows) {
    const mapped = mapLeadRow(row);
    if (!mapped) continue;
    // Демо-заявки не должны попадать в знаменатель — иначе конверсия врёт.
    if (isDemoLead({ source: mapped.source, payload: mapped.payload })) continue;
    leads.push(mapped);
  }

  const projects: ProjectRow[] = [];
  for (const row of projectRows) {
    const mapped = mapProjectRow(row);
    if (mapped) projects.push(mapped);
  }

  const runs: RunRow[] = [];
  for (const row of runRows) {
    const mapped = mapRunRow(row);
    if (mapped) runs.push(mapped);
  }

  const products: ProductRow[] = productItems.map((item) => ({
    id: item.id,
    slug: item.slug,
    kind: item.kind,
    status: item.status,
    name: copyName(item.copy, item.slug),
  }));

  const orderRows = orders.map(mapOrder);

  const x402: X402Row[] = [];
  for (const row of x402Rows) {
    const mapped = mapX402Row(row);
    if (mapped) x402.push(mapped);
  }

  const x402Challenges: X402ChallengeRow[] = [];
  for (const row of x402ChallengeRows) {
    const mapped = mapX402ChallengeRow(row);
    if (mapped) x402Challenges.push(mapped);
  }

  const intents: IntentRow[] = [];
  for (const row of intentRows) {
    const id = str(row.id);
    if (!id) continue;
    intents.push({
      id,
      status: str(row.status),
      created_at: str(row.created_at),
      settled_at: nullableStr(row.settled_at),
      amount_usd: num(row.amount_usd),
    });
  }

  return {
    aeo,
    accounts,
    orders: orderRows,
    runs,
    projects,
    leads,
    intents,
    payments: paymentResult.payments,
    products,
    x402,
    x402Challenges,
    storage,
    emailConfigured: emailConfigured(),
    blockbeeConfigured: Boolean((process.env.BLOCKBEE_API_KEY ?? '').trim()),
    warnings,
  };
}
