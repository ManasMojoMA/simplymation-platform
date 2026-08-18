import { describe, expect, it } from 'vitest';
import { recallConfigSchema, type RecallConfig } from './config.js';
import { actionKey, columnIndex, findDue, normaliseVehicle, parseJobs } from './due.js';

const config: RecallConfig = recallConfigSchema.parse({
  businessName: 'Test Tyres',
  sheetId: 'sheet-1',
  services: [
    { key: 'alignment', label: 'wheel alignment', matches: ['alignment'], intervalMonths: 6 },
    { key: 'balancing', label: 'wheel balancing', matches: ['balancing', 'balance'], intervalMonths: 6 },
    { key: 'tyres', label: 'new tyres', matches: ['tyre', 'tire'], intervalMonths: 36 },
  ],
});

const NOW = new Date(2026, 7, 5); // 5 Aug 2026

function sheet(...rows: string[][]): string[][] {
  return rows;
}

describe('normaliseVehicle', () => {
  it('treats spacing and punctuation variants as one vehicle', () => {
    const forms = ['UP 14 AB 1234', 'up14ab1234', 'UP-14-AB-1234', ' UP14AB1234 '];
    const normalised = new Set(forms.map(normaliseVehicle));
    expect(normalised.size).toBe(1);
    expect([...normalised][0]).toBe('UP14AB1234');
  });
});

describe('columnIndex', () => {
  it('maps letters to zero-based indexes', () => {
    expect(columnIndex('A')).toBe(0);
    expect(columnIndex('B')).toBe(1);
    expect(columnIndex('Z')).toBe(25);
    expect(columnIndex('AA')).toBe(26);
  });

  it('rejects nonsense', () => {
    expect(() => columnIndex('1')).toThrow();
  });
});

describe('parseJobs', () => {
  it('parses a well-formed row', () => {
    const { jobs, skipped } = parseJobs(
      sheet(['12/08/2025', 'UP 14 AB 1234', 'Ramesh', '98765 43210', 'alignment, balancing', '45000']),
      config
    );
    expect(skipped).toHaveLength(0);
    expect(jobs).toHaveLength(1);
    expect(jobs[0]!.vehicle).toBe('UP14AB1234');
    expect(jobs[0]!.services).toEqual(['alignment', 'balancing']);
    expect(jobs[0]!.date.getFullYear()).toBe(2025);
    expect(jobs[0]!.date.getMonth()).toBe(7); // August
    expect(jobs[0]!.date.getDate()).toBe(12);
  });

  it('skips malformed rows instead of guessing, and says why', () => {
    const { jobs, skipped } = parseJobs(
      sheet(
        ['not a date', 'UP14AB1234', 'A', '9876543210', 'alignment', ''],
        ['12/08/2025', '', 'B', '9876543210', 'alignment', ''],
        ['12/08/2025', 'UP14AB9999', 'C', '9876543210', '', ''],
        ['', '', '', '', '', ''] // trailing blank row — normal, not an error
      ),
      config
    );
    expect(jobs).toHaveLength(0);
    expect(skipped.map((s) => s.reason)).toEqual(['bad_date', 'no_vehicle', 'no_services']);
  });

  it('never puts row contents in the skip reason', () => {
    const { skipped } = parseJobs(
      sheet(['garbage', 'UP14AB1234', 'Ramesh', '9876543210', 'alignment', '']),
      config
    );
    // Security.md §5 — diagnostics must not carry customer data.
    expect(JSON.stringify(skipped)).not.toContain('Ramesh');
    expect(JSON.stringify(skipped)).not.toContain('9876543210');
  });
});

describe('findDue', () => {
  it('flags a service that is past its interval', () => {
    const { jobs } = parseJobs(
      sheet(['05/01/2026', 'UP14AB1234', 'Ramesh', '9876543210', 'alignment', '']),
      config
    );
    const due = findDue(jobs, config, NOW); // 7 months later
    expect(due).toHaveLength(1);
    expect(due[0]!.service.key).toBe('alignment');
    expect(due[0]!.monthsAgo).toBe(7);
  });

  it('does not flag a service done recently', () => {
    const { jobs } = parseJobs(
      sheet(['05/06/2026', 'UP14AB1234', 'Ramesh', '9876543210', 'alignment', '']),
      config
    );
    expect(findDue(jobs, config, NOW)).toHaveLength(0); // only 2 months
  });

  it('is not due on the day before the interval, and is due on the day', () => {
    const dayBefore = parseJobs(
      sheet(['06/02/2026', 'UP14AB1234', 'R', '9876543210', 'alignment', '']),
      config
    ).jobs;
    expect(findDue(dayBefore, config, NOW)).toHaveLength(0);

    const exactly = parseJobs(
      sheet(['05/02/2026', 'UP14AB1234', 'R', '9876543210', 'alignment', '']),
      config
    ).jobs;
    expect(findDue(exactly, config, NOW)).toHaveLength(1);
  });

  it('uses the most recent occurrence of a service, not the first', () => {
    const { jobs } = parseJobs(
      sheet(
        ['05/01/2025', 'UP14AB1234', 'Ramesh', '9876543210', 'alignment', ''],
        ['05/06/2026', 'UP14AB1234', 'Ramesh', '9876543210', 'alignment', '']
      ),
      config
    );
    expect(findDue(jobs, config, NOW)).toHaveLength(0);
  });

  it('never suggests a service the vehicle has never had', () => {
    // Alignment only — must not be chased for tyres it never bought.
    const { jobs } = parseJobs(
      sheet(['05/01/2020', 'UP14AB1234', 'Ramesh', '9876543210', 'alignment', '']),
      config
    );
    const due = findDue(jobs, config, NOW);
    expect(due.map((d) => d.service.key)).toEqual(['alignment']);
  });

  it('uses the latest contact details when the phone number changed', () => {
    const { jobs } = parseJobs(
      sheet(
        ['05/01/2025', 'UP14AB1234', 'Ramesh', '9111111111', 'alignment', ''],
        ['05/02/2026', 'UP14AB1234', 'Ramesh Kumar', '9222222222', 'balancing', '']
      ),
      config
    );
    const due = findDue(jobs, config, NOW);
    expect(due.every((d) => d.phone === '9222222222')).toBe(true);
    expect(due.every((d) => d.customer === 'Ramesh Kumar')).toBe(true);
  });

  it('treats spelling variants of the same vehicle as one', () => {
    const { jobs } = parseJobs(
      sheet(
        ['05/01/2025', 'UP 14 AB 1234', 'Ramesh', '9876543210', 'alignment', ''],
        ['05/06/2026', 'up-14-ab-1234', 'Ramesh', '9876543210', 'alignment', '']
      ),
      config
    );
    // The 2026 job is the latest, so nothing is due.
    expect(findDue(jobs, config, NOW)).toHaveLength(0);
  });

  it('sorts most overdue first', () => {
    const { jobs } = parseJobs(
      sheet(
        ['05/01/2026', 'UP14AB0001', 'A', '9876543210', 'alignment', ''], // 7 months
        ['05/06/2020', 'UP14AB0002', 'B', '9876543211', 'alignment', ''] // 74 months
      ),
      config
    );
    const due = findDue(jobs, config, NOW);
    expect(due[0]!.vehicle).toBe('UP14AB0002');
  });

  it('matches services by substring so "tyre fitting" counts as tyres', () => {
    const { jobs } = parseJobs(
      sheet(['05/01/2020', 'UP14AB1234', 'A', '9876543210', 'tyre fitting x4', '']),
      config
    );
    const due = findDue(jobs, config, NOW);
    expect(due.map((d) => d.service.key)).toContain('tyres');
  });
});

describe('actionKey', () => {
  it('contains no personal data', () => {
    const { jobs } = parseJobs(
      sheet(['05/01/2026', 'UP14AB1234', 'Ramesh', '9876543210', 'alignment', '']),
      config
    );
    const key = actionKey(findDue(jobs, config, NOW)[0]!, '2026-08');
    expect(key).toBe('recall:UP14AB1234:alignment:2026-08');
    expect(key).not.toContain('Ramesh');
    expect(key).not.toContain('9876543210');
  });

  it('is stable within a period and changes across periods', () => {
    const { jobs } = parseJobs(
      sheet(['05/01/2026', 'UP14AB1234', 'R', '9876543210', 'alignment', '']),
      config
    );
    const item = findDue(jobs, config, NOW)[0]!;
    expect(actionKey(item, '2026-08')).toBe(actionKey(item, '2026-08'));
    expect(actionKey(item, '2026-09')).not.toBe(actionKey(item, '2026-08'));
  });
});
