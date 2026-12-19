import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';

export type YearCloseStatus = 'OPEN' | 'CLOSED' | 'REOPENED';

export interface PreCloseCheckItem {
  code: string;
  label: string;
  passed: boolean;
  blocking: boolean;
  count: number;
  details: string;
}

export interface PreCloseChecklistReport {
  fiscalYear: string;
  ready: boolean;
  unpostedCount: number;
  unbalancedCount: number;
  unreconciledBankCount: number;
  openPeriodsCount: number;
  checks: string[];
  items: PreCloseCheckItem[];
}

export interface ClosingJournalLine {
  accountId: string;
  accountCode: string;
  accountName: string;
  accountType: string;
  side: 'DEBIT' | 'CREDIT';
  amountMinor: number;
}

export interface AccountBalanceSnapshot {
  accountId: string;
  code: string;
  name: string;
  accountType: string;
  netDebitMinor: number;
}

export interface YearEndCloseComparison {
  fiscalYear: string;
  before: {
    revenueMinor: number;
    expenseMinor: number;
    netProfitMinor: number;
    retainedEarningsMinor: number;
    assetsMinor: number;
    liabilitiesEquityMinor: number;
  };
  after: {
    revenueMinor: number;
    expenseMinor: number;
    netProfitMinor: number;
    retainedEarningsMinor: number;
    assetsMinor: number;
    liabilitiesEquityMinor: number;
  };
}

export interface YearEndCloseResult {
  closureId: string;
  fiscalYear: string;
  dryRun: boolean;
  status: YearCloseStatus;
  retainedEarningsAccountId: string;
  netProfitMinor: number;
  closingEntryId: string | null;
  openingEntryId: string | null;
  closingLines: ClosingJournalLine[];
  openingLines: ClosingJournalLine[];
  lockedPeriods: number;
  comparison: YearEndCloseComparison;
}

export interface YearEndClosureRecord {
  id: string;
  fiscalYear: string;
  entityCode: string;
  status: YearCloseStatus;
  retainedEarningsAccountId: string;
  netProfitMinor: number;
  closingEntryId: string | null;
  openingEntryId: string | null;
  reversalEntryId: string | null;
  closedBy: string;
  closedAt: string;
  reopenedBy: string | null;
  reopenedAt: string | null;
  reopenReason: string;
  periodKeys: string[];
}

export class YearEndCloseService {
  private readonly db: DatabaseSync;

  constructor(db: DatabaseSync) {
    this.db = db;
    this.ensureSchema();
  }

  private ensureSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS year_end_closures (
        id TEXT PRIMARY KEY,
        fiscal_year TEXT NOT NULL,
        entity_code TEXT NOT NULL DEFAULT 'DEFAULT',
        status TEXT NOT NULL,
        retained_earnings_account_id TEXT NOT NULL,
        net_profit_minor INTEGER NOT NULL,
        closing_entry_id TEXT,
        opening_entry_id TEXT,
        reversal_entry_id TEXT,
        period_keys_json TEXT NOT NULL,
        comparison_json TEXT NOT NULL,
        closed_by TEXT NOT NULL,
        closed_at TEXT NOT NULL,
        reopened_by TEXT,
        reopened_at TEXT,
        reopen_reason TEXT NOT NULL DEFAULT ''
      );
      CREATE TABLE IF NOT EXISTS year_end_audit (
        id TEXT PRIMARY KEY,
        closure_id TEXT NOT NULL,
        action TEXT NOT NULL,
        actor_id TEXT NOT NULL,
        reason TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
      );
    `);
  }

  public preCloseChecks(fiscalYear: string, periodKeys: string[] = []): PreCloseChecklistReport {
    const draftRow = this.db
      .prepare("SELECT COUNT(*) AS c FROM journal_entries WHERE status != 'POSTED'")
      .get() as { c: number };
    const unpostedCount = Number(draftRow.c);

    const unbalancedRows = this.db
      .prepare(
        `SELECT je.id,
                SUM(CASE WHEN jl.side = 'DEBIT' THEN jl.amount_minor ELSE 0 END) AS dr,
                SUM(CASE WHEN jl.side = 'CREDIT' THEN jl.amount_minor ELSE 0 END) AS cr
         FROM journal_entries je
         JOIN journal_lines jl ON jl.entry_id = je.id
         GROUP BY je.id
         HAVING dr != cr`,
      )
      .all() as Array<{ id: string }>;
    const unbalancedCount = unbalancedRows.length;

    const unreconciledRow = this.db
      .prepare('SELECT COUNT(*) AS c FROM bank_transactions WHERE reconciled = 0')
      .get() as { c: number };
    const unreconciledBankCount = Number(unreconciledRow.c);

    let openPeriodsCount = 0;
    if (periodKeys.length > 0) {
      for (const pk of periodKeys) {
        const pRow = this.db
          .prepare('SELECT status FROM fiscal_periods WHERE period_key = ?')
          .get(pk) as { status: string } | undefined;
        if (!pRow || pRow.status !== 'LOCKED') {
          openPeriodsCount += 1;
        }
      }
    }

    const items: PreCloseCheckItem[] = [
      {
        code: 'UNPOSTED_JOURNALS',
        label: 'No unposted draft journals',
        passed: unpostedCount === 0,
        blocking: true,
        count: unpostedCount,
        details: unpostedCount === 0 ? 'All journal entries are posted.' : `${unpostedCount} unposted entries found.`,
      },
      {
        code: 'UNBALANCED_JOURNALS',
        label: 'All journals balance (Debits = Credits)',
        passed: unbalancedCount === 0,
        blocking: true,
        count: unbalancedCount,
        details: unbalancedCount === 0 ? 'All journal entries balance.' : `${unbalancedCount} unbalanced journals found.`,
      },
      {
        code: 'UNRECONCILED_BANK',
        label: 'Bank transactions reconciled',
        passed: unreconciledBankCount === 0,
        blocking: false,
        count: unreconciledBankCount,
        details:
          unreconciledBankCount === 0
            ? 'Zero unreconciled bank statement lines.'
            : `${unreconciledBankCount} unreconciled bank lines remain (warning).`,
      },
      {
        code: 'OPEN_PERIODS',
        label: 'Fiscal periods status reviewed',
        passed: openPeriodsCount === 0,
        blocking: false,
        count: openPeriodsCount,
        details:
          openPeriodsCount === 0
            ? 'Target periods locked or ready to lock.'
            : `${openPeriodsCount} periods will be locked on close.`,
      },
    ];

    const ready = items.filter((i) => i.blocking).every((i) => i.passed);
    return {
      fiscalYear,
      ready,
      unpostedCount,
      unbalancedCount,
      unreconciledBankCount,
      openPeriodsCount,
      checks: items.map((i) => i.details),
      items,
    };
  }

  public computeAccountBalances(asOfDate?: string): AccountBalanceSnapshot[] {
    const sql = asOfDate
      ? `SELECT a.id AS account_id, a.code, a.name, a.account_type,
                COALESCE(SUM(CASE WHEN jl.side = 'DEBIT' THEN jl.amount_minor WHEN jl.side = 'CREDIT' THEN -jl.amount_minor ELSE 0 END), 0) AS net_debit
         FROM accounts a
         LEFT JOIN journal_lines jl ON jl.account_id = a.id
         LEFT JOIN journal_entries je ON je.id = jl.entry_id AND je.status = 'POSTED' AND je.entry_date <= ?
         GROUP BY a.id, a.code, a.name, a.account_type
         ORDER BY a.code ASC`
      : `SELECT a.id AS account_id, a.code, a.name, a.account_type,
                COALESCE(SUM(CASE WHEN jl.side = 'DEBIT' THEN jl.amount_minor WHEN jl.side = 'CREDIT' THEN -jl.amount_minor ELSE 0 END), 0) AS net_debit
         FROM accounts a
         LEFT JOIN journal_lines jl ON jl.account_id = a.id
         LEFT JOIN journal_entries je ON je.id = jl.entry_id AND je.status = 'POSTED'
         GROUP BY a.id, a.code, a.name, a.account_type
         ORDER BY a.code ASC`;

    const rows = (asOfDate ? this.db.prepare(sql).all(asOfDate) : this.db.prepare(sql).all()) as Array<{
      account_id: string;
      code: string;
      name: string;
      account_type: string;
      net_debit: number;
    }>;

    return rows.map((r) => ({
      accountId: r.account_id,
      code: r.code,
      name: r.name,
      accountType: r.account_type,
      netDebitMinor: Number(r.net_debit),
    }));
  }

  private summarizeSnapshots(snapshots: AccountBalanceSnapshot[], retainedEarningsAccountId: string): YearEndCloseComparison['before'] {
    let revenueMinor = 0;
    let expenseMinor = 0;
    let retainedEarningsMinor = 0;
    let assetsMinor = 0;
    let liabilitiesEquityMinor = 0;

    for (const s of snapshots) {
      if (s.accountType === 'REVENUE') {
        revenueMinor += -s.netDebitMinor;
      } else if (s.accountType === 'EXPENSE') {
        expenseMinor += s.netDebitMinor;
      } else if (s.accountType === 'ASSET') {
        assetsMinor += s.netDebitMinor;
      } else if (s.accountType === 'LIABILITY' || s.accountType === 'EQUITY') {
        liabilitiesEquityMinor += -s.netDebitMinor;
        if (s.accountId === retainedEarningsAccountId) {
          retainedEarningsMinor += -s.netDebitMinor;
        }
      }
    }

    return {
      revenueMinor,
      expenseMinor,
      netProfitMinor: revenueMinor - expenseMinor,
      retainedEarningsMinor,
      assetsMinor,
      liabilitiesEquityMinor,
    };
  }

  private resolveRetainedEarningsAccount(explicitId?: string): { id: string; code: string; name: string } {
    if (explicitId) {
      const row = this.db.prepare('SELECT id, code, name FROM accounts WHERE id = ?').get(explicitId) as
        | { id: string; code: string; name: string }
        | undefined;
      if (!row) throw new Error(`Retained earnings account not found: ${explicitId}`);
      return row;
    }

    const existing = this.db
      .prepare("SELECT id, code, name FROM accounts WHERE account_type = 'EQUITY' AND (code = '3200' OR lower(name) LIKE '%retained%') LIMIT 1")
      .get() as { id: string; code: string; name: string } | undefined;
    if (existing) return existing;

    const fallbackEquity = this.db
      .prepare("SELECT id, code, name FROM accounts WHERE account_type = 'EQUITY' ORDER BY code ASC LIMIT 1")
      .get() as { id: string; code: string; name: string } | undefined;
    if (fallbackEquity) return fallbackEquity;

    const createdId = randomUUID();
    this.db
      .prepare("INSERT INTO accounts (id, code, name, account_type, currency, created_at) VALUES (?, '3200', 'Retained Earnings', 'EQUITY', 'INR', ?)")
      .run(createdId, new Date().toISOString());
    return { id: createdId, code: '3200', name: 'Retained Earnings' };
  }

  private insertBalancedJournal(params: {
    entryDate: string;
    reference: string;
    description: string;
    currency: string;
    createdBy: string;
    lines: Array<{ accountId: string; side: 'DEBIT' | 'CREDIT'; amountMinor: number }>;
  }): string {
    const debits = params.lines.filter((l) => l.side === 'DEBIT').reduce((s, l) => s + l.amountMinor, 0);
    const credits = params.lines.filter((l) => l.side === 'CREDIT').reduce((s, l) => s + l.amountMinor, 0);
    if (debits !== credits) {
      throw new Error(`Closing/Opening journal ${params.reference} unbalanced: DR ${debits} != CR ${credits}`);
    }
    const id = randomUUID();
    const now = new Date().toISOString();
    this.db
      .prepare(
        "INSERT INTO journal_entries (id, entry_date, reference, description, currency, status, created_by, created_at, idempotency_key) VALUES (?, ?, ?, ?, ?, 'POSTED', ?, ?, ?)",
      )
      .run(id, params.entryDate, params.reference, params.description, params.currency, params.createdBy, now, params.reference);

    const lineStmt = this.db.prepare(
      'INSERT INTO journal_lines (id, entry_id, account_id, side, amount_minor, line_memo) VALUES (?, ?, ?, ?, ?, ?)',
    );
    for (const l of params.lines) {
      if (l.amountMinor <= 0) continue;
      lineStmt.run(randomUUID(), id, l.accountId, l.side, l.amountMinor, params.description);
    }
    return id;
  }

  public executeYearEndClose(params: {
    fiscalYear: string;
    closeDate: string;
    nextYearOpenDate: string;
    periodKeys: string[];
    retainedEarningsAccountId?: string;
    entityCode?: string;
    dryRun?: boolean;
    actorId: string;
  }): YearEndCloseResult {
    const entityCode = (params.entityCode ?? 'DEFAULT').trim().toUpperCase();
    const existingClosed = this.db
      .prepare("SELECT id FROM year_end_closures WHERE fiscal_year = ? AND entity_code = ? AND status = 'CLOSED'")
      .get(params.fiscalYear, entityCode) as { id: string } | undefined;
    if (existingClosed && !params.dryRun) {
      throw new Error(`Fiscal year ${params.fiscalYear} (${entityCode}) is already closed`);
    }

    const checklist = this.preCloseChecks(params.fiscalYear, params.periodKeys);
    if (!checklist.ready) {
      throw new Error(`Year-end pre-close checks failed: ${checklist.checks.join('; ')}`);
    }

    const retainedAcc = this.resolveRetainedEarningsAccount(params.retainedEarningsAccountId);
    const snapshots = this.computeAccountBalances(params.closeDate);
    const before = this.summarizeSnapshots(snapshots, retainedAcc.id);

    const closingLines: ClosingJournalLine[] = [];
    let totalRevenueClosed = 0;
    let totalExpenseClosed = 0;

    for (const s of snapshots) {
      if (s.accountType === 'REVENUE' && s.netDebitMinor !== 0) {
        const creditBalance = -s.netDebitMinor;
        closingLines.push({
          accountId: s.accountId,
          accountCode: s.code,
          accountName: s.name,
          accountType: s.accountType,
          side: creditBalance >= 0 ? 'DEBIT' : 'CREDIT',
          amountMinor: Math.abs(creditBalance),
        });
        totalRevenueClosed += creditBalance;
      } else if (s.accountType === 'EXPENSE' && s.netDebitMinor !== 0) {
        closingLines.push({
          accountId: s.accountId,
          accountCode: s.code,
          accountName: s.name,
          accountType: s.accountType,
          side: s.netDebitMinor >= 0 ? 'CREDIT' : 'DEBIT',
          amountMinor: Math.abs(s.netDebitMinor),
        });
        totalExpenseClosed += s.netDebitMinor;
      }
    }

    const netProfitMinor = totalRevenueClosed - totalExpenseClosed;
    if (netProfitMinor !== 0 && closingLines.length > 0) {
      closingLines.push({
        accountId: retainedAcc.id,
        accountCode: retainedAcc.code,
        accountName: retainedAcc.name,
        accountType: 'EQUITY',
        side: netProfitMinor >= 0 ? 'CREDIT' : 'DEBIT',
        amountMinor: Math.abs(netProfitMinor),
      });
    }

    const postCloseSnapshots = snapshots.map((s) => {
      if (s.accountType === 'REVENUE' || s.accountType === 'EXPENSE') {
        return { ...s, netDebitMinor: 0 };
      }
      if (s.accountId === retainedAcc.id) {
        return { ...s, netDebitMinor: s.netDebitMinor - netProfitMinor };
      }
      return s;
    });

    const openingLines: ClosingJournalLine[] = postCloseSnapshots
      .filter((s) => (s.accountType === 'ASSET' || s.accountType === 'LIABILITY' || s.accountType === 'EQUITY') && s.netDebitMinor !== 0)
      .map((s) => ({
        accountId: s.accountId,
        accountCode: s.code,
        accountName: s.name,
        accountType: s.accountType,
        side: s.netDebitMinor > 0 ? 'DEBIT' : 'CREDIT',
        amountMinor: Math.abs(s.netDebitMinor),
      }));

    const after = this.summarizeSnapshots(postCloseSnapshots, retainedAcc.id);
    const comparison: YearEndCloseComparison = {
      fiscalYear: params.fiscalYear,
      before,
      after,
    };

    const closureId = randomUUID();
    if (params.dryRun) {
      return {
        closureId,
        fiscalYear: params.fiscalYear,
        dryRun: true,
        status: 'OPEN',
        retainedEarningsAccountId: retainedAcc.id,
        netProfitMinor,
        closingEntryId: null,
        openingEntryId: null,
        closingLines,
        openingLines,
        lockedPeriods: 0,
        comparison,
      };
    }

    let closingEntryId: string | null = null;
    let openingEntryId: string | null = null;
    let lockedPeriods = 0;
    const now = new Date().toISOString();

    this.db.exec('BEGIN IMMEDIATE;');
    try {
      if (closingLines.length > 0) {
        closingEntryId = this.insertBalancedJournal({
          entryDate: params.closeDate,
          reference: `YEC-${params.fiscalYear}-${entityCode}-${closureId.slice(0, 6)}`,
          description: `Year-end P&L close to Retained Earnings (${params.fiscalYear})`,
          currency: 'INR',
          createdBy: params.actorId,
          lines: closingLines.map((l) => ({ accountId: l.accountId, side: l.side, amountMinor: l.amountMinor })),
        });
      }

      if (openingLines.length > 0) {
        const obDr = openingLines.filter((l) => l.side === 'DEBIT').reduce((s, l) => s + l.amountMinor, 0);
        const obCr = openingLines.filter((l) => l.side === 'CREDIT').reduce((s, l) => s + l.amountMinor, 0);
        if (obDr === obCr) {
          openingEntryId = this.insertBalancedJournal({
            entryDate: params.nextYearOpenDate,
            reference: `YEO-${params.fiscalYear}-${entityCode}-${closureId.slice(0, 6)}`,
            description: `Opening balance carry-forward after ${params.fiscalYear}`,
            currency: 'INR',
            createdBy: params.actorId,
            lines: openingLines.map((l) => ({ accountId: l.accountId, side: l.side, amountMinor: l.amountMinor })),
          });
        }
      }

      lockedPeriods = this.lockYearPeriods(params.periodKeys, params.actorId).lockedCount;

      this.db
        .prepare(
          `INSERT INTO year_end_closures (
            id, fiscal_year, entity_code, status, retained_earnings_account_id, net_profit_minor,
            closing_entry_id, opening_entry_id, period_keys_json, comparison_json, closed_by, closed_at
          ) VALUES (?, ?, ?, 'CLOSED', ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          closureId,
          params.fiscalYear,
          entityCode,
          retainedAcc.id,
          netProfitMinor,
          closingEntryId,
          openingEntryId,
          JSON.stringify(params.periodKeys),
          JSON.stringify(comparison),
          params.actorId,
          now,
        );

      this.db
        .prepare('INSERT INTO year_end_audit (id, closure_id, action, actor_id, reason, created_at) VALUES (?, ?, ?, ?, ?, ?)')
        .run(randomUUID(), closureId, 'CLOSED', params.actorId, `Closed ${params.fiscalYear}`, now);

      this.db.exec('COMMIT;');
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }

    return {
      closureId,
      fiscalYear: params.fiscalYear,
      dryRun: false,
      status: 'CLOSED',
      retainedEarningsAccountId: retainedAcc.id,
      netProfitMinor,
      closingEntryId,
      openingEntryId,
      closingLines,
      openingLines,
      lockedPeriods,
      comparison,
    };
  }

  public reopenFiscalYear(closureId: string, actorId: string, reason: string, reopenDate: string): { reversalEntryId: string | null } {
    if (!reason.trim() || reason.trim().length < 5) {
      throw new Error('A detailed reason (min 5 chars) is required to reopen a closed fiscal year');
    }
    const row = this.db.prepare('SELECT * FROM year_end_closures WHERE id = ?').get(closureId) as Record<string, unknown> | undefined;
    if (!row) throw new Error('Year-end closure not found');
    if (row.status !== 'CLOSED') throw new Error(`Closure ${closureId} is already ${String(row.status)}`);

    const periodKeys = JSON.parse(String(row.period_keys_json || '[]')) as string[];
    const closingEntryId = row.closing_entry_id ? String(row.closing_entry_id) : null;
    const now = new Date().toISOString();
    let reversalEntryId: string | null = null;

    this.db.exec('BEGIN IMMEDIATE;');
    try {
      if (closingEntryId) {
        const lines = this.db
          .prepare('SELECT account_id, side, amount_minor FROM journal_lines WHERE entry_id = ?')
          .all(closingEntryId) as Array<{ account_id: string; side: 'DEBIT' | 'CREDIT'; amount_minor: number }>;

        if (lines.length > 0) {
          reversalEntryId = this.insertBalancedJournal({
            entryDate: reopenDate,
            reference: `REV-YEC-${closureId.slice(0, 8)}-${now.slice(11, 19).replace(/:/g, '')}`,
            description: `Counter-posting reversal for reopened year ${String(row.fiscal_year)}: ${reason.trim()}`,
            currency: 'INR',
            createdBy: actorId,
            lines: lines.map((l) => ({
              accountId: l.account_id,
              side: l.side === 'DEBIT' ? 'CREDIT' : 'DEBIT',
              amountMinor: Number(l.amount_minor),
            })),
          });
        }
      }

      for (const pk of periodKeys) {
        this.db.prepare("UPDATE fiscal_periods SET status = 'OPEN', locked_by = NULL, locked_at = NULL WHERE period_key = ?").run(pk);
      }

      this.db
        .prepare("UPDATE year_end_closures SET status = 'REOPENED', reversal_entry_id = ?, reopened_by = ?, reopened_at = ?, reopen_reason = ? WHERE id = ?")
        .run(reversalEntryId, actorId, now, reason.trim(), closureId);

      this.db
        .prepare('INSERT INTO year_end_audit (id, closure_id, action, actor_id, reason, created_at) VALUES (?, ?, ?, ?, ?, ?)')
        .run(randomUUID(), closureId, 'REOPENED', actorId, reason.trim(), now);

      this.db.exec('COMMIT;');
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }

    return { reversalEntryId };
  }

  public lockYearPeriods(periodKeys: string[], actorId: string): { lockedCount: number } {
    const now = new Date().toISOString();
    let lockedCount = 0;
    const stmt = this.db.prepare(
      "INSERT INTO fiscal_periods (period_key, status, locked_by, locked_at) VALUES (?, 'LOCKED', ?, ?) ON CONFLICT(period_key) DO UPDATE SET status = 'LOCKED', locked_by = excluded.locked_by, locked_at = excluded.locked_at",
    );
    for (const pk of periodKeys) {
      stmt.run(pk, actorId, now);
      lockedCount += 1;
    }
    return { lockedCount };
  }

  public listClosures(): YearEndClosureRecord[] {
    const rows = this.db.prepare('SELECT * FROM year_end_closures ORDER BY closed_at DESC').all() as Record<string, unknown>[];
    return rows.map((r) => ({
      id: String(r.id),
      fiscalYear: String(r.fiscal_year),
      entityCode: String(r.entity_code),
      status: r.status as YearCloseStatus,
      retainedEarningsAccountId: String(r.retained_earnings_account_id),
      netProfitMinor: Number(r.net_profit_minor),
      closingEntryId: r.closing_entry_id ? String(r.closing_entry_id) : null,
      openingEntryId: r.opening_entry_id ? String(r.opening_entry_id) : null,
      reversalEntryId: r.reversal_entry_id ? String(r.reversal_entry_id) : null,
      closedBy: String(r.closed_by),
      closedAt: String(r.closed_at),
      reopenedBy: r.reopened_by ? String(r.reopened_by) : null,
      reopenedAt: r.reopened_at ? String(r.reopened_at) : null,
      reopenReason: String(r.reopen_reason || ''),
      periodKeys: JSON.parse(String(r.period_keys_json || '[]')) as string[],
    }));
  }

  public getComparisonReport(closureId: string): YearEndCloseComparison {
    const row = this.db.prepare('SELECT comparison_json FROM year_end_closures WHERE id = ?').get(closureId) as
      | { comparison_json: string }
      | undefined;
    if (!row) throw new Error('Year-end closure not found');
    return JSON.parse(row.comparison_json) as YearEndCloseComparison;
  }

  public getAuditLog(closureId: string): Record<string, unknown>[] {
    return this.db
      .prepare('SELECT * FROM year_end_audit WHERE closure_id = ? ORDER BY created_at ASC')
      .all(closureId) as Record<string, unknown>[];
  }
}

export async function registerYearEndRoutes(
  req: IncomingMessage,
  res: ServerResponse,
  method: string,
  pathname: string,
  readJsonBody: <T>(r: IncomingMessage) => Promise<T>,
  sendJson: (r: ServerResponse, status: number, payload: unknown) => void,
  db: DatabaseSync,
  actorId: string,
): Promise<boolean> {
  if (!pathname.startsWith('/api/year-end/')) return false;
  const svc = new YearEndCloseService(db);

  if (method === 'GET' && pathname === '/api/year-end/checks') {
    sendJson(res, 200, svc.preCloseChecks('2026-2027'));
    return true;
  }
  if (method === 'GET' && pathname === '/api/year-end/history') {
    sendJson(res, 200, { closures: svc.listClosures() });
    return true;
  }
  if (method === 'POST' && pathname === '/api/year-end/preview') {
    const body = await readJsonBody<{ fiscalYear: string; closeDate: string; nextYearOpenDate: string; periodKeys?: string[] }>(req);
    sendJson(
      res,
      200,
      svc.executeYearEndClose({
        fiscalYear: body.fiscalYear,
        closeDate: body.closeDate,
        nextYearOpenDate: body.nextYearOpenDate,
        periodKeys: body.periodKeys ?? [],
        dryRun: true,
        actorId,
      }),
    );
    return true;
  }
  if (method === 'POST' && pathname === '/api/year-end/close') {
    const body = await readJsonBody<{
      fiscalYear: string;
      closeDate: string;
      nextYearOpenDate: string;
      periodKeys?: string[];
      retainedEarningsAccountId?: string;
      entityCode?: string;
    }>(req);
    sendJson(
      res,
      201,
      svc.executeYearEndClose({
        ...body,
        periodKeys: body.periodKeys ?? [],
        dryRun: false,
        actorId,
      }),
    );
    return true;
  }
  if (method === 'POST' && pathname === '/api/year-end/reopen') {
    const body = await readJsonBody<{ closureId: string; reason: string; reopenDate: string }>(req);
    sendJson(res, 200, svc.reopenFiscalYear(body.closureId, actorId, body.reason, body.reopenDate));
    return true;
  }
  if (method === 'POST' && pathname === '/api/year-end/lock') {
    const body = await readJsonBody<{ periodKeys: string[] }>(req);
    sendJson(res, 200, svc.lockYearPeriods(body.periodKeys || [], actorId));
    return true;
  }
  return false;
}
