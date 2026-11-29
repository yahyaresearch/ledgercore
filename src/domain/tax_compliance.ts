import { randomUUID } from 'node:crypto';
import { calculateInvoiceTaxes, roundHalfEven, splitTaxBySupplyType } from '../tax.ts';
import type {
  ComputedInvoice,
  HsnSummaryEntry,
  InvoiceDirection,
  InvoiceLineItem,
  ItcCreditRecord,
  ItcEligibilityStatus,
  TaxInvoiceRecord,
  TaxSupplyType,
  TdsCalculationResult,
  TdsSectionCode,
} from '../types.ts';

const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;

export interface TdsSlabRule {
  section: TdsSectionCode;
  rateBps: number;
  thresholdMinor: number;
}

const TDS_SLABS: Record<TdsSectionCode, TdsSlabRule> = {
  NONE: { section: 'NONE', rateBps: 0, thresholdMinor: 0 },
  '194C_IND': { section: '194C_IND', rateBps: 100, thresholdMinor: 3_000_000 }, // 1%, Rs 30,000
  '194C_CORP': { section: '194C_CORP', rateBps: 200, thresholdMinor: 3_000_000 }, // 2%, Rs 30,000
  '194J_TECH': { section: '194J_TECH', rateBps: 200, thresholdMinor: 3_000_000 }, // 2%, Rs 30,000
  '194J_PROF': { section: '194J_PROF', rateBps: 1000, thresholdMinor: 3_000_000 }, // 10%, Rs 30,000
  '194I_RENT': { section: '194I_RENT', rateBps: 1000, thresholdMinor: 24_000_000 }, // 10%, Rs 2,40,000
  '194H_COMM': { section: '194H_COMM', rateBps: 500, thresholdMinor: 1_500_000 }, // 5%, Rs 15,000
  '194A_INT': { section: '194A_INT', rateBps: 1000, thresholdMinor: 500_000 }, // 10%, Rs 5,000
};

export type BlockedItcCategory =
  | 'NONE'
  | 'FOOD_BEVERAGE'
  | 'MOTOR_VEHICLE_PERSONAL'
  | 'CLUB_MEMBERSHIP'
  | 'HEALTH_FITNESS'
  | 'CONSTRUCTION_IMMOVABLE';

export function isValidGstin(gstin: string | null | undefined): boolean {
  if (!gstin) {
    return false;
  }
  return GSTIN_REGEX.test(gstin.trim().toUpperCase());
}

/**
 * Computes TDS withholding on taxable base amount (excluding GST per CBDT rules).
 * Applies Section 206AA higher 20% rate when PAN is missing for non-NONE sections.
 */
export function calculateTdsWithholding(params: {
  section: TdsSectionCode;
  taxableBaseMinor: number;
  grossTotalMinor: number;
  panProvided: boolean;
  cumulativePeriodSpendMinor?: number;
}): TdsCalculationResult {
  if (!Number.isSafeInteger(params.taxableBaseMinor) || params.taxableBaseMinor < 0) {
    throw new Error('taxableBaseMinor must be a non-negative integer');
  }

  const slab = TDS_SLABS[params.section];
  if (!slab || params.section === 'NONE') {
    return {
      section: 'NONE',
      rateBps: 0,
      thresholdMinor: 0,
      baseAmountMinor: params.taxableBaseMinor,
      withheldMinor: 0,
      netPayableMinor: params.grossTotalMinor,
      panProvided: params.panProvided,
      higherRateApplied: false,
    };
  }

  const effectiveSpend = params.cumulativePeriodSpendMinor ?? params.taxableBaseMinor;
  if (effectiveSpend < slab.thresholdMinor) {
    return {
      section: params.section,
      rateBps: 0,
      thresholdMinor: slab.thresholdMinor,
      baseAmountMinor: params.taxableBaseMinor,
      withheldMinor: 0,
      netPayableMinor: params.grossTotalMinor,
      panProvided: params.panProvided,
      higherRateApplied: false,
    };
  }

  const higherRateApplied = !params.panProvided;
  const effectiveRateBps = higherRateApplied ? Math.max(slab.rateBps, 2000) : slab.rateBps;
  const withheldMinor = roundHalfEven((params.taxableBaseMinor * effectiveRateBps) / 10000);

  return {
    section: params.section,
    rateBps: effectiveRateBps,
    thresholdMinor: slab.thresholdMinor,
    baseAmountMinor: params.taxableBaseMinor,
    withheldMinor,
    netPayableMinor: Math.max(0, params.grossTotalMinor - withheldMinor),
    panProvided: params.panProvided,
    higherRateApplied,
  };
}

/**
 * Evaluates Input Tax Credit (ITC) claim eligibility on an inbound vendor invoice.
 * Checks supplier GSTIN validity, Section 17(5) blocked categories, and GSTR-2B match.
 */
export function evaluateItcEligibility(params: {
  invoice: TaxInvoiceRecord;
  blockedCategory: BlockedItcCategory;
  gstr2bMatched: boolean;
  reverseChargePaid?: boolean;
  isReverseCharge?: boolean;
}): ItcCreditRecord {
  const periodKey = params.invoice.issueDate.slice(0, 7);
  const supplierGstin = (params.invoice.counterpartyGstin ?? '').trim().toUpperCase();

  let status: ItcEligibilityStatus = 'ELIGIBLE';
  let blockedReason: string | null = null;

  if (params.invoice.direction !== 'INBOUND') {
    status = 'INELIGIBLE_BLOCKED';
    blockedReason = 'ITC is only claimable on inbound purchase invoices';
  } else if (!isValidGstin(supplierGstin)) {
    status = 'INELIGIBLE_BLOCKED';
    blockedReason = 'Missing or invalid supplier GSTIN';
  } else if (params.blockedCategory !== 'NONE') {
    status = 'INELIGIBLE_BLOCKED';
    blockedReason = `Blocked under GST Section 17(5): ${params.blockedCategory}`;
  } else if (params.isReverseCharge && !params.reverseChargePaid) {
    status = 'PARTIAL';
    blockedReason = 'Reverse-charge ITC deferred until tax cash remittance';
  } else if (!params.gstr2bMatched) {
    status = 'PARTIAL';
    blockedReason = 'Pending GSTR-2B supplier filing match';
  }

  const claimable = status === 'ELIGIBLE';
  return {
    id: randomUUID(),
    invoiceId: params.invoice.id,
    periodKey,
    supplierGstin: supplierGstin || 'UNREGISTERED',
    cgstMinor: claimable ? params.invoice.totalCgstMinor : 0,
    sgstMinor: claimable ? params.invoice.totalSgstMinor : 0,
    igstMinor: claimable ? params.invoice.totalIgstMinor : 0,
    totalItcMinor: claimable ? params.invoice.totalTaxMinor : 0,
    eligibilityStatus: status,
    blockedReason,
    claimedPeriodKey: null,
    createdAt: new Date().toISOString(),
  };
}

/**
 * Computes a GST Credit Note or Debit Note adjustment relative to an original invoice.
 */
export function computeTaxNoteAdjustment(params: {
  noteType: 'CREDIT_NOTE' | 'DEBIT_NOTE';
  originalInvoice: Pick<TaxInvoiceRecord, 'invoiceNumber' | 'supplyType' | 'currency' | 'grandTotalMinor'>;
  adjustmentTaxableMinor: number;
  taxRateBps: number;
}): {
  noteType: 'CREDIT_NOTE' | 'DEBIT_NOTE';
  originalInvoiceNumber: string;
  taxableDeltaMinor: number;
  cgstDeltaMinor: number;
  sgstDeltaMinor: number;
  igstDeltaMinor: number;
  totalTaxDeltaMinor: number;
  grandDeltaMinor: number;
} {
  if (!Number.isSafeInteger(params.adjustmentTaxableMinor) || params.adjustmentTaxableMinor <= 0) {
    throw new Error('adjustmentTaxableMinor must be a positive integer');
  }

  const effectiveRate = params.originalInvoice.supplyType === 'EXPORT_ZERO_RATED' ? 0 : params.taxRateBps;
  const taxAbs = roundHalfEven((params.adjustmentTaxableMinor * effectiveRate) / 10000);
  const split = splitTaxBySupplyType(taxAbs, params.originalInvoice.supplyType);
  const grandAbs = params.adjustmentTaxableMinor + split.totalTaxMinor;

  if (params.noteType === 'CREDIT_NOTE' && grandAbs > params.originalInvoice.grandTotalMinor) {
    throw new Error('Credit note total cannot exceed original invoice grand total');
  }

  const sign = params.noteType === 'CREDIT_NOTE' ? -1 : 1;
  return {
    noteType: params.noteType,
    originalInvoiceNumber: params.originalInvoice.invoiceNumber,
    taxableDeltaMinor: sign * params.adjustmentTaxableMinor,
    cgstDeltaMinor: sign * split.cgstMinor,
    sgstDeltaMinor: sign * split.sgstMinor,
    igstDeltaMinor: sign * split.igstMinor,
    totalTaxDeltaMinor: sign * split.totalTaxMinor,
    grandDeltaMinor: sign * grandAbs,
  };
}

/**
 * Aggregates HSN-wise summary across one or more invoices for GSTR-1 / GSTR-3B filing.
 */
export function aggregateHsnSummary(
  itemsByInvoice: Array<{ items: InvoiceLineItem[]; computed: ComputedInvoice }>,
): HsnSummaryEntry[] {
  const buckets = new Map<string, HsnSummaryEntry>();

  for (const inv of itemsByInvoice) {
    for (let i = 0; i < inv.computed.lines.length; i += 1) {
      const line = inv.computed.lines[i];
      const rawItem = inv.items[i];
      const rateBps = inv.computed.supplyType === 'EXPORT_ZERO_RATED' ? 0 : rawItem.taxRateBps;
      const key = `${line.hsnCode}::${rateBps}`;

      let entry = buckets.get(key);
      if (!entry) {
        entry = {
          hsnCode: line.hsnCode,
          taxRateBps: rateBps,
          totalQuantity: 0,
          taxableValueMinor: 0,
          cgstMinor: 0,
          sgstMinor: 0,
          igstMinor: 0,
          totalTaxMinor: 0,
        };
        buckets.set(key, entry);
      }

      entry.totalQuantity += rawItem.quantity;
      entry.taxableValueMinor += line.taxableValueMinor;
      entry.cgstMinor += line.tax.cgstMinor;
      entry.sgstMinor += line.tax.sgstMinor;
      entry.igstMinor += line.tax.igstMinor;
      entry.totalTaxMinor += line.tax.totalTaxMinor;
    }
  }

  return Array.from(buckets.values()).sort((a, b) =>
    a.hsnCode === b.hsnCode ? a.taxRateBps - b.taxRateBps : a.hsnCode.localeCompare(b.hsnCode),
  );
}

/**
 * Builds a complete `TaxInvoiceRecord` combining GST calculation, TDS withholding, and HSN summary.
 */
export function buildTaxInvoiceRecord(params: {
  invoiceNumber: string;
  direction: InvoiceDirection;
  counterpartyName: string;
  counterpartyGstin?: string | null;
  counterpartyEmail?: string | null;
  supplyType: TaxSupplyType;
  currency: string;
  issueDate: string;
  dueDate: string;
  taxInclusive: boolean;
  reverseCharge: boolean;
  tdsSection?: TdsSectionCode;
  panProvided?: boolean;
  items: InvoiceLineItem[];
  journalEntryId?: string | null;
}): TaxInvoiceRecord {
  const computed = calculateInvoiceTaxes({
    currency: params.currency,
    supplyType: params.supplyType,
    taxInclusive: params.taxInclusive,
    reverseCharge: params.reverseCharge,
    items: params.items,
  });

  const tds = calculateTdsWithholding({
    section: params.tdsSection ?? 'NONE',
    taxableBaseMinor: computed.subtotalTaxableMinor,
    grossTotalMinor: computed.payableByRecipientMinor,
    panProvided: params.panProvided ?? true,
  });

  const hsnSummary = aggregateHsnSummary([{ items: params.items, computed }]);

  return {
    id: randomUUID(),
    invoiceNumber: params.invoiceNumber.trim(),
    direction: params.direction,
    counterpartyName: params.counterpartyName.trim(),
    counterpartyGstin: params.counterpartyGstin ? params.counterpartyGstin.trim().toUpperCase() : null,
    counterpartyEmail: params.counterpartyEmail ? params.counterpartyEmail.trim() : null,
    supplyType: params.supplyType,
    currency: computed.currency,
    issueDate: params.issueDate,
    dueDate: params.dueDate,
    subtotalTaxableMinor: computed.subtotalTaxableMinor,
    totalCgstMinor: computed.totalCgstMinor,
    totalSgstMinor: computed.totalSgstMinor,
    totalIgstMinor: computed.totalIgstMinor,
    totalTaxMinor: computed.totalTaxMinor,
    tdsSection: tds.section === 'NONE' ? null : tds.section,
    tdsRateBps: tds.rateBps,
    tdsWithheldMinor: tds.withheldMinor,
    grandTotalMinor: computed.grandTotalMinor,
    payableMinor: tds.netPayableMinor,
    paidMinor: 0,
    status: 'ISSUED',
    lines: computed.lines,
    hsnSummary,
    journalEntryId: params.journalEntryId ?? null,
    createdAt: new Date().toISOString(),
  };
}
