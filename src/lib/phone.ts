/**
 * Phone normalisation and WhatsApp link building.
 *
 * Numbers in a garage's book are written every possible way: "98765 43210",
 * "+91-98765-43210", "098765 43210", "9876543210 (son)". A wrong normalisation sends
 * a reminder to a stranger, so this returns null rather than guessing.
 */

/**
 * Normalise to bare national digits, or null if it cannot be trusted.
 * `countryCode` is the client's country calling code, e.g. '91' for India.
 */
export function normalisePhone(raw: string, countryCode: string): string | null {
  if (!raw) return null;

  // Strip everything except digits and a leading +. Notes like "(son)" fall away.
  let digits = raw.replace(/[^\d+]/g, '');
  if (!digits) return null;

  // +91XXXXXXXXXX or 0091XXXXXXXXXX → drop the country code
  if (digits.startsWith('+')) digits = digits.slice(1);
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.length > 10 && digits.startsWith(countryCode)) {
    digits = digits.slice(countryCode.length);
  }

  // Domestic trunk prefix: 09876543210
  if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);

  // India: mobile numbers are 10 digits starting 6-9. A landline or a mistyped
  // number is not something we will message.
  if (countryCode === '91') {
    if (!/^[6-9]\d{9}$/.test(digits)) return null;
    return digits;
  }

  // Other countries: accept a plausible 7-15 digit national number.
  if (!/^\d{7,15}$/.test(digits)) return null;
  return digits;
}

/** Full international number without the +, as wa.me expects: 919876543210 */
export function toWhatsAppNumber(raw: string, countryCode: string): string | null {
  const national = normalisePhone(raw, countryCode);
  return national ? `${countryCode}${national}` : null;
}

/**
 * A click-to-send WhatsApp link. Opening it puts the message in the compose box —
 * the owner still presses send.
 *
 * This is the whole mechanism behind the free tier, and it is shown openly on the
 * playbook page. Truly automated sending needs Meta's paid Business Platform.
 */
export function whatsAppLink(raw: string, countryCode: string, message: string): string | null {
  const number = toWhatsAppNumber(raw, countryCode);
  if (!number) return null;
  return `https://wa.me/${number}?text=${encodeURIComponent(message)}`;
}

/**
 * The same link as a Google Sheets HYPERLINK formula, so the owner sees a tappable
 * "Send" cell rather than a wall of URL text.
 */
export function whatsAppFormula(
  raw: string,
  countryCode: string,
  message: string,
  label = 'Send'
): string | null {
  const link = whatsAppLink(raw, countryCode, message);
  if (!link) return null;
  // Escape double quotes for the formula string literal.
  const safeLink = link.replace(/"/g, '""');
  const safeLabel = label.replace(/"/g, '""');
  return `=HYPERLINK("${safeLink}","${safeLabel}")`;
}
