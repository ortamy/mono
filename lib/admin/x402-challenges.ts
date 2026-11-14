import { serviceClient } from '@/lib/store/supabase';

/**
 * Чтение 402-челленджей для админки.
 *
 * Верх воронки B2A: «увидел цену → заплатил». `discovery` (GET) отделён от
 * `paid` (POST), потому что индексаторы и сканеры не должны раздувать
 * знаменатель конверсии покупателей.
 *
 * `null` — таблицы нет (128 не применена) или чтение упало. Это «нет данных»,
 * а не «челленджей не было»: воронка обязана различать эти состояния.
 */

export type X402ChallengeKind = 'discovery' | 'paid';

export interface AdminX402ChallengeRow {
  id: string;
  kind: X402ChallengeKind;
  hasSignature: boolean;
  resource: string;
  createdAt: string;
}

interface ChallengeDbRow {
  id: number | string;
  kind: string;
  has_signature: boolean | null;
  resource: string | null;
  created_at: string;
}

export async function listX402Challenges(options: {
  days?: number;
  limit?: number;
} = {}): Promise<AdminX402ChallengeRow[] | null> {
  const client = serviceClient();
  if (!client) return null;

  const days = Math.max(1, Math.floor(options.days ?? 30));
  const limit = Math.min(Math.max(Math.floor(options.limit ?? 20_000), 1), 20_000);
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();

  const { data, error } = await client
    .from('x402_challenges')
    .select('id, kind, has_signature, resource, created_at')
    .gte('created_at', since)
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error) {
    if (/does not exist|schema cache|Could not find the table|42P01/i.test(error.message)) {
      return null;
    }
    throw new Error(error.message);
  }

  return ((data ?? []) as unknown as ChallengeDbRow[]).flatMap((row) => {
    if (row.kind !== 'discovery' && row.kind !== 'paid') return [];
    return [{
      id: String(row.id),
      kind: row.kind,
      hasSignature: row.has_signature === true,
      resource: typeof row.resource === 'string' ? row.resource : '',
      createdAt: row.created_at,
    }];
  });
}

export interface X402ChallengeSummary {
  /** 402-челленджи paid-POST за окно: «увидел цену». */
  paidChallenges: number;
  /** Из них с подписью (агент попытался заплатить). */
  signedChallenges: number;
  /** GET-discovery: индексаторы/сканеры, не покупатели. */
  discoveryChallenges: number;
}

export function summarizeX402Challenges(
  rows: readonly AdminX402ChallengeRow[],
): X402ChallengeSummary {
  let paidChallenges = 0;
  let signedChallenges = 0;
  let discoveryChallenges = 0;

  for (const row of rows) {
    if (row.kind === 'discovery') {
      discoveryChallenges += 1;
      continue;
    }
    paidChallenges += 1;
    if (row.hasSignature) signedChallenges += 1;
  }

  return { paidChallenges, signedChallenges, discoveryChallenges };
}
