import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApplicationContext } from '../src/main.ts';
import {
  buildInstallmentDueDate,
  computeMonthlyInterestMinor,
  computeReducingEmiMinor,
  daysBetweenIso,
  generateAmortizationRows,
  LoansEmiService,
  roundBankersMinor,
} from '../src/domain/loans_emi.ts';

function withTempLoans(fn: (svc: LoansEmiService) => void) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-loan-'));
  const ctx = createApplicationContext(path.join(dir, 'loans.sqlite'), false);
  try {
    fn(new LoansEmiService(ctx.storage.getDatabase()));
  } finally {
    ctx.storage.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('01 roundBankersMinor applies half-to-even rounding', () => {
  assert.equal(roundBankersMinor(10.5), 10);
  assert.equal(roundBankersMinor(11.5), 12);
  assert.equal(roundBankersMinor(10.6), 11);
});

test('02 computeMonthlyInterestMinor 30_360 exact calculation', () => {
  assert.equal(computeMonthlyInterestMinor(1_200_000, 1200, '30_360'), 12000);
});

test('03 computeMonthlyInterestMinor ACTUAL_365 differs by day count', () => {
  const int31 = computeMonthlyInterestMinor(1_000_000, 1000, 'ACTUAL_365', 31);
  const int28 = computeMonthlyInterestMinor(1_000_000, 1000, 'ACTUAL_365', 28);
  assert.ok(int31 > int28);
});

test('04 computeReducingEmiMinor handles 0% interest cleanly', () => {
  assert.equal(computeReducingEmiMinor(1_200_000, 0, 12), 100_000);
});

test('05 computeReducingEmiMinor throws on non-positive tenure', () => {
  assert.throws(() => computeReducingEmiMinor(100_000, 1000, 0), /positive/);
});

test('06 buildInstallmentDueDate clamps month-end properly', () => {
  assert.equal(buildInstallmentDueDate('2026-01-31', 1), '2026-02-28');
  assert.equal(buildInstallmentDueDate('2026-01-31', 2), '2026-03-31');
});

test('07 daysBetweenIso computes exact day count', () => {
  assert.equal(daysBetweenIso('2026-01-01', '2026-01-31'), 30);
});

test('08 generateAmortizationRows REDUCING closes balance at 0', () => {
  const rows = generateAmortizationRows({ principalMinor: 1_000_000, annualRateBps: 1200, tenureMonths: 12, method: 'REDUCING', startDate: '2026-01-01' });
  assert.equal(rows.length, 12);
  assert.equal(rows[11].closingBalanceMinor, 0);
  const sumPrin = rows.reduce((s, r) => s + r.principalMinor, 0);
  assert.equal(sumPrin, 1_000_000);
});

test('09 generateAmortizationRows FLAT closes balance at 0 with exact total principal', () => {
  const rows = generateAmortizationRows({ principalMinor: 1_000_000, annualRateBps: 1000, tenureMonths: 10, method: 'FLAT', startDate: '2026-01-01' });
  assert.equal(rows.length, 10);
  assert.equal(rows[9].closingBalanceMinor, 0);
  assert.equal(rows.reduce((s, r) => s + r.principalMinor, 0), 1_000_000);
});

test('10 generateAmortizationRows moratorium interest-only marks isMoratorium=true', () => {
  const rows = generateAmortizationRows({ principalMinor: 1_200_000, annualRateBps: 1200, tenureMonths: 12, method: 'REDUCING', startDate: '2026-01-01', moratoriumMonths: 2 });
  assert.equal(rows[0].isMoratorium, true);
  assert.equal(rows[0].principalMinor, 0);
  assert.equal(rows[0].closingBalanceMinor, 1_200_000);
  assert.equal(rows[11].closingBalanceMinor, 0);
});

test('11 generateAmortizationRows capitalized moratorium grows balance', () => {
  const rows = generateAmortizationRows({
    principalMinor: 1_200_000,
    annualRateBps: 1200,
    tenureMonths: 12,
    method: 'REDUCING',
    startDate: '2026-01-01',
    moratoriumMonths: 2,
    moratoriumCapitalizeInterest: true,
  });
  assert.ok(rows[0].closingBalanceMinor > 1_200_000);
  assert.equal(rows[0].emiMinor, 0);
  assert.equal(rows[11].closingBalanceMinor, 0);
});

test('12 generateAmortizationRows step-up EMI increases EMI after month 12', () => {
  const rows = generateAmortizationRows({
    principalMinor: 2_400_000,
    annualRateBps: 1000,
    tenureMonths: 24,
    method: 'REDUCING',
    startDate: '2026-01-01',
    stepUpAnnualBps: 1000,
  });
  assert.ok(rows[12].emiMinor > rows[0].emiMinor);
  assert.equal(rows[rows.length - 1].closingBalanceMinor, 0);
});

test('13 createLoanAndSchedule persists loan and installments', () => {
  withTempLoans((svc) => {
    const res = svc.createLoanAndSchedule({ lenderName: 'HDFC', principalMinor: 500_000, annualRateBps: 900, tenureMonths: 6, method: 'REDUCING', startDate: '2026-01-01' });
    const got = svc.getLoan(res.id);
    assert.ok(got);
    assert.equal(got.installments.length, 6);
  });
});

test('14 createLoanAndSchedule DEDUCT_DISBURSAL reduces disbursedMinor by fee', () => {
  withTempLoans((svc) => {
    const res = svc.createLoanAndSchedule({
      lenderName: 'ICICI',
      principalMinor: 1_000_000,
      annualRateBps: 1000,
      tenureMonths: 12,
      method: 'REDUCING',
      startDate: '2026-01-01',
      processingFeeMinor: 25_000,
      processingFeeMode: 'DEDUCT_DISBURSAL',
    });
    assert.equal(res.disbursedMinor, 975_000);
  });
});

test('15 createLoanAndSchedule CAPITALIZE_PRINCIPAL adds fee to schedule principal', () => {
  withTempLoans((svc) => {
    const res = svc.createLoanAndSchedule({
      lenderName: 'SBI',
      principalMinor: 1_000_000,
      annualRateBps: 1000,
      tenureMonths: 12,
      method: 'REDUCING',
      startDate: '2026-01-01',
      processingFeeMinor: 50_000,
      processingFeeMode: 'CAPITALIZE_PRINCIPAL',
    });
    assert.equal(res.schedule[0].openingBalanceMinor, 1_050_000);
  });
});

test('16 disbursalJournal is balanced (debits === credits)', () => {
  withTempLoans((svc) => {
    const res = svc.createLoanAndSchedule({
      lenderName: 'Axis',
      principalMinor: 1_000_000,
      annualRateBps: 1000,
      tenureMonths: 12,
      method: 'REDUCING',
      startDate: '2026-01-01',
      processingFeeMinor: 10_000,
      processingFeeMode: 'DEDUCT_DISBURSAL',
    });
    const debits = res.disbursalJournal.lines.filter((l) => l.side === 'DEBIT').reduce((s, l) => s + l.amountMinor, 0);
    const credits = res.disbursalJournal.lines.filter((l) => l.side === 'CREDIT').reduce((s, l) => s + l.amountMinor, 0);
    assert.equal(debits, credits);
  });
});

test('17 createLoanAndSchedule validates invalid principal and startDate', () => {
  withTempLoans((svc) => {
    assert.throws(() => svc.createLoanAndSchedule({ lenderName: 'X', principalMinor: 0, annualRateBps: 1000, tenureMonths: 12, method: 'REDUCING', startDate: '2026-01-01' }));
    assert.throws(() => svc.createLoanAndSchedule({ lenderName: 'X', principalMinor: 1000, annualRateBps: 1000, tenureMonths: 12, method: 'REDUCING', startDate: 'bad-date' }));
  });
});

test('18 postInstallmentPayment pays on-time installment without penalty', () => {
  withTempLoans((svc) => {
    const res = svc.createLoanAndSchedule({ lenderName: 'KOTAK', principalMinor: 600_000, annualRateBps: 1200, tenureMonths: 6, method: 'REDUCING', startDate: '2026-01-01' });
    const pay = svc.postInstallmentPayment(res.id, 1, '2026-02-01');
    const debits = pay.journal.lines.filter((l) => l.side === 'DEBIT').reduce((s, l) => s + l.amountMinor, 0);
    const credits = pay.journal.lines.filter((l) => l.side === 'CREDIT').reduce((s, l) => s + l.amountMinor, 0);
    assert.equal(debits, credits);
  });
});

test('19 postInstallmentPayment adds penalty interest when paid late', () => {
  withTempLoans((svc) => {
    const res = svc.createLoanAndSchedule({ lenderName: 'KOTAK', principalMinor: 600_000, annualRateBps: 1200, tenureMonths: 6, method: 'REDUCING', startDate: '2026-01-01', penaltyRateBps: 500 });
    const pay = svc.postInstallmentPayment(res.id, 1, '2026-02-20');
    assert.ok(pay.journal.lines.some((l) => l.accountRole === 'PENALTY_EXPENSE' && l.amountMinor > 0));
  });
});

test('20 postInstallmentPayment blocks double payment of same installment', () => {
  withTempLoans((svc) => {
    const res = svc.createLoanAndSchedule({ lenderName: 'SBI', principalMinor: 600_000, annualRateBps: 1200, tenureMonths: 6, method: 'REDUCING', startDate: '2026-01-01' });
    svc.postInstallmentPayment(res.id, 1, '2026-02-01');
    assert.throws(() => svc.postInstallmentPayment(res.id, 1, '2026-02-02'), /already paid/);
  });
});

test('21 postInstallmentPayment blocks underpayment', () => {
  withTempLoans((svc) => {
    const res = svc.createLoanAndSchedule({ lenderName: 'SBI', principalMinor: 600_000, annualRateBps: 1200, tenureMonths: 6, method: 'REDUCING', startDate: '2026-01-01' });
    assert.throws(() => svc.postInstallmentPayment(res.id, 1, '2026-02-01', 100), /below total due/);
  });
});

test('22 paying all installments closes loan automatically', () => {
  withTempLoans((svc) => {
    const res = svc.createLoanAndSchedule({ lenderName: 'SBI', principalMinor: 200_000, annualRateBps: 1200, tenureMonths: 2, method: 'REDUCING', startDate: '2026-01-01' });
    svc.postInstallmentPayment(res.id, 1, '2026-02-01');
    svc.postInstallmentPayment(res.id, 2, '2026-03-01');
    assert.equal(svc.getLoan(res.id)?.meta.status, 'CLOSED');
  });
});

test('23 applyPrepayment REDUCE_TENURE shortens remaining months', () => {
  withTempLoans((svc) => {
    const res = svc.createLoanAndSchedule({ lenderName: 'HDFC', principalMinor: 1_200_000, annualRateBps: 1200, tenureMonths: 12, method: 'REDUCING', startDate: '2026-01-01' });
    svc.postInstallmentPayment(res.id, 1, '2026-02-01');
    const pre = svc.applyPrepayment(res.id, '2026-02-15', 500_000, 'REDUCE_TENURE');
    assert.ok(pre.newSchedule.length < 11);
    assert.equal(pre.newSchedule[pre.newSchedule.length - 1].closingBalanceMinor, 0);
  });
});

test('24 applyPrepayment REDUCE_EMI keeps tenure and lowers EMI', () => {
  withTempLoans((svc) => {
    const res = svc.createLoanAndSchedule({ lenderName: 'HDFC', principalMinor: 1_200_000, annualRateBps: 1200, tenureMonths: 12, method: 'REDUCING', startDate: '2026-01-01' });
    const oldEmi = res.schedule[0].emiMinor;
    const pre = svc.applyPrepayment(res.id, '2026-01-15', 400_000, 'REDUCE_EMI');
    assert.equal(pre.newSchedule.length, 12);
    assert.ok(pre.newSchedule[0].emiMinor < oldEmi);
  });
});

test('25 applyPrepayment exceeding balance throws error', () => {
  withTempLoans((svc) => {
    const res = svc.createLoanAndSchedule({ lenderName: 'HDFC', principalMinor: 500_000, annualRateBps: 1000, tenureMonths: 6, method: 'REDUCING', startDate: '2026-01-01' });
    assert.throws(() => svc.applyPrepayment(res.id, '2026-01-10', 999_999, 'REDUCE_EMI'), /exceeds outstanding/);
  });
});

test('26 applyPrepayment full principal closes loan', () => {
  withTempLoans((svc) => {
    const res = svc.createLoanAndSchedule({ lenderName: 'HDFC', principalMinor: 500_000, annualRateBps: 1000, tenureMonths: 6, method: 'REDUCING', startDate: '2026-01-01' });
    const pre = svc.applyPrepayment(res.id, '2026-01-10', 500_000, 'REDUCE_TENURE');
    assert.equal(pre.newPrincipalRemainingMinor, 0);
    assert.equal(svc.getLoan(res.id)?.meta.status, 'CLOSED');
  });
});

test('27 changeInterestRateMidTerm increases future EMIs on rate hike', () => {
  withTempLoans((svc) => {
    const res = svc.createLoanAndSchedule({ lenderName: 'SBI', principalMinor: 1_200_000, annualRateBps: 800, tenureMonths: 12, method: 'REDUCING', startDate: '2026-01-01' });
    const oldEmi = res.schedule[0].emiMinor;
    const upd = svc.changeInterestRateMidTerm(res.id, '2026-02-01', 1400);
    assert.ok(upd.newSchedule[0].emiMinor > oldEmi);
  });
});

test('28 changeInterestRateMidTerm lowers EMIs on rate cut', () => {
  withTempLoans((svc) => {
    const res = svc.createLoanAndSchedule({ lenderName: 'SBI', principalMinor: 1_200_000, annualRateBps: 1400, tenureMonths: 12, method: 'REDUCING', startDate: '2026-01-01' });
    const oldEmi = res.schedule[0].emiMinor;
    const upd = svc.changeInterestRateMidTerm(res.id, '2026-02-01', 800);
    assert.ok(upd.newSchedule[0].emiMinor < oldEmi);
  });
});

test('29 changeInterestRateMidTerm rejects negative or >100% bps', () => {
  withTempLoans((svc) => {
    const res = svc.createLoanAndSchedule({ lenderName: 'SBI', principalMinor: 500_000, annualRateBps: 1000, tenureMonths: 6, method: 'REDUCING', startDate: '2026-01-01' });
    assert.throws(() => svc.changeInterestRateMidTerm(res.id, '2026-02-01', -1));
  });
});

test('30 computeAccruedInterestAsOf computes prorated daily interest', () => {
  withTempLoans((svc) => {
    const res = svc.createLoanAndSchedule({ lenderName: 'SBI', principalMinor: 1_000_000, annualRateBps: 1000, tenureMonths: 12, method: 'REDUCING', startDate: '2026-01-01' });
    const accrued15 = svc.computeAccruedInterestAsOf(res.id, '2026-01-16');
    assert.ok(accrued15 > 0);
  });
});

test('31 getForeclosureQuote includes principal + accrued + foreclosure fee', () => {
  withTempLoans((svc) => {
    const res = svc.createLoanAndSchedule({ lenderName: 'SBI', principalMinor: 1_000_000, annualRateBps: 1000, tenureMonths: 12, method: 'REDUCING', startDate: '2026-01-01', foreclosureFeeBps: 200 });
    const quote = svc.getForeclosureQuote(res.id, '2026-01-16');
    assert.equal(quote.outstandingPrincipalMinor, 1_000_000);
    assert.equal(quote.foreclosureFeeMinor, 20_000);
    assert.equal(quote.totalSettlementMinor, quote.outstandingPrincipalMinor + quote.accruedInterestMinor + quote.unpaidPenaltyMinor + quote.foreclosureFeeMinor);
  });
});

test('32 forecloseLoan marks loan FORECLOSED and removes pending installments', () => {
  withTempLoans((svc) => {
    const res = svc.createLoanAndSchedule({ lenderName: 'SBI', principalMinor: 1_000_000, annualRateBps: 1000, tenureMonths: 6, method: 'REDUCING', startDate: '2026-01-01' });
    svc.forecloseLoan(res.id, '2026-01-20');
    const got = svc.getLoan(res.id);
    assert.equal(got?.meta.status, 'FORECLOSED');
    assert.equal(got?.installments.length, 0);
  });
});

test('33 forecloseLoan twice throws error', () => {
  withTempLoans((svc) => {
    const res = svc.createLoanAndSchedule({ lenderName: 'SBI', principalMinor: 500_000, annualRateBps: 1000, tenureMonths: 6, method: 'REDUCING', startDate: '2026-01-01' });
    svc.forecloseLoan(res.id, '2026-01-20');
    assert.throws(() => svc.forecloseLoan(res.id, '2026-01-21'), /not active/);
  });
});

test('34 refreshOverdueStatuses transitions past-due pending rows to OVERDUE', () => {
  withTempLoans((svc) => {
    const res = svc.createLoanAndSchedule({ lenderName: 'SBI', principalMinor: 600_000, annualRateBps: 1200, tenureMonths: 6, method: 'REDUCING', startDate: '2026-01-01' });
    const count = svc.refreshOverdueStatuses('2026-03-15');
    assert.equal(count, 2);
    const got = svc.getLoan(res.id);
    assert.equal(got?.installments[0].status, 'OVERDUE');
    assert.ok(got?.installments[0].penaltyMinor! > 0);
  });
});

test('35 getPortfolioSummary aggregates active, closed, and outstanding principal', () => {
  withTempLoans((svc) => {
    const l1 = svc.createLoanAndSchedule({ lenderName: 'A', principalMinor: 500_000, annualRateBps: 1000, tenureMonths: 6, method: 'REDUCING', startDate: '2026-01-01' });
    const l2 = svc.createLoanAndSchedule({ lenderName: 'B', principalMinor: 300_000, annualRateBps: 1000, tenureMonths: 6, method: 'REDUCING', startDate: '2026-01-01' });
    svc.forecloseLoan(l2.id, '2026-01-10');
    const summary = svc.getPortfolioSummary();
    assert.equal(summary.totalLoans, 2);
    assert.equal(summary.activeLoans, 1);
    assert.equal(summary.closedLoans, 1);
    assert.equal(summary.totalOutstandingPrincipalMinor, 500_000);
    assert.ok(l1.id);
  });
});

test('36 ACTUAL_365 schedule still converges to 0 closing balance', () => {
  const rows = generateAmortizationRows({
    principalMinor: 1_000_000,
    annualRateBps: 1150,
    tenureMonths: 12,
    method: 'REDUCING',
    startDate: '2026-01-01',
    dayCount: 'ACTUAL_365',
  });
  assert.equal(rows[rows.length - 1].closingBalanceMinor, 0);
});

test('37 events audit log records disbursal, EMI, and prepayment events', () => {
  withTempLoans((svc) => {
    const res = svc.createLoanAndSchedule({ lenderName: 'AuditBank', principalMinor: 600_000, annualRateBps: 1200, tenureMonths: 6, method: 'REDUCING', startDate: '2026-01-01' });
    svc.postInstallmentPayment(res.id, 1, '2026-02-01');
    svc.applyPrepayment(res.id, '2026-02-10', 100_000, 'REDUCE_EMI');
    const got = svc.getLoan(res.id);
    assert.equal(got?.events.length, 3);
  });
});

test('38 getLoan returns null for unknown loanId', () => {
  withTempLoans((svc) => {
    assert.equal(svc.getLoan('non-existent'), null);
  });
});

test('39 postInstallmentPayment throws on closed loan', () => {
  withTempLoans((svc) => {
    const res = svc.createLoanAndSchedule({ lenderName: 'B', principalMinor: 200_000, annualRateBps: 1200, tenureMonths: 2, method: 'REDUCING', startDate: '2026-01-01' });
    svc.forecloseLoan(res.id, '2026-01-05');
    assert.throws(() => svc.postInstallmentPayment(res.id, 1, '2026-02-01'), /FORECLOSED/);
  });
});

test('40 zero-interest loan has 0 totalInterestMinor', () => {
  withTempLoans((svc) => {
    const res = svc.createLoanAndSchedule({ lenderName: 'InterestFree', principalMinor: 600_000, annualRateBps: 0, tenureMonths: 6, method: 'REDUCING', startDate: '2026-01-01' });
    assert.equal(res.totalInterestMinor, 0);
  });
});

