export interface CustomerCreditProfile {
  customerId: string;
  customerName: string;
  creditLimitMinor: number;
  paymentTermsDays: number;
  graceDays: number;
  maxOverdueDaysBeforeHold: number;
  manualHold: boolean;
  holdReason?: string;
}

export interface CreditExposureSnapshot {
  openInvoicesMinor: number;
  openOrdersMinor: number;
  unappliedCreditsMinor: number;
  overdueAmountMinor: number;
  maxDaysOverdue: number;
}

export interface CreditDecision {
  customerId: string;
  allowed: boolean;
  status: 'APPROVED' | 'WARNING' | 'HOLD';
  totalExposureMinor: number;
  projectedExposureMinor: number;
  availableCreditMinor: number;
  utilizationPct: number;
  reasons: string[];
  requiresOverride: boolean;
}

export interface CreditRiskScore {
  customerId: string;
  customerName: string;
  score: number; // 0 (highest risk) to 100 (lowest risk)
  tier: 'A' | 'B' | 'C' | 'D';
  avgDaysLate: number;
  disputedInvoices: number;
  utilizationPct: number;
}

function safePct(num: number, den: number): number {
  if (!Number.isFinite(num) || !Number.isFinite(den) || den <= 0) return 0;
  return Math.round((num * 10000) / den) / 100;
}

export function evaluateCustomerCredit(
  profile: CustomerCreditProfile,
  exposure: CreditExposureSnapshot,
  proposedOrderMinor: number,
  warningThresholdPct = 85,
): CreditDecision {
  const limit = Math.max(0, Math.trunc(profile.creditLimitMinor));
  const openInv = Math.max(0, Math.trunc(exposure.openInvoicesMinor));
  const openOrd = Math.max(0, Math.trunc(exposure.openOrdersMinor));
  const credits = Math.max(0, Math.trunc(exposure.unappliedCreditsMinor));
  const proposed = Math.max(0, Math.trunc(proposedOrderMinor));

  const totalExposureMinor = Math.max(0, openInv + openOrd - credits);
  const projectedExposureMinor = totalExposureMinor + proposed;
  const availableCreditMinor = Math.max(0, limit - totalExposureMinor);
  const utilizationPct = limit > 0 ? safePct(projectedExposureMinor, limit) : 0;

  const reasons: string[] = [];
  let onHold = false;

  if (profile.manualHold) {
    onHold = true;
    reasons.push(profile.holdReason || 'Customer is on manual credit hold.');
  }

  if (limit > 0 && projectedExposureMinor > limit) {
    onHold = true;
    const over = projectedExposureMinor - limit;
    reasons.push(`Projected exposure exceeds credit limit by ${over} minor units.`);
  }

  const overdueThreshold = Math.max(0, profile.maxOverdueDaysBeforeHold + profile.graceDays);
  if (exposure.overdueAmountMinor > 0 && exposure.maxDaysOverdue > overdueThreshold) {
    onHold = true;
    reasons.push(`Overdue invoice is ${exposure.maxDaysOverdue} days late (threshold ${overdueThreshold} days).`);
  }

  let status: CreditDecision['status'] = 'APPROVED';
  if (onHold) {
    status = 'HOLD';
  } else if (limit > 0 && utilizationPct >= warningThresholdPct) {
    status = 'WARNING';
    reasons.push(`Projected utilization reaches ${utilizationPct}% of credit limit.`);
  } else if (exposure.overdueAmountMinor > 0) {
    status = 'WARNING';
    reasons.push('Customer has overdue balance within grace window.');
  }

  return {
    customerId: profile.customerId,
    allowed: !onHold,
    status,
    totalExposureMinor,
    projectedExposureMinor,
    availableCreditMinor,
    utilizationPct,
    reasons,
    requiresOverride: onHold,
  };
}

export function computeCreditRiskScore(
  profile: CustomerCreditProfile,
  exposure: CreditExposureSnapshot,
  avgDaysLate: number,
  disputedInvoices: number,
): CreditRiskScore {
  const limit = Math.max(0, Math.trunc(profile.creditLimitMinor));
  const netExposure = Math.max(0, exposure.openInvoicesMinor + exposure.openOrdersMinor - exposure.unappliedCreditsMinor);
  const utilizationPct = limit > 0 ? safePct(netExposure, limit) : 0;

  let score = 100;
  if (profile.manualHold) score -= 35;
  if (utilizationPct > 100) score -= 25;
  else if (utilizationPct > 85) score -= 12;
  else if (utilizationPct > 70) score -= 5;

  const late = Math.max(0, avgDaysLate);
  if (late > 60) score -= 30;
  else if (late > 30) score -= 18;
  else if (late > 10) score -= 8;

  score -= Math.min(20, Math.max(0, Math.trunc(disputedInvoices)) * 5);
  score = Math.max(0, Math.min(100, Math.round(score)));

  let tier: CreditRiskScore['tier'] = 'D';
  if (score >= 85) tier = 'A';
  else if (score >= 70) tier = 'B';
  else if (score >= 50) tier = 'C';

  return {
    customerId: profile.customerId,
    customerName: profile.customerName,
    score,
    tier,
    avgDaysLate: Math.round(late * 10) / 10,
    disputedInvoices: Math.max(0, Math.trunc(disputedInvoices)),
    utilizationPct,
  };
}

export function computeDueDateFromTerms(issueDateIso: string, paymentTermsDays: number): string {
  const d = new Date(`${issueDateIso.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return issueDateIso;
  d.setUTCDate(d.getUTCDate() + Math.max(0, Math.trunc(paymentTermsDays)));
  return d.toISOString().slice(0, 10);
}

