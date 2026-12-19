import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import { addUtcMonthsClamped, isIsoDate, parseUtcDate } from './recurring_engine.ts';

export type AmortizationMethod = 'REDUCING' | 'FLAT';
export type DayCountConvention = '30_360' | 'ACTUAL_365';
export type PrepaymentMode = 'REDUCE_TENURE' | 'REDUCE_EMI';
export type ProcessingFeeMode = 'UPFRONT_EXPENSE' | 'CAPITALIZE_PRINCIPAL' | 'DEDUCT_DISBURSAL';
export type LoanStatus = 'ACTIVE' | 'CLOSED' | 'FORECLOSED';

export interface LoanMetaConfig {
  dayCount: DayCountConvention;
  moratoriumMonths: number;
  moratoriumCapitalizeInterest: boolean;
  stepUpAnnualBps: number;
  processingFeeMinor: number;
  processingFeeMode: ProcessingFeeMode;
  penaltyRateBps: number;
  foreclosureFeeBps: number;
  status: LoanStatus;
  closedAt?: string;
}

export interface CreateLoanInput {
  lenderName: string;
  principalMinor: number;
  annualRateBps: number;
  tenureMonths: number;
  method: AmortizationMethod;
  startDate: string;
  dayCount?: DayCountConvention;
  moratoriumMonths?: number;
  moratoriumCapitalizeInterest?: boolean;
  stepUpAnnualBps?: number;
  processingFeeMinor?: number;
  processingFeeMode?: ProcessingFeeMode;
  penaltyRateBps?: number;
  foreclosureFeeBps?: number;
}

export interface EmiRow {
  month: number;
  dueDate: string;
  openingBalanceMinor: number;
  principalMinor: number;
  interestMinor: number;
  emiMinor: number;
  closingBalanceMinor: number;
  isMoratorium: boolean;
  status: 'PENDING' | 'PAID' | 'OVERDUE';
  paidMinor: number;
  penaltyMinor: number;
}

export interface LoanJournalDraft {
  reference: string;
  description: string;
  lines: Array<{ accountRole: 'LOAN_LIABILITY' | 'INTEREST_EXPENSE' | 'BANK' | 'FEE_EXPENSE' | 'PENALTY_EXPENSE'; side: 'DEBIT' | 'CREDIT'; amountMinor: number }>;
}

export interface ForeclosureQuote {
  loanId: string;
  asOfDate: string;
  outstandingPrincipalMinor: number;
  accruedInterestMinor: number;
  unpaidPenaltyMinor: number;
  foreclosureFeeMinor: number;
  totalSettlementMinor: number;
}

export function roundBankersMinor(value: number): number {
  const floorVal = Math.floor(value);
  const diff = value - floorVal;
  if (diff > 0.5) return floorVal + 1;
  if (diff < 0.5) return floorVal;
  return floorVal % 2 === 0 ? floorVal : floorVal + 1;
}

export function computeMonthlyInterestMinor(
  principalMinor: number,
  annualRateBps: number,
  dayCount: DayCountConvention,
  daysInPeriod: number = 30,
): number {
  if (principalMinor <= 0 || annualRateBps <= 0) return 0;
  if (dayCount === 'ACTUAL_365') {
    return roundBankersMinor((principalMinor * annualRateBps * daysInPeriod) / (10000 * 365));
  }
  return roundBankersMinor((principalMinor * annualRateBps * 30) / (10000 * 360));
}

export function computeReducingEmiMinor(principalMinor: number, annualRateBps: number, months: number): number {
  if (months <= 0) throw new Error('Tenure months must be positive');
  if (principalMinor <= 0) return 0;
  const r = annualRateBps / 10000 / 12;
  if (r === 0) return roundBankersMinor(principalMinor / months);
  const factor = Math.pow(1 + r, months);
  return roundBankersMinor((principalMinor * r * factor) / (factor - 1));
}

export function buildInstallmentDueDate(startDateIso: string, monthIndex1Based: number): string {
  return addUtcMonthsClamped(startDateIso, monthIndex1Based);
}

export function daysBetweenIso(fromIso: string, toIso: string): number {
  const a = parseUtcDate(fromIso).getTime();
  const b = parseUtcDate(toIso).getTime();
  return Math.max(0, Math.round((b - a) / 86_400_000));
}

export function generateAmortizationRows(params: {
  principalMinor: number;
  annualRateBps: number;
  tenureMonths: number;
  method: AmortizationMethod;
  startDate: string;
  dayCount?: DayCountConvention;
  moratoriumMonths?: number;
  moratoriumCapitalizeInterest?: boolean;
  stepUpAnnualBps?: number;
  startMonthNumber?: number;
}): EmiRow[] {
  const dayCount = params.dayCount ?? '30_360';
  const moratorium = Math.min(Math.max(0, params.moratoriumMonths ?? 0), Math.max(0, params.tenureMonths - 1));
  const stepUpBps = Math.max(0, params.stepUpAnnualBps ?? 0);
  const startMonthNum = params.startMonthNumber ?? 1;

  let balance = params.principalMinor;
  const rows: EmiRow[] = [];

  for (let i = 1; i <= moratorium; i += 1) {
    const dueDate = buildInstallmentDueDate(params.startDate, i);
    const prevDue = i === 1 ? params.startDate : buildInstallmentDueDate(params.startDate, i - 1);
    const days = dayCount === 'ACTUAL_365' ? daysBetweenIso(prevDue, dueDate) : 30;
    const intr = computeMonthlyInterestMinor(balance, params.annualRateBps, dayCount, days);
    const opening = balance;
    let emiMinor = intr;
    if (params.moratoriumCapitalizeInterest) {
      balance += intr;
      emiMinor = 0;
    }
    rows.push({
      month: startMonthNum + i - 1,
      dueDate,
      openingBalanceMinor: opening,
      principalMinor: 0,
      interestMinor: intr,
      emiMinor,
      closingBalanceMinor: balance,
      isMoratorium: true,
      status: 'PENDING',
      paidMinor: 0,
      penaltyMinor: 0,
    });
  }

  const repayMonths = params.tenureMonths - moratorium;
  if (repayMonths <= 0) return rows;

  if (params.method === 'FLAT') {
    const totalInt = roundBankersMinor((balance * params.annualRateBps * repayMonths) / (10000 * 12));
    const basePrin = Math.floor(balance / repayMonths);
    const baseInt = Math.floor(totalInt / repayMonths);
    for (let j = 1; j <= repayMonths; j += 1) {
      const mIdx = moratorium + j;
      const dueDate = buildInstallmentDueDate(params.startDate, mIdx);
      const opening = balance;
      const prin = j === repayMonths ? balance : basePrin;
      const intr = j === repayMonths ? totalInt - baseInt * (repayMonths - 1) : baseInt;
      balance -= prin;
      rows.push({
        month: startMonthNum + mIdx - 1,
        dueDate,
        openingBalanceMinor: opening,
        principalMinor: prin,
        interestMinor: intr,
        emiMinor: prin + intr,
        closingBalanceMinor: balance,
        isMoratorium: false,
        status: 'PENDING',
        paidMinor: 0,
        penaltyMinor: 0,
      });
    }
    return rows;
  }

  let currentEmi = computeReducingEmiMinor(balance, params.annualRateBps, repayMonths);
  for (let j = 1; j <= repayMonths; j += 1) {
    if (stepUpBps > 0 && j > 1 && (j - 1) % 12 === 0) {
      currentEmi = roundBankersMinor((currentEmi * (10000 + stepUpBps)) / 10000);
    }
    const mIdx = moratorium + j;
    const dueDate = buildInstallmentDueDate(params.startDate, mIdx);
    const prevDue = mIdx === 1 ? params.startDate : buildInstallmentDueDate(params.startDate, mIdx - 1);
    const days = dayCount === 'ACTUAL_365' ? daysBetweenIso(prevDue, dueDate) : 30;
    const opening = balance;
    const intr = computeMonthlyInterestMinor(balance, params.annualRateBps, dayCount, days);
    const prin = j === repayMonths ? balance : Math.min(balance, Math.max(0, currentEmi - intr));
    balance -= prin;
    rows.push({
      month: startMonthNum + mIdx - 1,
      dueDate,
      openingBalanceMinor: opening,
      principalMinor: prin,
      interestMinor: intr,
      emiMinor: prin + intr,
      closingBalanceMinor: balance,
      isMoratorium: false,
      status: 'PENDING',
      paidMinor: 0,
      penaltyMinor: 0,
    });
    if (balance <= 0) break;
  }
  return rows;
}

export class LoansEmiService {
  private readonly db: DatabaseSync;

  constructor(db: DatabaseSync) {
    this.db = db;
    this.ensureSchema();
  }

  private ensureSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS loan_meta (
        loan_id TEXT PRIMARY KEY,
        config_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS loan_installments (
        id TEXT PRIMARY KEY,
        loan_id TEXT NOT NULL,
        month_no INTEGER NOT NULL,
        due_date TEXT NOT NULL,
        opening_balance_minor INTEGER NOT NULL,
        principal_minor INTEGER NOT NULL,
        interest_minor INTEGER NOT NULL,
        emi_minor INTEGER NOT NULL,
        closing_balance_minor INTEGER NOT NULL,
        is_moratorium INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'PENDING',
        paid_minor INTEGER NOT NULL DEFAULT 0,
        penalty_minor INTEGER NOT NULL DEFAULT 0,
        journal_entry_ref TEXT NOT NULL DEFAULT '',
        paid_at TEXT
      );
      CREATE TABLE IF NOT EXISTS loan_events (
        id TEXT PRIMARY KEY,
        loan_id TEXT NOT NULL,
        event_type TEXT NOT NULL,
        event_date TEXT NOT NULL,
        amount_minor INTEGER NOT NULL DEFAULT 0,
        details_json TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL
      );
    `);
  }

  public createLoanAndSchedule(params: CreateLoanInput): {
    id: string;
    disbursedMinor: number;
    schedule: EmiRow[];
    totalInterestMinor: number;
    disbursalJournal: LoanJournalDraft;
  } {
    if (params.principalMinor <= 0 || params.tenureMonths <= 0) {
      throw new Error('Principal and tenure must be positive');
    }
    if (params.annualRateBps < 0 || params.annualRateBps > 10000) {
      throw new Error('annualRateBps must be between 0 and 10000');
    }
    if (!isIsoDate(params.startDate)) {
      throw new Error(`Invalid startDate: ${params.startDate}`);
    }

    const processingFeeMinor = Math.max(0, params.processingFeeMinor ?? 0);
    const feeMode: ProcessingFeeMode = params.processingFeeMode ?? 'UPFRONT_EXPENSE';
    const effectivePrincipal =
      feeMode === 'CAPITALIZE_PRINCIPAL' ? params.principalMinor + processingFeeMinor : params.principalMinor;
    const disbursedMinor =
      feeMode === 'DEDUCT_DISBURSAL' ? Math.max(0, params.principalMinor - processingFeeMinor) : params.principalMinor;

    const meta: LoanMetaConfig = {
      dayCount: params.dayCount ?? '30_360',
      moratoriumMonths: params.moratoriumMonths ?? 0,
      moratoriumCapitalizeInterest: params.moratoriumCapitalizeInterest ?? false,
      stepUpAnnualBps: params.stepUpAnnualBps ?? 0,
      processingFeeMinor,
      processingFeeMode: feeMode,
      penaltyRateBps: params.penaltyRateBps ?? 200,
      foreclosureFeeBps: params.foreclosureFeeBps ?? 200,
      status: 'ACTIVE',
    };

    const schedule = generateAmortizationRows({
      principalMinor: effectivePrincipal,
      annualRateBps: params.annualRateBps,
      tenureMonths: params.tenureMonths,
      method: params.method,
      startDate: params.startDate,
      dayCount: meta.dayCount,
      moratoriumMonths: meta.moratoriumMonths,
      moratoriumCapitalizeInterest: meta.moratoriumCapitalizeInterest,
      stepUpAnnualBps: meta.stepUpAnnualBps,
    });

    const id = randomUUID();
    const now = new Date().toISOString();

    this.db.exec('BEGIN IMMEDIATE;');
    try {
      this.db
        .prepare(
          'INSERT INTO loan_schedules (id, lender_name, principal_minor, annual_rate_bps, tenure_months, method, start_date, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        )
        .run(
          id,
          params.lenderName.trim(),
          effectivePrincipal,
          params.annualRateBps,
          params.tenureMonths,
          params.method,
          params.startDate,
          now,
        );

      this.db
        .prepare('INSERT INTO loan_meta (loan_id, config_json, updated_at) VALUES (?, ?, ?)')
        .run(id, JSON.stringify(meta), now);

      const instStmt = this.db.prepare(
        `INSERT INTO loan_installments (
          id, loan_id, month_no, due_date, opening_balance_minor, principal_minor,
          interest_minor, emi_minor, closing_balance_minor, is_moratorium, status, paid_minor, penalty_minor
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', 0, 0)`,
      );
      for (const row of schedule) {
        instStmt.run(
          randomUUID(),
          id,
          row.month,
          row.dueDate,
          row.openingBalanceMinor,
          row.principalMinor,
          row.interestMinor,
          row.emiMinor,
          row.closingBalanceMinor,
          row.isMoratorium ? 1 : 0,
        );
      }

      this.db
        .prepare('INSERT INTO loan_events (id, loan_id, event_type, event_date, amount_minor, details_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(randomUUID(), id, 'DISBURSAL', params.startDate, disbursedMinor, JSON.stringify({ feeMode, processingFeeMinor }), now);

      this.db.exec('COMMIT;');
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }

    const totalInterestMinor = schedule.reduce((s, r) => s + r.interestMinor, 0);
    const disbursalLines: LoanJournalDraft['lines'] = [
      { accountRole: 'BANK', side: 'DEBIT', amountMinor: disbursedMinor },
      { accountRole: 'LOAN_LIABILITY', side: 'CREDIT', amountMinor: effectivePrincipal },
    ];
    if (processingFeeMinor > 0 && feeMode !== 'UPFRONT_EXPENSE') {
      disbursalLines.push({ accountRole: 'FEE_EXPENSE', side: 'DEBIT', amountMinor: processingFeeMinor });
    }

    return {
      id,
      disbursedMinor,
      schedule,
      totalInterestMinor,
      disbursalJournal: {
        reference: `LOAN-DISB-${id.slice(0, 8)}`,
        description: `Loan disbursal from ${params.lenderName.trim()}`,
        lines: disbursalLines,
      },
    };
  }

  public getLoan(loanId: string): {
    loan: Record<string, unknown>;
    meta: LoanMetaConfig;
    installments: EmiRow[];
    events: Record<string, unknown>[];
  } | null {
    const loan = this.db.prepare('SELECT * FROM loan_schedules WHERE id = ?').get(loanId) as Record<string, unknown> | undefined;
    if (!loan) return null;
    const metaRow = this.db.prepare('SELECT config_json FROM loan_meta WHERE loan_id = ?').get(loanId) as { config_json: string } | undefined;
    const meta: LoanMetaConfig = metaRow
      ? (JSON.parse(metaRow.config_json) as LoanMetaConfig)
      : {
          dayCount: '30_360',
          moratoriumMonths: 0,
          moratoriumCapitalizeInterest: false,
          stepUpAnnualBps: 0,
          processingFeeMinor: 0,
          processingFeeMode: 'UPFRONT_EXPENSE',
          penaltyRateBps: 200,
          foreclosureFeeBps: 200,
          status: 'ACTIVE',
        };

    const instRows = this.db
      .prepare('SELECT * FROM loan_installments WHERE loan_id = ? ORDER BY month_no ASC')
      .all(loanId) as Record<string, unknown>[];

    const installments: EmiRow[] = instRows.map((r) => ({
      month: Number(r.month_no),
      dueDate: String(r.due_date),
      openingBalanceMinor: Number(r.opening_balance_minor),
      principalMinor: Number(r.principal_minor),
      interestMinor: Number(r.interest_minor),
      emiMinor: Number(r.emi_minor),
      closingBalanceMinor: Number(r.closing_balance_minor),
      isMoratorium: Number(r.is_moratorium) === 1,
      status: r.status as 'PENDING' | 'PAID' | 'OVERDUE',
      paidMinor: Number(r.paid_minor),
      penaltyMinor: Number(r.penalty_minor),
    }));

    const events = this.db
      .prepare('SELECT * FROM loan_events WHERE loan_id = ? ORDER BY event_date ASC, created_at ASC')
      .all(loanId) as Record<string, unknown>[];

    return { loan, meta, installments, events };
  }

  public postInstallmentPayment(loanId: string, monthNo: number, paidDate: string, amountMinor?: number): {
    journal: LoanJournalDraft;
    remainingLoanBalanceMinor: number;
  } {
    const details = this.getLoan(loanId);
    if (!details) throw new Error('Loan not found');
    if (details.meta.status !== 'ACTIVE') throw new Error(`Loan is ${details.meta.status}`);
    if (!isIsoDate(paidDate)) throw new Error(`Invalid paidDate: ${paidDate}`);

    const row = details.installments.find((i) => i.month === monthNo);
    if (!row) throw new Error(`Installment month ${monthNo} not found`);
    if (row.status === 'PAID') throw new Error(`Installment month ${monthNo} already paid`);

    let penaltyMinor = 0;
    if (paidDate > row.dueDate && details.meta.penaltyRateBps > 0) {
      const lateDays = daysBetweenIso(row.dueDate, paidDate);
      penaltyMinor = roundBankersMinor((row.emiMinor * details.meta.penaltyRateBps * lateDays) / (10000 * 365));
    }

    const totalDue = row.emiMinor + penaltyMinor;
    const paidMinor = amountMinor ?? totalDue;
    if (paidMinor < totalDue) {
      throw new Error(`Partial installment payment (${paidMinor}) is below total due (${totalDue})`);
    }

    const journalRef = `LOAN-EMI-${loanId.slice(0, 8)}-M${monthNo}`;
    const now = new Date().toISOString();

    this.db.exec('BEGIN IMMEDIATE;');
    try {
      this.db
        .prepare("UPDATE loan_installments SET status = 'PAID', paid_minor = ?, penalty_minor = ?, journal_entry_ref = ?, paid_at = ? WHERE loan_id = ? AND month_no = ?")
        .run(paidMinor, penaltyMinor, journalRef, paidDate, loanId, monthNo);

      this.db
        .prepare('INSERT INTO loan_events (id, loan_id, event_type, event_date, amount_minor, details_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(randomUUID(), loanId, 'EMI_PAYMENT', paidDate, paidMinor, JSON.stringify({ monthNo, penaltyMinor, journalRef }), now);

      const unpaid = this.db
        .prepare("SELECT COUNT(*) AS c FROM loan_installments WHERE loan_id = ? AND status != 'PAID'")
        .get(loanId) as { c: number };
      if (Number(unpaid.c) === 0) {
        const nextMeta: LoanMetaConfig = { ...details.meta, status: 'CLOSED', closedAt: paidDate };
        this.db.prepare('UPDATE loan_meta SET config_json = ?, updated_at = ? WHERE loan_id = ?').run(JSON.stringify(nextMeta), now, loanId);
      }
      this.db.exec('COMMIT;');
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }

    const lines: LoanJournalDraft['lines'] = [
      { accountRole: 'LOAN_LIABILITY', side: 'DEBIT', amountMinor: row.principalMinor },
      { accountRole: 'INTEREST_EXPENSE', side: 'DEBIT', amountMinor: row.interestMinor },
      { accountRole: 'BANK', side: 'CREDIT', amountMinor: paidMinor },
    ];
    if (penaltyMinor > 0) {
      lines.push({ accountRole: 'PENALTY_EXPENSE', side: 'DEBIT', amountMinor: penaltyMinor });
    }

    return {
      journal: {
        reference: journalRef,
        description: `Loan EMI month ${monthNo} payment`,
        lines,
      },
      remainingLoanBalanceMinor: row.closingBalanceMinor,
    };
  }

  public applyPrepayment(loanId: string, prepayDate: string, amountMinor: number, mode: PrepaymentMode): {
    newSchedule: EmiRow[];
    newPrincipalRemainingMinor: number;
  } {
    const details = this.getLoan(loanId);
    if (!details) throw new Error('Loan not found');
    if (details.meta.status !== 'ACTIVE') throw new Error('Loan is not active');
    if (amountMinor <= 0) throw new Error('Prepayment amount must be positive');

    const pending = details.installments.filter((i) => i.status !== 'PAID');
    if (pending.length === 0) throw new Error('No pending installments remain');

    const currentBalance = pending[0].openingBalanceMinor;
    if (amountMinor > currentBalance) {
      throw new Error(`Prepayment (${amountMinor}) exceeds outstanding principal (${currentBalance})`);
    }
    const newBalance = currentBalance - amountMinor;
    const annualRateBps = Number(details.loan.annual_rate_bps);
    const method = details.loan.method as AmortizationMethod;
    const firstPendingMonth = pending[0].month;
    const now = new Date().toISOString();

    if (newBalance === 0) {
      this.db.exec('BEGIN IMMEDIATE;');
      try {
        this.db.prepare("DELETE FROM loan_installments WHERE loan_id = ? AND status != 'PAID'").run(loanId);
        const closedMeta: LoanMetaConfig = { ...details.meta, status: 'CLOSED', closedAt: prepayDate };
        this.db.prepare('UPDATE loan_meta SET config_json = ?, updated_at = ? WHERE loan_id = ?').run(JSON.stringify(closedMeta), now, loanId);
        this.db
          .prepare('INSERT INTO loan_events (id, loan_id, event_type, event_date, amount_minor, details_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
          .run(randomUUID(), loanId, 'PREPAYMENT_FULL', prepayDate, amountMinor, JSON.stringify({ mode }), now);
        this.db.exec('COMMIT;');
      } catch (err) {
        this.db.exec('ROLLBACK;');
        throw err;
      }
      return { newSchedule: [], newPrincipalRemainingMinor: 0 };
    }

    let nextTenure = pending.length;
    if (mode === 'REDUCE_TENURE' && method === 'REDUCING') {
      const oldEmi = pending[0].emiMinor;
      const r = annualRateBps / 10000 / 12;
      if (r === 0) {
        nextTenure = Math.max(1, Math.ceil(newBalance / Math.max(1, oldEmi)));
      } else if (oldEmi > newBalance * r) {
        const exact = Math.log(oldEmi / (oldEmi - newBalance * r)) / Math.log(1 + r);
        nextTenure = Math.max(1, Math.ceil(exact));
      }
    }

    const baseDate = firstPendingMonth === 1 ? String(details.loan.start_date) : details.installments[firstPendingMonth - 2].dueDate;
    const rebuilt = generateAmortizationRows({
      principalMinor: newBalance,
      annualRateBps,
      tenureMonths: nextTenure,
      method,
      startDate: baseDate,
      dayCount: details.meta.dayCount,
      moratoriumMonths: 0,
      stepUpAnnualBps: details.meta.stepUpAnnualBps,
      startMonthNumber: firstPendingMonth,
    });

    this.db.exec('BEGIN IMMEDIATE;');
    try {
      this.db.prepare("DELETE FROM loan_installments WHERE loan_id = ? AND status != 'PAID'").run(loanId);
      const stmt = this.db.prepare(
        `INSERT INTO loan_installments (
          id, loan_id, month_no, due_date, opening_balance_minor, principal_minor,
          interest_minor, emi_minor, closing_balance_minor, is_moratorium, status, paid_minor, penalty_minor
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'PENDING', 0, 0)`,
      );
      for (const r of rebuilt) {
        stmt.run(
          randomUUID(),
          loanId,
          r.month,
          r.dueDate,
          r.openingBalanceMinor,
          r.principalMinor,
          r.interestMinor,
          r.emiMinor,
          r.closingBalanceMinor,
        );
      }
      this.db
        .prepare('INSERT INTO loan_events (id, loan_id, event_type, event_date, amount_minor, details_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(randomUUID(), loanId, 'PREPAYMENT', prepayDate, amountMinor, JSON.stringify({ mode, newTenure: rebuilt.length }), now);
      this.db.exec('COMMIT;');
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }

    return { newSchedule: rebuilt, newPrincipalRemainingMinor: newBalance };
  }

  public changeInterestRateMidTerm(loanId: string, effectiveDate: string, newAnnualRateBps: number): { newSchedule: EmiRow[] } {
    if (newAnnualRateBps < 0 || newAnnualRateBps > 10000) throw new Error('Invalid annual rate bps');
    const details = this.getLoan(loanId);
    if (!details) throw new Error('Loan not found');
    const pending = details.installments.filter((i) => i.status !== 'PAID');
    if (pending.length === 0) throw new Error('No pending installments to reschedule');

    const outstanding = pending[0].openingBalanceMinor;
    const firstMonth = pending[0].month;
    const baseDate = firstMonth === 1 ? String(details.loan.start_date) : details.installments[firstMonth - 2].dueDate;
    const rebuilt = generateAmortizationRows({
      principalMinor: outstanding,
      annualRateBps: newAnnualRateBps,
      tenureMonths: pending.length,
      method: details.loan.method as AmortizationMethod,
      startDate: baseDate,
      dayCount: details.meta.dayCount,
      startMonthNumber: firstMonth,
    });

    const now = new Date().toISOString();
    this.db.exec('BEGIN IMMEDIATE;');
    try {
      this.db.prepare('UPDATE loan_schedules SET annual_rate_bps = ? WHERE id = ?').run(newAnnualRateBps, loanId);
      this.db.prepare("DELETE FROM loan_installments WHERE loan_id = ? AND status != 'PAID'").run(loanId);
      const stmt = this.db.prepare(
        `INSERT INTO loan_installments (
          id, loan_id, month_no, due_date, opening_balance_minor, principal_minor,
          interest_minor, emi_minor, closing_balance_minor, is_moratorium, status, paid_minor, penalty_minor
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'PENDING', 0, 0)`,
      );
      for (const r of rebuilt) {
        stmt.run(
          randomUUID(),
          loanId,
          r.month,
          r.dueDate,
          r.openingBalanceMinor,
          r.principalMinor,
          r.interestMinor,
          r.emiMinor,
          r.closingBalanceMinor,
        );
      }
      this.db
        .prepare('INSERT INTO loan_events (id, loan_id, event_type, event_date, amount_minor, details_json, created_at) VALUES (?, ?, ?, ?, 0, ?, ?)')
        .run(randomUUID(), loanId, 'RATE_CHANGE', effectiveDate, JSON.stringify({ newAnnualRateBps }), now);
      this.db.exec('COMMIT;');
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }

    return { newSchedule: rebuilt };
  }

  public computeAccruedInterestAsOf(loanId: string, asOfDate: string): number {
    const details = this.getLoan(loanId);
    if (!details || details.meta.status !== 'ACTIVE') return 0;
    const pending = details.installments.filter((i) => i.status !== 'PAID');
    if (pending.length === 0) return 0;
    const firstMonth = pending[0].month;
    const lastSettledDate = firstMonth === 1 ? String(details.loan.start_date) : details.installments[firstMonth - 2].dueDate;
    const days = daysBetweenIso(lastSettledDate, asOfDate);
    if (days <= 0) return 0;
    return computeMonthlyInterestMinor(
      pending[0].openingBalanceMinor,
      Number(details.loan.annual_rate_bps),
      'ACTUAL_365',
      days,
    );
  }

  public getForeclosureQuote(loanId: string, asOfDate: string): ForeclosureQuote {
    const details = this.getLoan(loanId);
    if (!details) throw new Error('Loan not found');
    const pending = details.installments.filter((i) => i.status !== 'PAID');
    const outstandingPrincipalMinor = pending.length > 0 ? pending[0].openingBalanceMinor : 0;
    const accruedInterestMinor = this.computeAccruedInterestAsOf(loanId, asOfDate);
    const unpaidPenaltyMinor = details.installments.reduce((s, r) => s + (r.status === 'OVERDUE' ? r.penaltyMinor : 0), 0);
    const foreclosureFeeMinor = roundBankersMinor((outstandingPrincipalMinor * details.meta.foreclosureFeeBps) / 10000);
    return {
      loanId,
      asOfDate,
      outstandingPrincipalMinor,
      accruedInterestMinor,
      unpaidPenaltyMinor,
      foreclosureFeeMinor,
      totalSettlementMinor: outstandingPrincipalMinor + accruedInterestMinor + unpaidPenaltyMinor + foreclosureFeeMinor,
    };
  }

  public forecloseLoan(loanId: string, asOfDate: string): ForeclosureQuote {
    const quote = this.getForeclosureQuote(loanId, asOfDate);
    const details = this.getLoan(loanId)!;
    if (details.meta.status !== 'ACTIVE') throw new Error('Loan is not active');
    const now = new Date().toISOString();

    this.db.exec('BEGIN IMMEDIATE;');
    try {
      this.db.prepare("DELETE FROM loan_installments WHERE loan_id = ? AND status != 'PAID'").run(loanId);
      const nextMeta: LoanMetaConfig = { ...details.meta, status: 'FORECLOSED', closedAt: asOfDate };
      this.db.prepare('UPDATE loan_meta SET config_json = ?, updated_at = ? WHERE loan_id = ?').run(JSON.stringify(nextMeta), now, loanId);
      this.db
        .prepare('INSERT INTO loan_events (id, loan_id, event_type, event_date, amount_minor, details_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(randomUUID(), loanId, 'FORECLOSURE', asOfDate, quote.totalSettlementMinor, JSON.stringify(quote), now);
      this.db.exec('COMMIT;');
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }
    return quote;
  }

  public refreshOverdueStatuses(asOfDate: string): number {
    const pendingOverdue = this.db
      .prepare("SELECT id, loan_id, emi_minor, due_date FROM loan_installments WHERE status = 'PENDING' AND due_date < ?")
      .all(asOfDate) as Array<{ id: string; loan_id: string; emi_minor: number; due_date: string }>;
    let updated = 0;
    for (const row of pendingOverdue) {
      const details = this.getLoan(row.loan_id);
      const penaltyBps = details?.meta.penaltyRateBps ?? 200;
      const days = daysBetweenIso(row.due_date, asOfDate);
      const penalty = roundBankersMinor((Number(row.emi_minor) * penaltyBps * days) / (10000 * 365));
      this.db.prepare("UPDATE loan_installments SET status = 'OVERDUE', penalty_minor = ? WHERE id = ?").run(penalty, row.id);
      updated += 1;
    }
    return updated;
  }

  public getPortfolioSummary(): {
    totalLoans: number;
    activeLoans: number;
    closedLoans: number;
    totalOutstandingPrincipalMinor: number;
    overdueInstallments: number;
  } {
    const rows = this.db.prepare('SELECT id FROM loan_schedules').all() as Array<{ id: string }>;
    let activeLoans = 0;
    let closedLoans = 0;
    let totalOutstandingPrincipalMinor = 0;
    let overdueInstallments = 0;

    for (const r of rows) {
      const d = this.getLoan(r.id);
      if (!d) continue;
      if (d.meta.status === 'ACTIVE') activeLoans += 1;
      else closedLoans += 1;
      const pending = d.installments.filter((i) => i.status !== 'PAID');
      if (pending.length > 0) totalOutstandingPrincipalMinor += pending[0].openingBalanceMinor;
      overdueInstallments += d.installments.filter((i) => i.status === 'OVERDUE').length;
    }
    return {
      totalLoans: rows.length,
      activeLoans,
      closedLoans,
      totalOutstandingPrincipalMinor,
      overdueInstallments,
    };
  }
}

export async function registerLoansRoutes(
  req: IncomingMessage,
  res: ServerResponse,
  method: string,
  pathname: string,
  readJsonBody: <T>(r: IncomingMessage) => Promise<T>,
  sendJson: (r: ServerResponse, status: number, payload: unknown) => void,
  db: DatabaseSync,
): Promise<boolean> {
  if (!pathname.startsWith('/api/loans/')) return false;
  const svc = new LoansEmiService(db);

  if (method === 'GET' && pathname === '/api/loans/list') {
    sendJson(res, 200, { loans: db.prepare('SELECT * FROM loan_schedules ORDER BY created_at DESC').all() });
    return true;
  }
  if (method === 'GET' && pathname === '/api/loans/summary') {
    sendJson(res, 200, svc.getPortfolioSummary());
    return true;
  }
  if (method === 'POST' && pathname === '/api/loans/create') {
    const body = await readJsonBody<CreateLoanInput>(req);
    sendJson(res, 201, svc.createLoanAndSchedule(body));
    return true;
  }
  if (method === 'GET' && pathname.startsWith('/api/loans/statement/')) {
    const id = decodeURIComponent(pathname.slice('/api/loans/statement/'.length));
    const data = svc.getLoan(id);
    if (!data) {
      sendJson(res, 404, { error: 'Loan not found' });
      return true;
    }
    sendJson(res, 200, data);
    return true;
  }
  if (method === 'POST' && pathname === '/api/loans/pay-installment') {
    const body = await readJsonBody<{ loanId: string; monthNo: number; paidDate: string; amountMinor?: number }>(req);
    sendJson(res, 200, svc.postInstallmentPayment(body.loanId, body.monthNo, body.paidDate, body.amountMinor));
    return true;
  }
  if (method === 'POST' && pathname === '/api/loans/prepay') {
    const body = await readJsonBody<{ loanId: string; prepayDate: string; amountMinor: number; mode: PrepaymentMode }>(req);
    sendJson(res, 200, svc.applyPrepayment(body.loanId, body.prepayDate, body.amountMinor, body.mode));
    return true;
  }
  if (method === 'POST' && pathname === '/api/loans/rate-change') {
    const body = await readJsonBody<{ loanId: string; effectiveDate: string; newAnnualRateBps: number }>(req);
    sendJson(res, 200, svc.changeInterestRateMidTerm(body.loanId, body.effectiveDate, body.newAnnualRateBps));
    return true;
  }
  if (method === 'POST' && pathname === '/api/loans/foreclose-quote') {
    const body = await readJsonBody<{ loanId: string; asOfDate: string }>(req);
    sendJson(res, 200, svc.getForeclosureQuote(body.loanId, body.asOfDate));
    return true;
  }
  if (method === 'POST' && pathname === '/api/loans/foreclose') {
    const body = await readJsonBody<{ loanId: string; asOfDate: string }>(req);
    sendJson(res, 200, svc.forecloseLoan(body.loanId, body.asOfDate));
    return true;
  }
  return false;
}
