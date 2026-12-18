import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';

export class CostCenterService {
  private readonly db: DatabaseSync;

  constructor(db: DatabaseSync) {
    this.db = db;
  }

  public createCostCenter(params: {
    code: string;
    name: string;
    levelType: 'BRANCH' | 'DEPARTMENT' | 'PROJECT';
    parentId?: string | null;
  }): { id: string; code: string; name: string; levelType: string } {
    const id = randomUUID();
    this.db
      .prepare(
        `INSERT INTO cost_centers (id, code, name, level_type, parent_id, is_active, created_at)
         VALUES (?, ?, ?, ?, ?, 1, ?)`,
      )
      .run(id, params.code.trim().toUpperCase(), params.name.trim(), params.levelType, params.parentId ?? null, new Date().toISOString());
    return { id, code: params.code.trim().toUpperCase(), name: params.name.trim(), levelType: params.levelType };
  }

  public allocateJournalLineSplits(
    journalLineId: string,
    lineAmountMinor: number,
    splits: Array<{ costCenterId: string; percentageBps: number }>,
  ): void {
    const totalBps = splits.reduce((s, sp) => s + sp.percentageBps, 0);
    if (totalBps !== 10000) {
      throw new Error(`Cost center splits must sum to 100% (10000 bps); got ${totalBps}`);
    }

    this.db.exec('BEGIN IMMEDIATE;');
    try {
      let allocated = 0;
      const stmt = this.db.prepare(
        'INSERT INTO journal_line_cost_centers (id, journal_line_id, cost_center_id, percentage_bps, amount_minor) VALUES (?, ?, ?, ?, ?)',
      );
      for (let i = 0; i < splits.length; i += 1) {
        const sp = splits[i];
        const amt =
          i === splits.length - 1
            ? lineAmountMinor - allocated
            : Math.round((lineAmountMinor * sp.percentageBps) / 10000);
        allocated += amt;
        stmt.run(randomUUID(), journalLineId, sp.costCenterId, sp.percentageBps, amt);
      }
      this.db.exec('COMMIT;');
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }
  }

  public computeCostCenterPnl(): Array<{ costCenterId: string; code: string; name: string; revenueMinor: number; expenseMinor: number; netMinor: number }> {
    const rows = this.db
      .prepare(
        `SELECT cc.id, cc.code, cc.name,
                COALESCE(SUM(CASE WHEN a.account_type = 'REVENUE' AND jl.side = 'CREDIT' THEN jlcc.amount_minor ELSE 0 END), 0) AS rev,
                COALESCE(SUM(CASE WHEN a.account_type = 'EXPENSE' AND jl.side = 'DEBIT' THEN jlcc.amount_minor ELSE 0 END), 0) AS exp
         FROM cost_centers cc
         LEFT JOIN journal_line_cost_centers jlcc ON jlcc.cost_center_id = cc.id
         LEFT JOIN journal_lines jl ON jl.id = jlcc.journal_line_id
         LEFT JOIN accounts a ON a.id = jl.account_id
         GROUP BY cc.id, cc.code, cc.name
         ORDER BY cc.code ASC`,
      )
      .all() as Record<string, unknown>[];

    return rows.map((r) => {
      const revenueMinor = Number(r.rev);
      const expenseMinor = Number(r.exp);
      return {
        costCenterId: String(r.id),
        code: String(r.code),
        name: String(r.name),
        revenueMinor,
        expenseMinor,
        netMinor: revenueMinor - expenseMinor,
      };
    });
  }
}

