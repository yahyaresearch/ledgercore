import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';

export interface EmiInstallment {
  month: number;
  principalMinor: number;
  interestMinor: number;
  emiMinor: number;
  closingBalanceMinor: number;
}

export class AccountingDepthService {
  private readonly db: DatabaseSync;

  constructor(db: DatabaseSync) {
    this.db = db;
  }

  public createRecurringTemplate(params: { kind: 'JOURNAL' | 'INVOICE' | 'BILL'; name: string; frequency: 'MONTHLY' | 'QUARTERLY'; nextRunDate: string; payload: unknown }): { id: string } {
    const id = randomUUID();
    this.db
      .prepare('INSERT INTO recurring_templates (id, kind, name, frequency, next_run_date, payload_json, is_active, created_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?)')
      .run(id, params.kind, params.name.trim(), params.frequency, params.nextRunDate, JSON.stringify(params.payload ?? {}), new Date().toISOString());
    return { id };
  }

  public addBankRule(params: { name: string; matchText: string; minMinor?: number; maxMinor?: number; targetAccountId: string; priority?: number }): { id: string } {
    const id = randomUUID();
    this.db
      .prepare('INSERT INTO bank_rules (id, name, match_text, min_minor, max_minor, target_account_id, priority, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(id, params.name.trim(), params.matchText.trim().toLowerCase(), params.minMinor ?? 0, params.maxMinor ?? 0, params.targetAccountId, params.priority ?? 10, new Date().toISOString());
    return { id };
  }

  public matchBankLine(description: string, amountMinor: number): { targetAccountId: string; ruleName: string } | null {
    const rules = this.db.prepare('SELECT * FROM bank_rules ORDER BY priority ASC').all() as Record<string, unknown>[];
    const desc = description.toLowerCase();
    for (const r of rules) {
      if (!desc.includes(String(r.match_text))) continue;
      const minM = Number(r.min_minor);
      const maxM = Number(r.max_minor);
      if (minM > 0 && amountMinor < minM) continue;
      if (maxM > 0 && amountMinor > maxM) continue;
      return { targetAccountId: String(r.target_account_id), ruleName: String(r.name) };
    }
    return null;
  }

  public postPettyCashVoucher(params: { voucherNo: string; voucherDate: string; direction: 'TOPUP' | 'DISBURSE'; amountMinor: number; purpose: string; floatLimitMinor?: number; actorId: string }): { id: string; balanceMinor: number } {
    if (params.amountMinor <= 0) throw new Error('Petty cash amount must be positive');
    const balRow = this.db
      .prepare("SELECT COALESCE(SUM(CASE WHEN direction = 'TOPUP' THEN amount_minor ELSE -amount_minor END), 0) AS bal FROM petty_cash_vouchers")
      .get() as { bal: number };
    const current = Number(balRow.bal);
    const next = params.direction === 'TOPUP' ? current + params.amountMinor : current - params.amountMinor;
    if (next < 0) throw new Error('Insufficient petty cash balance');
    const limit = params.floatLimitMinor ?? 5000000;
    if (next > limit) throw new Error(`Petty cash balance exceeds float limit (${limit} minor)`);

    const id = randomUUID();
    this.db
      .prepare('INSERT INTO petty_cash_vouchers (id, voucher_no, voucher_date, direction, amount_minor, purpose, float_limit_minor, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(id, params.voucherNo.trim(), params.voucherDate, params.direction, params.amountMinor, params.purpose.trim(), limit, params.actorId, new Date().toISOString());
    return { id, balanceMinor: next };
  }

  public buildLoanSchedule(params: { lenderName: string; principalMinor: number; annualRateBps: number; tenureMonths: number; method: 'REDUCING' | 'FLAT'; startDate: string }): { id: string; schedule: EmiInstallment[] } {
    if (params.principalMinor <= 0 || params.tenureMonths <= 0) throw new Error('Principal and tenure must be positive');
    const id = randomUUID();
    this.db
      .prepare('INSERT INTO loan_schedules (id, lender_name, principal_minor, annual_rate_bps, tenure_months, method, start_date, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(id, params.lenderName.trim(), params.principalMinor, params.annualRateBps, params.tenureMonths, params.method, params.startDate, new Date().toISOString());

    const schedule: EmiInstallment[] = [];
    const monthlyRate = params.annualRateBps / 10000 / 12;
    let balance = params.principalMinor;

    if (params.method === 'FLAT') {
      const totalInterest = Math.round((params.principalMinor * params.annualRateBps * params.tenureMonths) / (10000 * 12));
      const basePrin = Math.floor(params.principalMinor / params.tenureMonths);
      const baseInt = Math.floor(totalInterest / params.tenureMonths);
      for (let m = 1; m <= params.tenureMonths; m += 1) {
        const prin = m === params.tenureMonths ? balance : basePrin;
        const intr = m === params.tenureMonths ? totalInterest - baseInt * (params.tenureMonths - 1) : baseInt;
        balance -= prin;
        schedule.push({ month: m, principalMinor: prin, interestMinor: intr, emiMinor: prin + intr, closingBalanceMinor: balance });
      }
      return { id, schedule };
    }

    const emiFloat = monthlyRate === 0
      ? params.principalMinor / params.tenureMonths
      : (params.principalMinor * monthlyRate * Math.pow(1 + monthlyRate, params.tenureMonths)) / (Math.pow(1 + monthlyRate, params.tenureMonths) - 1);
    const fixedEmi = Math.round(emiFloat);

    for (let m = 1; m <= params.tenureMonths; m += 1) {
      const intr = Math.round(balance * monthlyRate);
      const prin = m === params.tenureMonths ? balance : Math.min(balance, Math.max(0, fixedEmi - intr));
      balance -= prin;
      schedule.push({ month: m, principalMinor: prin, interestMinor: intr, emiMinor: prin + intr, closingBalanceMinor: balance });
    }
    return { id, schedule };
  }
}

