/**
 * Date helpers.
 *
 * A garage's job card book is written by hand, so dates arrive in whatever format the
 * person at the counter used. Parsing must be forgiving about format but strict about
 * ambiguity — and in India, day-first is the convention, so 03/04/2026 is 3 April.
 */

/** Whole months from `from` to `to`, ignoring time of day. Negative if `to` is earlier. */
export function monthsBetween(from: Date, to: Date): number {
  let months =
    (to.getFullYear() - from.getFullYear()) * 12 + (to.getMonth() - from.getMonth());
  // Not a full month yet if we have not reached the same day-of-month.
  if (to.getDate() < from.getDate()) months -= 1;
  return months;
}

export function daysBetween(from: Date, to: Date): number {
  const MS_PER_DAY = 24 * 60 * 60 * 1000;
  const a = Date.UTC(from.getFullYear(), from.getMonth(), from.getDate());
  const b = Date.UTC(to.getFullYear(), to.getMonth(), to.getDate());
  return Math.round((b - a) / MS_PER_DAY);
}

/**
 * Parse a date written by a human in an Indian garage.
 *
 * Accepts: 12/08/2025, 12-8-25, 12.08.2025, 2025-08-12, "12 Aug 2025".
 * DAY FIRST — 03/04/2026 is 3 April, not 4 March. Getting this backwards would
 * silently shift every reminder by months, so it is asserted in the tests.
 *
 * Returns null rather than an Invalid Date, so callers must handle bad input.
 */
export function parseHumanDate(input: string): Date | null {
  const raw = input.trim();
  if (!raw) return null;

  // ISO first — unambiguous, so it wins.
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(raw);
  if (iso) {
    return buildDate(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  }

  // d/m/y with / - or . separators
  const dmy = /^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{2}|\d{4})$/.exec(raw);
  if (dmy) {
    const day = Number(dmy[1]);
    const month = Number(dmy[2]);
    let year = Number(dmy[3]);
    if (year < 100) year += year < 70 ? 2000 : 1900;
    return buildDate(year, month, day);
  }

  // "12 Aug 2025" / "12 August 2025"
  const named = /^(\d{1,2})\s+([A-Za-z]{3,})\s+(\d{2}|\d{4})$/.exec(raw);
  if (named) {
    const month = MONTHS.indexOf(named[2]!.slice(0, 3).toLowerCase()) + 1;
    if (month === 0) return null;
    let year = Number(named[3]);
    if (year < 100) year += year < 70 ? 2000 : 1900;
    return buildDate(year, month, Number(named[1]));
  }

  return null;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** Builds a date only if the components describe a real calendar day. */
function buildDate(year: number, month: number, day: number): Date | null {
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const d = new Date(year, month - 1, day);
  // Rejects 31 February, which JS would silently roll into March.
  if (d.getFullYear() !== year || d.getMonth() !== month - 1 || d.getDate() !== day) {
    return null;
  }
  return d;
}

/** `2026-08` — the period key used for idempotency, so one reminder per month per thing. */
export function periodKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/** `12 Aug 2025` — for display back to the garage owner. */
export function formatDisplayDate(d: Date): string {
  const month = MONTHS[d.getMonth()]!;
  return `${d.getDate()} ${month.charAt(0).toUpperCase()}${month.slice(1)} ${d.getFullYear()}`;
}
