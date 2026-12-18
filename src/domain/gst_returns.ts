export interface GstInvoiceInput {
  invoiceNumber: string;
  invoiceDate: string;
  customerGstin: string;
  placeOfSupplyState: string;
  supplierState: string;
  hsnCode: string;
  taxableMinor: number;
  taxRateBps: number;
  isCreditNote?: boolean;
}

export interface Gstr1Summary {
  periodKey: string;
  b2b: GstInvoiceInput[];
  b2cl: GstInvoiceInput[];
  b2cs: GstInvoiceInput[];
  cdnr: GstInvoiceInput[];
  hsnSummary: Array<{ hsnCode: string; taxableMinor: number; cgstMinor: number; sgstMinor: number; igstMinor: number }>;
  warnings: string[];
}

export interface Gstr3bSummary {
  periodKey: string;
  outwardTaxableMinor: number;
  outwardCgstMinor: number;
  outwardSgstMinor: number;
  outwardIgstMinor: number;
  itcAvailableMinor: number;
  itcReversedMinor: number;
  netTaxPayableMinor: number;
  interestMinor: number;
  lateFeeMinor: number;
}

const GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;

/**
 * Line-level half-up rounding in integer minor units.
 */
export function roundHalfUpMinor(value: number): number {
  return Math.floor(value + 0.5);
}

export function buildGstr1Return(periodKey: string, invoices: GstInvoiceInput[]): Gstr1Summary {
  const b2b: GstInvoiceInput[] = [];
  const b2cl: GstInvoiceInput[] = [];
  const b2cs: GstInvoiceInput[] = [];
  const cdnr: GstInvoiceInput[] = [];
  const warnings: string[] = [];
  const hsnMap = new Map<string, { taxableMinor: number; cgstMinor: number; sgstMinor: number; igstMinor: number }>();

  for (const inv of invoices) {
    if (!inv.hsnCode) warnings.push(`Invoice ${inv.invoiceNumber} missing HSN code`);
    if (!inv.placeOfSupplyState) warnings.push(`Invoice ${inv.invoiceNumber} missing place of supply`);
    if (inv.customerGstin && !GSTIN_RE.test(inv.customerGstin.toUpperCase())) {
      warnings.push(`Invoice ${inv.invoiceNumber} has invalid GSTIN ${inv.customerGstin}`);
    }

    const totalTax = roundHalfUpMinor((inv.taxableMinor * inv.taxRateBps) / 10000);
    const interState = inv.placeOfSupplyState !== inv.supplierState;
    const igst = interState ? totalTax : 0;
    const cgst = interState ? 0 : Math.ceil(totalTax / 2);
    const sgst = interState ? 0 : totalTax - cgst;

    const sign = inv.isCreditNote ? -1 : 1;
    const hsnKey = inv.hsnCode || 'UNCLASSIFIED';
    const cur = hsnMap.get(hsnKey) ?? { taxableMinor: 0, cgstMinor: 0, sgstMinor: 0, igstMinor: 0 };
    cur.taxableMinor += sign * inv.taxableMinor;
    cur.cgstMinor += sign * cgst;
    cur.sgstMinor += sign * sgst;
    cur.igstMinor += sign * igst;
    hsnMap.set(hsnKey, cur);

    if (inv.isCreditNote) {
      cdnr.push(inv);
    } else if (inv.customerGstin) {
      b2b.push(inv);
    } else if (interState && inv.taxableMinor > 25_000_000) {
      b2cl.push(inv);
    } else {
      b2cs.push(inv);
    }
  }

  return {
    periodKey,
    b2b,
    b2cl,
    b2cs,
    cdnr,
    hsnSummary: [...hsnMap.entries()].map(([hsnCode, v]) => ({ hsnCode, ...v })),
    warnings,
  };
}

export function buildGstr3bReturn(params: {
  periodKey: string;
  gstr1: Gstr1Summary;
  itcAvailableMinor: number;
  itcReversedMinor?: number;
  interestMinor?: number;
  lateFeeMinor?: number;
}): Gstr3bSummary {
  let outwardTaxableMinor = 0;
  let outwardCgstMinor = 0;
  let outwardSgstMinor = 0;
  let outwardIgstMinor = 0;

  for (const h of params.gstr1.hsnSummary) {
    outwardTaxableMinor += h.taxableMinor;
    outwardCgstMinor += h.cgstMinor;
    outwardSgstMinor += h.sgstMinor;
    outwardIgstMinor += h.igstMinor;
  }

  const itcRev = params.itcReversedMinor ?? 0;
  const netItc = Math.max(0, params.itcAvailableMinor - itcRev);
  const grossTax = outwardCgstMinor + outwardSgstMinor + outwardIgstMinor;
  const interestMinor = params.interestMinor ?? 0;
  const lateFeeMinor = params.lateFeeMinor ?? 0;
  const netTaxPayableMinor = Math.max(0, grossTax - netItc) + interestMinor + lateFeeMinor;

  return {
    periodKey: params.periodKey,
    outwardTaxableMinor,
    outwardCgstMinor,
    outwardSgstMinor,
    outwardIgstMinor,
    itcAvailableMinor: params.itcAvailableMinor,
    itcReversedMinor: itcRev,
    netTaxPayableMinor,
    interestMinor,
    lateFeeMinor,
  };
}

