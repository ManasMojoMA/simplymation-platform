/**
 * The heart of the Recall Engine: deciding who is due.
 *
 * Deliberately pure — no Google, no network, no clock. Everything comes in as
 * arguments so it can be tested exhaustively, which matters because a bug here means
 * either missed revenue or a customer being pestered.
 */

import { monthsBetween, parseHumanDate } from '../../lib/dates.js';
import type { RecallConfig, ServiceRule } from './config.js';

export interface JobRow {
  rowNumber: number;
  date: Date;
  vehicle: string;
  customer: string;
  phone: string;
  services: string[];
  odometer: string;
}

export interface SkippedRow {
  rowNumber: number;
  /** Why it was skipped. Never contains the row's contents — see Security.md §5. */
  reason: 'no_date' | 'bad_date' | 'no_vehicle' | 'no_services';
}

export interface DueItem {
  vehicle: string;
  customer: string;
  phone: string;
  service: ServiceRule;
  lastDone: Date;
  monthsAgo: number;
}

/**
 * Turn raw sheet values into typed jobs.
 * A malformed row is skipped and counted, never guessed at.
 */
export function parseJobs(
  rows: string[][],
  config: RecallConfig
): { jobs: JobRow[]; skipped: SkippedRow[] } {
  const jobs: JobRow[] = [];
  const skipped: SkippedRow[] = [];

  const idx = {
    date: columnIndex(config.columns.date),
    vehicle: columnIndex(config.columns.vehicle),
    customer: columnIndex(config.columns.customer),
    phone: columnIndex(config.columns.phone),
    services: columnIndex(config.columns.services),
    odometer: columnIndex(config.columns.odometer),
  };

  rows.forEach((row, i) => {
    const rowNumber = i + config.headerRows + 1;
    const cell = (n: number): string => (row[n] ?? '').trim();

    const rawDate = cell(idx.date);
    if (!rawDate) {
      // A wholly blank row at the end of a sheet is normal, not an error.
      if (row.every((c) => !c || !c.trim())) return;
      skipped.push({ rowNumber, reason: 'no_date' });
      return;
    }

    const date = parseHumanDate(rawDate);
    if (!date) {
      skipped.push({ rowNumber, reason: 'bad_date' });
      return;
    }

    const vehicle = normaliseVehicle(cell(idx.vehicle));
    if (!vehicle) {
      skipped.push({ rowNumber, reason: 'no_vehicle' });
      return;
    }

    const services = cell(idx.services)
      .split(/[,;/]/)
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    if (services.length === 0) {
      skipped.push({ rowNumber, reason: 'no_services' });
      return;
    }

    jobs.push({
      rowNumber,
      date,
      vehicle,
      customer: cell(idx.customer),
      phone: cell(idx.phone),
      services,
      odometer: cell(idx.odometer),
    });
  });

  return { jobs, skipped };
}

/**
 * Vehicle registrations are the join key across the whole system, so they must
 * normalise consistently: "UP 14 AB 1234", "up14ab1234" and "UP-14-AB-1234" are one
 * vehicle. Without this the same car looks like three customers.
 */
export function normaliseVehicle(raw: string): string {
  return raw.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
}

/** Does this job's free-text service list match the rule? */
function jobMatchesRule(job: JobRow, rule: ServiceRule): boolean {
  return job.services.some((s) => rule.matches.some((m) => s.includes(m.toLowerCase())));
}

/**
 * Find every vehicle+service that is overdue.
 *
 * The most recent contact details win, because people change phones and the latest
 * job card is the best record we have.
 */
export function findDue(jobs: JobRow[], config: RecallConfig, now: Date): DueItem[] {
  // Latest job per vehicle, for contact details.
  const latestByVehicle = new Map<string, JobRow>();
  for (const job of jobs) {
    const existing = latestByVehicle.get(job.vehicle);
    if (!existing || job.date > existing.date) latestByVehicle.set(job.vehicle, job);
  }

  // Latest occurrence of each service, per vehicle.
  const lastService = new Map<string, Map<string, Date>>();
  for (const job of jobs) {
    for (const rule of config.services) {
      if (!jobMatchesRule(job, rule)) continue;
      let perVehicle = lastService.get(job.vehicle);
      if (!perVehicle) {
        perVehicle = new Map();
        lastService.set(job.vehicle, perVehicle);
      }
      const prev = perVehicle.get(rule.key);
      if (!prev || job.date > prev) perVehicle.set(rule.key, job.date);
    }
  }

  const due: DueItem[] = [];

  for (const [vehicle, perVehicle] of lastService) {
    const latest = latestByVehicle.get(vehicle);
    if (!latest) continue;

    for (const rule of config.services) {
      const lastDone = perVehicle.get(rule.key);
      // Never done is not "due" — we only chase services this vehicle has actually
      // had. Suggesting a service they never bought is a sales pitch, not a reminder.
      if (!lastDone) continue;

      const monthsAgo = monthsBetween(lastDone, now);
      if (monthsAgo < rule.intervalMonths) continue;

      due.push({
        vehicle,
        customer: latest.customer,
        phone: latest.phone,
        service: rule,
        lastDone,
        monthsAgo,
      });
    }
  }

  // Most overdue first — if the owner only taps ten, they should be the best ten.
  due.sort((a, b) => {
    if (b.monthsAgo !== a.monthsAgo) return b.monthsAgo - a.monthsAgo;
    return a.vehicle.localeCompare(b.vehicle);
  });

  return due;
}

/**
 * The idempotency key for one reminder.
 *
 * Vehicle registration + service + period. Contains NO personal data — no name, no
 * phone number. See project-docs/Security.md §5.
 */
export function actionKey(item: DueItem, period: string): string {
  return `recall:${item.vehicle}:${item.service.key}:${period}`;
}

/** 'A' → 0, 'B' → 1, 'AA' → 26. */
export function columnIndex(letter: string): number {
  let n = 0;
  for (const ch of letter.trim().toUpperCase()) {
    const v = ch.charCodeAt(0) - 64;
    if (v < 1 || v > 26) throw new Error(`Invalid column letter: ${letter}`);
    n = n * 26 + v;
  }
  return n - 1;
}
