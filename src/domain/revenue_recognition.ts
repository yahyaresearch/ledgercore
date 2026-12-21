export type RecognitionPattern = 'POINT_IN_TIME' | 'OVER_TIME_STRAIGHT_LINE' | 'OVER_TIME_MILESTONE' | 'OVER_TIME_COST_TO_COST';

export interface PerformanceObligation {
  id: string;
  description: string;
  standaloneSellingPriceMinor: number;
  pattern: RecognitionPattern;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  milestones?: Array<{ id: string; label: string; pctBps: number; completedDate: string | null }>;
  totalEstimatedCostMinor?: number;
  costIncurredMinor?: number;
  deliveredDate?: string | null;
}

export interface RevenueContract {
  id: string;
  contractNumber: string;
  customerId: string;
  transactionPriceMinor: number;
  variableConsiderationMinor?: number;
  variableConstrainedPctBps?: number; // 0-10000 constraint probability
  obligations: PerformanceObligation[];
}

export interface AllocatedObligation {
  obligationId: string;
  description: string;
  sspMinor: number;
  allocationShareBps: number;
  allocatedPriceMinor: number;
  pattern: RecognitionPattern;
}

export interface MonthlyRevenueScheduleLine {
  obligationId: string;
  periodMonth: string; // YYYY-MM
  recognizedMinor: number;
  cumulativeRecognizedMinor: number;
  remainingDeferredMinor: number;
}

export interface ContractPositionSummary {
  contractId: string;
  effectiveTransactionPriceMinor: number;
  totalAllocatedMinor: number;
  totalRecognizedToDateMinor: number;
  totalBilledToDateMinor: number;
  contractAssetUnbilledMinor: number; // Recognized > Billed
  contractLiabilityDeferredMinor: number; // Billed > Recognized
}

export interface ModificationAdjustment {
  mode: 'PROSPECTIVE' | 'CUMULATIVE_CATCH_UP';
  previousPriceMinor: number;
  revisedPriceMinor: number;
  recognizedBeforeMinor: number;
  remainingBeforeMinor: number;
  catchUpAdjustmentMinor: number;
  revisedRemainingMinor: number;
}

function parseUtc(iso: string): Date {
  return new Date(`${iso.slice(0, 10)}T00:00:00Z`);
}

function formatUtc(d: Date): string {
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}

function daysInclusive(aIso: string, bIso: string): number {
  const a = parseUtc(aIso).getTime();
  const b = parseUtc(bIso).getTime();
  if (!Number.isFinite(a) || !Number.isFinite(b) || b < a) return 0;
  return Math.floor((b - a) / 86400000) + 1;
}

export function computeEffectiveTransactionPrice(contract: RevenueContract): number {
  const base = Math.max(0, Math.trunc(contract.transactionPriceMinor));
  const variable = Math.max(0, Math.trunc(contract.variableConsiderationMinor ?? 0));
  const constraintBps = Math.max(0, Math.min(10000, contract.variableConstrainedPctBps ?? 10000));
  const constrainedVar = Math.round((variable * constraintBps) / 10000);
  return base + constrainedVar;
}

export function allocateTransactionPriceBySsp(contract: RevenueContract): AllocatedObligation[] {
  const effectivePrice = computeEffectiveTransactionPrice(contract);
  const obs = contract.obligations;
  if (obs.length === 0) return [];

  const totalSsp = obs.reduce((s, o) => s + Math.max(0, Math.trunc(o.standaloneSellingPriceMinor)), 0);
  if (totalSsp <= 0) {
    const equal = Math.floor(effectivePrice / obs.length);
    let used = 0;
    return obs.map((o, i) => {
      const price = i === obs.length - 1 ? effectivePrice - used : equal;
      used += price;
      return {
        obligationId: o.id,
        description: o.description,
        sspMinor: 0,
        allocationShareBps: Math.round(10000 / obs.length),
        allocatedPriceMinor: price,
        pattern: o.pattern,
      };
    });
  }

  let allocatedSum = 0;
  return obs.map((o, idx) => {
    const ssp = Math.max(0, Math.trunc(o.standaloneSellingPriceMinor));
    const isLast = idx === obs.length - 1;
    // Last obligation absorbs integer rounding remainder so sum equals transaction price.
    const allocatedPriceMinor = isLast
      ? effectivePrice - allocatedSum
      : Math.round((effectivePrice * ssp) / totalSsp);
    allocatedSum += allocatedPriceMinor;
    return {
      obligationId: o.id,
      description: o.description,
      sspMinor: ssp,
      allocationShareBps: Math.round((ssp * 10000) / totalSsp),
      allocatedPriceMinor,
      pattern: o.pattern,
    };
  });
}

export function buildObligationRevenueSchedule(
  obligation: PerformanceObligation,
  allocatedPriceMinor: number,
): MonthlyRevenueScheduleLine[] {
  const total = Math.max(0, Math.trunc(allocatedPriceMinor));
  if (total === 0) return [];

  if (obligation.pattern === 'POINT_IN_TIME') {
    if (!obligation.deliveredDate) return [];
    const ym = obligation.deliveredDate.slice(0, 7);
    return [{ obligationId: obligation.id, periodMonth: ym, recognizedMinor: total, cumulativeRecognizedMinor: total, remainingDeferredMinor: 0 }];
  }

  if (obligation.pattern === 'OVER_TIME_MILESTONE') {
    const ms = obligation.milestones ?? [];
    const byMonth = new Map<string, number>();
    for (const m of ms) {
      if (!m.completedDate) continue;
      const ym = m.completedDate.slice(0, 7);
      const amt = Math.round((total * Math.max(0, Math.min(10000, m.pctBps))) / 10000);
      byMonth.set(ym, (byMonth.get(ym) ?? 0) + amt);
    }
    const out: MonthlyRevenueScheduleLine[] = [];
    let cum = 0;
    for (const [ym, raw] of [...byMonth.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
      const recognized = Math.min(raw, total - cum);
      cum += recognized;
      out.push({ obligationId: obligation.id, periodMonth: ym, recognizedMinor: recognized, cumulativeRecognizedMinor: cum, remainingDeferredMinor: total - cum });
    }
    return out;
  }

  if (obligation.pattern === 'OVER_TIME_COST_TO_COST') {
    const est = Math.max(0, Math.trunc(obligation.totalEstimatedCostMinor ?? 0));
    const inc = Math.max(0, Math.trunc(obligation.costIncurredMinor ?? 0));
    if (est <= 0) return [];
    const pct = Math.min(1, inc / est);
    const recognized = Math.round(total * pct);
    const ym = obligation.endDate.slice(0, 7);
    return [{ obligationId: obligation.id, periodMonth: ym, recognizedMinor: recognized, cumulativeRecognizedMinor: recognized, remainingDeferredMinor: total - recognized }];
  }

  // OVER_TIME_STRAIGHT_LINE daily pro-rata
  const totalDays = daysInclusive(obligation.startDate, obligation.endDate);
  if (totalDays <= 0) return [];
  const start = parseUtc(obligation.startDate);
  const end = parseUtc(obligation.endDate);
  const segments: Array<{ ym: string; days: number }> = [];
  let cursor = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), 1));
  while (cursor <= end) {
    const y = cursor.getUTCFullYear();
    const m = cursor.getUTCMonth();
    const mStart = new Date(Date.UTC(y, m, 1));
    const mEnd = new Date(Date.UTC(y, m + 1, 0));
    const eStart = start > mStart ? start : mStart;
    const eEnd = end < mEnd ? end : mEnd;
    const days = daysInclusive(formatUtc(eStart), formatUtc(eEnd));
    if (days > 0) segments.push({ ym: `${y}-${String(m + 1).padStart(2, '0')}`, days });
    cursor = new Date(Date.UTC(y, m + 1, 1));
  }

  let cum = 0;
  return segments.map((seg, i) => {
    const isLast = i === segments.length - 1;
    const recognized = isLast ? total - cum : Math.round((total * seg.days) / totalDays);
    cum += recognized;
    return {
      obligationId: obligation.id,
      periodMonth: seg.ym,
      recognizedMinor: recognized,
      cumulativeRecognizedMinor: cum,
      remainingDeferredMinor: total - cum,
    };
  });
}

export function computeContractPosition(
  contract: RevenueContract,
  recognizedToDateMinor: number,
  billedToDateMinor: number,
): ContractPositionSummary {
  const effective = computeEffectiveTransactionPrice(contract);
  const alloc = allocateTransactionPriceBySsp(contract);
  const totalAllocatedMinor = alloc.reduce((s, a) => s + a.allocatedPriceMinor, 0);
  const recognized = Math.max(0, Math.trunc(recognizedToDateMinor));
  const billed = Math.max(0, Math.trunc(billedToDateMinor));
  const net = recognized - billed;

  return {
    contractId: contract.id,
    effectiveTransactionPriceMinor: effective,
    totalAllocatedMinor,
    totalRecognizedToDateMinor: recognized,
    totalBilledToDateMinor: billed,
    contractAssetUnbilledMinor: net > 0 ? net : 0,
    contractLiabilityDeferredMinor: net < 0 ? Math.abs(net) : 0,
  };
}

export function computeContractModification(
  mode: ModificationAdjustment['mode'],
  previousPriceMinor: number,
  revisedPriceMinor: number,
  recognizedBeforeMinor: number,
  newPercentCompleteBps: number,
): ModificationAdjustment {
  const prev = Math.max(0, Math.trunc(previousPriceMinor));
  const revised = Math.max(0, Math.trunc(revisedPriceMinor));
  const recognized = Math.max(0, Math.trunc(recognizedBeforeMinor));
  const remainingBeforeMinor = Math.max(0, prev - recognized);

  if (mode === 'PROSPECTIVE') {
    return {
      mode,
      previousPriceMinor: prev,
      revisedPriceMinor: revised,
      recognizedBeforeMinor: recognized,
      remainingBeforeMinor,
      catchUpAdjustmentMinor: 0,
      revisedRemainingMinor: Math.max(0, revised - recognized),
    };
  }

  const pct = Math.max(0, Math.min(10000, newPercentCompleteBps));
  const targetRecognized = Math.round((revised * pct) / 10000);
  const catchUpAdjustmentMinor = targetRecognized - recognized;
  return {
    mode,
    previousPriceMinor: prev,
    revisedPriceMinor: revised,
    recognizedBeforeMinor: recognized,
    remainingBeforeMinor,
    catchUpAdjustmentMinor,
    revisedRemainingMinor: Math.max(0, revised - targetRecognized),
  };
}

