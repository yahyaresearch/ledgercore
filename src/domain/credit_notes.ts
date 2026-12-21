export interface CreditNoteLine {
  description: string;
  quantity: number;
  unitPriceMinor: number;
  taxRateBps: number;
}

export interface CreditNoteSummary {
  subtotalMinor: number;
  taxMinor: number;
  totalMinor: number;
  withinOriginalInvoice: boolean;
}

export function calculateCreditNote(lines: CreditNoteLine[], originalInvoiceTotalMinor: number): CreditNoteSummary {
  let subtotalMinor = 0;
  let taxMinor = 0;
  for (const line of lines) {
    if (line.quantity <= 0 || line.unitPriceMinor < 0) continue;
    const base = Math.round(line.quantity * line.unitPriceMinor);
    const tax = Math.round((base * Math.max(0, line.taxRateBps)) / 10000);
    subtotalMinor += base;
    taxMinor += tax;
  }
  const totalMinor = subtotalMinor + taxMinor;
  return {
    subtotalMinor,
    taxMinor,
    totalMinor,
    withinOriginalInvoice: totalMinor <= Math.trunc(originalInvoiceTotalMinor),
  };
}

