/**
 * Recall Engine configuration.
 *
 * THIS FILE IS THE "CUSTOMISATION" SURFACE. Everything that differs between a tyre
 * garage and a dental clinic lives here as data. The code in index.ts is identical for
 * both. See project-docs/Architecture.md §4 — config (~90%) before variant (~8%).
 *
 * In Phase 3 this same Zod schema generates the console's config form.
 */

import { z } from 'zod';

export const serviceRuleSchema = z.object({
  /** Stable key, used in ledger action keys. Never change it for a live client. */
  key: z.string().min(1),
  /** What the garage calls it. Appears in the message and the Due sheet. */
  label: z.string().min(1),
  /** How the job is written in the job card book, lowercased. Any match counts. */
  matches: z.array(z.string().min(1)).min(1),
  /** Remind when this many whole months have passed since it was last done. */
  intervalMonths: z.number().int().positive(),
  /** Optional — shown to the owner so they know the value of the callback. */
  typicalPrice: z.number().nonnegative().optional(),
});

export const recallConfigSchema = z.object({
  businessName: z.string().min(1),
  /** IANA timezone. A 9am reminder is meaningless without it. */
  timezone: z.string().min(1).default('Asia/Kolkata'),
  /** Country calling code without '+'. Drives phone normalisation. */
  countryCode: z.string().regex(/^\d{1,4}$/).default('91'),

  /** The client's own Google Sheet. */
  sheetId: z.string().min(1),
  jobsTab: z.string().min(1).default('Jobs'),
  dueTab: z.string().min(1).default('Due Today'),

  /**
   * Column letters in the Jobs tab. Defaults match the template we set up, but a
   * garage that already keeps a sheet can point these at their own columns.
   */
  columns: z
    .object({
      date: z.string().default('A'),
      vehicle: z.string().default('B'),
      customer: z.string().default('C'),
      phone: z.string().default('D'),
      services: z.string().default('E'),
      odometer: z.string().default('F'),
    })
    .default({}),

  /** Rows to skip at the top of the Jobs tab (header rows). */
  headerRows: z.number().int().nonnegative().default(1),

  services: z.array(serviceRuleSchema).min(1),

  /**
   * Message template. Placeholders: {{name}} {{vehicle}} {{service}} {{business}}
   * {{lastDone}} {{monthsAgo}}
   */
  messageTemplate: z
    .string()
    .min(1)
    .default(
      'Namaste {{name}} ji, your {{vehicle}} is due for {{service}} — last done {{lastDone}}. ' +
        'Shall we book you in this week? — {{business}}'
    ),

  /**
   * Cap per run. A first run against two years of history would otherwise produce
   * hundreds of links, which nobody taps. Better to work through a steady list.
   */
  maxPerRun: z.number().int().positive().default(25),

  /**
   * Do not remind the same vehicle for the same service more than once in this many
   * days, even across months. Protects against nagging.
   */
  cooldownDays: z.number().int().positive().default(60),
});

export type RecallConfig = z.infer<typeof recallConfigSchema>;
export type ServiceRule = z.infer<typeof serviceRuleSchema>;
