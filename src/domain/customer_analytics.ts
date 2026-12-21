export interface CustomerCohortInput {
  customerId: string;
  customerName: string;
  signupMonth: string; // YYYY-MM
  monthlyRevenueMinor: number;
  monthlyCogsMinor: number;
  isActive: boolean;
  tenureMonths: number;
  acquisitionCostMinor: number;
}

export interface CustomerUnitEconomics {
  customerId: string;
  customerName: string;
  grossMarginMinor: number;
  grossMarginPct: number;
  ltvMinor: number;
  cacMinor: number;
  ltvToCacRatio: number;
  paybackMonths: number | null;
  tier: 'CHAMPION' | 'HEALTHY' | 'WATCH' | 'AT_RISK';
}

export interface SaasPortfolioMetrics {
  activeCustomers: number;
  mrrMinor: number;
  arrMinor: number;
  arpaMinor: number;
  totalLtvMinor: number;
  avgLtvToCac: number;
  customerRows: CustomerUnitEconomics[];
}

export function computeCustomerUnitEconomics(input: CustomerCohortInput, assumedChurnMonthlyBps = 250): CustomerUnitEconomics {
  const rev = Math.max(0, Math.trunc(input.monthlyRevenueMinor));
  const cogs = Math.max(0, Math.trunc(input.monthlyCogsMinor));
  const grossMarginMinor = rev - cogs;
  const grossMarginPct = rev > 0 ? Math.round((grossMarginMinor * 10000) / rev) / 100 : 0;
  const churn = Math.max(10, Math.min(5000, assumedChurnMonthlyBps)) / 10000;
  const ltvMinor = grossMarginMinor > 0 ? Math.round(grossMarginMinor / churn) : 0;
  const cacMinor = Math.max(0, Math.trunc(input.acquisitionCostMinor));
  const ltvToCacRatio = cacMinor > 0 ? Math.round((ltvMinor * 100) / cacMinor) / 100 : ltvMinor > 0 ? 99 : 0;
  const paybackMonths = grossMarginMinor > 0 && cacMinor > 0 ? Math.round((cacMinor * 10) / grossMarginMinor) / 10 : null;

  let tier: CustomerUnitEconomics['tier'] = 'AT_RISK';
  if (!input.isActive) tier = 'AT_RISK';
  else if (ltvToCacRatio >= 4 && grossMarginPct >= 60) tier = 'CHAMPION';
  else if (ltvToCacRatio >= 3) tier = 'HEALTHY';
  else if (ltvToCacRatio >= 1.5) tier = 'WATCH';

  return {
    customerId: input.customerId,
    customerName: input.customerName,
    grossMarginMinor,
    grossMarginPct,
    ltvMinor,
    cacMinor,
    ltvToCacRatio,
    paybackMonths,
    tier,
  };
}

export function computePortfolioSaasMetrics(customers: CustomerCohortInput[], churnMonthlyBps = 250): SaasPortfolioMetrics {
  const customerRows = customers.map((c) => computeCustomerUnitEconomics(c, churnMonthlyBps));
  const active = customers.filter((c) => c.isActive);
  const mrrMinor = active.reduce((s, c) => s + Math.max(0, Math.trunc(c.monthlyRevenueMinor)), 0);
  const arrMinor = mrrMinor * 12;
  const arpaMinor = active.length > 0 ? Math.round(mrrMinor / active.length) : 0;
  const totalLtvMinor = customerRows.reduce((s, r) => s + r.ltvMinor, 0);
  const avgLtvToCac =
    customerRows.length > 0
      ? Math.round((customerRows.reduce((s, r) => s + r.ltvToCacRatio, 0) * 100) / customerRows.length) / 100
      : 0;

  return {
    activeCustomers: active.length,
    mrrMinor,
    arrMinor,
    arpaMinor,
    totalLtvMinor,
    avgLtvToCac,
    customerRows,
  };
}

