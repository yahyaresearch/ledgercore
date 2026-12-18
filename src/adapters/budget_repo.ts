import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';

export interface PersistedBudgetPlan {
  id: string;
  name: string;
  fiscalYear: number;
  department: string;
  currency: string;
  status: 'DRAFT' | 'APPROVED' | 'LOCKED';
  totalAllocatedMinor: number;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface PersistedBudgetLine {
  id: string;
  planId: string;
  accountCode: string;
  accountName: string;
  monthIndex: number;
  allocatedMinor: number;
  encumberedMinor: number;
  actualMinor: number;
}

export class SqliteBudgetRepo {
  private readonly db: DatabaseSync;

  constructor(db: DatabaseSync) {
    this.db = db;
  }

  public createPlan(params: {
    name: string;
    fiscalYear: number;
    department: string;
    currency?: string;
    createdBy: string;
  }): PersistedBudgetPlan {
    const id = randomUUID();
    const now = new Date().toISOString();
    const currency = (params.currency ?? 'INR').toUpperCase();

    this.db.exec('BEGIN IMMEDIATE;');
    try {
      this.db
        .prepare(
          `INSERT INTO budget_plans (id, name, fiscal_year, department, currency, status, total_allocated_minor, created_by, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, 'DRAFT', 0, ?, ?, ?)`,
        )
        .run(id, params.name.trim(), params.fiscalYear, params.department.trim(), currency, params.createdBy, now, now);
      this.db.exec('COMMIT;');
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }

    return {
      id,
      name: params.name.trim(),
      fiscalYear: params.fiscalYear,
      department: params.department.trim(),
      currency,
      status: 'DRAFT',
      totalAllocatedMinor: 0,
      createdBy: params.createdBy,
      createdAt: now,
      updatedAt: now,
    };
  }

  public listPlans(limit: number = 50, offset: number = 0): PersistedBudgetPlan[] {
    const rows = this.db
      .prepare('SELECT * FROM budget_plans ORDER BY created_at DESC LIMIT ? OFFSET ?')
      .all(limit, offset) as Record<string, unknown>[];
    return rows.map((r) => ({
      id: String(r.id),
      name: String(r.name),
      fiscalYear: Number(r.fiscal_year),
      department: String(r.department),
      currency: String(r.currency),
      status: r.status as 'DRAFT' | 'APPROVED' | 'LOCKED',
      totalAllocatedMinor: Number(r.total_allocated_minor),
      createdBy: String(r.created_by),
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    }));
  }

  public upsertAnnualLine(params: {
    planId: string;
    accountCode: string;
    accountName: string;
    annualAllocatedMinor: number;
  }): PersistedBudgetLine[] {
    const base = Math.floor(params.annualAllocatedMinor / 12);
    const remainder = params.annualAllocatedMinor - base * 12;
    const lines: PersistedBudgetLine[] = [];

    this.db.exec('BEGIN IMMEDIATE;');
    try {
      const stmt = this.db.prepare(
        `INSERT INTO budget_lines (id, plan_id, account_code, account_name, month_index, allocated_minor, encumbered_minor, actual_minor)
         VALUES (?, ?, ?, ?, ?, ?, 0, 0)
         ON CONFLICT(plan_id, account_code, month_index)
         DO UPDATE SET allocated_minor = excluded.allocated_minor, account_name = excluded.account_name`,
      );
      for (let m = 1; m <= 12; m += 1) {
        const alloc = m === 12 ? base + remainder : base;
        const id = randomUUID();
        stmt.run(id, params.planId, params.accountCode, params.accountName, m, alloc);
        lines.push({
          id,
          planId: params.planId,
          accountCode: params.accountCode,
          accountName: params.accountName,
          monthIndex: m,
          allocatedMinor: alloc,
          encumberedMinor: 0,
          actualMinor: 0,
        });
      }
      const totalRow = this.db
        .prepare('SELECT COALESCE(SUM(allocated_minor), 0) AS total FROM budget_lines WHERE plan_id = ?')
        .get(params.planId) as { total: number };
      this.db
        .prepare('UPDATE budget_plans SET total_allocated_minor = ?, updated_at = ? WHERE id = ?')
        .run(Number(totalRow.total), new Date().toISOString(), params.planId);
      this.db.exec('COMMIT;');
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }
    return lines;
  }

  public listLines(planId: string): PersistedBudgetLine[] {
    const rows = this.db
      .prepare('SELECT * FROM budget_lines WHERE plan_id = ? ORDER BY account_code ASC, month_index ASC')
      .all(planId) as Record<string, unknown>[];
    return rows.map((r) => ({
      id: String(r.id),
      planId: String(r.plan_id),
      accountCode: String(r.account_code),
      accountName: String(r.account_name),
      monthIndex: Number(r.month_index),
      allocatedMinor: Number(r.allocated_minor),
      encumberedMinor: Number(r.encumbered_minor),
      actualMinor: Number(r.actual_minor),
    }));
  }

  public recordActual(planId: string, accountCode: string, monthIndex: number, amountMinor: number): void {
    this.db
      .prepare('UPDATE budget_lines SET actual_minor = actual_minor + ? WHERE plan_id = ? AND account_code = ? AND month_index = ?')
      .run(amountMinor, planId, accountCode, monthIndex);
  }
}

