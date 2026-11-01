import { existsSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { argValue, hasFlag, loadEnvFile, numberArg } from './lib/cli.mts';
import { runCycles, runSummary } from '../lib/cs/cycle.ts';
import { resolveCsDir } from '../lib/cs/dataset.ts';
import { seedDataset, seedSummary } from '../lib/cs/seed.ts';

/**
 * Run the Customer Success Officer.
 *
 *   npm run cs:run                        # one deterministic cycle
 *   npm run cs:run -- --cycles 2          # learn, then act on what it learned
 *   npm run cs:run -- --llm --cycles 2    # let the model phrase top messages
 *   npm run cs:run -- --fresh --reset-state --cycles 2
 *
 * State lives in data/cs/: agent-memory.json, playbook.json, outbox.json,
 * runs.json and reports/. The officer rewrites the first two every cycle.
 */

loadEnvFile();

const argv = process.argv.slice(2);
if (hasFlag(argv, 'help')) {
  console.log(
    [
      'Usage: npm run cs:run -- [options]',
      '  --cycles N      number of consecutive cycles (1-10, default 1)',
      '  --llm           enable model rewrites and the playbook critique',
      '  --max-llm N     how many top messages the model may rewrite (default 4)',
      '  --fresh         regenerate the mock dataset before running',
      '  --reset-state   delete memory, playbook, outbox, runs and reports first',
      '  --dir PATH      alternate data directory',
      '  --as-of DATE    reference date (default 2026-11-01)',
      '  --json          print the final report JSON',
    ].join('\n'),
  );
  process.exit(0);
}

const dir = resolveCsDir(argValue(argv, 'dir'));
const asOf = argValue(argv, 'as-of');
const cycles = numberArg(argv, 'cycles', 1, 10);
const maxLlmPlans = numberArg(argv, 'max-llm', 4, 10);

function resetState(): void {
  const targets = [
    join(dir, 'agent-memory.json'),
    join(dir, 'playbook.json'),
    join(dir, 'outbox.json'),
    join(dir, 'runs.json'),
  ];
  const reports = join(dir, 'reports');
  const root = resolve(dir);
  console.log(`Resetting officer state in ${root}`);

  for (const target of targets) {
    const absolute = resolve(target);
    if (existsSync(absolute)) {
      rmSync(absolute, { force: true });
      console.log(`  removed ${absolute}`);
    }
  }
  if (existsSync(reports)) {
    rmSync(reports, { recursive: true, force: true });
    console.log(`  removed ${resolve(reports)}`);
  }
}

if (hasFlag(argv, 'reset-state')) resetState();
if (hasFlag(argv, 'fresh')) {
  const seeded = seedDataset({ dir, asOf });
  console.log(seedSummary(seeded));
  console.log('');
}

const result = await runCycles({
  cycles,
  dir,
  asOf,
  llm: hasFlag(argv, 'llm'),
  maxLlmPlans,
});

for (const report of result.reports) console.log(runSummary(report));

console.log('');
console.log(`report:   ${result.reportPath}`);
console.log(`markdown: ${result.markdownPath}`);
console.log(`playbook: ${result.playbookPath}`);
console.log(`memory:   ${result.memoryPath}`);
console.log(`outbox:   ${result.outboxPath}`);

if (hasFlag(argv, 'json')) {
  const latest = result.reports[result.reports.length - 1];
  console.log(JSON.stringify(latest, null, 2));
}
