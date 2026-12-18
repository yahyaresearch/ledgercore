import { randomUUID } from 'node:crypto';
import type { LedgerService } from '../ledger.ts';
import type { LedgerStorage } from '../storage.ts';
import { escapeCsvCell } from './crm_pipeline.ts';

export type QuoteStatus = 'DRAFT' | 'SENT' | 'ACCEPTED' | 'DECLINED' | 'CONVERTED';
export type PaymentMethod = 'BANK_TRANSFER' | 'CARD' | 'CASH' | 'CHECK' | 'UPI' | 'OTHER';

export interface QuoteLineInput {
  description: string;
  quantity: number;
  unitPriceCents: number;
  taxRateBps?: number;
  accountCode?: string;
}

export interface QuoteLine {
  id: string;
  quoteId: string;
  description: string;
  quantity: number;
  unitPriceCents: number;
  taxRateBps: number;
  lineTotalCents: number;
  taxAmountCents: number;
  accountCode: string;
}

export interface CrmQuote {
  id: string;
  quoteNumber: string;
  leadId: string | null;
  customerName: string;
  customerEmail: string;
  status: QuoteStatus;
  currency: string;
  subtotalCents: number;
  taxCents: number;
  totalCents: number;
  validUntil: string;
  notes: string;
  convertedJournalId: string | null;
  lines: QuoteLine[];
  createdAt: string;
  updatedAt: string;
}

export interface CreateQuoteInput {
  leadId?: string | null;
  customerName: string;
  customerEmail?: string;
  currency?: string;
  validUntil?: string;
  notes?: string;
  lines: QuoteLineInput[];
}

export interface UpdateQuoteInput {
  customerName?: string;
  customerEmail?: string;
  status?: QuoteStatus;
  validUntil?: string;
  notes?: string;
  lines?: QuoteLineInput[];
}

export interface PaymentReceipt {
  id: string;
  receiptNumber: string;
  quoteId: string | null;
  journalId: string | null;
  payerName: string;
  payerEmail: string;
  amountCents: number;
  currency: string;
  paymentMethod: PaymentMethod;
  referenceNumber: string;
  notes: string;
  issuedAt: string;
}

export interface CreateReceiptInput {
  quoteId?: string | null;
  journalId?: string | null;
  payerName: string;
  payerEmail?: string;
  amountCents: number;
  currency?: string;
  paymentMethod?: PaymentMethod;
  referenceNumber?: string;
  notes?: string;
}

const VALID_QUOTE_STATUSES: readonly QuoteStatus[] = [
  'DRAFT',
  'SENT',
  'ACCEPTED',
  'DECLINED',
  'CONVERTED',
];

export function isValidQuoteStatus(status: string): status is QuoteStatus {
  return (VALID_QUOTE_STATUSES as readonly string[]).includes(status);
}

export class QuotesBillingEngine {
  private readonly quotes = new Map<string, CrmQuote>();
  private readonly receipts = new Map<string, PaymentReceipt>();
  private quoteSeq = 1001;
  private receiptSeq = 5001;

  private buildLines(quoteId: string, inputs: QuoteLineInput[]): {
    lines: QuoteLine[];
    subtotalCents: number;
    taxCents: number;
    totalCents: number;
  } {
    if (!Array.isArray(inputs) || inputs.length === 0) {
      throw new Error('At least one quote line is required');
    }
    let subtotalCents = 0;
    let taxCents = 0;
    const lines: QuoteLine[] = inputs.map((item) => {
      const description = item.description?.trim();
      if (!description) {
        throw new Error('Quote line description is required');
      }
      const quantity = Number.isFinite(item.quantity) && item.quantity > 0 ? item.quantity : 1;
      const unitPriceCents = Math.max(0, Math.round(item.unitPriceCents || 0));
      const taxRateBps = Math.max(0, Math.round(item.taxRateBps ?? 0));
      const lineTotalCents = Math.round(quantity * unitPriceCents);
      const taxAmountCents = Math.round((lineTotalCents * taxRateBps) / 10_000);
      subtotalCents += lineTotalCents;
      taxCents += taxAmountCents;
      return {
        id: randomUUID(),
        quoteId,
        description,
        quantity,
        unitPriceCents,
        taxRateBps,
        lineTotalCents,
        taxAmountCents,
        accountCode: item.accountCode?.trim() || '4000',
      };
    });

    return {
      lines,
      subtotalCents,
      taxCents,
      totalCents: subtotalCents + taxCents,
    };
  }

  createQuote(input: CreateQuoteInput): CrmQuote {
    const customerName = input.customerName?.trim();
    if (!customerName) {
      throw new Error('customerName is required');
    }
    const id = randomUUID();
    const quoteNumber = `QT-${this.quoteSeq++}`;
    const { lines, subtotalCents, taxCents, totalCents } = this.buildLines(id, input.lines);
    const now = new Date().toISOString();
    const quote: CrmQuote = {
      id,
      quoteNumber,
      leadId: input.leadId ?? null,
      customerName,
      customerEmail: input.customerEmail?.trim() ?? '',
      status: 'DRAFT',
      currency: (input.currency?.trim() || 'USD').toUpperCase(),
      subtotalCents,
      taxCents,
      totalCents,
      validUntil: input.validUntil?.trim() ?? '',
      notes: input.notes?.trim() ?? '',
      convertedJournalId: null,
      lines,
      createdAt: now,
      updatedAt: now,
    };
    this.quotes.set(id, quote);
    return quote;
  }

  listQuotes(status?: QuoteStatus): CrmQuote[] {
    let items = Array.from(this.quotes.values());
    if (status) {
      items = items.filter((q) => q.status === status);
    }
    return items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  getQuote(id: string): CrmQuote | null {
    return this.quotes.get(id) ?? null;
  }

  updateQuote(id: string, input: UpdateQuoteInput): CrmQuote {
    const existing = this.quotes.get(id);
    if (!existing) {
      throw new Error(`Quote not found: ${id}`);
    }
    if (existing.status === 'CONVERTED' && input.lines) {
      throw new Error('Cannot modify lines of a converted quote');
    }
    const nextStatus = input.status ?? existing.status;
    if (!isValidQuoteStatus(nextStatus)) {
      throw new Error(`Invalid quote status: ${nextStatus}`);
    }
    const recalculated = input.lines
      ? this.buildLines(id, input.lines)
      : {
          lines: existing.lines,
          subtotalCents: existing.subtotalCents,
          taxCents: existing.taxCents,
          totalCents: existing.totalCents,
        };

    const updated: CrmQuote = {
      ...existing,
      customerName:
        input.customerName !== undefined ? input.customerName.trim() : existing.customerName,
      customerEmail:
        input.customerEmail !== undefined ? input.customerEmail.trim() : existing.customerEmail,
      status: nextStatus,
      validUntil: input.validUntil !== undefined ? input.validUntil.trim() : existing.validUntil,
      notes: input.notes !== undefined ? input.notes.trim() : existing.notes,
      lines: recalculated.lines,
      subtotalCents: recalculated.subtotalCents,
      taxCents: recalculated.taxCents,
      totalCents: recalculated.totalCents,
      updatedAt: new Date().toISOString(),
    };
    this.quotes.set(id, updated);
    return updated;
  }

  deleteQuote(id: string): boolean {
    return this.quotes.delete(id);
  }

  convertQuoteToInvoiceJournal(
    quoteId: string,
    ledger: LedgerService,
    storage: LedgerStorage,
    options?: {
      receivableAccountCode?: string;
      revenueAccountCode?: string;
      taxAccountCode?: string;
      entryDate?: string;
    },
  ): { quote: CrmQuote; journalId: string } {
    const quote = this.quotes.get(quoteId);
    if (!quote) {
      throw new Error(`Quote not found: ${quoteId}`);
    }
    if (quote.status === 'CONVERTED' && quote.convertedJournalId) {
      return { quote, journalId: quote.convertedJournalId };
    }
    if (quote.totalCents <= 0) {
      throw new Error('Cannot convert a zero-total quote to an invoice journal');
    }

    const arCode = options?.receivableAccountCode?.trim() || '1200';
    const revCode = options?.revenueAccountCode?.trim() || '4000';
    const taxCode = options?.taxAccountCode?.trim() || '2100';

    const existingAccounts = storage.listAccounts();
    const ensureAccount = (code: string, name: string, accountType: 'ASSET' | 'REVENUE' | 'LIABILITY') => {
      const existing = existingAccounts.find((a) => a.code === code);
      if (existing) return existing.id;
      return ledger.createAccount({
        code,
        name,
        accountType,
        currency: quote.currency,
        actorId: 'crm-quote-converter',
      }).id;
    };

    const arAccountId = ensureAccount(arCode, 'Accounts Receivable', 'ASSET');
    const revAccountId = ensureAccount(revCode, 'Sales Revenue', 'REVENUE');
    const taxAccountId =
      quote.taxCents > 0 ? ensureAccount(taxCode, 'Sales Tax Payable', 'LIABILITY') : null;

    const entryDate = options?.entryDate || new Date().toISOString().slice(0, 10);
    const journalLines: Array<{
      accountId: string;
      side: 'DEBIT' | 'CREDIT';
      amountMinor: number;
      memo?: string;
    }> = [
      {
        accountId: arAccountId,
        side: 'DEBIT',
        amountMinor: quote.totalCents,
        memo: `Invoice for ${quote.quoteNumber} (${quote.customerName})`,
      },
      {
        accountId: revAccountId,
        side: 'CREDIT',
        amountMinor: quote.subtotalCents,
        memo: `Revenue from ${quote.quoteNumber}`,
      },
    ];

    if (quote.taxCents > 0 && taxAccountId) {
      journalLines.push({
        accountId: taxAccountId,
        side: 'CREDIT',
        amountMinor: quote.taxCents,
        memo: `Tax on ${quote.quoteNumber}`,
      });
    }

    const journal = ledger.postEntry({
      entryDate,
      description: `Invoice ${quote.quoteNumber} - ${quote.customerName}`,
      reference: quote.quoteNumber,
      currency: quote.currency,
      createdBy: 'crm-quote-converter',
      idempotencyKey: `quote-convert-${quote.id}`,
      lines: journalLines,
    });

    const updated: CrmQuote = {
      ...quote,
      status: 'CONVERTED',
      convertedJournalId: journal.id,
      updatedAt: new Date().toISOString(),
    };
    this.quotes.set(quote.id, updated);
    return { quote: updated, journalId: journal.id };
  }

  createReceipt(input: CreateReceiptInput): PaymentReceipt {
    const payerName = input.payerName?.trim();
    if (!payerName) {
      throw new Error('payerName is required');
    }
    const amountCents = Math.round(input.amountCents || 0);
    if (amountCents <= 0) {
      throw new Error('amountCents must be greater than 0');
    }
    const receipt: PaymentReceipt = {
      id: randomUUID(),
      receiptNumber: `RCPT-${this.receiptSeq++}`,
      quoteId: input.quoteId ?? null,
      journalId: input.journalId ?? null,
      payerName,
      payerEmail: input.payerEmail?.trim() ?? '',
      amountCents,
      currency: (input.currency?.trim() || 'USD').toUpperCase(),
      paymentMethod: input.paymentMethod ?? 'BANK_TRANSFER',
      referenceNumber: input.referenceNumber?.trim() ?? '',
      notes: input.notes?.trim() ?? '',
      issuedAt: new Date().toISOString(),
    };
    this.receipts.set(receipt.id, receipt);
    return receipt;
  }

  listReceipts(): PaymentReceipt[] {
    return Array.from(this.receipts.values()).sort((a, b) =>
      b.issuedAt.localeCompare(a.issuedAt),
    );
  }

  getReceipt(id: string): PaymentReceipt | null {
    return this.receipts.get(id) ?? null;
  }

  exportQuotesCsv(): string {
    const headers = [
      'id',
      'quote_number',
      'customer_name',
      'customer_email',
      'status',
      'currency',
      'subtotal_cents',
      'tax_cents',
      'total_cents',
      'converted_journal_id',
      'created_at',
    ];
    const rows = this.listQuotes().map((q) =>
      [
        q.id,
        q.quoteNumber,
        q.customerName,
        q.customerEmail,
        q.status,
        q.currency,
        q.subtotalCents,
        q.taxCents,
        q.totalCents,
        q.convertedJournalId ?? '',
        q.createdAt,
      ]
        .map(escapeCsvCell)
        .join(','),
    );
    return [headers.join(','), ...rows].join('\n');
  }
}
