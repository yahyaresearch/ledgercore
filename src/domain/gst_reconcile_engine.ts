export interface BookPurchaseRow {
  id: string;
  supplierGstin: string;
  supplierName: string;
  invoiceNumber: string;
  invoiceDate: string; // YYYY-MM-DD
  taxableMinor: number;
  taxMinor: number;
  isBlockedSec175?: boolean;
}

export interface Gstr2bRow {
  id: string;
  supplierGstin: string;
  invoiceNumber: string;
  invoiceDate: string;
  taxableMinor: number;
  taxMinor: number;
}

export interface ItcMatchEntry {
  status: 'EXACT_MATCH' | 'FUZZY_MATCH' | 'AMOUNT_MISMATCH' | 'MISSING_IN_2B' | 'MISSING_IN_BOOKS' | 'BLOCKED_ITC';
  bookId: string | null;
  portalId: string | null;
  supplierGstin: string;
  invoiceNumber: string;
  bookTaxMinor: number;
  portalTaxMinor: number;
  taxVarianceMinor: number;
  eligibleItcMinor: number;
  note: string;
}

export interface Gstr2bReconcileReport {
  totalBookInvoices: number;
  totalPortalInvoices: number;
  exactMatches: number;
  fuzzyMatches: number;
  mismatches: number;
  missingIn2b: number;
  missingInBooks: number;
  blockedCount: number;
  totalEligibleItcMinor: number;
  totalAtRiskItcMinor: number;
  entries: ItcMatchEntry[];
}

export function normalizeInvoiceNumber(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .replace(/^0+/, '');
}

export function reconcileGstr2b(
  books: BookPurchaseRow[],
  portal: Gstr2bRow[],
  toleranceMinor = 200, // Rs 2.00 rounding tolerance
): Gstr2bReconcileReport {
  const usedPortal = new Set<string>();
  const usedBooks = new Set<string>();
  const entries: ItcMatchEntry[] = [];

  const tol = Math.max(0, Math.trunc(toleranceMinor));

  // Pass 1: exact GSTIN + exact uppercase invoice number
  for (const b of books) {
    if (b.isBlockedSec175) {
      usedBooks.add(b.id);
      entries.push({
        status: 'BLOCKED_ITC',
        bookId: b.id,
        portalId: null,
        supplierGstin: b.supplierGstin,
        invoiceNumber: b.invoiceNumber,
        bookTaxMinor: b.taxMinor,
        portalTaxMinor: 0,
        taxVarianceMinor: b.taxMinor,
        eligibleItcMinor: 0,
        note: 'Blocked credit under Section 17(5).',
      });
      continue;
    }

    const match = portal.find(
      (p) =>
        !usedPortal.has(p.id) &&
        p.supplierGstin.trim().toUpperCase() === b.supplierGstin.trim().toUpperCase() &&
        p.invoiceNumber.trim().toUpperCase() === b.invoiceNumber.trim().toUpperCase(),
    );
    if (!match) continue;
    usedBooks.add(b.id);
    usedPortal.add(match.id);
    const diff = b.taxMinor - match.taxMinor;
    const withinTol = Math.abs(diff) <= tol;
    entries.push({
      status: withinTol ? 'EXACT_MATCH' : 'AMOUNT_MISMATCH',
      bookId: b.id,
      portalId: match.id,
      supplierGstin: b.supplierGstin,
      invoiceNumber: b.invoiceNumber,
      bookTaxMinor: b.taxMinor,
      portalTaxMinor: match.taxMinor,
      taxVarianceMinor: diff,
      eligibleItcMinor: Math.min(b.taxMinor, match.taxMinor),
      note: withinTol ? 'Exact match on GSTIN and invoice number.' : `Tax mismatch of ${diff} minor units.`,
    });
  }

  // Pass 2: fuzzy normalized invoice number or GSTIN + date + tax amount
  for (const b of books) {
    if (usedBooks.has(b.id)) continue;
    const normB = normalizeInvoiceNumber(b.invoiceNumber);
    const match = portal.find((p) => {
      if (usedPortal.has(p.id)) return false;
      if (p.supplierGstin.trim().toUpperCase() !== b.supplierGstin.trim().toUpperCase()) return false;
      const normP = normalizeInvoiceNumber(p.invoiceNumber);
      if (normB && normP && normB === normP) return true;
      return p.invoiceDate === b.invoiceDate && Math.abs(p.taxMinor - b.taxMinor) <= tol;
    });
    if (!match) continue;
    usedBooks.add(b.id);
    usedPortal.add(match.id);
    const diff = b.taxMinor - match.taxMinor;
    const withinTol = Math.abs(diff) <= tol;
    entries.push({
      status: withinTol ? 'FUZZY_MATCH' : 'AMOUNT_MISMATCH',
      bookId: b.id,
      portalId: match.id,
      supplierGstin: b.supplierGstin,
      invoiceNumber: b.invoiceNumber,
      bookTaxMinor: b.taxMinor,
      portalTaxMinor: match.taxMinor,
      taxVarianceMinor: diff,
      eligibleItcMinor: Math.min(b.taxMinor, match.taxMinor),
      note: withinTol
        ? `Matched after normalizing invoice format (${match.invoiceNumber}).`
        : `Fuzzy match with tax variance of ${diff} minor units.`,
    });
  }

  // Remaining unmatched books -> Missing in 2B
  for (const b of books) {
    if (usedBooks.has(b.id)) continue;
    entries.push({
      status: 'MISSING_IN_2B',
      bookId: b.id,
      portalId: null,
      supplierGstin: b.supplierGstin,
      invoiceNumber: b.invoiceNumber,
      bookTaxMinor: b.taxMinor,
      portalTaxMinor: 0,
      taxVarianceMinor: b.taxMinor,
      eligibleItcMinor: 0,
      note: 'Not filed by supplier in GSTR-2B yet. Follow up before claiming ITC.',
    });
  }

  // Remaining unmatched portal rows -> Missing in books
  for (const p of portal) {
    if (usedPortal.has(p.id)) continue;
    entries.push({
      status: 'MISSING_IN_BOOKS',
      bookId: null,
      portalId: p.id,
      supplierGstin: p.supplierGstin,
      invoiceNumber: p.invoiceNumber,
      bookTaxMinor: 0,
      portalTaxMinor: p.taxMinor,
      taxVarianceMinor: -p.taxMinor,
      eligibleItcMinor: 0,
      note: 'Present in GSTR-2B but missing from purchase register.',
    });
  }

  let exactMatches = 0;
  let fuzzyMatches = 0;
  let mismatches = 0;
  let missingIn2b = 0;
  let missingInBooks = 0;
  let blockedCount = 0;
  let totalEligibleItcMinor = 0;
  let totalAtRiskItcMinor = 0;

  for (const e of entries) {
    totalEligibleItcMinor += e.eligibleItcMinor;
    if (e.status === 'EXACT_MATCH') exactMatches += 1;
    else if (e.status === 'FUZZY_MATCH') fuzzyMatches += 1;
    else if (e.status === 'AMOUNT_MISMATCH') {
      mismatches += 1;
      totalAtRiskItcMinor += Math.max(0, e.bookTaxMinor - e.eligibleItcMinor);
    } else if (e.status === 'MISSING_IN_2B') {
      missingIn2b += 1;
      totalAtRiskItcMinor += e.bookTaxMinor;
    } else if (e.status === 'MISSING_IN_BOOKS') missingInBooks += 1;
    else if (e.status === 'BLOCKED_ITC') blockedCount += 1;
  }

  return {
    totalBookInvoices: books.length,
    totalPortalInvoices: portal.length,
    exactMatches,
    fuzzyMatches,
    mismatches,
    missingIn2b,
    missingInBooks,
    blockedCount,
    totalEligibleItcMinor,
    totalAtRiskItcMinor,
    entries,
  };
}

