import { describe, expect, it } from 'vitest';
import { normalisePhone, toWhatsAppNumber, whatsAppFormula, whatsAppLink } from './phone.js';

describe('normalisePhone (India)', () => {
  it('accepts the ways a number gets written in a job card book', () => {
    const variants = [
      '9876543210',
      '98765 43210',
      '98765-43210',
      '+91 98765 43210',
      '+919876543210',
      '0091 9876543210',
      '09876543210',
      '9876543210 (son)',
    ];
    for (const v of variants) {
      expect(normalisePhone(v, '91'), v).toBe('9876543210');
    }
  });

  it('rejects anything it cannot trust rather than guessing', () => {
    // Sending a customer reminder to a stranger is worse than sending nothing.
    const bad = ['', '   ', '12345', '1234567890', '5876543210', '98765432101', 'no number', 'N/A'];
    for (const v of bad) {
      expect(normalisePhone(v, '91'), v).toBeNull();
    }
  });

  it('rejects landlines, which start outside 6-9', () => {
    expect(normalisePhone('0512 2345678', '91')).toBeNull();
  });
});

describe('toWhatsAppNumber', () => {
  it('prefixes the country code without a plus', () => {
    expect(toWhatsAppNumber('98765 43210', '91')).toBe('919876543210');
  });

  it('returns null for an untrustworthy number', () => {
    expect(toWhatsAppNumber('12345', '91')).toBeNull();
  });
});

describe('whatsAppLink', () => {
  it('builds a wa.me link with the message encoded', () => {
    const link = whatsAppLink('9876543210', '91', 'Namaste ji, your car is due');
    expect(link).toBe('https://wa.me/919876543210?text=Namaste%20ji%2C%20your%20car%20is%20due');
  });

  it('encodes characters that would otherwise break the URL', () => {
    const link = whatsAppLink('9876543210', '91', 'A&B ?x #1 100%');
    expect(link).toContain('%26'); // &
    expect(link).toContain('%3F'); // ?
    expect(link).toContain('%23'); // #
    expect(link).not.toMatch(/text=.*[&?#]/);
  });
});

describe('whatsAppFormula', () => {
  it('produces a tappable HYPERLINK cell', () => {
    const formula = whatsAppFormula('9876543210', '91', 'hello');
    expect(formula).toBe('=HYPERLINK("https://wa.me/919876543210?text=hello","Send")');
  });

  it('escapes quotes so the formula cannot be broken out of', () => {
    const formula = whatsAppFormula('9876543210', '91', 'he said "hi"', 'Se"nd');
    // Message quotes are URL-encoded; label quotes are doubled per Sheets escaping.
    expect(formula).toContain('%22');
    expect(formula).toContain('"Se""nd"');
  });

  it('returns null when there is no usable number', () => {
    expect(whatsAppFormula('N/A', '91', 'hello')).toBeNull();
  });
});
