export type CityTier = 'TIER_1' | 'TIER_2' | 'TIER_3';

export interface ExpensePolicyRule {
  category: string;
  tier1DailyCapMinor: number;
  tier2DailyCapMinor: number;
  tier3DailyCapMinor: number;
  receiptRequiredAboveMinor: number;
  maxSingleClaimMinor: number;
  mileageRatePerKmMinor: number;
  requiresManagerApproval: boolean;
  allowWeekendClaims: boolean;
}

export interface ExpenseClaimCandidate {
  id: string;
  employeeId: string;
  expenseDate: string; // YYYY-MM-DD
  category: string;
  merchant: string;
  amountMinor: number;
  cityTier: CityTier;
  distanceKm?: number;
  hasReceipt: boolean;
  memo: string;
}

export interface PolicyViolation {
  code:
    | 'UNKNOWN_CATEGORY'
    | 'OVER_DAILY_CAP'
    | 'OVER_SINGLE_CLAIM_LIMIT'
    | 'MISSING_RECEIPT'
    | 'WEEKEND_EXPENSE'
    | 'POSSIBLE_SPLIT_CLAIM'
    | 'POSSIBLE_DUPLICATE'
    | 'MILEAGE_MISMATCH';
  severity: 'INFO' | 'WARNING' | 'BLOCKER';
  message: string;
}

export interface ExpenseEvaluationResult {
  claimId: string;
  compliant: boolean;
  needsManagerApproval: boolean;
  approvedCapMinor: number;
  excessAmountMinor: number;
  complianceScore: number; // 0-100
  violations: PolicyViolation[];
}

export interface ReimbursementBatchSummary {
  batchDate: string;
  claimCount: number;
  totalRequestedMinor: number;
  totalReimbursableMinor: number;
  totalDisallowedMinor: number;
  byEmployee: Array<{ employeeId: string; claimCount: number; payoutMinor: number }>;
  byCategory: Array<{ category: string; claimCount: number; totalMinor: number }>;
}

export const DEFAULT_EXPENSE_POLICIES: ExpensePolicyRule[] = [
  {
    category: 'HOTEL',
    tier1DailyCapMinor: 800000, // Rs 8,000
    tier2DailyCapMinor: 500000, // Rs 5,000
    tier3DailyCapMinor: 300000, // Rs 3,000
    receiptRequiredAboveMinor: 50000,
    maxSingleClaimMinor: 5000000,
    mileageRatePerKmMinor: 0,
    requiresManagerApproval: true,
    allowWeekendClaims: true,
  },
  {
    category: 'MEALS',
    tier1DailyCapMinor: 150000, // Rs 1,500
    tier2DailyCapMinor: 100000, // Rs 1,000
    tier3DailyCapMinor: 75000, // Rs 750
    receiptRequiredAboveMinor: 30000,
    maxSingleClaimMinor: 1000000,
    mileageRatePerKmMinor: 0,
    requiresManagerApproval: false,
    allowWeekendClaims: false,
  },
  {
    category: 'LOCAL_TRAVEL',
    tier1DailyCapMinor: 200000,
    tier2DailyCapMinor: 150000,
    tier3DailyCapMinor: 100000,
    receiptRequiredAboveMinor: 25000,
    maxSingleClaimMinor: 500000,
    mileageRatePerKmMinor: 1200, // Rs 12/km
    requiresManagerApproval: false,
    allowWeekendClaims: false,
  },
  {
    category: 'FLIGHT',
    tier1DailyCapMinor: 1800000,
    tier2DailyCapMinor: 1800000,
    tier3DailyCapMinor: 1800000,
    receiptRequiredAboveMinor: 0,
    maxSingleClaimMinor: 4000000,
    mileageRatePerKmMinor: 0,
    requiresManagerApproval: true,
    allowWeekendClaims: true,
  },
  {
    category: 'CLIENT_ENTERTAINMENT',
    tier1DailyCapMinor: 500000,
    tier2DailyCapMinor: 350000,
    tier3DailyCapMinor: 250000,
    receiptRequiredAboveMinor: 0,
    maxSingleClaimMinor: 1500000,
    mileageRatePerKmMinor: 0,
    requiresManagerApproval: true,
    allowWeekendClaims: false,
  },
  {
    category: 'OFFICE_SUPPLIES',
    tier1DailyCapMinor: 300000,
    tier2DailyCapMinor: 300000,
    tier3DailyCapMinor: 300000,
    receiptRequiredAboveMinor: 20000,
    maxSingleClaimMinor: 1000000,
    mileageRatePerKmMinor: 0,
    requiresManagerApproval: false,
    allowWeekendClaims: false,
  },
];

function dailyCapForTier(rule: ExpensePolicyRule, tier: CityTier): number {
  if (tier === 'TIER_1') return rule.tier1DailyCapMinor;
  if (tier === 'TIER_2') return rule.tier2DailyCapMinor;
  return rule.tier3DailyCapMinor;
}

function isWeekendDate(isoDate: string): boolean {
  const d = new Date(`${isoDate.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return false;
  const day = d.getUTCDay();
  return day === 0 || day === 6;
}

export function evaluateExpenseClaim(
  claim: ExpenseClaimCandidate,
  rules: ExpensePolicyRule[],
  existingClaims: ExpenseClaimCandidate[] = [],
): ExpenseEvaluationResult {
  const rule = rules.find((r) => r.category.toUpperCase() === claim.category.toUpperCase());
  const violations: PolicyViolation[] = [];
  const amt = Math.max(0, Math.trunc(claim.amountMinor));

  if (!rule) {
    violations.push({
      code: 'UNKNOWN_CATEGORY',
      severity: 'BLOCKER',
      message: `Expense category "${claim.category}" has no active policy rule.`,
    });
    return {
      claimId: claim.id,
      compliant: false,
      needsManagerApproval: true,
      approvedCapMinor: 0,
      excessAmountMinor: amt,
      complianceScore: 0,
      violations,
    };
  }

  const dailyCap = dailyCapForTier(rule, claim.cityTier);
  let excessAmountMinor = 0;

  if (rule.maxSingleClaimMinor > 0 && amt > rule.maxSingleClaimMinor) {
    violations.push({
      code: 'OVER_SINGLE_CLAIM_LIMIT',
      severity: 'BLOCKER',
      message: `Claim amount exceeds single-claim limit of ${rule.maxSingleClaimMinor} minor units.`,
    });
  }

  if (dailyCap > 0 && amt > dailyCap) {
    excessAmountMinor = amt - dailyCap;
    violations.push({
      code: 'OVER_DAILY_CAP',
      severity: 'WARNING',
      message: `Amount exceeds ${claim.cityTier} daily cap (${dailyCap}) by ${excessAmountMinor}.`,
    });
  }

  if (!claim.hasReceipt && amt > rule.receiptRequiredAboveMinor) {
    violations.push({
      code: 'MISSING_RECEIPT',
      severity: 'BLOCKER',
      message: `Receipt is mandatory for ${rule.category} claims above ${rule.receiptRequiredAboveMinor}.`,
    });
  }

  if (!rule.allowWeekendClaims && isWeekendDate(claim.expenseDate)) {
    violations.push({
      code: 'WEEKEND_EXPENSE',
      severity: 'INFO',
      message: `Expense dated ${claim.expenseDate} falls on a weekend.`,
    });
  }

  if (rule.mileageRatePerKmMinor > 0 && typeof claim.distanceKm === 'number' && claim.distanceKm > 0) {
    const expected = Math.round(claim.distanceKm * rule.mileageRatePerKmMinor);
    if (amt > expected + 100) {
      violations.push({
        code: 'MILEAGE_MISMATCH',
        severity: 'WARNING',
        message: `Claimed ${amt} exceeds mileage allowance of ${expected} for ${claim.distanceKm} km.`,
      });
    }
  }

  // Detect probable duplicates and split claims submitted the same day for the same vendor.
  const sameDaySameEmp = existingClaims.filter(
    (other) =>
      other.id !== claim.id &&
      other.employeeId === claim.employeeId &&
      other.expenseDate === claim.expenseDate &&
      other.category.toUpperCase() === claim.category.toUpperCase(),
  );

  for (const other of sameDaySameEmp) {
    const sameMerchant =
      other.merchant.trim().toLowerCase() === claim.merchant.trim().toLowerCase() &&
      claim.merchant.trim().length > 0;
    if (sameMerchant && other.amountMinor === amt) {
      violations.push({
        code: 'POSSIBLE_DUPLICATE',
        severity: 'BLOCKER',
        message: `Matches claim ${other.id} on the same date, merchant, and amount.`,
      });
      break;
    }
  }

  const sameDayTotal = sameDaySameEmp.reduce((sum, o) => sum + Math.max(0, o.amountMinor), amt);
  if (sameDaySameEmp.length > 0 && dailyCap > 0 && amt <= dailyCap && sameDayTotal > dailyCap) {
    violations.push({
      code: 'POSSIBLE_SPLIT_CLAIM',
      severity: 'WARNING',
      message: `Combined same-day ${rule.category} claims (${sameDayTotal}) exceed daily cap (${dailyCap}).`,
    });
  }

  let score = 100;
  for (const v of violations) {
    if (v.severity === 'BLOCKER') score -= 40;
    else if (v.severity === 'WARNING') score -= 18;
    else score -= 5;
  }
  score = Math.max(0, score);

  const hasBlocker = violations.some((v) => v.severity === 'BLOCKER');
  const needsManagerApproval =
    rule.requiresManagerApproval || violations.some((v) => v.severity === 'WARNING' || v.severity === 'BLOCKER');

  return {
    claimId: claim.id,
    compliant: !hasBlocker,
    needsManagerApproval,
    approvedCapMinor: dailyCap > 0 ? Math.min(amt, dailyCap) : amt,
    excessAmountMinor,
    complianceScore: score,
    violations,
  };
}

export function buildReimbursementBatch(
  claims: ExpenseClaimCandidate[],
  rules: ExpensePolicyRule[],
  batchDate: string,
): ReimbursementBatchSummary {
  let totalRequestedMinor = 0;
  let totalReimbursableMinor = 0;
  const empMap = new Map<string, { claimCount: number; payoutMinor: number }>();
  const catMap = new Map<string, { claimCount: number; totalMinor: number }>();

  for (const claim of claims) {
    const evalRes = evaluateExpenseClaim(claim, rules, claims);
    const req = Math.max(0, Math.trunc(claim.amountMinor));
    const payout = evalRes.compliant ? evalRes.approvedCapMinor : 0;
    totalRequestedMinor += req;
    totalReimbursableMinor += payout;

    const emp = empMap.get(claim.employeeId) ?? { claimCount: 0, payoutMinor: 0 };
    emp.claimCount += 1;
    emp.payoutMinor += payout;
    empMap.set(claim.employeeId, emp);

    const catKey = claim.category.toUpperCase();
    const cat = catMap.get(catKey) ?? { claimCount: 0, totalMinor: 0 };
    cat.claimCount += 1;
    cat.totalMinor += req;
    catMap.set(catKey, cat);
  }

  return {
    batchDate,
    claimCount: claims.length,
    totalRequestedMinor,
    totalReimbursableMinor,
    totalDisallowedMinor: totalRequestedMinor - totalReimbursableMinor,
    byEmployee: [...empMap.entries()].map(([employeeId, v]) => ({ employeeId, ...v })),
    byCategory: [...catMap.entries()].map(([category, v]) => ({ category, ...v })),
  };
}

