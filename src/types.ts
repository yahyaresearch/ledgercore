export type AccountType = 'ASSET' | 'LIABILITY' | 'EQUITY' | 'REVENUE' | 'EXPENSE';

export type EntrySide = 'DEBIT' | 'CREDIT';

export type JournalStatus = 'POSTED' | 'REVERSED';

export type PeriodStatus = 'OPEN' | 'LOCKED';

export type TaxSupplyType = 'INTRA_STATE' | 'INTER_STATE' | 'EXPORT_ZERO_RATED';

export interface AccountRecord {
  id: string;
  code: string;
  name: string;
  accountType: AccountType;
  currency: string;
  isActive: boolean;
  createdAt: string;
}

export interface JournalLineInput {
  accountId: string;
  side: EntrySide;
  amountMinor: number;
  taxCode?: string;
  memo?: string;
}

export interface JournalLineRecord extends JournalLineInput {
  id: string;
  entryId: string;
}

export interface PostJournalInput {
  entryDate: string;
  reference: string;
  description: string;
  currency: string;
  createdBy: string;
  idempotencyKey?: string;
  lines: JournalLineInput[];
}

export interface JournalEntryRecord {
  id: string;
  entryDate: string;
  periodKey: string;
  reference: string;
  description: string;
  currency: string;
  status: JournalStatus;
  reversedById: string | null;
  idempotencyKey: string | null;
  createdBy: string;
  createdAt: string;
  lines: JournalLineRecord[];
}

export interface AccountBalance {
  accountId: string;
  code: string;
  accountType: AccountType;
  debitTotalMinor: number;
  creditTotalMinor: number;
  netBalanceMinor: number;
}

export interface InvoiceLineItem {
  sku: string;
  description: string;
  quantity: number;
  unitPriceMinor: number;
  discountPercent?: number;
  taxRateBps: number; // Basis points: 1800 = 18.00%
  hsnCode: string;
}

export interface TaxSplitBreakdown {
  cgstMinor: number;
  sgstMinor: number;
  igstMinor: number;
  totalTaxMinor: number;
}

export interface ComputedInvoiceLine {
  sku: string;
  hsnCode: string;
  grossAmountMinor: number;
  discountMinor: number;
  taxableValueMinor: number;
  tax: TaxSplitBreakdown;
  lineTotalMinor: number;
}

export interface ComputedInvoice {
  currency: string;
  supplyType: TaxSupplyType;
  taxInclusive: boolean;
  reverseCharge: boolean;
  lines: ComputedInvoiceLine[];
  subtotalTaxableMinor: number;
  totalCgstMinor: number;
  totalSgstMinor: number;
  totalIgstMinor: number;
  totalTaxMinor: number;
  grandTotalMinor: number;
  payableByRecipientMinor: number;
}

export interface BankStatementRow {
  id: string;
  bankAccountId: string;
  txnDate: string;
  amountMinor: number;
  direction: 'INFLOW' | 'OUTFLOW';
  rawReference: string;
  counterparty: string;
}

export interface ReconciliationMatch {
  bankTxnId: string;
  journalEntryId: string;
  confidence: number;
  matchReason: string;
}

export interface AuditLogRecord {
  seq: number;
  eventId: string;
  entityType: string;
  entityId: string;
  action: string;
  actorId: string;
  payloadJson: string;
  checksumSha256: string;
  recordedAt: string;
}

