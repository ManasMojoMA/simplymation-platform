/**
 * Building the message the owner will send.
 *
 * Kept pure and separate from the run so the wording can be tested and previewed in
 * the console later without touching anyone's data.
 */

import { formatDisplayDate } from '../../lib/dates.js';
import type { RecallConfig } from './config.js';
import type { DueItem } from './due.js';

/**
 * Fill {{placeholders}}. Unknown placeholders are left untouched rather than replaced
 * with "undefined" — a visible {{typo}} in a draft is far better than a message that
 * reads "your undefined is due".
 */
export function renderTemplate(template: string, vars: Record<string, string>): string {
  return template.replace(/\{\{\s*(\w+)\s*\}\}/g, (match, key: string) =>
    Object.prototype.hasOwnProperty.call(vars, key) ? vars[key]! : match
  );
}

export function buildMessage(item: DueItem, config: RecallConfig): string {
  // A blank name is common in a job card book. "Namaste ji" reads badly, so fall back
  // to something neutral that still sounds like a person wrote it.
  const name = item.customer.trim() || 'Sir/Madam';

  return renderTemplate(config.messageTemplate, {
    name,
    vehicle: item.vehicle,
    service: item.service.label,
    business: config.businessName,
    lastDone: formatDisplayDate(item.lastDone),
    monthsAgo: String(item.monthsAgo),
  });
}
