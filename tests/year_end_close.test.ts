import { randomUUID } from 'node:crypto';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApplicationContext } from '../src/main.ts';
import { YearEndCloseService } from '../src/domain/year_end_close.ts';

function withTempYearEnd(fn: (svc: YearEndCloseService, db: ReturnType<ReturnType<typeof createApplicationContext>['storage']['getDatabase']>) => void) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-ye-'));
  const ctx = createApplicationContext(path.join(dir, 'ye.sqlite'), false);
  try {
    fn(new YearEndCloseService(ctx.storage.getDatabase()), ctx.storage.getDatabase());
  } finally {
    ctx.storage.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

function seedPostedActivity(db: ReturnType<ReturnType<typeof createApplicationContext>['storage']['getDatabase']>) {
  const now = new Date().toISOString();
  const cashId = randomUUID();
  const revId = randomUUID();
  const expId = randomUUID();
  const reId = randomUUID();
  const insAcc = db.prepare('INSERT INTO accounts (id, code, name, account_type, currency, created_at) VALUES (?, ?, ?, ?, ?, ?)');
  insAcc.run(cashId, '1010', 'Cash', 'ASSET', 'INR', now);
  insAcc.run(revId, '4010', 'Sales', 'REVENUE', 'INR', now);
  insAcc.run(expId, '5010', 'Rent', 'EXPENSE', 'INR', now);
  insAcc.run(reId, '3200', 'Retained Earnings', 'EQUITY', 'INR', now);

  const j1 = randomUUID();
  db.prepare("INSERT INTO journal_entries (id, entry_date, reference, description, currency, status, created_by, created_at) VALUES (?, '2026-06-01', 'J1', 'Sale', 'INR', 'POSTED', 'u1', ?)").run(j1, now);
  db.prepare('INSERT INTO journal_lines (id, entry_id, account_id, side, amount_minor, line_memo) VALUES (?, ?, ?, ?, ?, ?)').run(randomUUID(), j1, cashId, 'DEBIT', 500_000, 'Cash');
  db.prepare('INSERT INTO journal_lines (id, entry_id, account_id, side, amount_minor, line_memo) VALUES (?, ?, ?, ?, ?, ?)').run(randomUUID(), j1, revId, 'CREDIT', 500_000, 'Sales');

  const j2 = randomUUID();
  db.prepare("INSERT INTO journal_entries (id, entry_date, reference, description, currency, status, created_by, created_at) VALUES (?, '2026-06-05', 'J2', 'Rent', 'INR', 'POSTED', 'u1', ?)").run(j2, now);
  db.prepare('INSERT INTO journal_lines (id, entry_id, account_id, side, amount_minor, line_memo) VALUES (?, ?, ?, ?, ?, ?)').run(randomUUID(), j2, expId, 'DEBIT', 150_000, 'Rent');
  db.prepare('INSERT INTO journal_lines (id, entry_id, account_id, side, amount_minor, line_memo) VALUES (?, ?, ?, ?, ?, ?)').run(randomUUID(), j2, cashId, 'CREDIT', 150_000, 'Cash');
  return { cashId, revId, expId, reId };
}

test('01 preCloseChecks passes on clean database', () => {
  withTempYearEnd((svc) => {
    const chk = svc.preCloseChecks('2026-27', ['2026-04']);
    assert.equal(chk.ready, true);
    assert.equal(chk.unpostedCount, 0);
  });
});

test('02 preCloseChecks detects draft unposted journals as blocking', () => {
  withTempYearEnd((svc, db) => {
    db.prepare("INSERT INTO journal_entries (id, entry_date, reference, description, currency, status, created_by, created_at) VALUES (?, '2026-06-01', 'DRAFT1', 'Draft', 'INR', 'DRAFT', 'u1', ?)").run(randomUUID(), new Date().toISOString());
    const chk = svc.preCloseChecks('2026-27');
    assert.equal(chk.ready, false);
    assert.equal(chk.unpostedCount, 1);
  });
});

test('03 preCloseChecks detects unbalanced journal entry', () => {
  withTempYearEnd((svc, db) => {
    const accId = randomUUID();
    db.prepare("INSERT INTO accounts (id, code, name, account_type, currency, created_at) VALUES (?, '1001', 'Bank', 'ASSET', 'INR', ?)").run(accId, new Date().toISOString());
    const jId = randomUUID();
    db.prepare("INSERT INTO journal_entries (id, entry_date, reference, description, currency, status, created_by, created_at) VALUES (?, '2026-06-01', 'UB1', 'Bad', 'INR', 'POSTED', 'u1', ?)").run(jId, new Date().toISOString());
    db.prepare('INSERT INTO journal_lines (id, entry_id, account_id, side, amount_minor, line_memo) VALUES (?, ?, ?, ?, ?, ?)').run(randomUUID(), jId, accId, 'DEBIT', 1000, 'One-sided');
    const chk = svc.preCloseChecks('2026-27');
    assert.equal(chk.ready, false);
    assert.equal(chk.unbalancedCount, 1);
  });
});

test('04 preCloseChecks warns on unreconciled bank transactions without blocking', () => {
  withTempYearEnd((svc, db) => {
    const accId = randomUUID();
    db.prepare("INSERT INTO accounts (id, code, name, account_type, currency, created_at) VALUES (?, '1002', 'Bank', 'ASSET', 'INR', ?)").run(accId, new Date().toISOString());
    db.prepare("INSERT INTO bank_transactions (id, bank_account_id, txn_date, amount_minor, direction, raw_reference, counterparty, reconciled, imported_at) VALUES (?, ?, '2026-06-01', 1000, 'INFLOW', 'R1', 'C1', 0, ?)").run(randomUUID(), accId, new Date().toISOString());
    const chk = svc.preCloseChecks('2026-27');
    assert.equal(chk.unreconciledBankCount, 1);
    assert.equal(chk.ready, true);
  });
});

test('05 preCloseChecks counts unlocked fiscal periods', () => {
  withTempYearEnd((svc) => {
    const chk = svc.preCloseChecks('2026-27', ['2026-04', '2026-05']);
    assert.equal(chk.openPeriodsCount, 2);
  });
});

test('06 lockYearPeriods locks specified periods cleanly', () => {
  withTempYearEnd((svc) => {
    const out = svc.lockYearPeriods(['2026-04', '2026-05'], 'admin1');
    assert.equal(out.lockedCount, 2);
    const chk = svc.preCloseChecks('2026-27', ['2026-04', '2026-05']);
    assert.equal(chk.openPeriodsCount, 0);
  });
});

test('07 computeAccountBalances aggregates posted journals accurately', () => {
  withTempYearEnd((svc, db) => {
    seedPostedActivity(db);
    const snaps = svc.computeAccountBalances('2026-12-31');
    const cash = snaps.find((s) => s.code === '1010');
    assert.equal(cash?.netDebitMinor, 350_000);
  });
});

test('08 executeYearEndClose dryRun computes net profit and closing lines without DB mutation', () => {
  withTempYearEnd((svc, db) => {
    seedPostedActivity(db);
    const dry = svc.executeYearEndClose({
      fiscalYear: '2026-27',
      closeDate: '2027-03-31',
      nextYearOpenDate: '2027-04-01',
      periodKeys: ['2026-04'],
      dryRun: true,
      actorId: 'u1',
    });
    assert.equal(dry.dryRun, true);
    assert.equal(dry.netProfitMinor, 350_000);
    assert.equal(dry.closingEntryId, null);
    assert.equal(svc.listClosures().length, 0);
  });
});

test('09 dryRun does not lock fiscal periods', () => {
  withTempYearEnd((svc, db) => {
    seedPostedActivity(db);
    svc.executeYearEndClose({
      fiscalYear: '2026-27',
      closeDate: '2027-03-31',
      nextYearOpenDate: '2027-04-01',
      periodKeys: ['2026-04'],
      dryRun: true,
      actorId: 'u1',
    });
    assert.equal(svc.preCloseChecks('2026-27', ['2026-04']).openPeriodsCount, 1);
  });
});

test('10 executeYearEndClose posts balanced closing journal & zeroes P&L', () => {
  withTempYearEnd((svc, db) => {
    seedPostedActivity(db);
    const res = svc.executeYearEndClose({
      fiscalYear: '2026-27',
      closeDate: '2027-03-31',
      nextYearOpenDate: '2027-04-01',
      periodKeys: ['2026-04', '2027-03'],
      actorId: 'u1',
    });
    assert.equal(res.status, 'CLOSED');
    assert.ok(res.closingEntryId);
    assert.equal(res.comparison.after.revenueMinor, 0);
    assert.equal(res.comparison.after.expenseMinor, 0);
    assert.equal(res.comparison.after.retainedEarningsMinor, 350_000);
  });
});

test('11 executeYearEndClose locks all periodKeys', () => {
  withTempYearEnd((svc, db) => {
    seedPostedActivity(db);
    const res = svc.executeYearEndClose({
      fiscalYear: '2026-27',
      closeDate: '2027-03-31',
      nextYearOpenDate: '2027-04-01',
      periodKeys: ['2026-04', '2026-05'],
      actorId: 'u1',
    });
    assert.equal(res.lockedPeriods, 2);
    assert.equal(svc.preCloseChecks('2026-27', ['2026-04', '2026-05']).openPeriodsCount, 0);
  });
});

test('12 executeYearEndClose prevents closing same fiscal year twice', () => {
  withTempYearEnd((svc, db) => {
    seedPostedActivity(db);
    svc.executeYearEndClose({ fiscalYear: '2026-27', closeDate: '2027-03-31', nextYearOpenDate: '2027-04-01', periodKeys: [], actorId: 'u1' });
    assert.throws(
      () => svc.executeYearEndClose({ fiscalYear: '2026-27', closeDate: '2027-03-31', nextYearOpenDate: '2027-04-01', periodKeys: [], actorId: 'u1' }),
      /already closed/,
    );
  });
});

test('13 closing balances stay balanced Assets === Liabilities + Equity after close', () => {
  withTempYearEnd((svc, db) => {
    seedPostedActivity(db);
    const res = svc.executeYearEndClose({ fiscalYear: '2026-27', closeDate: '2027-03-31', nextYearOpenDate: '2027-04-01', periodKeys: [], actorId: 'u1' });
    assert.equal(res.comparison.after.assetsMinor, res.comparison.after.liabilitiesEquityMinor);
  });
});

test('14 reopenFiscalYear requires a valid reason (>= 5 chars)', () => {
  withTempYearEnd((svc, db) => {
    seedPostedActivity(db);
    const res = svc.executeYearEndClose({ fiscalYear: '2026-27', closeDate: '2027-03-31', nextYearOpenDate: '2027-04-01', periodKeys: ['2026-04'], actorId: 'u1' });
    assert.throws(() => svc.reopenFiscalYear(res.closureId, 'u1', 'no', '2027-04-05'), /reason/);
  });
});

test('15 reopenFiscalYear posts counter-posting reversal & unlocks periods', () => {
  withTempYearEnd((svc, db) => {
    seedPostedActivity(db);
    const res = svc.executeYearEndClose({ fiscalYear: '2026-27', closeDate: '2027-03-31', nextYearOpenDate: '2027-04-01', periodKeys: ['2026-04'], actorId: 'u1' });
    const reo = svc.reopenFiscalYear(res.closureId, 'admin1', 'Auditor requested adjustment', '2027-04-02');
    assert.ok(reo.reversalEntryId);
    assert.equal(svc.preCloseChecks('2026-27', ['2026-04']).openPeriodsCount, 1);
  });
});

test('16 reopenFiscalYear cannot reopen same closure twice', () => {
  withTempYearEnd((svc, db) => {
    seedPostedActivity(db);
    const res = svc.executeYearEndClose({ fiscalYear: '2026-27', closeDate: '2027-03-31', nextYearOpenDate: '2027-04-01', periodKeys: [], actorId: 'u1' });
    svc.reopenFiscalYear(res.closureId, 'admin1', 'Audit adjustment 1', '2027-04-02');
    assert.throws(() => svc.reopenFiscalYear(res.closureId, 'admin1', 'Audit adjustment 2', '2027-04-03'), /REOPENED/);
  });
});

test('17 getAuditLog tracks CLOSED and REOPENED actions', () => {
  withTempYearEnd((svc, db) => {
    seedPostedActivity(db);
    const res = svc.executeYearEndClose({ fiscalYear: '2026-27', closeDate: '2027-03-31', nextYearOpenDate: '2027-04-01', periodKeys: [], actorId: 'u1' });
    svc.reopenFiscalYear(res.closureId, 'u2', 'Late vendor bill', '2027-04-05');
    const log = svc.getAuditLog(res.closureId);
    assert.equal(log.length, 2);
    assert.equal(log[0].action, 'CLOSED');
    assert.equal(log[1].action, 'REOPENED');
  });
});

test('18 getComparisonReport returns saved before/after comparison', () => {
  withTempYearEnd((svc, db) => {
    seedPostedActivity(db);
    const res = svc.executeYearEndClose({ fiscalYear: '2026-27', closeDate: '2027-03-31', nextYearOpenDate: '2027-04-01', periodKeys: [], actorId: 'u1' });
    const cmp = svc.getComparisonReport(res.closureId);
    assert.equal(cmp.before.netProfitMinor, 350_000);
    assert.equal(cmp.after.netProfitMinor, 0);
  });
});

test('19 auto-creates 3200 Retained Earnings if none exists', () => {
  withTempYearEnd((svc) => {
    const dry = svc.executeYearEndClose({ fiscalYear: '2026-27', closeDate: '2027-03-31', nextYearOpenDate: '2027-04-01', periodKeys: [], dryRun: true, actorId: 'u1' });
    assert.ok(dry.retainedEarningsAccountId);
  });
});

test('20 throws when explicit retainedEarningsAccountId does not exist', () => {
  withTempYearEnd((svc) => {
    assert.throws(
      () => svc.executeYearEndClose({ fiscalYear: '2026-27', closeDate: '2027-03-31', nextYearOpenDate: '2027-04-01', periodKeys: [], retainedEarningsAccountId: 'bad-id', actorId: 'u1' }),
      /not found/,
    );
  });
});

test('21 handles net loss close properly (DEBIT Retained Earnings)', () => {
  withTempYearEnd((svc, db) => {
    const now = new Date().toISOString();
    const cashId = randomUUID();
    const expId = randomUUID();
    const reId = randomUUID();
    db.prepare('INSERT INTO accounts (id, code, name, account_type, currency, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(cashId, '1010', 'Cash', 'ASSET', 'INR', now);
    db.prepare('INSERT INTO accounts (id, code, name, account_type, currency, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(expId, '5010', 'Rent', 'EXPENSE', 'INR', now);
    db.prepare('INSERT INTO accounts (id, code, name, account_type, currency, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(reId, '3200', 'Retained Earnings', 'EQUITY', 'INR', now);

    const jId = randomUUID();
    db.prepare("INSERT INTO journal_entries (id, entry_date, reference, description, currency, status, created_by, created_at) VALUES (?, '2026-06-01', 'LOSS1', 'Loss', 'INR', 'POSTED', 'u1', ?)").run(jId, now);
    db.prepare('INSERT INTO journal_lines (id, entry_id, account_id, side, amount_minor, line_memo) VALUES (?, ?, ?, ?, ?, ?)').run(randomUUID(), jId, expId, 'DEBIT', 100_000, 'Exp');
    db.prepare('INSERT INTO journal_lines (id, entry_id, account_id, side, amount_minor, line_memo) VALUES (?, ?, ?, ?, ?, ?)').run(randomUUID(), jId, cashId, 'CREDIT', 100_000, 'Cash');

    const res = svc.executeYearEndClose({ fiscalYear: '2026-27', closeDate: '2027-03-31', nextYearOpenDate: '2027-04-01', periodKeys: [], actorId: 'u1' });
    assert.equal(res.netProfitMinor, -100_000);
    const reLine = res.closingLines.find((l) => l.accountId === reId);
    assert.equal(reLine?.side, 'DEBIT');
  });
});

test('22 per-entity closure isolates entityCode closures independently', () => {
  withTempYearEnd((svc, db) => {
    seedPostedActivity(db);
    svc.executeYearEndClose({ fiscalYear: '2026-27', entityCode: 'ENT_A', closeDate: '2027-03-31', nextYearOpenDate: '2027-04-01', periodKeys: [], actorId: 'u1' });
    const entB = svc.executeYearEndClose({ fiscalYear: '2026-27', entityCode: 'ENT_B', closeDate: '2027-03-31', nextYearOpenDate: '2027-04-01', periodKeys: [], dryRun: true, actorId: 'u1' });
    assert.equal(entB.fiscalYear, '2026-27');
  });
});

test('23 closing lines sum to balanced DR === CR', () => {
  withTempYearEnd((svc, db) => {
    seedPostedActivity(db);
    const dry = svc.executeYearEndClose({ fiscalYear: '2026-27', closeDate: '2027-03-31', nextYearOpenDate: '2027-04-01', periodKeys: [], dryRun: true, actorId: 'u1' });
    const dr = dry.closingLines.filter((l) => l.side === 'DEBIT').reduce((s, l) => s + l.amountMinor, 0);
    const cr = dry.closingLines.filter((l) => l.side === 'CREDIT').reduce((s, l) => s + l.amountMinor, 0);
    assert.equal(dr, cr);
  });
});

test('24 listClosures lists closed and reopened years in descending order', () => {
  withTempYearEnd((svc, db) => {
    seedPostedActivity(db);
    const r = svc.executeYearEndClose({ fiscalYear: '2026-27', closeDate: '2027-03-31', nextYearOpenDate: '2027-04-01', periodKeys: [], actorId: 'u1' });
    svc.reopenFiscalYear(r.closureId, 'u1', 'Need fix', '2027-04-05');
    assert.equal(svc.listClosures()[0].status, 'REOPENED');
  });
});

test('25 reopenFiscalYear throws on unknown closureId', () => {
  withTempYearEnd((svc) => {
    assert.throws(() => svc.reopenFiscalYear('missing-id', 'u1', 'Valid reason here', '2027-04-01'), /not found/);
  });
});

test('26 getComparisonReport throws on unknown closureId', () => {
  withTempYearEnd((svc) => {
    assert.throws(() => svc.getComparisonReport('missing-id'), /not found/);
  });
});

test('27 can re-close fiscal year after reopening', () => {
  withTempYearEnd((svc, db) => {
    seedPostedActivity(db);
    const first = svc.executeYearEndClose({ fiscalYear: '2026-27', closeDate: '2027-03-31', nextYearOpenDate: '2027-04-01', periodKeys: [], actorId: 'u1' });
    svc.reopenFiscalYear(first.closureId, 'u1', 'Reopen for accrual', '2027-04-02');
    const second = svc.executeYearEndClose({ fiscalYear: '2026-27', closeDate: '2027-03-31', nextYearOpenDate: '2027-04-01', periodKeys: [], actorId: 'u1' });
    assert.equal(second.status, 'CLOSED');
  });
});

test('28 computeAccountBalances date cutoff excludes future journals', () => {
  withTempYearEnd((svc, db) => {
    seedPostedActivity(db);
    const early = svc.computeAccountBalances('2026-06-02');
    const cash = early.find((s) => s.code === '1010');
    assert.equal(cash?.netDebitMinor, 500_000);
  });
});

test('29 executeYearEndClose blocks when unposted drafts exist', () => {
  withTempYearEnd((svc, db) => {
    db.prepare("INSERT INTO journal_entries (id, entry_date, reference, description, currency, status, created_by, created_at) VALUES (?, '2026-06-01', 'D99', 'Draft', 'INR', 'DRAFT', 'u1', ?)").run(randomUUID(), new Date().toISOString());
    assert.throws(
      () => svc.executeYearEndClose({ fiscalYear: '2026-27', closeDate: '2027-03-31', nextYearOpenDate: '2027-04-01', periodKeys: [], actorId: 'u1' }),
      /pre-close checks failed/,
    );
  });
});

test('30 openingLines only include BS accounts (ASSET/LIABILITY/EQUITY)', () => {
  withTempYearEnd((svc, db) => {
    seedPostedActivity(db);
    const dry = svc.executeYearEndClose({ fiscalYear: '2026-27', closeDate: '2027-03-31', nextYearOpenDate: '2027-04-01', periodKeys: [], dryRun: true, actorId: 'u1' });
    assert.ok(dry.openingLines.every((l) => ['ASSET', 'LIABILITY', 'EQUITY'].includes(l.accountType)));
  });
});

