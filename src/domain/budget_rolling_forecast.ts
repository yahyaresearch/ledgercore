export interface RollingForecastDriver {
  scenario: 'BASE' | 'UPSIDE' | 'DOWNSIDE';
  startMonth: string; // YYYY-MM
  horizonMonths: number;
  startingMonthlyRevenueMinor: number;
  revenueGrowthMonthlyBps: number;
  grossMarginBps: number;
  monthlyPayrollMinor: number;
  payrollStepUpMonth?: number; // 1-indexed month
  payrollStepUpMinor?: number;
  monthlyOpexMinor: number;
  opexInflationAnnualBps: number;
}

export interface RollingPnlMonth {
  month: string;
  revenueMinor: number;
  cogsMinor: number;
  grossProfitMinor: number;
  payrollMinor: number;
  opexMinor: number;
  ebitdaMinor: number;
  ebitdaMarginPct: number;
}

export interface VarianceDecomposition {
  budgetRevenueMinor: number;
  actualRevenueMinor: number;
  totalVarianceMinor: number;
  volumeVarianceMinor: number;
  priceVarianceMinor: number;
  favorable: boolean;
}

function advanceYm(ym: string, offset: number): string {
  const parts = ym.split('-');
  const y = Number(parts[0]) || 2026;
  const m = Number(parts[1]) || 1;
  const d = new Date(Date.UTC(y, m - 1 + offset, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function buildRollingPnlForecast(driver: RollingForecastDriver): RollingPnlMonth[] {
  const horizon = Math.max(1, Math.min(36, Math.trunc(driver.horizonMonths)));
  const rows: RollingPnlMonth[] = [];
  let revenue = Math.max(0, Math.trunc(driver.startingMonthlyRevenueMinor));
  let payroll = Math.max(0, Math.trunc(driver.monthlyPayrollMinor));
  let opex = Math.max(0, Math.trunc(driver.monthlyOpexMinor));
  const monthlyInflationBps = Math.round(driver.opexInflationAnnualBps / 12);

  for (let i = 0; i < horizon; i += 1) {
    if (i > 0) {
      revenue = Math.round((revenue * (10000 + driver.revenueGrowthMonthlyBps)) / 10000);
      opex = Math.round((opex * (10000 + monthlyInflationBps)) / 10000);
    }
    if (driver.payrollStepUpMonth && i + 1 === driver.payrollStepUpMonth) {
      payroll += Math.max(0, Math.trunc(driver.payrollStepUpMinor ?? 0));
    }

    const grossProfitMinor = Math.round((revenue * Math.max(0, Math.min(10000, driver.grossMarginBps))) / 10000);
    const cogsMinor = revenue - grossProfitMinor;
    const ebitdaMinor = grossProfitMinor - payroll - opex;
    const ebitdaMarginPct = revenue > 0 ? Math.round((ebitdaMinor * 10000) / revenue) / 100 : 0;

    rows.push({
      month: advanceYm(driver.startMonth, i),
      revenueMinor: revenue,
      cogsMinor,
      grossProfitMinor,
      payrollMinor: payroll,
      opexMinor: opex,
      ebitdaMinor,
      ebitdaMarginPct,
    });
  }
  return rows;
}

export function compareScenarios(base: RollingForecastDriver): {
  baseTotalRevenueMinor: number;
  baseTotalEbitdaMinor: number;
  upsideTotalRevenueMinor: number;
  upsideTotalEbitdaMinor: number;
  downsideTotalRevenueMinor: number;
  downsideTotalEbitdaMinor: number;
} {
  const baseRows = buildRollingPnlForecast({ ...base, scenario: 'BASE' });
  const upsideRows = buildRollingPnlForecast({
    ...base,
    scenario: 'UPSIDE',
    revenueGrowthMonthlyBps: base.revenueGrowthMonthlyBps + 250,
    grossMarginBps: Math.min(9500, base.grossMarginBps + 200),
  });
  const downsideRows = buildRollingPnlForecast({
    ...base,
    scenario: 'DOWNSIDE',
    revenueGrowthMonthlyBps: base.revenueGrowthMonthlyBps - 250,
    grossMarginBps: Math.max(500, base.grossMarginBps - 300),
  });

  const sum = (arr: RollingPnlMonth[], key: 'revenueMinor' | 'ebitdaMinor') =>
    arr.reduce((s, r) => s + r[key], 0);

  return {
    baseTotalRevenueMinor: sum(baseRows, 'revenueMinor'),
    baseTotalEbitdaMinor: sum(baseRows, 'ebitdaMinor'),
    upsideTotalRevenueMinor: sum(upsideRows, 'revenueMinor'),
    upsideTotalEbitdaMinor: sum(upsideRows, 'ebitdaMinor'),
    downsideTotalRevenueMinor: sum(downsideRows, 'revenueMinor'),
    downsideTotalEbitdaMinor: sum(downsideRows, 'ebitdaMinor'),
  };
}

export function decomposePriceVolumeVariance(params: {
  budgetQty: number;
  actualQty: number;
  budgetUnitPriceMinor: number;
  actualUnitPriceMinor: number;
}): VarianceDecomposition {
  const budgetRevenueMinor = Math.round(params.budgetQty * params.budgetUnitPriceMinor);
  const actualRevenueMinor = Math.round(params.actualQty * params.actualUnitPriceMinor);
  const volumeVarianceMinor = Math.round((params.actualQty - params.budgetQty) * params.budgetUnitPriceMinor);
  const priceVarianceMinor = Math.round((params.actualUnitPriceMinor - params.budgetUnitPriceMinor) * params.actualQty);
  const totalVarianceMinor = actualRevenueMinor - budgetRevenueMinor;

  return {
    budgetRevenueMinor,
    actualRevenueMinor,
    totalVarianceMinor,
    volumeVarianceMinor,
    priceVarianceMinor,
    favorable: totalVarianceMinor >= 0,
  };
}

