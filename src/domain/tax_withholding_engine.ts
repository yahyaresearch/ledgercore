import { lookupTdsSection, resolveTdsRateBps } from '../reference/tds_sections.ts';

export interface TdsEvaluationInput {
  vendorId: string;
  vendorName: string;
  vendorPan: string | null;
  payeeType: 'RESIDENT_INDIVIDUAL' | 'RESIDENT_OTHER' | 'NON_RESIDENT';
  section: string;
  billDate: string; // YYYY-MM-DD
  billAmountMinor: number;
  cumulativeYtdMinor: number; // prior bills for same vendor + section in FY
  lowerDeductionCertRateBps?: number | null;
}

export interface TdsEvaluationResult {
  vendorId: string;
  section: string;
  quarter: 'Q1' | 'Q2' | 'Q3' | 'Q4';
  thresholdTriggered: boolean;
  appliedRateBps: number;
  tdsAmountMinor: number;
  netPayableMinor: number;
  usedNoPanRate: boolean;
  usedLowerCertRate: boolean;
  depositDueDate: string;
  reason: string;
}

export interface Form26QExportRow {
  quarter: 'Q1' | 'Q2' | 'Q3' | 'Q4';
  section: string;
  deducteePan: string;
  deducteeName: string;
  billDate: string;
  baseAmountMinor: number;
  ratePct: string;
  tdsAmountMinor: number;
  depositDueDate: string;
}

export function getIndianQuarter(isoDate: string): 'Q1' | 'Q2' | 'Q3' | 'Q4' {
  const month = Number(isoDate.slice(5, 7)) || 4;
  if (month >= 4 && month <= 6) return 'Q1';
  if (month >= 7 && month <= 9) return 'Q2';
  if (month >= 10 && month <= 12) return 'Q3';
  return 'Q4';
}

export function computeTdsDepositDueDate(isoDate: string): string {
  const year = Number(isoDate.slice(0, 4)) || 2026;
  const month = Number(isoDate.slice(5, 7)) || 4;
  // March deductions are due 30th April; all other months are due 7th of next month.
  if (month === 3) return `${year}-04-30`;
  const nextMonth = month === 12 ? 1 : month + 1;
  const nextYear = month === 12 ? year + 1 : year;
  return `${nextYear}-${String(nextMonth).padStart(2, '0')}-07`;
}

export function evaluateTdsDeduction(input: TdsEvaluationInput): TdsEvaluationResult {
  const ref = lookupTdsSection(input.section);
  const billAmt = Math.max(0, Math.trunc(input.billAmountMinor));
  const ytdTotal = Math.max(0, Math.trunc(input.cumulativeYtdMinor)) + billAmt;
  const quarter = getIndianQuarter(input.billDate);
  const depositDueDate = computeTdsDepositDueDate(input.billDate);
  const hasPan = Boolean(input.vendorPan && /^[A-Z]{5}[0-9]{4}[A-Z]$/i.test(input.vendorPan.trim()));

  if (!ref) {
    return {
      vendorId: input.vendorId,
      section: input.section,
      quarter,
      thresholdTriggered: false,
      appliedRateBps: 0,
      tdsAmountMinor: 0,
      netPayableMinor: billAmt,
      usedNoPanRate: false,
      usedLowerCertRate: false,
      depositDueDate,
      reason: `Unknown TDS section "${input.section}".`,
    };
  }

  const singleHit = ref.singleThresholdMinor > 0 && billAmt > ref.singleThresholdMinor;
  const annualHit = ref.annualThresholdMinor > 0 && ytdTotal > ref.annualThresholdMinor;
  const noThreshold = ref.singleThresholdMinor === 0 && ref.annualThresholdMinor === 0;
  const thresholdTriggered = noThreshold || singleHit || annualHit;

  if (!thresholdTriggered) {
    return {
      vendorId: input.vendorId,
      section: ref.section,
      quarter,
      thresholdTriggered: false,
      appliedRateBps: 0,
      tdsAmountMinor: 0,
      netPayableMinor: billAmt,
      usedNoPanRate: false,
      usedLowerCertRate: false,
      depositDueDate,
      reason: `Below section ${ref.section} single and annual thresholds.`,
    };
  }

  const hasLowerCert = typeof input.lowerDeductionCertRateBps === 'number' && input.lowerDeductionCertRateBps >= 0;
  const appliedRateBps = resolveTdsRateBps(
    ref.section,
    input.payeeType,
    hasPan,
    hasLowerCert ? (input.lowerDeductionCertRateBps as number) : undefined,
  );
  const tdsAmountMinor = Math.round((billAmt * appliedRateBps) / 10000);

  return {
    vendorId: input.vendorId,
    section: ref.section,
    quarter,
    thresholdTriggered: true,
    appliedRateBps,
    tdsAmountMinor,
    netPayableMinor: Math.max(0, billAmt - tdsAmountMinor),
    usedNoPanRate: !hasPan && !hasLowerCert,
    usedLowerCertRate: hasLowerCert,
    depositDueDate,
    reason: hasLowerCert
      ? 'Applied Sec 197 lower deduction certificate rate.'
      : !hasPan
        ? 'Applied higher Sec 206AA rate (PAN missing or invalid).'
        : `Section ${ref.section} threshold triggered.`,
  };
}

export function buildForm26QRows(items: Array<{ input: TdsEvaluationInput; result: TdsEvaluationResult }>): Form26QExportRow[] {
  return items
    .filter((i) => i.result.tdsAmountMinor > 0)
    .map(({ input, result }) => ({
      quarter: result.quarter,
      section: result.section,
      deducteePan: input.vendorPan?.trim().toUpperCase() || 'PANNOTAVBL',
      deducteeName: input.vendorName,
      billDate: input.billDate,
      baseAmountMinor: Math.trunc(input.billAmountMinor),
      ratePct: (result.appliedRateBps / 100).toFixed(2),
      tdsAmountMinor: result.tdsAmountMinor,
      depositDueDate: result.depositDueDate,
    }));
}

