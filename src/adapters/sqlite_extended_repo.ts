import type { DatabaseSync } from 'node:sqlite';
import type { AuditAnchorPort, ExtendedAccountingPort, LedgerRepositoryPort, StatementQueryPort } from '../ports/ledger_port.ts';
import type { LedgerStorage } from '../storage.ts';
import type {
  AccountRecord, AccountType, AccrualMethod, AccrualPeriodRecord, AccrualPeriodStatus,
  AccrualScheduleRecord, AccrualScheduleStatus, AccrualScheduleType, AgingBucket,
  AuditHashAnchorRecord, AuditLogRecord, BankStatementRow, ComputedInvoiceLine,
  DunningCaseRecord, DunningStage, DunningTransitionEvent, FiscalPeriodRecord, FxRateRecord,
  HsnSummaryEntry, InvoiceDirection, InvoiceStatus, ItcCreditRecord, ItcEligibilityStatus,
  JournalEntryRecord, PeriodStatus, TaxInvoiceRecord, TaxSupplyType, TdsSectionCode,
} from '../types.ts';

/**
 * SQLite Hexagonal Adapter combining core `LedgerStorage` with extended ERP tables
 * (`fx_rates`, `accrual_schedules`, `tax_invoices`, `itc_credits`, `dunning_cases`, `audit_hash_anchor`).
 */
export class SqliteExtendedRepo implements LedgerRepositoryPort, ExtendedAccountingPort, AuditAnchorPort, StatementQueryPort {
  private readonly storage: LedgerStorage;
  private readonly db: DatabaseSync;

  constructor(storage: LedgerStorage) {
    this.storage = storage;
    this.db = storage.getDatabase();
  }

  public transaction<T>(fn: () => T): T { return this.storage.transaction(fn); }
  public insertAccount(account: AccountRecord, actorId: string): void { this.storage.insertAccount(account, actorId); }
  public getAccountById(id: string): AccountRecord | null { return this.storage.getAccountById(id); }
  public listAccounts(): AccountRecord[] { return this.storage.listAccounts(); }
  public getPeriodStatus(periodKey: string): PeriodStatus { return this.storage.getPeriodStatus(periodKey); }
  public lockFiscalPeriod(periodKey: string, actorId: string, lockedAt: string): void { this.storage.lockFiscalPeriod(periodKey, actorId, lockedAt); }
  public listFiscalPeriods(): FiscalPeriodRecord[] { return this.storage.listFiscalPeriods(); }
  public findJournalByIdempotencyKey(key: string): JournalEntryRecord | null { return this.storage.findJournalByIdempotencyKey(key); }
  public saveJournalEntry(entry: JournalEntryRecord, actorId: string): void { this.storage.saveJournalEntry(entry, actorId); }
  public markJournalReversed(origId: string, revId: string, actorId: string): void { this.storage.markJournalReversed(origId, revId, actorId); }
  public getJournalEntry(entryId: string): JournalEntryRecord | null { return this.storage.getJournalEntry(entryId); }
  public listJournalEntries(limit = 100): JournalEntryRecord[] { return this.storage.listJournalEntries(limit); }
  public listJournalEntriesByAccount(accountId: string): JournalEntryRecord[] { return this.storage.listJournalEntriesByAccount(accountId); }
  public getAccountLineTotals(accountId: string): { debitTotalMinor: number; creditTotalMinor: number } { return this.storage.getAccountLineTotals(accountId); }
  public insertBankTransaction(row: BankStatementRow, importedAt: string, actorId: string): void { this.storage.insertBankTransaction(row, importedAt, actorId); }
  public listUnreconciledBankTransactions(bankAccountId: string): BankStatementRow[] { return this.storage.listUnreconciledBankTransactions(bankAccountId); }
  public markBankTransactionReconciled(txnId: string, entryId: string, conf: number, actorId: string): void { this.storage.markBankTransactionReconciled(txnId, entryId, conf, actorId); }
  public getAuditTrail(entityType: string, entityId: string): AuditLogRecord[] { return this.storage.getAuditTrail(entityType, entityId); }
  public listAllAuditEvents(limit = 500): AuditLogRecord[] { return this.storage.listAllAuditEvents(limit); }
  public countAuditEvents(): number { return this.storage.countAuditEvents(); }

  public upsertFxRate(rate: FxRateRecord, actorId: string): void {
    this.storage.transaction(() => {
      this.db.prepare(
        `INSERT INTO fx_rates (id, base_currency, quote_currency, rate_micros, effective_date, source, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(base_currency, quote_currency, effective_date) DO UPDATE SET rate_micros = excluded.rate_micros, source = excluded.source`,
      ).run(rate.id, rate.baseCurrency, rate.quoteCurrency, rate.rateMicros, rate.effectiveDate, rate.source, rate.createdAt);
      this.storage.appendAuditEvent('FX_RATE', rate.id, 'UPSERT', actorId, rate);
    });
  }

  public listFxRates(asOfDate?: string): FxRateRecord[] {
    const sql = asOfDate
      ? 'SELECT id, base_currency, quote_currency, rate_micros, effective_date, source, created_at FROM fx_rates WHERE effective_date <= ? ORDER BY effective_date DESC, base_currency ASC'
      : 'SELECT id, base_currency, quote_currency, rate_micros, effective_date, source, created_at FROM fx_rates ORDER BY effective_date DESC, base_currency ASC';
    const rows = (asOfDate ? this.db.prepare(sql).all(asOfDate) : this.db.prepare(sql).all()) as Record<string, unknown>[];
    return rows.map((r) => ({
      id: String(r.id), baseCurrency: String(r.base_currency), quoteCurrency: String(r.quote_currency),
      rateMicros: Number(r.rate_micros), effectiveDate: String(r.effective_date), source: String(r.source), createdAt: String(r.created_at),
    }));
  }

  public saveAccrualSchedule(schedule: AccrualScheduleRecord, actorId: string): void {
    this.storage.transaction(() => {
      this.db.prepare(
        `INSERT INTO accrual_schedules (id, schedule_type, reference, description, total_amount_minor, currency, start_date, end_date, source_account_id, target_account_id, method, status, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(schedule.id, schedule.scheduleType, schedule.reference, schedule.description, schedule.totalAmountMinor, schedule.currency, schedule.startDate, schedule.endDate, schedule.sourceAccountId, schedule.targetAccountId, schedule.method, schedule.status, schedule.createdBy, schedule.createdAt);

      const ins = this.db.prepare('INSERT INTO accrual_periods (id, schedule_id, period_key, period_start, period_end, amount_minor, status, journal_entry_id, posted_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
      for (const p of schedule.periods) ins.run(p.id, p.scheduleId, p.periodKey, p.periodStart, p.periodEnd, p.amountMinor, p.status, p.journalEntryId, p.postedAt);
      this.storage.appendAuditEvent('ACCRUAL_SCHEDULE', schedule.id, 'CREATE', actorId, schedule);
    });
  }

  private mapScheduleRow(r: Record<string, unknown>, periods: AccrualPeriodRecord[]): AccrualScheduleRecord {
    return {
      id: String(r.id), scheduleType: r.schedule_type as AccrualScheduleType, reference: String(r.reference),
      description: String(r.description), totalAmountMinor: Number(r.total_amount_minor), currency: String(r.currency),
      startDate: String(r.start_date), endDate: String(r.end_date), sourceAccountId: String(r.source_account_id),
      targetAccountId: String(r.target_account_id), method: r.method as AccrualMethod, status: r.status as AccrualScheduleStatus,
      createdBy: String(r.created_by), createdAt: String(r.created_at), periods,
    };
  }

  private listPeriodsForSchedule(scheduleId: string): AccrualPeriodRecord[] {
    const rows = this.db.prepare('SELECT id, schedule_id, period_key, period_start, period_end, amount_minor, status, journal_entry_id, posted_at FROM accrual_periods WHERE schedule_id = ? ORDER BY period_key ASC').all(scheduleId) as Record<string, unknown>[];
    return rows.map((p) => ({
      id: String(p.id), scheduleId: String(p.schedule_id), periodKey: String(p.period_key), periodStart: String(p.period_start),
      periodEnd: String(p.period_end), amountMinor: Number(p.amount_minor), status: p.status as AccrualPeriodStatus,
      journalEntryId: p.journal_entry_id ? String(p.journal_entry_id) : null, postedAt: p.posted_at ? String(p.posted_at) : null,
    }));
  }

  public getAccrualSchedule(scheduleId: string): AccrualScheduleRecord | null {
    const row = this.db.prepare('SELECT * FROM accrual_schedules WHERE id = ?').get(scheduleId) as Record<string, unknown> | undefined;
    return row ? this.mapScheduleRow(row, this.listPeriodsForSchedule(scheduleId)) : null;
  }

  public listAccrualSchedules(): AccrualScheduleRecord[] {
    const rows = this.db.prepare('SELECT * FROM accrual_schedules ORDER BY created_at DESC').all() as Record<string, unknown>[];
    return rows.map((r) => this.mapScheduleRow(r, this.listPeriodsForSchedule(String(r.id))));
  }

  public listPendingAccrualPeriods(periodKey: string): Array<AccrualPeriodRecord & { schedule: AccrualScheduleRecord }> {
    const rows = this.db.prepare(
      `SELECT ap.id, ap.schedule_id, ap.period_key, ap.period_start, ap.period_end, ap.amount_minor, ap.status, ap.journal_entry_id, ap.posted_at
       FROM accrual_periods ap JOIN accrual_schedules s ON s.id = ap.schedule_id
       WHERE ap.period_key = ? AND ap.status = 'PENDING' AND s.status = 'ACTIVE' ORDER BY s.created_at ASC`,
    ).all(periodKey) as Record<string, unknown>[];

    const out: Array<AccrualPeriodRecord & { schedule: AccrualScheduleRecord }> = [];
    for (const p of rows) {
      const schedule = this.getAccrualSchedule(String(p.schedule_id));
      if (!schedule) continue;
      out.push({
        id: String(p.id), scheduleId: String(p.schedule_id), periodKey: String(p.period_key), periodStart: String(p.period_start),
        periodEnd: String(p.period_end), amountMinor: Number(p.amount_minor), status: p.status as AccrualPeriodStatus,
        journalEntryId: p.journal_entry_id ? String(p.journal_entry_id) : null, postedAt: p.posted_at ? String(p.posted_at) : null, schedule,
      });
    }
    return out;
  }

  public markAccrualPeriodStatus(periodId: string, status: AccrualPeriodStatus, journalEntryId: string | null, postedAt: string | null, actorId: string): void {
    this.storage.transaction(() => {
      this.db.prepare('UPDATE accrual_periods SET status = ?, journal_entry_id = ?, posted_at = ? WHERE id = ?').run(status, journalEntryId, postedAt, periodId);
      this.storage.appendAuditEvent('ACCRUAL_PERIOD', periodId, 'UPDATE_STATUS', actorId, { periodId, status, journalEntryId });
    });
  }

  public updateAccrualScheduleStatus(scheduleId: string, status: AccrualScheduleStatus, actorId: string): void {
    this.storage.transaction(() => {
      this.db.prepare('UPDATE accrual_schedules SET status = ? WHERE id = ?').run(status, scheduleId);
      this.storage.appendAuditEvent('ACCRUAL_SCHEDULE', scheduleId, 'UPDATE_STATUS', actorId, { scheduleId, status });
    });
  }

  public saveTaxInvoice(inv: TaxInvoiceRecord, actorId: string): void {
    this.storage.transaction(() => {
      this.db.prepare(
        `INSERT INTO tax_invoices (id, invoice_number, direction, counterparty_name, counterparty_gstin, counterparty_email, supply_type, currency, issue_date, due_date, subtotal_taxable_minor, total_cgst_minor, total_sgst_minor, total_igst_minor, total_tax_minor, tds_section, tds_rate_bps, tds_withheld_minor, grand_total_minor, payable_minor, paid_minor, status, lines_json, hsn_summary_json, journal_entry_id, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        inv.id, inv.invoiceNumber, inv.direction, inv.counterpartyName, inv.counterpartyGstin, inv.counterpartyEmail,
        inv.supplyType, inv.currency, inv.issueDate, inv.dueDate, inv.subtotalTaxableMinor, inv.totalCgstMinor,
        inv.totalSgstMinor, inv.totalIgstMinor, inv.totalTaxMinor, inv.tdsSection, inv.tdsRateBps, inv.tdsWithheldMinor,
        inv.grandTotalMinor, inv.payableMinor, inv.paidMinor, inv.status, JSON.stringify(inv.lines), JSON.stringify(inv.hsnSummary),
        inv.journalEntryId, inv.createdAt,
      );
      this.storage.appendAuditEvent('TAX_INVOICE', inv.id, 'CREATE', actorId, inv);
    });
  }

  private mapTaxInvoiceRow(r: Record<string, unknown>): TaxInvoiceRecord {
    return {
      id: String(r.id), invoiceNumber: String(r.invoice_number), direction: r.direction as InvoiceDirection,
      counterpartyName: String(r.counterparty_name), counterpartyGstin: r.counterparty_gstin ? String(r.counterparty_gstin) : null,
      counterpartyEmail: r.counterparty_email ? String(r.counterparty_email) : null, supplyType: r.supply_type as TaxSupplyType,
      currency: String(r.currency), issueDate: String(r.issue_date), dueDate: String(r.due_date),
      subtotalTaxableMinor: Number(r.subtotal_taxable_minor), totalCgstMinor: Number(r.total_cgst_minor),
      totalSgstMinor: Number(r.total_sgst_minor), totalIgstMinor: Number(r.total_igst_minor), totalTaxMinor: Number(r.total_tax_minor),
      tdsSection: r.tds_section ? (String(r.tds_section) as TdsSectionCode) : null, tdsRateBps: Number(r.tds_rate_bps),
      tdsWithheldMinor: Number(r.tds_withheld_minor), grandTotalMinor: Number(r.grand_total_minor),
      payableMinor: Number(r.payable_minor), paidMinor: Number(r.paid_minor), status: r.status as InvoiceStatus,
      lines: JSON.parse(String(r.lines_json)) as ComputedInvoiceLine[], hsnSummary: JSON.parse(String(r.hsn_summary_json)) as HsnSummaryEntry[],
      journalEntryId: r.journal_entry_id ? String(r.journal_entry_id) : null, createdAt: String(r.created_at),
    };
  }

  public getTaxInvoice(invoiceId: string): TaxInvoiceRecord | null {
    const row = this.db.prepare('SELECT * FROM tax_invoices WHERE id = ?').get(invoiceId) as Record<string, unknown> | undefined;
    return row ? this.mapTaxInvoiceRow(row) : null;
  }

  public listTaxInvoices(direction?: 'OUTBOUND' | 'INBOUND'): TaxInvoiceRecord[] {
    const rows = (direction
      ? this.db.prepare('SELECT * FROM tax_invoices WHERE direction = ? ORDER BY issue_date DESC, invoice_number DESC').all(direction)
      : this.db.prepare('SELECT * FROM tax_invoices ORDER BY issue_date DESC, invoice_number DESC').all()) as Record<string, unknown>[];
    return rows.map((r) => this.mapTaxInvoiceRow(r));
  }

  public recordInvoicePayment(invoiceId: string, paidMinor: number, actorId: string): TaxInvoiceRecord {
    return this.storage.transaction(() => {
      const inv = this.getTaxInvoice(invoiceId);
      if (!inv) throw new Error(`Tax invoice ${invoiceId} not found`);
      if (paidMinor <= 0) throw new Error('Payment amount must be positive');
      const nextPaid = Math.min(inv.payableMinor, inv.paidMinor + paidMinor);
      const nextStatus: InvoiceStatus = nextPaid >= inv.payableMinor ? 'PAID' : 'PARTIAL';
      this.db.prepare('UPDATE tax_invoices SET paid_minor = ?, status = ? WHERE id = ?').run(nextPaid, nextStatus, invoiceId);
      this.storage.appendAuditEvent('TAX_INVOICE', invoiceId, 'PAYMENT', actorId, { invoiceId, paymentMinor: paidMinor, nextPaid, nextStatus });
      return this.getTaxInvoice(invoiceId)!;
    });
  }

  public saveItcCredit(c: ItcCreditRecord, actorId: string): void {
    this.storage.transaction(() => {
      this.db.prepare(
        `INSERT INTO itc_credits (id, invoice_id, period_key, supplier_gstin, cgst_minor, sgst_minor, igst_minor, total_itc_minor, eligibility_status, blocked_reason, claimed_period_key, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(c.id, c.invoiceId, c.periodKey, c.supplierGstin, c.cgstMinor, c.sgstMinor, c.igstMinor, c.totalItcMinor, c.eligibilityStatus, c.blockedReason, c.claimedPeriodKey, c.createdAt);
      this.storage.appendAuditEvent('ITC_CREDIT', c.id, 'EVALUATE', actorId, c);
    });
  }

  public listItcCredits(periodKey?: string): ItcCreditRecord[] {
    const rows = (periodKey
      ? this.db.prepare('SELECT * FROM itc_credits WHERE period_key = ? ORDER BY created_at DESC').all(periodKey)
      : this.db.prepare('SELECT * FROM itc_credits ORDER BY created_at DESC').all()) as Record<string, unknown>[];
    return rows.map((r) => ({
      id: String(r.id), invoiceId: String(r.invoice_id), periodKey: String(r.period_key), supplierGstin: String(r.supplier_gstin),
      cgstMinor: Number(r.cgst_minor), sgstMinor: Number(r.sgst_minor), igstMinor: Number(r.igst_minor), totalItcMinor: Number(r.total_itc_minor),
      eligibilityStatus: r.eligibility_status as ItcEligibilityStatus, blockedReason: r.blocked_reason ? String(r.blocked_reason) : null,
      claimedPeriodKey: r.claimed_period_key ? String(r.claimed_period_key) : null, createdAt: String(r.created_at),
    }));
  }

  public updateItcStatus(creditId: string, status: ItcEligibilityStatus, claimedPeriodKey: string | null, actorId: string): void {
    this.storage.transaction(() => {
      this.db.prepare('UPDATE itc_credits SET eligibility_status = ?, claimed_period_key = ? WHERE id = ?').run(status, claimedPeriodKey, creditId);
      this.storage.appendAuditEvent('ITC_CREDIT', creditId, 'CLAIM', actorId, { creditId, status, claimedPeriodKey });
    });
  }

  public upsertDunningCase(dc: DunningCaseRecord, actorId: string): void {
    this.storage.transaction(() => {
      this.db.prepare(
        `INSERT INTO dunning_cases (id, invoice_id, customer_name, customer_email, currency, principal_minor, outstanding_minor, late_fee_minor, due_date, days_past_due, aging_bucket, stage, last_action_at, next_action_date, history_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(invoice_id) DO UPDATE SET outstanding_minor = excluded.outstanding_minor, late_fee_minor = excluded.late_fee_minor, days_past_due = excluded.days_past_due, aging_bucket = excluded.aging_bucket, stage = excluded.stage, last_action_at = excluded.last_action_at, next_action_date = excluded.next_action_date, history_json = excluded.history_json, updated_at = excluded.updated_at`,
      ).run(dc.id, dc.invoiceId, dc.customerName, dc.customerEmail, dc.currency, dc.principalMinor, dc.outstandingMinor, dc.lateFeeMinor, dc.dueDate, dc.daysPastDue, dc.agingBucket, dc.stage, dc.lastActionAt, dc.nextActionDate, JSON.stringify(dc.history), dc.createdAt, dc.updatedAt);
      this.storage.appendAuditEvent('DUNNING_CASE', dc.id, 'EVALUATE', actorId, { invoiceId: dc.invoiceId, stage: dc.stage, daysPastDue: dc.daysPastDue, lateFeeMinor: dc.lateFeeMinor });
    });
  }

  private mapDunningRow(r: Record<string, unknown>): DunningCaseRecord {
    return {
      id: String(r.id), invoiceId: String(r.invoice_id), customerName: String(r.customer_name), customerEmail: String(r.customer_email),
      currency: String(r.currency), principalMinor: Number(r.principal_minor), outstandingMinor: Number(r.outstanding_minor),
      lateFeeMinor: Number(r.late_fee_minor), dueDate: String(r.due_date), daysPastDue: Number(r.days_past_due),
      agingBucket: r.aging_bucket as AgingBucket, stage: r.stage as DunningStage,
      lastActionAt: r.last_action_at ? String(r.last_action_at) : null, nextActionDate: r.next_action_date ? String(r.next_action_date) : null,
      history: JSON.parse(String(r.history_json)) as DunningTransitionEvent[], createdAt: String(r.created_at), updatedAt: String(r.updated_at),
    };
  }

  public getDunningCaseByInvoiceId(invoiceId: string): DunningCaseRecord | null {
    const row = this.db.prepare('SELECT * FROM dunning_cases WHERE invoice_id = ?').get(invoiceId) as Record<string, unknown> | undefined;
    return row ? this.mapDunningRow(row) : null;
  }

  public listDunningCases(): DunningCaseRecord[] {
    const rows = this.db.prepare('SELECT * FROM dunning_cases ORDER BY days_past_due DESC, updated_at DESC').all() as Record<string, unknown>[];
    return rows.map((r) => this.mapDunningRow(r));
  }

  public listAuditAnchors(limit = 500): AuditHashAnchorRecord[] {
    const rows = this.db.prepare('SELECT seq, event_id, prev_hash, entry_hash, chain_hash, anchored_at FROM audit_hash_anchor ORDER BY seq ASC LIMIT ?').all(limit) as Record<string, unknown>[];
    return rows.map((r) => ({ seq: Number(r.seq), eventId: String(r.event_id), prevHash: String(r.prev_hash), entryHash: String(r.entry_hash), chainHash: String(r.chain_hash), anchoredAt: String(r.anchored_at) }));
  }

  public getAccountBalancesUpToPeriod(asOfPeriod: string | null) { return this.queryBalancesFiltered(null, asOfPeriod); }
  public getAccountBalancesInRange(fromPeriod: string | null, toPeriod: string | null) { return this.queryBalancesFiltered(fromPeriod, toPeriod); }

  private queryBalancesFiltered(fromPeriod: string | null, toPeriod: string | null): Array<{ account: AccountRecord; debitTotalMinor: number; creditTotalMinor: number }> {
    const conditions: string[] = [];
    const params: string[] = [];
    if (fromPeriod) { conditions.push('je.period_key >= ?'); params.push(fromPeriod); }
    if (toPeriod) { conditions.push('je.period_key <= ?'); params.push(toPeriod); }
    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const rows = this.db.prepare(
      `SELECT a.id, a.code, a.name, a.account_type, a.currency, a.is_active, a.created_at,
              COALESCE(SUM(CASE WHEN jl.side = 'DEBIT' THEN jl.amount_minor ELSE 0 END), 0) AS debit_total,
              COALESCE(SUM(CASE WHEN jl.side = 'CREDIT' THEN jl.amount_minor ELSE 0 END), 0) AS credit_total
       FROM accounts a LEFT JOIN (
         SELECT jl.account_id, jl.side, jl.amount_minor FROM journal_lines jl JOIN journal_entries je ON je.id = jl.entry_id ${whereClause}
       ) jl ON jl.account_id = a.id GROUP BY a.id ORDER BY a.code ASC`,
    ).all(...params) as Record<string, unknown>[];

    return rows.map((r) => ({
      account: { id: String(r.id), code: String(r.code), name: String(r.name), accountType: r.account_type as AccountType, currency: String(r.currency), isActive: Number(r.is_active) === 1, createdAt: String(r.created_at) },
      debitTotalMinor: Number(r.debit_total),
      creditTotalMinor: Number(r.credit_total),
    }));
  }
}
