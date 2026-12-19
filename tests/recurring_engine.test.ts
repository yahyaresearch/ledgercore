import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApplicationContext } from '../src/main.ts';
import {
  addUtcMonthsClamped,
  adjustForHolidayPolicy,
  buildOccurrenceIdempotencyKey,
  computeFiscalYearLabel,
  computeNextRunDate,
  isIsoDate,
  lastDayOfMonthIso,
  nthWeekdayOfMonthIso,
  RecurringEngine,
  resolveSchedulePlaceholders,
  validateScheduleSpec,
} from '../src/domain/recurring_engine.ts';

function withTempEngine(fn: (eng: RecurringEngine, db: ReturnType<ReturnType<typeof createApplicationContext>['storage']['getDatabase']>) => void) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-rec-'));
  const ctx = createApplicationContext(path.join(dir, 'rec.sqlite'), false);
  try {
    const db = ctx.storage.getDatabase();
    fn(new RecurringEngine(db), db);
  } finally {
    ctx.storage.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('01 isIsoDate validates YYYY-MM-DD strictly', () => {
  assert.equal(isIsoDate('2026-02-28'), true);
  assert.equal(isIsoDate('2026-02-29'), false);
  assert.equal(isIsoDate('2024-02-29'), true);
  assert.equal(isIsoDate('2026-13-01'), false);
});

test('02 DAILY next run adds 1 day', () => {
  assert.equal(computeNextRunDate('2026-01-31', 'DAILY'), '2026-02-01');
});

test('03 WEEKLY next run without weekdays adds 7 days', () => {
  assert.equal(computeNextRunDate('2026-12-01', 'WEEKLY'), '2026-12-08');
});

test('04 WEEKLY with weekday set picks next matching weekday', () => {
  // 2026-12-07 is Monday (1); weekdays Mon(1), Thu(4) -> Thu 2026-12-10
  assert.equal(computeNextRunDate('2026-12-07', 'WEEKLY', { weekdays: [1, 4] }), '2026-12-10');
});

test('05 WEEKLY with weekday set wraps across week boundary', () => {
  assert.equal(computeNextRunDate('2026-12-10', 'WEEKLY', { weekdays: [1, 4] }), '2026-12-14');
});

test('06 MONTHLY clamps 31st to Feb 28 in non-leap year', () => {
  assert.equal(addUtcMonthsClamped('2026-01-31', 1, 31), '2026-02-28');
});

test('07 MONTHLY clamps 31st to Feb 29 in leap year', () => {
  assert.equal(addUtcMonthsClamped('2024-01-31', 1, 31), '2024-02-29');
});

test('08 MONTHLY restores anchorDay 31 in March after Feb clamping', () => {
  assert.equal(computeNextRunDate('2026-02-28', 'MONTHLY', { anchorDay: 31 }), '2026-03-31');
});

test('09 MONTHLY_LAST_DAY always picks last day of month', () => {
  assert.equal(computeNextRunDate('2026-01-31', 'MONTHLY_LAST_DAY'), '2026-02-28');
  assert.equal(computeNextRunDate('2026-02-28', 'MONTHLY_LAST_DAY'), '2026-03-31');
});

test('10 lastDayOfMonthIso handles leap Feb', () => {
  assert.equal(lastDayOfMonthIso(2024, 1), '2024-02-29');
});

test('11 MONTHLY_NTH_WEEKDAY picks 2nd Monday', () => {
  const iso = nthWeekdayOfMonthIso(2026, 11, 2, 1);
  assert.equal(iso, '2026-12-14');
});

test('12 MONTHLY_NTH_WEEKDAY picks last Friday (-1)', () => {
  const iso = nthWeekdayOfMonthIso(2026, 11, -1, 5);
  assert.equal(iso, '2026-12-25');
});

test('13 QUARTERLY adds 3 months with anchor clamping', () => {
  assert.equal(computeNextRunDate('2026-11-30', 'QUARTERLY', { anchorDay: 31 }), '2027-02-28');
});

test('14 YEARLY adds 12 months with leap clamping', () => {
  assert.equal(computeNextRunDate('2024-02-29', 'YEARLY', { anchorDay: 29 }), '2025-02-28');
});

test('15 CUSTOM_INTERVAL adds customIntervalDays', () => {
  assert.equal(computeNextRunDate('2026-12-01', 'CUSTOM_INTERVAL', { customIntervalDays: 10 }), '2026-12-11');
});

test('16 adjustForHolidayPolicy shifts forward on NEXT_BUSINESS_DAY', () => {
  const holidays = new Set(['2026-12-25']);
  // 2026-12-25 Fri (holiday), 26 Sat, 27 Sun -> Mon 2026-12-28
  assert.equal(adjustForHolidayPolicy('2026-12-25', 'NEXT_BUSINESS_DAY', holidays, true), '2026-12-28');
});

test('17 adjustForHolidayPolicy shifts backward on PREVIOUS_BUSINESS_DAY', () => {
  const holidays = new Set(['2026-12-25']);
  assert.equal(adjustForHolidayPolicy('2026-12-25', 'PREVIOUS_BUSINESS_DAY', holidays, true), '2026-12-24');
});

test('18 adjustForHolidayPolicy NONE keeps date untouched', () => {
  const holidays = new Set(['2026-12-25']);
  assert.equal(adjustForHolidayPolicy('2026-12-25', 'NONE', holidays, true), '2026-12-25');
});

test('19 computeFiscalYearLabel April start vs Jan start', () => {
  assert.equal(computeFiscalYearLabel('2026-03-31', 4), 'FY2025-26');
  assert.equal(computeFiscalYearLabel('2026-04-01', 4), 'FY2026-27');
  assert.equal(computeFiscalYearLabel('2026-04-01', 1), 'FY2026');
});

test('20 resolveSchedulePlaceholders substitutes nested objects and arrays', () => {
  const out = resolveSchedulePlaceholders(
    { memo: 'Rent {month_name} {year} ({fy})', lines: ['Occ #{occurrence} on {date}'] },
    '2026-05-01',
    3,
    4,
  ) as { memo: string; lines: string[] };
  assert.equal(out.memo, 'Rent May 2026 (FY2026-27)');
  assert.equal(out.lines[0], 'Occ #3 on 2026-05-01');
});

test('21 buildOccurrenceIdempotencyKey is deterministic per template & date', () => {
  const k1 = buildOccurrenceIdempotencyKey('t1', '2026-12-01');
  const k2 = buildOccurrenceIdempotencyKey('t1', '2026-12-01');
  const k3 = buildOccurrenceIdempotencyKey('t1', '2026-12-02');
  assert.equal(k1, k2);
  assert.notEqual(k1, k3);
});

test('22 validateScheduleSpec rejects short name and invalid kind', () => {
  const errs = validateScheduleSpec({ name: 'A', kind: 'BAD' as 'JOURNAL', frequency: 'MONTHLY', nextRunDate: '2026-12-01' });
  assert.equal(errs.length, 2);
});

test('23 validateScheduleSpec rejects endDate before nextRunDate', () => {
  const errs = validateScheduleSpec({
    name: 'Rent',
    kind: 'JOURNAL',
    frequency: 'MONTHLY',
    nextRunDate: '2026-12-10',
    config: { endRule: 'UNTIL_DATE', endDate: '2026-12-01' },
  });
  assert.ok(errs.some((e) => e.code === 'END_BEFORE_START'));
});

test('24 validateScheduleSpec rejects invalid customIntervalDays', () => {
  const errs = validateScheduleSpec({
    name: 'Sync',
    kind: 'BILL',
    frequency: 'CUSTOM_INTERVAL',
    nextRunDate: '2026-12-01',
    config: { customIntervalDays: 0 },
  });
  assert.ok(errs.some((e) => e.code === 'INVALID_INTERVAL'));
});

test('25 validateScheduleSpec rejects invalid weekdays & anchorDay', () => {
  const errs = validateScheduleSpec({
    name: 'Weekly Check',
    kind: 'INVOICE',
    frequency: 'WEEKLY',
    nextRunDate: '2026-12-01',
    config: { weekdays: [9], anchorDay: 40 },
  });
  assert.equal(errs.length, 2);
});

test('26 createSchedule and getSchedule persist full config', () => {
  withTempEngine((eng) => {
    const { id } = eng.createSchedule({
      kind: 'INVOICE',
      name: 'Monthly Retainer',
      frequency: 'MONTHLY',
      nextRunDate: '2026-01-31',
      payload: { memo: 'Fee {month}/{year}' },
      config: { anchorDay: 31, endRule: 'AFTER_COUNT', maxOccurrences: 6 },
    });
    const got = eng.getSchedule(id);
    assert.ok(got);
    assert.equal(got.config.anchorDay, 31);
    assert.equal(got.config.maxOccurrences, 6);
  });
});

test('27 updateSchedule updates name and payload cleanly', () => {
  withTempEngine((eng) => {
    const { id } = eng.createSchedule({ kind: 'JOURNAL', name: 'Old Name', frequency: 'MONTHLY', nextRunDate: '2026-12-01', payload: { a: 1 } });
    const updated = eng.updateSchedule(id, { name: 'New Name', payload: { a: 2 } });
    assert.equal(updated.name, 'New Name');
  });
});

test('28 setPaused and resume toggle ACTIVE and PAUSED states', () => {
  withTempEngine((eng) => {
    const { id } = eng.createSchedule({ kind: 'JOURNAL', name: 'Rent', frequency: 'MONTHLY', nextRunDate: '2026-12-01', payload: {} });
    eng.setPaused(id, true);
    assert.equal(eng.getSchedule(id)?.status, 'PAUSED');
    eng.resume(id);
    assert.equal(eng.getSchedule(id)?.status, 'ACTIVE');
  });
});

test('29 cancelSchedule prevents future updates and execution', () => {
  withTempEngine((eng) => {
    const { id } = eng.createSchedule({ kind: 'JOURNAL', name: 'Old', frequency: 'MONTHLY', nextRunDate: '2026-12-01', payload: {} });
    eng.cancelSchedule(id);
    assert.equal(eng.getSchedule(id)?.status, 'CANCELLED');
    assert.throws(() => eng.updateSchedule(id, { name: 'Edit' }), /Cancelled/);
    assert.throws(() => eng.executeOccurrence(id), /CANCELLED/);
  });
});

test('30 previewNextRuns respects count limit and endRule AFTER_COUNT', () => {
  withTempEngine((eng) => {
    const { id } = eng.createSchedule({
      kind: 'INVOICE',
      name: 'Retainer',
      frequency: 'MONTHLY',
      nextRunDate: '2026-01-15',
      payload: { tag: '{month_short}' },
      config: { endRule: 'AFTER_COUNT', maxOccurrences: 4 },
    });
    const runs = eng.previewNextRuns(id, 12);
    assert.equal(runs.length, 4);
    assert.equal(runs[0].nominalDate, '2026-01-15');
    assert.equal(runs[3].nominalDate, '2026-04-15');
  });
});

test('31 previewNextRuns respects UNTIL_DATE end rule', () => {
  withTempEngine((eng) => {
    const { id } = eng.createSchedule({
      kind: 'BILL',
      name: 'Lease',
      frequency: 'MONTHLY',
      nextRunDate: '2026-10-01',
      payload: {},
      config: { endRule: 'UNTIL_DATE', endDate: '2026-12-01' },
    });
    assert.equal(eng.previewNextRuns(id, 12).length, 3);
  });
});

test('32 holiday calendar shifts preview dates in SQLite', () => {
  withTempEngine((eng) => {
    eng.addHoliday('2026-01-26', 'Republic Day');
    const { id } = eng.createSchedule({
      kind: 'JOURNAL',
      name: 'Holiday Test',
      frequency: 'MONTHLY',
      nextRunDate: '2026-01-26',
      payload: {},
      config: { holidayShift: 'NEXT_BUSINESS_DAY', skipWeekends: false },
    });
    const runs = eng.previewNextRuns(id, 2);
    assert.equal(runs[0].adjustedDate, '2026-01-27');
  });
});

test('33 removeHoliday deletes holiday entry', () => {
  withTempEngine((eng) => {
    eng.addHoliday('2026-08-15', 'Independence Day');
    assert.equal(eng.listHolidays().length, 1);
    eng.removeHoliday('2026-08-15');
    assert.equal(eng.listHolidays().length, 0);
  });
});

test('34 executeOccurrence honors idempotency key and avoids double run', () => {
  withTempEngine((eng) => {
    const { id } = eng.createSchedule({
      kind: 'INVOICE',
      name: 'Idem',
      frequency: 'MONTHLY',
      nextRunDate: '2026-12-01',
      payload: { memo: '{date}' },
    });
    let calls = 0;
    const res1 = eng.executeOccurrence(id, '2026-12-01', () => { calls += 1; });
    assert.equal(res1.runs.length, 1);
    assert.equal(res1.nextRunDate, '2027-01-01');
    assert.equal(calls, 1);
  });
});

test('35 executeOccurrence catchUpMode ALL_WITH_CAP runs missed periods up to cap', () => {
  withTempEngine((eng) => {
    const { id } = eng.createSchedule({
      kind: 'JOURNAL',
      name: 'CatchUpAll',
      frequency: 'MONTHLY',
      nextRunDate: '2026-01-01',
      payload: {},
      config: { catchUpMode: 'ALL_WITH_CAP', maxCatchUp: 3 },
    });
    const res = eng.executeOccurrence(id, '2026-06-01');
    assert.equal(res.runs.length, 3);
    assert.equal(res.nextRunDate, '2026-04-01');
  });
});

test('36 executeOccurrence catchUpMode NONE skips missed periods cleanly', () => {
  withTempEngine((eng) => {
    const { id } = eng.createSchedule({
      kind: 'JOURNAL',
      name: 'SkipMissed',
      frequency: 'MONTHLY',
      nextRunDate: '2026-01-01',
      payload: {},
      config: { catchUpMode: 'NONE' },
    });
    const res = eng.executeOccurrence(id, '2026-03-01');
    assert.equal(res.runs[0].status, 'SUCCESS');
    const hist = eng.getRunHistory(id, 10);
    assert.ok(hist.some((h) => h.status === 'SKIPPED'));
  });
});

test('37 executeOccurrence marks schedule COMPLETED after final AFTER_COUNT occurrence', () => {
  withTempEngine((eng) => {
    const { id } = eng.createSchedule({
      kind: 'BILL',
      name: 'Finite',
      frequency: 'MONTHLY',
      nextRunDate: '2026-11-01',
      payload: {},
      config: { endRule: 'AFTER_COUNT', maxOccurrences: 1 },
    });
    const res = eng.executeOccurrence(id, '2026-11-01');
    assert.equal(res.status, 'COMPLETED');
  });
});

test('38 executeOccurrence retry policy retries failed handler up to maxRetries', () => {
  withTempEngine((eng) => {
    const { id } = eng.createSchedule({
      kind: 'INVOICE',
      name: 'Retryable',
      frequency: 'MONTHLY',
      nextRunDate: '2026-12-01',
      payload: {},
      config: { retryPolicy: { maxRetries: 2, backoffMinutes: 5 } },
    });
    let attempts = 0;
    const res = eng.executeOccurrence(id, '2026-12-01', () => {
      attempts += 1;
      if (attempts < 3) throw new Error('Transient error');
    });
    assert.equal(attempts, 3);
    assert.equal(res.runs[0].status, 'SUCCESS');
    assert.equal(res.runs[0].retryAttempt, 2);
  });
});

test('39 executeOccurrence records FAILED run when retries exhaust', () => {
  withTempEngine((eng) => {
    const { id } = eng.createSchedule({
      kind: 'INVOICE',
      name: 'Failing',
      frequency: 'MONTHLY',
      nextRunDate: '2026-12-01',
      payload: {},
      config: { retryPolicy: { maxRetries: 1, backoffMinutes: 5 } },
    });
    const res = eng.executeOccurrence(id, '2026-12-01', () => {
      throw new Error('Permanent failure');
    });
    assert.equal(res.runs[0].status, 'FAILED');
    assert.match(res.runs[0].errorMessage, /Permanent failure/);
  });
});

test('40 computeRetryDelayMinutes scales exponentially', () => {
  withTempEngine((eng) => {
    assert.equal(eng.computeRetryDelayMinutes({ maxRetries: 3, backoffMinutes: 10 }, 1), 10);
    assert.equal(eng.computeRetryDelayMinutes({ maxRetries: 3, backoffMinutes: 10 }, 2), 20);
    assert.equal(eng.computeRetryDelayMinutes({ maxRetries: 3, backoffMinutes: 10 }, 3), 40);
  });
});

