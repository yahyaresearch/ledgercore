export interface PurchaseRegisterBill {
  gstin: string;
  invoiceNumber: string;
  invoiceDate: string;
  taxMinor: number;
}

export interface Gstr2bRow {
  gstin: string;
  invoiceNumber: string;
  invoiceDate: string;
  taxMinor: number;
}

export interface ItcReconcileResult {
  matched: Array<{ books: PurchaseRegisterBill; gstr2b: Gstr2bRow }>;
  mismatched: Array<{ books: PurchaseRegisterBill; gstr2b: Gstr2bRow; diffMinor: number }>;
  missingIn2B: PurchaseRegisterBill[];
  missingInBooks: Gstr2bRow[];
}

export function reconcileGstr2B(
  books: PurchaseRegisterBill[],
  portal2B: Gstr2bRow[],
  toleranceMinor: number = 100,
): ItcReconcileResult {
  const keyOf = (g: string, inv: string) => `${g.trim().toUpperCase()}|${inv.trim().toUpperCase()}`;
  const portalMap = new Map<string, Gstr2bRow>();
  for (const row of portal2B) {
    portalMap.set(keyOf(row.gstin, row.invoiceNumber), row);
  }

  const matched: Array<{ books: PurchaseRegisterBill; gstr2b: Gstr2bRow }> = [];
  const mismatched: Array<{ books: PurchaseRegisterBill; gstr2b: Gstr2bRow; diffMinor: number }> = [];
  const missingIn2B: PurchaseRegisterBill[] = [];
  const seenKeys = new Set<string>();

  for (const b of books) {
    const k = keyOf(b.gstin, b.invoiceNumber);
    const p = portalMap.get(k);
    if (!p) {
      missingIn2B.push(b);
      continue;
    }
    seenKeys.add(k);
    const diffMinor = Math.abs(b.taxMinor - p.taxMinor);
    if (diffMinor <= toleranceMinor) {
      matched.push({ books: b, gstr2b: p });
    } else {
      mismatched.push({ books: b, gstr2b: p, diffMinor });
    }
  }

  const missingInBooks = portal2B.filter((p) => !seenKeys.has(keyOf(p.gstin, p.invoiceNumber)));
  return { matched, mismatched, missingIn2B, missingInBooks };
}

