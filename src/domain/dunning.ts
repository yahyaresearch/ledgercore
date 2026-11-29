import { randomUUID } from 'node:crypto';
import type { LedgerService } from '../ledger.ts';
import type { ExtendedAccountingPort } from '../ports/ledger_port.ts';
import { roundHalfEven } from '../tax.ts';
import type {
  AgingBucket,
  DunningCaseRecord,
  DunningStage,
  DunningTransitionEvent,
  TaxInvoiceRecord,
} from '../types.ts';

const STAGE_ORDER: Record<DunningStage, number> = {
  CURRENT: 0,
  REMINDER_1: 1,
  REMINDER_2: 2,
  FINAL_NOTICE: 3,
  COLLECTIONS: 4,
  SETTLED: 5,
};

function parseIsoDateMs(isoDate: string): number {
  const ms = Date.parse(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(ms)) {
    throw new Error(`Invalid ISO date "${isoDate}"`);
  }
  return ms;
}

export function calculateDaysPastDue(dueDate: string, asOfDate: string): number {
  const diffDays = Math.floor((parseIsoDateMs(asOfDate) - parseIsoDateMs(dueDate)) / 86_400_000);
  return Math.max(0, diffDays);
}

export function classifyAgingBucket(daysPastDue: number): AgingBucket {
  if (daysPastDue <= 0) {
    return 'CURRENT';
  }
  if (daysPastDue <= 30) {
    return '0-30';
  }
  if (daysPastDue <= 60) {
    return '31-60';
  }
  if (daysPastDue <= 90) {
    return '61-90';
  }
  return '90+';
}

export function targetStageForDaysPastDue(daysPastDue: number, outstandingMinor: number): DunningStage {
  if (outstandingMinor <= 0) {
    return 'SETTLED';
  }
  if (daysPastDue <= 0) {
    return 'CURRENT';
  }
  if (daysPastDue <= 15) {
    return 'REMINDER_1';
  }
  if (daysPastDue <= 30) {
    return 'REMINDER_2';
  }
  if (daysPastDue <= 60) {
    return 'FINAL_NOTICE';
  }
  return 'COLLECTIONS';
}

/**
 * Computes compound late-fee accrual over overdue months/days using banker's rounding.
 * Monthly compounding: `principal * ((1 + monthlyRate)^months - 1)` capped at `maxCapBps`.
 */
export function computeCompoundLateFeeMinor(params: {
  principalMinor: number;
  daysPastDue: number;
  annualRateBps?: number;
  graceDays?: number;
  maxCapBps?: number;
}): number {
  const annualRateBps = params.annualRateBps ?? 1800; // 18% p.a. default
  const graceDays = params.graceDays ?? 5;
  const maxCapBps = params.maxCapBps ?? 2500; // 25% cap

  if (params.principalMinor <= 0 || params.daysPastDue <= graceDays) {
    return 0;
  }

  const chargeableDays = params.daysPastDue - graceDays;
  const fullMonths = Math.floor(chargeableDays / 30);
  const remDays = chargeableDays % 30;
  const monthlyRate = annualRateBps / 10000 / 12;

  // Compound over full 30-day cycles, then linear pro-rata for residual days.
  let accruedAmount = params.principalMinor * Math.pow(1 + monthlyRate, fullMonths);
  if (remDays > 0) {
    accruedAmount = accruedAmount * (1 + (monthlyRate * remDays) / 30);
  }

  const rawFee = roundHalfEven(accruedAmount - params.principalMinor);
  const capFee = roundHalfEven((params.principalMinor * maxCapBps) / 10000);
  return Math.min(rawFee, capFee);
}

function addDaysIso(isoDate: string, days: number): string {
  const d = new Date(parseIsoDateMs(isoDate) + days * 86_400_000);
  return d.toISOString().slice(0, 10);
}

export interface AgingPortfolioSummary {
  asOfDate: string;
  totalCases: number;
  totalOutstandingMinor: number;
  totalLateFeeMinor: number;
  buckets: Record<AgingBucket, { count: number; outstandingMinor: number }>;
}

/**
 * Accounts-Receivable Dunning Engine: classifies invoice aging, accrues compound late fees,
 * drives the escalation state machine, and posts optional late-fee accounting journals.
 */
export class DunningEngine {
  private readonly repo: ExtendedAccountingPort;
  private readonly ledger?: LedgerService;

  constructor(repo: ExtendedAccountingPort, ledger?: LedgerService) {
    this.repo = repo;
    this.ledger = ledger;
  }

  public evaluateInvoice(params: {
    invoice: TaxInvoiceRecord;
    asOfDate: string;
    annualLateFeeRateBps?: number;
    graceDays?: number;
    actorId: string;
    arAccountId?: string;
    lateFeeIncomeAccountId?: string;
  }): DunningCaseRecord {
    if (params.invoice.direction !== 'OUTBOUND') {
      throw new Error('Dunning only applies to OUTBOUND receivable invoices');
    }

    const existing = this.repo.getDunningCaseByInvoiceId(params.invoice.id);
    const baseOutstanding = Math.max(0, params.invoice.payableMinor - params.invoice.paidMinor);
    const daysPastDue = baseOutstanding > 0 ? calculateDaysPastDue(params.invoice.dueDate, params.asOfDate) : 0;
    const agingBucket = baseOutstanding > 0 ? classifyAgingBucket(daysPastDue) : 'CURRENT';

    const totalLateFeeMinor =
      baseOutstanding > 0
        ? computeCompoundLateFeeMinor({
            principalMinor: baseOutstanding,
            daysPastDue,
            annualRateBps: params.annualLateFeeRateBps,
            graceDays: params.graceDays,
          })
        : existing?.lateFeeMinor ?? 0;

    const prevLateFee = existing?.lateFeeMinor ?? 0;
    const incrementalFee = Math.max(0, totalLateFeeMinor - prevLateFee);

    const prevStage: DunningStage = existing?.stage ?? 'CURRENT';
    const nextStage = targetStageForDaysPastDue(daysPastDue, baseOutstanding);

    if (existing && prevStage === 'SETTLED' && nextStage !== 'SETTLED') {
      throw new Error(`Cannot reopen settled dunning case for invoice ${params.invoice.invoiceNumber}`);
    }

    // Enforce monotonic escalation unless settling.
    const resolvedStage =
      nextStage === 'SETTLED' || STAGE_ORDER[nextStage] >= STAGE_ORDER[prevStage] ? nextStage : prevStage;

    if (
      incrementalFee > 0 &&
      this.ledger &&
      params.arAccountId &&
      params.lateFeeIncomeAccountId
    ) {
      this.ledger.postEntry({
        entryDate: params.asOfDate,
        reference: `LATEFEE-${params.invoice.invoiceNumber}-${resolvedStage}`,
        description: `Compound late fee accrual (${daysPastDue} DPD) on ${params.invoice.invoiceNumber}`,
        currency: params.invoice.currency,
        createdBy: params.actorId,
        idempotencyKey: `latefee:${params.invoice.id}:${resolvedStage}:${totalLateFeeMinor}`,
        lines: [
          { accountId: params.arAccountId, side: 'DEBIT', amountMinor: incrementalFee, memo: 'Late fee receivable' },
          { accountId: params.lateFeeIncomeAccountId, side: 'CREDIT', amountMinor: incrementalFee, memo: 'Late fee income' },
        ],
      });
    }

    const now = new Date().toISOString();
    const history: DunningTransitionEvent[] = existing ? [...existing.history] : [];
    if (!existing || resolvedStage !== prevStage || incrementalFee > 0) {
      history.push({
        fromStage: prevStage,
        toStage: resolvedStage,
        daysPastDue,
        lateFeeAddedMinor: incrementalFee,
        note:
          resolvedStage === 'SETTLED'
            ? 'Invoice settled in full'
            : `Evaluated at ${daysPastDue} DPD (${agingBucket})`,
        occurredAt: now,
      });
    }

    const updatedCase: DunningCaseRecord = {
      id: existing?.id ?? randomUUID(),
      invoiceId: params.invoice.id,
      customerName: params.invoice.counterpartyName,
      customerEmail: params.invoice.counterpartyEmail ?? 'ar-notice@synthetic.example',
      currency: params.invoice.currency,
      principalMinor: params.invoice.payableMinor,
      outstandingMinor: baseOutstanding + totalLateFeeMinor,
      lateFeeMinor: totalLateFeeMinor,
      dueDate: params.invoice.dueDate,
      daysPastDue,
      agingBucket,
      stage: resolvedStage,
      lastActionAt: now,
      nextActionDate: resolvedStage === 'SETTLED' ? null : addDaysIso(params.asOfDate, 7),
      history,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };

    this.repo.upsertDunningCase(updatedCase, params.actorId);
    return updatedCase;
  }

  public evaluateAllReceivables(params: {
    asOfDate: string;
    actorId: string;
    annualLateFeeRateBps?: number;
    arAccountId?: string;
    lateFeeIncomeAccountId?: string;
  }): DunningCaseRecord[] {
    const outboundInvoices = this.repo
      .listTaxInvoices('OUTBOUND')
      .filter((inv) => inv.status !== 'DRAFT' && inv.status !== 'VOID');

    const results: DunningCaseRecord[] = [];
    for (const invoice of outboundInvoices) {
      results.push(
        this.evaluateInvoice({
          invoice,
          asOfDate: params.asOfDate,
          annualLateFeeRateBps: params.annualLateFeeRateBps,
          actorId: params.actorId,
          arAccountId: params.arAccountId,
          lateFeeIncomeAccountId: params.lateFeeIncomeAccountId,
        }),
      );
    }
    return results;
  }

  public settleInvoice(params: {
    invoiceId: string;
    paymentAmountMinor: number;
    settlementDate: string;
    actorId: string;
  }): { invoice: TaxInvoiceRecord; dunningCase: DunningCaseRecord } {
    const updatedInvoice = this.repo.recordInvoicePayment(
      params.invoiceId,
      params.paymentAmountMinor,
      params.actorId,
    );
    const dunningCase = this.evaluateInvoice({
      invoice: updatedInvoice,
      asOfDate: params.settlementDate,
      actorId: params.actorId,
    });
    return { invoice: updatedInvoice, dunningCase };
  }

  public summarizeAging(asOfDate: string): AgingPortfolioSummary {
    const cases = this.repo.listDunningCases();
    const buckets: Record<AgingBucket, { count: number; outstandingMinor: number }> = {
      CURRENT: { count: 0, outstandingMinor: 0 },
      '0-30': { count: 0, outstandingMinor: 0 },
      '31-60': { count: 0, outstandingMinor: 0 },
      '61-90': { count: 0, outstandingMinor: 0 },
      '90+': { count: 0, outstandingMinor: 0 },
    };

    let totalOutstandingMinor = 0;
    let totalLateFeeMinor = 0;

    for (const c of cases) {
      if (c.stage === 'SETTLED') {
        continue;
      }
      buckets[c.agingBucket].count += 1;
      buckets[c.agingBucket].outstandingMinor += c.outstandingMinor;
      totalOutstandingMinor += c.outstandingMinor;
      totalLateFeeMinor += c.lateFeeMinor;
    }

    return {
      asOfDate,
      totalCases: cases.length,
      totalOutstandingMinor,
      totalLateFeeMinor,
      buckets,
    };
  }
}
