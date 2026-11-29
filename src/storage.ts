import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import type {
  AccountRecord,
  AccountType,
  AuditLogRecord,
  BankStatementRow,
  EntrySide,
  FiscalPeriodRecord,
  JournalEntryRecord,
  JournalLineRecord,
  JournalStatus,
  PeriodStatus,
} from './types.ts';

const GENESIS_HASH = '0'.repeat(64);

/**
 * Persistence wrapper around SQLite (`node:sqlite`) handling schema migrations,
 * atomic transactions, and tamper-evident audit logging.
 */
export class LedgerStorage {
  private readonly db: DatabaseSync;
  private hasAnchorTable = false;

  constructor(dbPath: string = ':memory:') {
    this.db = new DatabaseSync(dbPath);
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.db.exec('PRAGMA busy_timeout = 5000;');
  }

  public getDatabase(): DatabaseSync {
    return this.db;
  }

  private checkAnchorTable(): boolean {
    if (this.hasAnchorTable) {
      return true;
    }
    const row = this.db
      .prepare("SELECT 1 AS ok FROM sqlite_master WHERE type = 'table' AND name = 'audit_hash_anchor'")
      .get() as { ok: number } | undefined;
    if (row?.ok === 1) {
      this.hasAnchorTable = true;
      return true;
    }
    return false;
  }

  public runMigration(sqlFilePath: string): void {
    const schemaSql = readFileSync(sqlFilePath, 'utf8');
    this.db.exec(schemaSql);
  }

  public close(): void {
    this.db.close();
  }

  /**
   * Executes a synchronous unit of work inside a single SQLite transaction.
   * Any thrown error rolls back every partial insert/update so the double-entry
   * ledger never ends up half-written.
   */
  public transaction<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE;');
    try {
      const result = fn();
      this.db.exec('COMMIT;');
      return result;
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }
  }

  public insertAccount(account: AccountRecord, actorId: string): void {
    this.transaction(() => {
      const stmt = this.db.prepare(`
        INSERT INTO accounts (id, code, name, account_type, currency, is_active, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `);
      stmt.run(
        account.id,
        account.code,
        account.name,
        account.accountType,
        account.currency,
        account.isActive ? 1 : 0,
        account.createdAt,
      );
      this.appendAuditEvent('ACCOUNT', account.id, 'CREATE', actorId, account);
    });
  }

  public getAccountById(id: string): AccountRecord | null {
    const row = this.db
      .prepare('SELECT id, code, name, account_type, currency, is_active, created_at FROM accounts WHERE id = ?')
      .get(id) as Record<string, unknown> | undefined;

    if (!row) {
      return null;
    }

    return {
      id: String(row.id),
      code: String(row.code),
      name: String(row.name),
      accountType: row.account_type as AccountType,
      currency: String(row.currency),
      isActive: Number(row.is_active) === 1,
      createdAt: String(row.created_at),
    };
  }

  public listAccounts(): AccountRecord[] {
    const rows = this.db
      .prepare('SELECT id, code, name, account_type, currency, is_active, created_at FROM accounts ORDER BY code ASC')
      .all() as Record<string, unknown>[];

    return rows.map((row) => ({
      id: String(row.id),
      code: String(row.code),
      name: String(row.name),
      accountType: row.account_type as AccountType,
      currency: String(row.currency),
      isActive: Number(row.is_active) === 1,
      createdAt: String(row.created_at),
    }));
  }

  public getPeriodStatus(periodKey: string): PeriodStatus {
    const row = this.db
      .prepare('SELECT status FROM fiscal_periods WHERE period_key = ?')
      .get(periodKey) as { status: PeriodStatus } | undefined;
    return row ? row.status : 'OPEN';
  }

  public lockFiscalPeriod(periodKey: string, actorId: string, lockedAt: string): void {
    this.transaction(() => {
      const existing = this.getPeriodStatus(periodKey);
      if (existing === 'LOCKED') {
        return;
      }
      this.db
        .prepare(
          `INSERT INTO fiscal_periods (period_key, status, locked_by, locked_at)
           VALUES (?, 'LOCKED', ?, ?)
           ON CONFLICT(period_key) DO UPDATE SET status = 'LOCKED', locked_by = excluded.locked_by, locked_at = excluded.locked_at`,
        )
        .run(periodKey, actorId, lockedAt);

      this.appendAuditEvent('FISCAL_PERIOD', periodKey, 'LOCK', actorId, { periodKey, lockedAt });
    });
  }

  public findJournalByIdempotencyKey(idempotencyKey: string): JournalEntryRecord | null {
    const row = this.db
      .prepare('SELECT id FROM journal_entries WHERE idempotency_key = ?')
      .get(idempotencyKey) as { id: string } | undefined;
    return row ? this.getJournalEntry(row.id) : null;
  }

  public saveJournalEntry(entry: JournalEntryRecord, actorId: string): void {
    const insertEntry = this.db.prepare(`
      INSERT INTO journal_entries (
        id, entry_date, period_key, reference, description,
        currency, status, reversed_by_id, idempotency_key, created_by, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    insertEntry.run(
      entry.id,
      entry.entryDate,
      entry.periodKey,
      entry.reference,
      entry.description,
      entry.currency,
      entry.status,
      entry.reversedById,
      entry.idempotencyKey,
      entry.createdBy,
      entry.createdAt,
    );

    const insertLine = this.db.prepare(`
      INSERT INTO journal_lines (id, entry_id, account_id, side, amount_minor, tax_code, memo)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

    for (const line of entry.lines) {
      insertLine.run(
        line.id,
        entry.id,
        line.accountId,
        line.side,
        line.amountMinor,
        line.taxCode ?? null,
        line.memo ?? null,
      );
    }

    // Persist an audit snapshot alongside the transaction so any post-hoc review
    // can prove the exact lines posted at commit time.
    this.appendAuditEvent('JOURNAL_ENTRY', entry.id, 'POST', actorId, entry);
  }

  public markJournalReversed(originalEntryId: string, reversalEntryId: string, actorId: string): void {
    this.db
      .prepare("UPDATE journal_entries SET status = 'REVERSED', reversed_by_id = ? WHERE id = ?")
      .run(reversalEntryId, originalEntryId);

    this.appendAuditEvent('JOURNAL_ENTRY', originalEntryId, 'REVERSE', actorId, {
      originalEntryId,
      reversalEntryId,
    });
  }

  public getJournalEntry(entryId: string): JournalEntryRecord | null {
    const row = this.db
      .prepare(
        `SELECT id, entry_date, period_key, reference, description, currency,
                status, reversed_by_id, idempotency_key, created_by, created_at
         FROM journal_entries WHERE id = ?`,
      )
      .get(entryId) as Record<string, unknown> | undefined;

    if (!row) {
      return null;
    }

    const lineRows = this.db
      .prepare('SELECT id, entry_id, account_id, side, amount_minor, tax_code, memo FROM journal_lines WHERE entry_id = ?')
      .all(entryId) as Record<string, unknown>[];

    const lines: JournalLineRecord[] = lineRows.map((l) => ({
      id: String(l.id),
      entryId: String(l.entry_id),
      accountId: String(l.account_id),
      side: l.side as EntrySide,
      amountMinor: Number(l.amount_minor),
      taxCode: l.tax_code ? String(l.tax_code) : undefined,
      memo: l.memo ? String(l.memo) : undefined,
    }));

    return {
      id: String(row.id),
      entryDate: String(row.entry_date),
      periodKey: String(row.period_key),
      reference: String(row.reference),
      description: String(row.description),
      currency: String(row.currency),
      status: row.status as JournalStatus,
      reversedById: row.reversed_by_id ? String(row.reversed_by_id) : null,
      idempotencyKey: row.idempotency_key ? String(row.idempotency_key) : null,
      createdBy: String(row.created_by),
      createdAt: String(row.created_at),
      lines,
    };
  }

  public listJournalEntriesByAccount(accountId: string): JournalEntryRecord[] {
    const entryIds = this.db
      .prepare(
        `SELECT DISTINCT je.id
         FROM journal_entries je
         JOIN journal_lines jl ON jl.entry_id = je.id
         WHERE jl.account_id = ?
         ORDER BY je.entry_date ASC, je.created_at ASC`,
      )
      .all(accountId) as { id: string }[];

    const result: JournalEntryRecord[] = [];
    for (const row of entryIds) {
      const entry = this.getJournalEntry(row.id);
      if (entry) {
        result.push(entry);
      }
    }
    return result;
  }

  public getAccountLineTotals(accountId: string): { debitTotalMinor: number; creditTotalMinor: number } {
    const rows = this.db
      .prepare(
        `SELECT side, COALESCE(SUM(amount_minor), 0) AS total
         FROM journal_lines
         WHERE account_id = ?
         GROUP BY side`,
      )
      .all(accountId) as { side: EntrySide; total: number }[];

    let debitTotalMinor = 0;
    let creditTotalMinor = 0;
    for (const r of rows) {
      if (r.side === 'DEBIT') {
        debitTotalMinor = Number(r.total);
      } else if (r.side === 'CREDIT') {
        creditTotalMinor = Number(r.total);
      }
    }
    return { debitTotalMinor, creditTotalMinor };
  }

  public insertBankTransaction(row: BankStatementRow, importedAt: string, actorId: string): void {
    this.transaction(() => {
      this.db
        .prepare(
          `INSERT INTO bank_transactions (
             id, bank_account_id, txn_date, amount_minor, direction,
             raw_reference, counterparty, reconciled_entry_id, match_confidence, imported_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?)`,
        )
        .run(
          row.id,
          row.bankAccountId,
          row.txnDate,
          row.amountMinor,
          row.direction,
          row.rawReference,
          row.counterparty,
          importedAt,
        );

      this.appendAuditEvent('BANK_TXN', row.id, 'IMPORT', actorId, row);
    });
  }

  public listUnreconciledBankTransactions(bankAccountId: string): BankStatementRow[] {
    const rows = this.db
      .prepare(
        `SELECT id, bank_account_id, txn_date, amount_minor, direction, raw_reference, counterparty
         FROM bank_transactions
         WHERE bank_account_id = ? AND reconciled_entry_id IS NULL
         ORDER BY txn_date ASC`,
      )
      .all(bankAccountId) as Record<string, unknown>[];

    return rows.map((r) => ({
      id: String(r.id),
      bankAccountId: String(r.bank_account_id),
      txnDate: String(r.txn_date),
      amountMinor: Number(r.amount_minor),
      direction: r.direction as 'INFLOW' | 'OUTFLOW',
      rawReference: String(r.raw_reference),
      counterparty: String(r.counterparty),
    }));
  }

  public markBankTransactionReconciled(
    bankTxnId: string,
    journalEntryId: string,
    confidence: number,
    actorId: string,
  ): void {
    this.transaction(() => {
      this.db
        .prepare('UPDATE bank_transactions SET reconciled_entry_id = ?, match_confidence = ? WHERE id = ?')
        .run(journalEntryId, confidence, bankTxnId);

      this.appendAuditEvent('BANK_TXN', bankTxnId, 'RECONCILE', actorId, {
        bankTxnId,
        journalEntryId,
        confidence,
      });
    });
  }

  public listJournalEntries(limit: number = 100): JournalEntryRecord[] {
    const entryIds = this.db
      .prepare('SELECT id FROM journal_entries ORDER BY entry_date DESC, created_at DESC LIMIT ?')
      .all(limit) as { id: string }[];

    const result: JournalEntryRecord[] = [];
    for (const row of entryIds) {
      const entry = this.getJournalEntry(row.id);
      if (entry) {
        result.push(entry);
      }
    }
    return result;
  }

  public listFiscalPeriods(): FiscalPeriodRecord[] {
    const rows = this.db
      .prepare('SELECT period_key, status, locked_by, locked_at FROM fiscal_periods ORDER BY period_key DESC')
      .all() as Record<string, unknown>[];

    return rows.map((r) => ({
      periodKey: String(r.period_key),
      status: r.status as PeriodStatus,
      lockedBy: r.locked_by ? String(r.locked_by) : null,
      lockedAt: r.locked_at ? String(r.locked_at) : null,
    }));
  }

  public listAllBankTransactions(): Array<
    BankStatementRow & { reconciledEntryId: string | null; matchConfidence: number | null; importedAt: string }
  > {
    const rows = this.db
      .prepare(
        `SELECT id, bank_account_id, txn_date, amount_minor, direction, raw_reference, counterparty,
                reconciled_entry_id, match_confidence, imported_at
         FROM bank_transactions
         ORDER BY txn_date DESC, imported_at DESC`,
      )
      .all() as Record<string, unknown>[];

    return rows.map((r) => ({
      id: String(r.id),
      bankAccountId: String(r.bank_account_id),
      txnDate: String(r.txn_date),
      amountMinor: Number(r.amount_minor),
      direction: r.direction as 'INFLOW' | 'OUTFLOW',
      rawReference: String(r.raw_reference),
      counterparty: String(r.counterparty),
      reconciledEntryId: r.reconciled_entry_id ? String(r.reconciled_entry_id) : null,
      matchConfidence: r.match_confidence !== null && r.match_confidence !== undefined ? Number(r.match_confidence) : null,
      importedAt: String(r.imported_at),
    }));
  }

  public getAuditTrail(entityType: string, entityId: string): AuditLogRecord[] {
    const rows = this.db
      .prepare(
        `SELECT seq, event_id, entity_type, entity_id, action, actor_id, payload_json, checksum_sha256, recorded_at
         FROM ledger_audit_log
         WHERE entity_type = ? AND entity_id = ?
         ORDER BY seq ASC`,
      )
      .all(entityType, entityId) as Record<string, unknown>[];

    return rows.map((r) => ({
      seq: Number(r.seq),
      eventId: String(r.event_id),
      entityType: String(r.entity_type),
      entityId: String(r.entity_id),
      action: String(r.action),
      actorId: String(r.actor_id),
      payloadJson: String(r.payload_json),
      checksumSha256: String(r.checksum_sha256),
      recordedAt: String(r.recorded_at),
    }));
  }

  public listAllAuditEvents(limit: number = 500): AuditLogRecord[] {
    const rows = this.db
      .prepare(
        `SELECT seq, event_id, entity_type, entity_id, action, actor_id, payload_json, checksum_sha256, recorded_at
         FROM ledger_audit_log
         ORDER BY seq ASC
         LIMIT ?`,
      )
      .all(limit) as Record<string, unknown>[];

    return rows.map((r) => ({
      seq: Number(r.seq),
      eventId: String(r.event_id),
      entityType: String(r.entity_type),
      entityId: String(r.entity_id),
      action: String(r.action),
      actorId: String(r.actor_id),
      payloadJson: String(r.payload_json),
      checksumSha256: String(r.checksum_sha256),
      recordedAt: String(r.recorded_at),
    }));
  }

  public countAuditEvents(): number {
    const row = this.db.prepare('SELECT COUNT(*) AS cnt FROM ledger_audit_log').get() as { cnt: number };
    return Number(row.cnt);
  }

  /**
   * Writes an append-only audit record chained with a SHA-256 payload digest.
   * When `audit_hash_anchor` is present, also extends the cryptographic hash chain.
   */
  public appendAuditEvent(
    entityType: string,
    entityId: string,
    action: string,
    actorId: string,
    payload: unknown,
  ): void {
    const eventId = randomUUID();
    const recordedAt = new Date().toISOString();
    const payloadJson = JSON.stringify(payload);
    const checksumSha256 = createHash('sha256')
      .update(`${entityType}|${entityId}|${action}|${actorId}|${payloadJson}`)
      .digest('hex');

    const res = this.db
      .prepare(
        `INSERT INTO ledger_audit_log (
           event_id, entity_type, entity_id, action, actor_id, payload_json, checksum_sha256, recorded_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(eventId, entityType, entityId, action, actorId, payloadJson, checksumSha256, recordedAt);

    if (this.checkAnchorTable()) {
      const seq = Number(res.lastInsertRowid);
      const prevRow = this.db
        .prepare('SELECT chain_hash FROM audit_hash_anchor WHERE seq < ? ORDER BY seq DESC LIMIT 1')
        .get(seq) as { chain_hash: string } | undefined;
      const prevHash = prevRow ? prevRow.chain_hash : GENESIS_HASH;
      const chainHash = createHash('sha256')
        .update(`${prevHash}|${seq}|${eventId}|${checksumSha256}|${recordedAt}`)
        .digest('hex');

      this.db
        .prepare(
          `INSERT INTO audit_hash_anchor (seq, event_id, prev_hash, entry_hash, chain_hash, anchored_at)
           VALUES (?, ?, ?, ?, ?, ?)`,
        )
        .run(seq, eventId, prevHash, checksumSha256, chainHash, recordedAt);
    }
  }
}

