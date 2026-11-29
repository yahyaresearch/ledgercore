export type AccountType = 'ASSET' | 'LIABILITY' | 'EQUITY' | 'REVENUE' | 'EXPENSE';
export type EntrySide = 'DEBIT' | 'CREDIT';
export type JournalStatus = 'POSTED' | 'REVERSED';
export type PeriodStatus = 'OPEN' | 'LOCKED';
export type TaxSupplyType = 'INTRA_STATE' | 'INTER_STATE' | 'EXPORT_ZERO_RATED';

export interface AccountRecord {
  id: string; code: string; name: string; accountType: AccountType;
  currency: string; isActive: boolean; createdAt: string;
}

export interface JournalLineInput {
  accountId: string; side: EntrySide; amountMinor: number; taxCode?: string; memo?: string;
}

export interface JournalLineRecord extends JournalLineInput { id: string; entryId: string; }

export interface PostJournalInput {
  entryDate: string; reference: string; description: string; currency: string;
  createdBy: string; idempotencyKey?: string; lines: JournalLineInput[];
}

export interface JournalEntryRecord {
  id: string; entryDate: string; periodKey: string; reference: string; description: string;
  currency: string; status: JournalStatus; reversedById: string | null;
  idempotencyKey: string | null; createdBy: string; createdAt: string; lines: JournalLineRecord[];
}

export interface AccountBalance {
  accountId: string; code: string; accountType: AccountType;
  debitTotalMinor: number; creditTotalMinor: number; netBalanceMinor: number;
}

export interface InvoiceLineItem {
  sku: string; description: string; quantity: number; unitPriceMinor: number;
  discountPercent?: number; taxRateBps: number; hsnCode: string;
}

export interface TaxSplitBreakdown { cgstMinor: number; sgstMinor: number; igstMinor: number; totalTaxMinor: number; }

export interface ComputedInvoiceLine {
  sku: string; hsnCode: string; grossAmountMinor: number; discountMinor: number;
  taxableValueMinor: number; tax: TaxSplitBreakdown; lineTotalMinor: number;
}

export interface ComputedInvoice {
  currency: string; supplyType: TaxSupplyType; taxInclusive: boolean; reverseCharge: boolean;
  lines: ComputedInvoiceLine[]; subtotalTaxableMinor: number; totalCgstMinor: number;
  totalSgstMinor: number; totalIgstMinor: number; totalTaxMinor: number;
  grandTotalMinor: number; payableByRecipientMinor: number;
}

export interface BankStatementRow {
  id: string; bankAccountId: string; txnDate: string; amountMinor: number;
  direction: 'INFLOW' | 'OUTFLOW'; rawReference: string; counterparty: string;
}

export interface ReconciliationMatch { bankTxnId: string; journalEntryId: string; confidence: number; matchReason: string; }

export interface AuditLogRecord {
  seq: number; eventId: string; entityType: string; entityId: string; action: string;
  actorId: string; payloadJson: string; checksumSha256: string; recordedAt: string;
}

export interface FiscalPeriodRecord {
  periodKey: string; status: PeriodStatus; lockedBy: string | null; lockedAt: string | null;
}

export interface FxRateRecord {
  id: string; baseCurrency: string; quoteCurrency: string; rateMicros: number;
  effectiveDate: string; source: string; createdAt: string;
}

export interface FxLookupResult {
  baseCurrency: string; quoteCurrency: string; rateMicros: number;
  effectiveDate: string; path: string[]; triangulated: boolean;
}

export interface FxRevaluationAccountResult {
  accountId: string; code: string; currency: string; foreignBalanceMinor: number;
  bookedFunctionalMinor: number; revaluedFunctionalMinor: number; unrealizedGainLossMinor: number;
}

export interface FxRevaluationReport {
  asOfDate: string; functionalCurrency: string;
  accountResults: FxRevaluationAccountResult[]; netUnrealizedGainLossMinor: number; journalEntryId: string | null;
}

export type AccrualScheduleType = 'PREPAID_EXPENSE' | 'DEFERRED_REVENUE';
export type AccrualMethod = 'STRAIGHT_LINE' | 'DAILY_PRO_RATA';
export type AccrualScheduleStatus = 'ACTIVE' | 'COMPLETED' | 'CANCELLED';
export type AccrualPeriodStatus = 'PENDING' | 'POSTED' | 'SKIPPED';

export interface AccrualPeriodRecord {
  id: string; scheduleId: string; periodKey: string; periodStart: string; periodEnd: string;
  amountMinor: number; status: AccrualPeriodStatus; journalEntryId: string | null; postedAt: string | null;
}

export interface AccrualScheduleRecord {
  id: string; scheduleType: AccrualScheduleType; reference: string; description: string;
  totalAmountMinor: number; currency: string; startDate: string; endDate: string;
  sourceAccountId: string; targetAccountId: string; method: AccrualMethod;
  status: AccrualScheduleStatus; createdBy: string; createdAt: string; periods: AccrualPeriodRecord[];
}

export type InvoiceDirection = 'OUTBOUND' | 'INBOUND';
export type InvoiceStatus = 'DRAFT' | 'ISSUED' | 'PARTIAL' | 'PAID' | 'OVERDUE' | 'VOID';
export type ItcEligibilityStatus = 'ELIGIBLE' | 'INELIGIBLE_BLOCKED' | 'PARTIAL' | 'CLAIMED' | 'REVERSED';
export type TdsSectionCode =
  | 'NONE' | '194C_IND' | '194C_CORP' | '194J_TECH'
  | '194J_PROF' | '194I_RENT' | '194H_COMM' | '194A_INT';

export interface HsnSummaryEntry {
  hsnCode: string; taxRateBps: number; totalQuantity: number; taxableValueMinor: number;
  cgstMinor: number; sgstMinor: number; igstMinor: number; totalTaxMinor: number;
}

export interface TdsCalculationResult {
  section: TdsSectionCode; rateBps: number; thresholdMinor: number; baseAmountMinor: number;
  withheldMinor: number; netPayableMinor: number; panProvided: boolean; higherRateApplied: boolean;
}

export interface TaxInvoiceRecord {
  id: string; invoiceNumber: string; direction: InvoiceDirection; counterpartyName: string;
  counterpartyGstin: string | null; counterpartyEmail: string | null; supplyType: TaxSupplyType;
  currency: string; issueDate: string; dueDate: string; subtotalTaxableMinor: number;
  totalCgstMinor: number; totalSgstMinor: number; totalIgstMinor: number; totalTaxMinor: number;
  tdsSection: TdsSectionCode | null; tdsRateBps: number; tdsWithheldMinor: number;
  grandTotalMinor: number; payableMinor: number; paidMinor: number; status: InvoiceStatus;
  lines: ComputedInvoiceLine[]; hsnSummary: HsnSummaryEntry[]; journalEntryId: string | null; createdAt: string;
}

export interface ItcCreditRecord {
  id: string; invoiceId: string; periodKey: string; supplierGstin: string;
  cgstMinor: number; sgstMinor: number; igstMinor: number; totalItcMinor: number;
  eligibilityStatus: ItcEligibilityStatus; blockedReason: string | null;
  claimedPeriodKey: string | null; createdAt: string;
}

export type AgingBucket = 'CURRENT' | '0-30' | '31-60' | '61-90' | '90+';
export type DunningStage = 'CURRENT' | 'REMINDER_1' | 'REMINDER_2' | 'FINAL_NOTICE' | 'COLLECTIONS' | 'SETTLED';

export interface DunningTransitionEvent {
  fromStage: DunningStage; toStage: DunningStage; daysPastDue: number;
  lateFeeAddedMinor: number; note: string; occurredAt: string;
}

export interface DunningCaseRecord {
  id: string; invoiceId: string; customerName: string; customerEmail: string; currency: string;
  principalMinor: number; outstandingMinor: number; lateFeeMinor: number; dueDate: string;
  daysPastDue: number; agingBucket: AgingBucket; stage: DunningStage; lastActionAt: string | null;
  nextActionDate: string | null; history: DunningTransitionEvent[]; createdAt: string; updatedAt: string;
}

export interface StatementLineItem {
  accountId: string; code: string; name: string; accountType: AccountType;
  currency: string; amountMinor: number;
}

export interface ProfitAndLossStatement {
  fromPeriod: string | null; toPeriod: string | null; currency: string;
  revenueLines: StatementLineItem[]; expenseLines: StatementLineItem[];
  totalRevenueMinor: number; totalExpensesMinor: number; netIncomeMinor: number;
}

export interface BalanceSheetStatement {
  asOfPeriod: string | null; currency: string;
  assets: StatementLineItem[]; liabilities: StatementLineItem[]; equity: StatementLineItem[];
  retainedEarningsMinor: number; totalAssetsMinor: number; totalLiabilitiesMinor: number;
  totalEquityMinor: number; liabilitiesPlusEquityMinor: number; isBalanced: boolean;
}

export interface CashFlowStatement {
  fromPeriod: string | null; toPeriod: string | null; currency: string;
  netIncomeMinor: number; nonCashAdjustmentsMinor: number; workingCapitalChangesMinor: number;
  operatingCashFlowMinor: number; investingCashFlowMinor: number; financingCashFlowMinor: number;
  netCashChangeMinor: number; endingCashMinor: number;
}

export interface AuditHashAnchorRecord {
  seq: number; eventId: string; prevHash: string; entryHash: string;
  chainHash: string; anchoredAt: string;
}

export interface AuditVerificationFailure {
  seq: number; eventId: string;
  reason: 'PAYLOAD_CHECKSUM_MISMATCH' | 'CHAIN_HASH_MISMATCH' | 'PREV_HASH_DISCONTINUITY' | 'MISSING_ANCHOR' | 'SEQ_GAP';
  details: string;
}

export interface AuditVerificationReport {
  valid: boolean; totalEvents: number; anchoredEvents: number; latestChainHash: string;
  firstBrokenSeq: number | null; failures: AuditVerificationFailure[]; verifiedAt: string;
}

export interface CqrsCommand<TType extends string = string, TPayload = unknown> {
  type: TType; actorId: string; payload: TPayload;
}

export interface CqrsQuery<TType extends string = string, TParams = unknown> {
  type: TType; params: TParams;
}
