import { argValue, hasFlag, loadEnvFile } from './lib/cli.mts';
import { seedDataset, seedSummary } from '../lib/cs/seed.ts';

/**
 * Generate the deterministic Customer Success Officer portfolio.
 *
 *   npm run cs:seed
 *   npm run cs:seed -- --dir data/cs-demo --as-of 2026-11-01
 *
 * Writes clients.json, seats.json, attendance.json and history.json. The data
 * is synthetic; see lib/cs/seed.ts for the model and its fixed reference date.
 */

loadEnvFile();

const argv = process.argv.slice(2);
const dir = argValue(argv, 'dir');
const asOf = argValue(argv, 'as-of');

if (hasFlag(argv, 'help')) {
  console.log('Usage: npm run cs:seed -- [--dir <path>] [--as-of <ISO date>]');
  process.exit(0);
}

const result = seedDataset({ dir, asOf });
console.log(seedSummary(result));
