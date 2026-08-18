/**
 * Recall Engine — turns a garage's job card history into next month's bookings.
 *
 * Reads the Jobs tab, works out which vehicles are overdue for a service they have
 * had before, and writes a "Due Today" tab where each row carries a tappable WhatsApp
 * link with the message already written.
 *
 * The owner taps send. See project-docs/Architecture.md — automated sending needs
 * Meta's paid Business Platform, and the playbook page says so plainly.
 */

import { periodKey } from '../../lib/dates.js';
import { whatsAppFormula } from '../../lib/phone.js';
import type { AutomationDefinition, RunContext, RunResult } from '../../lib/types.js';
import { recallConfigSchema, type RecallConfig } from './config.js';
import { actionKey, findDue, parseJobs, type DueItem } from './due.js';
import { buildMessage } from './messages.js';

const DUE_HEADERS = [
  'Vehicle',
  'Customer',
  'Phone',
  'Due For',
  'Last Done',
  'Months Ago',
  'Send on WhatsApp',
  'Result',
];

export const recallEngine: AutomationDefinition<RecallConfig> = {
  key: 'recall_engine',
  name: 'Recall Engine',
  clientFacingName: 'Customer Reminders',
  industries: ['tyre_garage', 'dental_clinic', 'salon', 'physiotherapy', 'ac_servicing'],
  requiredScopes: ['https://www.googleapis.com/auth/drive.file'],

  parseConfig: (raw) => recallConfigSchema.parse(raw),

  async run(ctx: RunContext<RecallConfig>): Promise<RunResult> {
    const { config, sheets, ledger, now, dryRun, log } = ctx;

    // 1. Read the job card history.
    const range = `${config.jobsTab}!A${config.headerRows + 1}:Z`;
    const response = await sheets.spreadsheets.values.get({
      spreadsheetId: config.sheetId,
      range,
      valueRenderOption: 'FORMATTED_VALUE',
    });
    const rows = (response.data.values ?? []) as string[][];
    log(`Read ${rows.length} rows from ${config.jobsTab}`);

    // 2. Parse. Bad rows are counted, never guessed at.
    const { jobs, skipped } = parseJobs(rows, config);
    if (skipped.length > 0) {
      const reasons = skipped.reduce<Record<string, number>>((acc, s) => {
        acc[s.reason] = (acc[s.reason] ?? 0) + 1;
        return acc;
      }, {});
      log(`Skipped ${skipped.length} rows: ${JSON.stringify(reasons)}`);
    }

    // 3. Who is overdue?
    const allDue = findDue(jobs, config, now);
    log(`${allDue.length} vehicle/service combinations overdue`);

    // 4. Filter out anything already actioned, then cap.
    const period = periodKey(now);
    const fresh: DueItem[] = [];
    let alreadyReminded = 0;

    for (const item of allDue) {
      if (fresh.length >= config.maxPerRun) break;
      if (await ledger.has(actionKey(item, period))) {
        alreadyReminded += 1;
        continue;
      }
      fresh.push(item);
    }

    // 5. Build the sheet rows. A number we cannot trust gets no link, and says so.
    let unreachable = 0;
    const output = fresh.map((item) => {
      const message = buildMessage(item, config);
      const formula = whatsAppFormula(item.phone, config.countryCode, message);
      if (!formula) unreachable += 1;
      return [
        item.vehicle,
        item.customer || '—',
        item.phone || '—',
        item.service.label,
        item.lastDone.toLocaleDateString('en-IN'),
        String(item.monthsAgo),
        formula ?? 'No valid mobile number',
        '',
      ];
    });

    if (dryRun) {
      log(`DRY RUN — would write ${output.length} rows to ${config.dueTab}`);
    } else if (output.length > 0) {
      await writeDueTab(ctx, output);
      // Record only AFTER the write succeeded. If the write throws, nothing is
      // marked done and the next run picks the same people up again — which is the
      // safe direction to fail in.
      for (const item of fresh) {
        await ledger.record(actionKey(item, period));
      }
    }

    // Counts only. Never names, numbers, or row contents — Security.md §5.
    return {
      ok: true,
      summary:
        fresh.length === 0
          ? 'Nobody new is due today'
          : `${fresh.length} customer${fresh.length === 1 ? '' : 's'} due — links ready to send`,
      counts: {
        jobsRead: jobs.length,
        rowsSkipped: skipped.length,
        overdueTotal: allDue.length,
        remindedThisPeriod: alreadyReminded,
        listed: fresh.length,
        unreachable,
      },
    };
  },
};

/** Replace the Due tab's contents. Creates the tab on first run. */
async function writeDueTab(ctx: RunContext<RecallConfig>, rows: string[][]): Promise<void> {
  const { config, sheets } = ctx;

  await ensureTabExists(ctx);

  await sheets.spreadsheets.values.clear({
    spreadsheetId: config.sheetId,
    range: `${config.dueTab}!A:H`,
  });

  await sheets.spreadsheets.values.update({
    spreadsheetId: config.sheetId,
    range: `${config.dueTab}!A1`,
    // USER_ENTERED so the HYPERLINK formulas evaluate rather than showing as text.
    valueInputOption: 'USER_ENTERED',
    requestBody: { values: [DUE_HEADERS, ...rows] },
  });
}

async function ensureTabExists(ctx: RunContext<RecallConfig>): Promise<void> {
  const { config, sheets } = ctx;
  const meta = await sheets.spreadsheets.get({ spreadsheetId: config.sheetId });
  const exists = meta.data.sheets?.some((s) => s.properties?.title === config.dueTab);
  if (exists) return;

  await sheets.spreadsheets.batchUpdate({
    spreadsheetId: config.sheetId,
    requestBody: {
      requests: [{ addSheet: { properties: { title: config.dueTab } } }],
    },
  });
}
