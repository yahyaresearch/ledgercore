import type {
  ComputedInvoice,
  ComputedInvoiceLine,
  InvoiceLineItem,
  TaxSplitBreakdown,
  TaxSupplyType,
} from './types.ts';

/**
 * Half-to-even ("banker's rounding") to integer minor units.
 * Standard financial rounding avoids systematic upward bias over thousands of invoices.
 */
export function roundHalfEven(value: number): number {
  const floorVal = Math.floor(value);
  const diff = value - floorVal;
  if (diff > 0.5) {
    return floorVal + 1;
  }
  if (diff < 0.5) {
    return floorVal;
  }
  return floorVal % 2 === 0 ? floorVal : floorVal + 1;
}

/**
 * Splits total tax minor units according to GST supply jurisdiction rules.
 * For intra-state supplies, any odd 1-paisa remainder goes to CGST deterministically
 * or is split evenly when even, preserving `cgst + sgst === totalTax`.
 */
export function splitTaxBySupplyType(totalTaxMinor: number, supplyType: TaxSupplyType): TaxSplitBreakdown {
  if (supplyType === 'EXPORT_ZERO_RATED' || totalTaxMinor === 0) {
    return { cgstMinor: 0, sgstMinor: 0, igstMinor: 0, totalTaxMinor: 0 };
  }

  if (supplyType === 'INTER_STATE') {
    return {
      cgstMinor: 0,
      sgstMinor: 0,
      igstMinor: totalTaxMinor,
      totalTaxMinor,
    };
  }

  const halfFloor = Math.floor(totalTaxMinor / 2);
  const cgstMinor = totalTaxMinor - halfFloor;
  const sgstMinor = halfFloor;
  return {
    cgstMinor,
    sgstMinor,
    igstMinor: 0,
    totalTaxMinor,
  };
}

/**
 * Computes line-level and invoice-level taxes supporting:
 * - Tax-exclusive vs. tax-inclusive unit pricing (e.g., MRP-based B2C billing)
 * - Percentage discounts applied before tax base calculation
 * - Reverse charge mechanism (tax calculated for filing, excluded from recipient payable)
 */
export function calculateInvoiceTaxes(params: {
  currency: string;
  supplyType: TaxSupplyType;
  taxInclusive: boolean;
  reverseCharge: boolean;
  items: InvoiceLineItem[];
}): ComputedInvoice {
  const computedLines: ComputedInvoiceLine[] = [];

  let subtotalTaxableMinor = 0;
  let totalCgstMinor = 0;
  let totalSgstMinor = 0;
  let totalIgstMinor = 0;

  for (const item of params.items) {
    if (item.quantity <= 0 || !Number.isSafeInteger(item.unitPriceMinor) || item.unitPriceMinor < 0) {
      throw new Error(`Invalid quantity or price on SKU ${item.sku}`);
    }

    const effectiveRateBps = params.supplyType === 'EXPORT_ZERO_RATED' ? 0 : item.taxRateBps;
    const grossAmountMinor = roundHalfEven(item.quantity * item.unitPriceMinor);
    const discountPct = item.discountPercent ?? 0;
    if (discountPct < 0 || discountPct > 100) {
      throw new Error(`Discount percent out of bounds [0, 100] on SKU ${item.sku}`);
    }

    const discountMinor = roundHalfEven((grossAmountMinor * discountPct) / 100);
    const netLineAmountMinor = grossAmountMinor - discountMinor;

    let taxableValueMinor: number;
    let totalTaxMinor: number;

    if (params.taxInclusive && effectiveRateBps > 0) {
      // Back-calculate base taxable value from tax-inclusive amount:
      // base = net / (1 + rate)
      taxableValueMinor = roundHalfEven((netLineAmountMinor * 10000) / (10000 + effectiveRateBps));
      totalTaxMinor = netLineAmountMinor - taxableValueMinor;
    } else {
      taxableValueMinor = netLineAmountMinor;
      totalTaxMinor = roundHalfEven((taxableValueMinor * effectiveRateBps) / 10000);
    }

    const tax = splitTaxBySupplyType(totalTaxMinor, params.supplyType);
    const lineTotalMinor = taxableValueMinor + tax.totalTaxMinor;

    computedLines.push({
      sku: item.sku,
      hsnCode: item.hsnCode,
      grossAmountMinor,
      discountMinor,
      taxableValueMinor,
      tax,
      lineTotalMinor,
    });

    subtotalTaxableMinor += taxableValueMinor;
    totalCgstMinor += tax.cgstMinor;
    totalSgstMinor += tax.sgstMinor;
    totalIgstMinor += tax.igstMinor;
  }

  const totalTaxMinor = totalCgstMinor + totalSgstMinor + totalIgstMinor;
  const grandTotalMinor = subtotalTaxableMinor + totalTaxMinor;
  const payableByRecipientMinor = params.reverseCharge ? subtotalTaxableMinor : grandTotalMinor;

  return {
    currency: params.currency.toUpperCase(),
    supplyType: params.supplyType,
    taxInclusive: params.taxInclusive,
    reverseCharge: params.reverseCharge,
    lines: computedLines,
    subtotalTaxableMinor,
    totalCgstMinor,
    totalSgstMinor,
    totalIgstMinor,
    totalTaxMinor,
    grandTotalMinor,
    payableByRecipientMinor,
  };
}

