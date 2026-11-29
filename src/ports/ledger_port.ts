import type {
  AccountRecord,
  AccrualPeriodRecord,
  AccrualPeriodStatus,
  AccrualScheduleRecord,
  AccrualScheduleStatus,
  AuditHashAnchorRecord,
  AuditLogRecord,
  BankStatementRow,
  CqrsCommand,
  CqrsQuery,
  DunningCaseRecord,
  FiscalPeriodRecord,
  FxRateRecord,
  ItcCreditRecord,
  ItcEligibilityStatus,
  JournalEntryRecord,
  PeriodStatus,
  TaxInvoiceRecord,
} from '../types.ts';

/**
 * Primary Hexagonal Port for core double-entry ledger & bank persistence.
 */
export interface LedgerRepositoryPort {
  transaction<T>(fn: () => T): T;
  insertAccount(account: AccountRecord, actorId: string): void;
  getAccountById(id: string): AccountRecord | null;
  listAccounts(): AccountRecord[];
  getPeriodStatus(periodKey: string): PeriodStatus;
  lockFiscalPeriod(periodKey: string, actorId: string, lockedAt: string): void;
  listFiscalPeriods(): FiscalPeriodRecord[];
  findJournalByIdempotencyKey(idempotencyKey: string): JournalEntryRecord | null;
  saveJournalEntry(entry: JournalEntryRecord, actorId: string): void;
  markJournalReversed(originalEntryId: string, reversalEntryId: string, actorId: string): void;
  getJournalEntry(entryId: string): JournalEntryRecord | null;
  listJournalEntries(limit?: number): JournalEntryRecord[];
  listJournalEntriesByAccount(accountId: string): JournalEntryRecord[];
  getAccountLineTotals(accountId: string): { debitTotalMinor: number; creditTotalMinor: number };
  insertBankTransaction(row: BankStatementRow, importedAt: string, actorId: string): void;
  listUnreconciledBankTransactions(bankAccountId: string): BankStatementRow[];
  markBankTransactionReconciled(
    bankTxnId: string,
    journalEntryId: string,
    confidence: number,
    actorId: string,
  ): void;
}

/**
 * Extended Hexagonal Port for FX rates, accruals, tax invoices, ITC credits, and AR dunning.
 */
export interface ExtendedAccountingPort {
  upsertFxRate(rate: FxRateRecord, actorId: string): void;
  listFxRates(asOfDate?: string): FxRateRecord[];
  saveAccrualSchedule(schedule: AccrualScheduleRecord, actorId: string): void;
  getAccrualSchedule(scheduleId: string): AccrualScheduleRecord | null;
  listAccrualSchedules(): AccrualScheduleRecord[];
  listPendingAccrualPeriods(periodKey: string): Array<AccrualPeriodRecord & { schedule: AccrualScheduleRecord }>;
  markAccrualPeriodStatus(
    periodId: string,
    status: AccrualPeriodStatus,
    journalEntryId: string | null,
    postedAt: string | null,
    actorId: string,
  ): void;
  updateAccrualScheduleStatus(scheduleId: string, status: AccrualScheduleStatus, actorId: string): void;
  saveTaxInvoice(invoice: TaxInvoiceRecord, actorId: string): void;
  getTaxInvoice(invoiceId: string): TaxInvoiceRecord | null;
  listTaxInvoices(direction?: 'OUTBOUND' | 'INBOUND'): TaxInvoiceRecord[];
  recordInvoicePayment(invoiceId: string, paidMinor: number, actorId: string): TaxInvoiceRecord;
  saveItcCredit(credit: ItcCreditRecord, actorId: string): void;
  listItcCredits(periodKey?: string): ItcCreditRecord[];
  updateItcStatus(
    creditId: string,
    status: ItcEligibilityStatus,
    claimedPeriodKey: string | null,
    actorId: string,
  ): void;
  upsertDunningCase(dunningCase: DunningCaseRecord, actorId: string): void;
  getDunningCaseByInvoiceId(invoiceId: string): DunningCaseRecord | null;
  listDunningCases(): DunningCaseRecord[];
}

/**
 * Audit and cryptographic hash-anchor verification port.
 */
export interface AuditAnchorPort {
  getAuditTrail(entityType: string, entityId: string): AuditLogRecord[];
  listAllAuditEvents(limit?: number): AuditLogRecord[];
  listAuditAnchors(limit?: number): AuditHashAnchorRecord[];
  countAuditEvents(): number;
}

/**
 * Statement query read-model port for period-sliced financial projections.
 */
export interface StatementQueryPort {
  getAccountBalancesUpToPeriod(asOfPeriod: string | null): Array<{
    account: AccountRecord;
    debitTotalMinor: number;
    creditTotalMinor: number;
  }>;
  getAccountBalancesInRange(fromPeriod: string | null, toPeriod: string | null): Array<{
    account: AccountRecord;
    debitTotalMinor: number;
    creditTotalMinor: number;
  }>;
}

/**
 * Domain event projector port for CQRS read-model synchronization or subscribers.
 */
export interface DomainEventProjectorPort {
  publish(eventName: string, payload: unknown): void;
  subscribe(eventName: string, listener: (payload: unknown) => void): () => void;
}

/**
 * Lightweight in-process CQRS Command & Query dispatcher enforcing explicit
 * separation between mutating Commands and read-only Queries.
 */
export class InProcessCqrsBus implements DomainEventProjectorPort {
  private readonly commandHandlers = new Map<string, (cmd: CqrsCommand<string, unknown>) => unknown>();
  private readonly queryHandlers = new Map<string, (query: CqrsQuery<string, unknown>) => unknown>();
  private readonly subscribers = new Map<string, Set<(payload: unknown) => void>>();

  public registerCommand<TPayload, TResult>(
    type: string,
    handler: (cmd: CqrsCommand<string, TPayload>) => TResult,
  ): void {
    this.commandHandlers.set(type, handler as (cmd: CqrsCommand<string, unknown>) => unknown);
  }

  public registerQuery<TParams, TResult>(
    type: string,
    handler: (query: CqrsQuery<string, TParams>) => TResult,
  ): void {
    this.queryHandlers.set(type, handler as (query: CqrsQuery<string, unknown>) => unknown);
  }

  public dispatchCommand<TPayload, TResult>(command: CqrsCommand<string, TPayload>): TResult {
    const handler = this.commandHandlers.get(command.type);
    if (!handler) {
      throw new Error(`No CQRS command handler registered for "${command.type}"`);
    }
    const result = handler(command as CqrsCommand<string, unknown>) as TResult;
    this.publish(`command:${command.type}`, { actorId: command.actorId, result });
    return result;
  }

  public executeQuery<TParams, TResult>(query: CqrsQuery<string, TParams>): TResult {
    const handler = this.queryHandlers.get(query.type);
    if (!handler) {
      throw new Error(`No CQRS query handler registered for "${query.type}"`);
    }
    return handler(query as CqrsQuery<string, unknown>) as TResult;
  }

  public publish(eventName: string, payload: unknown): void {
    const listeners = this.subscribers.get(eventName);
    if (!listeners) {
      return;
    }
    for (const listener of listeners) {
      listener(payload);
    }
  }

  public subscribe(eventName: string, listener: (payload: unknown) => void): () => void {
    let listeners = this.subscribers.get(eventName);
    if (!listeners) {
      listeners = new Set();
      this.subscribers.set(eventName, listeners);
    }
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }
}
