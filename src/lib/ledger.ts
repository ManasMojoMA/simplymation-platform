/**
 * Idempotency ledger — Phase 1 implementation, backed by a JSON file.
 *
 * WHY THIS EXISTS: the run can be repeated. A crash mid-run, a manual re-run, a cron
 * overlap. Without a ledger, a customer receives the same reminder several times —
 * which damages the GARAGE's reputation, not ours. That makes this a correctness
 * control and a trust control at once.
 *
 * Phase 3 swaps this for the `run_actions` table (project-docs/Database.md) behind the
 * same `Ledger` interface. Nothing in the automation changes.
 *
 * Action keys must contain stable identifiers only — a vehicle registration and a
 * period, never a customer name or phone number. See project-docs/Security.md §5.
 */

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { Ledger } from './types.js';

export class FileLedger implements Ledger {
  private readonly path: string;
  private keys: Set<string> | null = null;

  constructor(clientKey: string, baseDir = 'ledger') {
    this.path = join(baseDir, `${clientKey}.json`);
  }

  private async load(): Promise<Set<string>> {
    if (this.keys) return this.keys;
    try {
      const raw = await readFile(this.path, 'utf8');
      const parsed: unknown = JSON.parse(raw);
      this.keys = new Set(Array.isArray(parsed) ? (parsed as string[]) : []);
    } catch (err) {
      // A missing file is the normal first-run case. Anything else is a real problem
      // and must not be swallowed — silently starting with an empty ledger would
      // re-send every reminder.
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
      this.keys = new Set();
    }
    return this.keys;
  }

  async has(actionKey: string): Promise<boolean> {
    return (await this.load()).has(actionKey);
  }

  async record(actionKey: string): Promise<void> {
    const keys = await this.load();
    if (keys.has(actionKey)) return;
    keys.add(actionKey);
    await mkdir(dirname(this.path), { recursive: true });
    await writeFile(this.path, JSON.stringify([...keys], null, 2), 'utf8');
  }
}

/** In-memory ledger for tests and dry runs. Never persists. */
export class MemoryLedger implements Ledger {
  private readonly keys = new Set<string>();
  async has(actionKey: string): Promise<boolean> {
    return this.keys.has(actionKey);
  }
  async record(actionKey: string): Promise<void> {
    this.keys.add(actionKey);
  }
}
