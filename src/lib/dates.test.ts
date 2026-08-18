import { describe, expect, it } from 'vitest';
import { daysBetween, formatDisplayDate, monthsBetween, parseHumanDate, periodKey } from './dates.js';

describe('parseHumanDate', () => {
  it('reads dates DAY FIRST, as written in India', () => {
    // The single most dangerous ambiguity in this system. If this flipped, every
    // reminder would be months out and nobody would notice for a long time.
    const d = parseHumanDate('03/04/2026')!;
    expect(d.getDate()).toBe(3);
    expect(d.getMonth()).toBe(3); // April
  });

  it('accepts the separators people actually use', () => {
    for (const input of ['12/08/2025', '12-08-2025', '12.08.2025', '12/8/25']) {
      const d = parseHumanDate(input)!;
      expect(d, input).not.toBeNull();
      expect(d.getDate(), input).toBe(12);
      expect(d.getMonth(), input).toBe(7);
      expect(d.getFullYear(), input).toBe(2025);
    }
  });

  it('accepts ISO, treating it as unambiguous', () => {
    const d = parseHumanDate('2025-08-12')!;
    expect(d.getDate()).toBe(12);
    expect(d.getMonth()).toBe(7);
  });

  it('accepts written month names', () => {
    const d = parseHumanDate('12 Aug 2025')!;
    expect(d.getMonth()).toBe(7);
    expect(parseHumanDate('12 August 2025')!.getMonth()).toBe(7);
  });

  it('returns null for impossible or unreadable dates', () => {
    for (const bad of ['', 'tomorrow', '31/02/2025', '45/01/2025', '12/13/2025', 'N/A']) {
      expect(parseHumanDate(bad), bad).toBeNull();
    }
  });
});

describe('monthsBetween', () => {
  it('counts whole months only', () => {
    expect(monthsBetween(new Date(2026, 0, 5), new Date(2026, 6, 5))).toBe(6);
    expect(monthsBetween(new Date(2026, 0, 5), new Date(2026, 6, 4))).toBe(5);
    expect(monthsBetween(new Date(2026, 0, 5), new Date(2026, 6, 6))).toBe(6);
  });

  it('handles year boundaries', () => {
    expect(monthsBetween(new Date(2025, 10, 15), new Date(2026, 1, 15))).toBe(3);
  });

  it('is negative when the second date is earlier', () => {
    expect(monthsBetween(new Date(2026, 6, 5), new Date(2026, 0, 5))).toBe(-6);
  });
});

describe('daysBetween', () => {
  it('ignores time of day', () => {
    const a = new Date(2026, 0, 1, 23, 59);
    const b = new Date(2026, 0, 2, 0, 1);
    expect(daysBetween(a, b)).toBe(1);
  });
});

describe('periodKey', () => {
  it('zero-pads the month so keys sort correctly', () => {
    expect(periodKey(new Date(2026, 0, 15))).toBe('2026-01');
    expect(periodKey(new Date(2026, 11, 15))).toBe('2026-12');
  });
});

describe('formatDisplayDate', () => {
  it('formats for a human reading the sheet', () => {
    expect(formatDisplayDate(new Date(2025, 7, 12))).toBe('12 Aug 2025');
  });
});
