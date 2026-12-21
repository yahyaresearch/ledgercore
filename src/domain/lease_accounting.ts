export interface LeaseContractInput {
  id: string;
  leaseName: string;
  lessorName: string;
  commencementDate: string; // YYYY-MM-DD
  termMonths: number;
  monthlyPaymentMinor: number;
  paymentTiming: 'ARREARS' | 'ADVANCE';
  annualDiscountRateBps: number; // incremental borrowing rate, e.g. 900 = 9%
  initialDirectCostsMinor?: number;
  prepaidLeaseMinor?: number;
  leaseIncentivesMinor?: number;
  restorationProvisionMinor?: number;
  isShortTermExempt?: boolean;
  isLowValueExempt?: boolean;
}

export interface LeaseScheduleRow {
  periodNo: number;
  periodMonth: string; // YYYY-MM
  openingLiabilityMinor: number;
  paymentMinor: number;
  interestMinor: number;
  principalMinor: number;
  closingLiabilityMinor: number;
  rouOpeningMinor: number;
  rouDepreciationMinor: number;
  rouClosingMinor: number;
  totalExpenseMinor: number;
}

export interface LeaseValuationSummary {
  leaseId: string;
  exempt: boolean;
  exemptionReason: string | null;
  presentValueLiabilityMinor: number;
  initialRouAssetMinor: number;
  totalUndiscountedPaymentsMinor: number;
  totalFinanceCostMinor: number;
  schedule: LeaseScheduleRow[];
}

export interface LeaseMaturityAnalysis {
  within1YearMinor: number;
  years2To5Minor: number;
  after5YearsMinor: number;
  totalUndiscountedMinor: number;
  presentValueMinor: number;
  imputedInterestMinor: number;
}

function addMonthsYm(startIso: string, offset: number): string {
  const parts = startIso.slice(0, 10).split('-');
  const y = Number(parts[0]) || 2026;
  const m = Number(parts[1]) || 1;
  const d = new Date(Date.UTC(y, m - 1 + offset, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function computeLeasePresentValue(
  monthlyPaymentMinor: number,
  termMonths: number,
  annualDiscountRateBps: number,
  paymentTiming: 'ARREARS' | 'ADVANCE',
): number {
  const pmt = Math.max(0, Math.trunc(monthlyPaymentMinor));
  const n = Math.max(0, Math.trunc(termMonths));
  if (pmt === 0 || n === 0) return 0;

  const r = Math.max(0, annualDiscountRateBps) / 10000 / 12;
  if (r === 0) return pmt * n;

  const factor = (1 - Math.pow(1 + r, -n)) / r;
  const pv = paymentTiming === 'ADVANCE' ? pmt * factor * (1 + r) : pmt * factor;
  return Math.round(pv);
}

export function buildLeaseAmortization(input: LeaseContractInput): LeaseValuationSummary {
  const n = Math.max(0, Math.trunc(input.termMonths));
  const pmt = Math.max(0, Math.trunc(input.monthlyPaymentMinor));
  const totalUndiscounted = pmt * n;

  if (input.isShortTermExempt || input.isLowValueExempt || n <= 12 && input.isShortTermExempt !== false && false) {
    return {
      leaseId: input.id,
      exempt: true,
      exemptionReason: input.isShortTermExempt ? 'Short-term lease exemption (<= 12 months)' : 'Low-value asset exemption',
      presentValueLiabilityMinor: 0,
      initialRouAssetMinor: 0,
      totalUndiscountedPaymentsMinor: totalUndiscounted,
      totalFinanceCostMinor: 0,
      schedule: [],
    };
  }

  const pvLiability = computeLeasePresentValue(pmt, n, input.annualDiscountRateBps, input.paymentTiming);
  const idc = Math.max(0, Math.trunc(input.initialDirectCostsMinor ?? 0));
  const prepaid = Math.max(0, Math.trunc(input.prepaidLeaseMinor ?? 0));
  const incentives = Math.max(0, Math.trunc(input.leaseIncentivesMinor ?? 0));
  const restoration = Math.max(0, Math.trunc(input.restorationProvisionMinor ?? 0));

  const initialRouAssetMinor = Math.max(0, pvLiability + idc + prepaid + restoration - incentives);
  const monthlyRate = Math.max(0, input.annualDiscountRateBps) / 10000 / 12;
  const baseRouDep = n > 0 ? Math.floor(initialRouAssetMinor / n) : 0;

  const schedule: LeaseScheduleRow[] = [];
  let liability = pvLiability;
  let rou = initialRouAssetMinor;
  let totalInterest = 0;

  for (let i = 1; i <= n; i += 1) {
    const isLast = i === n;
    const openingLiab = liability;
    let interest = 0;
    let principal = 0;
    let closingLiab = 0;

    if (input.paymentTiming === 'ADVANCE') {
      const afterPayment = Math.max(0, openingLiab - pmt);
      interest = isLast ? 0 : Math.round(afterPayment * monthlyRate);
      principal = Math.min(openingLiab, pmt - (i === 1 ? 0 : 0));
      closingLiab = isLast ? 0 : Math.max(0, afterPayment + interest);
      principal = openingLiab - closingLiab;
    } else {
      interest = isLast ? Math.max(0, pmt - openingLiab) : Math.round(openingLiab * monthlyRate);
      principal = Math.max(0, pmt - interest);
      closingLiab = isLast ? 0 : Math.max(0, openingLiab - principal);
    }

    const rouDep = isLast ? rou : baseRouDep;
    const rouClosing = Math.max(0, rou - rouDep);
    totalInterest += interest;

    schedule.push({
      periodNo: i,
      periodMonth: addMonthsYm(input.commencementDate, i - 1),
      openingLiabilityMinor: openingLiab,
      paymentMinor: pmt,
      interestMinor: interest,
      principalMinor: principal,
      closingLiabilityMinor: closingLiab,
      rouOpeningMinor: rou,
      rouDepreciationMinor: rouDep,
      rouClosingMinor: rouClosing,
      totalExpenseMinor: interest + rouDep,
    });

    liability = closingLiab;
    rou = rouClosing;
  }

  return {
    leaseId: input.id,
    exempt: false,
    exemptionReason: null,
    presentValueLiabilityMinor: pvLiability,
    initialRouAssetMinor,
    totalUndiscountedPaymentsMinor: totalUndiscounted,
    totalFinanceCostMinor: totalInterest,
    schedule,
  };
}

export function buildLeaseMaturityAnalysis(summary: LeaseValuationSummary): LeaseMaturityAnalysis {
  let within1YearMinor = 0;
  let years2To5Minor = 0;
  let after5YearsMinor = 0;

  for (const row of summary.schedule) {
    if (row.periodNo <= 12) within1YearMinor += row.paymentMinor;
    else if (row.periodNo <= 60) years2To5Minor += row.paymentMinor;
    else after5YearsMinor += row.paymentMinor;
  }

  const totalUndiscountedMinor = within1YearMinor + years2To5Minor + after5YearsMinor;
  return {
    within1YearMinor,
    years2To5Minor,
    after5YearsMinor,
    totalUndiscountedMinor,
    presentValueMinor: summary.presentValueLiabilityMinor,
    imputedInterestMinor: Math.max(0, totalUndiscountedMinor - summary.presentValueLiabilityMinor),
  };
}

