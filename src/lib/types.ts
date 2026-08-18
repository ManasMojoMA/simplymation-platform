/**
 * The contract every automation implements.
 *
 * Deliberately the same shape as the one specced in project-docs/Architecture.md §3,
 * so Phase 1 code graduates into the monorepo without a rewrite. The only Phase 1
 * simplification: config comes from a JSON file rather than a database row, and the
 * ledger is on disk rather than in Postgres. Both are swapped behind interfaces.
 */

import type { sheets_v4 } from 'googleapis';

/** A ledger of actions already taken, so a re-run never repeats an outward action. */
export interface Ledger {
  /** True if this action has already been performed. */
  has(actionKey: string): Promise<boolean>;
  /** Record that an action was performed. Must be durable before the action's effect is visible. */
  record(actionKey: string): Promise<void>;
}

/** Everything an automation is allowed to touch. It has no other way to reach the world. */
export interface RunContext<TConfig> {
  /** This client's configuration. Never another client's. */
  config: TConfig;
  /** Stable identifier for the business, used in ledger keys and logs. */
  clientKey: string;
  /** Google Sheets, already authenticated as this client. */
  sheets: sheets_v4.Sheets;
  /** Idempotency ledger, scoped to this client. */
  ledger: Ledger;
  /** Injected so tests can pin time. Never call `new Date()` inside an automation. */
  now: Date;
  /** When true, compute everything but perform no outward action. */
  dryRun: boolean;
  log: (message: string) => void;
}

export interface RunResult {
  ok: boolean;
  /**
   * Human summary. COUNTS ONLY — never customer names, phone numbers or row contents.
   * See project-docs/Security.md §5.
   */
  summary: string;
  counts: Record<string, number>;
}

export interface AutomationDefinition<TConfig> {
  key: string;
  name: string;
  /** What the business owner calls it. Used in the portal, never the internal key. */
  clientFacingName: string;
  industries: string[];
  requiredScopes: string[];
  /** Parses and validates a raw config object. Throws on invalid config. */
  parseConfig: (raw: unknown) => TConfig;
  run: (ctx: RunContext<TConfig>) => Promise<RunResult>;
}
