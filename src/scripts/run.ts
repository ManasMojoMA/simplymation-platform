/**
 * Run an automation for one client, by hand.
 *
 *   npm run dry-run -- sharma-tyre-house    # compute everything, write nothing
 *   npm run run     -- sharma-tyre-house    # for real
 *
 * Phase 3 replaces this with /api/cron/tick. The automation itself does not change —
 * only what supplies its RunContext.
 */

import 'dotenv/config';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { recallEngine } from '../automations/recall-engine/index.js';
import { FileLedger, MemoryLedger } from '../lib/ledger.js';
import { describeGoogleError, readGoogleEnv, sheetsClientFor } from '../lib/google.js';

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const clientKey = args.find((a) => !a.startsWith('--'));

if (!clientKey) {
  console.error('Usage: npm run run -- <client-key> [--dry-run]');
  process.exit(1);
}

function refreshTokenFor(key: string): string {
  const envVar = `GOOGLE_REFRESH_TOKEN_${key.toUpperCase().replace(/[^A-Z0-9]/g, '_')}`;
  const token = process.env[envVar];
  if (!token) {
    console.error(`✗ ${envVar} is not set. Run:  npm run auth -- ${key}`);
    process.exit(1);
  }
  return token;
}

async function main(): Promise<void> {
  const raw: unknown = JSON.parse(
    await readFile(join('clients', `${clientKey}.json`), 'utf8')
  );

  // Fail before touching Google if the config is wrong.
  const config = recallEngine.parseConfig(raw);

  const env = readGoogleEnv();
  const sheets = sheetsClientFor(refreshTokenFor(clientKey!), env);

  // A dry run must not be able to mark anything as done.
  const ledger = dryRun ? new MemoryLedger() : new FileLedger(clientKey!);

  console.log(`\n${recallEngine.name} — ${config.businessName}${dryRun ? '  [DRY RUN]' : ''}\n`);

  const started = Date.now();
  const result = await recallEngine.run({
    config,
    clientKey: clientKey!,
    sheets,
    ledger,
    now: new Date(),
    dryRun,
    log: (m) => console.log(`  ${m}`),
  });

  console.log(`\n${result.ok ? '✓' : '✗'} ${result.summary}`);
  console.log(`  ${JSON.stringify(result.counts)}`);
  console.log(`  ${Date.now() - started}ms\n`);

  if (!dryRun && result.counts.listed! > 0) {
    console.log(`  Open the "${config.dueTab}" tab and tap Send on each row.\n`);
  }
}

main().catch((err: unknown) => {
  // Never print the raw error — it can carry request bodies, and therefore customer
  // data. See project-docs/Security.md §5.
  const e = err as { code?: unknown; message?: string };
  const isGoogle = e?.code !== undefined || (e?.message ?? '').includes('Google');
  console.error(`\n✗ ${isGoogle ? describeGoogleError(err) : (e?.message ?? 'Unknown error')}\n`);
  process.exit(1);
});
