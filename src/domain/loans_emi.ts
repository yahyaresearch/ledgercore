import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';

export interface EmiRow {
  month: number;
  principalMinor: number;
  interestMinor: number;
  emiMinor: number;
  closingBalanceMinor: number;
}

export class LoansEmiService {
  private readonly db: DatabaseSync;

  constructor(db: DatabaseSync) {
    this.db = db;
  }

  public createLoanAndSchedule(params: {
    lenderName: string;
    principalMinor: number;
    annualRateBps: number;
    tenureMonths: number;
    method: 'REDUCING' | 'FLAT';
    startDate: string;
  }): { id: string; schedule: EmiRow[]; totalInterestMinor: number } {
    if (params.principalMinor <= 0 || params.tenureMonths <= 0) {
      throw new Error('Principal and tenure must be positive');
    }
    const id = randomUUID();
    this.db
      .prepare('INSERT INTO loan_schedules (id, lender_name, principal_minor, annual_rate_bps, tenure_months, method, start_date, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(id, params.lenderName.trim(), params.principalMinor, params.annualRateBps, params.tenureMonths, params.method, params.startDate, new Date().toISOString());

    const schedule: EmiRow[] = [];
    const monthlyRate = params.annualRateBps / 10000 / 12;
    let balance = params.principalMinor;
    let totalInterestMinor = 0;

    if (params.method === 'FLAT') {
      const totalInt = Math.round((params.principalMinor * params.annualRateBps * params.tenureMonths) / (10000 * 12));
      const basePrin = Math.floor(params.principalMinor / params.tenureMonths);
      const baseInt = Math.floor(totalInt / params.tenureMonths);
      for (let m = 1; m <= params.tenureMonths; m += 1) {
        const prin = m === params.tenureMonths ? balance : basePrin;
        const intr = m === params.tenureMonths ? totalInt - baseInt * (params.tenureMonths - 1) : baseInt;
        balance -= prin;
        totalInterestMinor += intr;
        schedule.push({ month: m, principalMinor: prin, interestMinor: intr, emiMinor: prin + intr, closingBalanceMinor: balance });
      }
      return { id, schedule, totalInterestMinor };
    }

    const emiFloat =
      monthlyRate === 0
        ? params.principalMinor / params.tenureMonths
        : (params.principalMinor * monthlyRate * Math.pow(1 + monthlyRate, params.tenureMonths)) /
          (Math.pow(1 + monthlyRate, params.tenureMonths) - 1);
    const fixedEmi = Math.round(emiFloat);

    for (let m = 1; m <= params.tenureMonths; m += 1) {
      const intr = Math.round(balance * monthlyRate);
      const prin = m === params.tenureMonths ? balance : Math.min(balance, Math.max(0, fixedEmi - intr));
      balance -= prin;
      totalInterestMinor += intr;
      schedule.push({ month: m, principalMinor: prin, interestMinor: intr, emiMinor: prin + intr, closingBalanceMinor: balance });
    }
    return { id, schedule, totalInterestMinor };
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
  if (method === 'POST' && pathname === '/api/loans/create') {
    const body = await readJsonBody<{ lenderName: string; principalMinor: number; annualRateBps: number; tenureMonths: number; method: 'REDUCING' | 'FLAT'; startDate: string }>(req);
    sendJson(res, 201, svc.createLoanAndSchedule(body));
    return true;
  }
  return false;
}

