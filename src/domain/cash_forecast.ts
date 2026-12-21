export interface ForecastMonth {
  month: string;
  openingCashMinor: number;
  inflowsMinor: number;
  outflowsMinor: number;
  netChangeMinor: number;
  closingCashMinor: number;
  belowSafetyBuffer: boolean;
}

export interface CashForecastParams {
  startMonth: string; // YYYY-MM
  months: number;
  openingCashMinor: number;
  monthlyRecurringRevenueMinor: number;
  revenueGrowthBps: number; // basis points per month (100 = 1%)
  monthlyFixedExpenseMinor: number;
  variableExpenseRatioBps: number; // of inflows
  safetyBufferMinor: number;
  scheduledInflows?: Record<string, number>;
  scheduledOutflows?: Record<string, number>;
}

function advanceMonth(ym: string, offset: number): string {
  const parts = ym.split('-');
  const y = Number(parts[0]) || 2026;
  const m = Number(parts[1]) || 1;
  const d = new Date(Date.UTC(y, m - 1 + offset, 1));
  const yy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  return `${yy}-${mm}`;
}

export function buildCashForecast(params: CashForecastParams): ForecastMonth[] {
  const count = Math.max(1, Math.min(60, Math.floor(params.months)));
  const rows: ForecastMonth[] = [];
  let runningCash = Math.trunc(params.openingCashMinor);
  let recurringIn = Math.trunc(params.monthlyRecurringRevenueMinor);
  const scheduledIn = params.scheduledInflows ?? {};
  const scheduledOut = params.scheduledOutflows ?? {};

  for (let i = 0; i < count; i += 1) {
    const month = advanceMonth(params.startMonth, i);
    if (i > 0 && params.revenueGrowthBps !== 0) {
      recurringIn = Math.round((recurringIn * (10000 + params.revenueGrowthBps)) / 10000);
    }
    const extraIn = Math.trunc(scheduledIn[month] ?? 0);
    const inflowsMinor = recurringIn + extraIn;
    const variableOut = Math.round((inflowsMinor * params.variableExpenseRatioBps) / 10000);
    const extraOut = Math.trunc(scheduledOut[month] ?? 0);
    const outflowsMinor = Math.trunc(params.monthlyFixedExpenseMinor) + variableOut + extraOut;
    const netChangeMinor = inflowsMinor - outflowsMinor;
    const closingCashMinor = runningCash + netChangeMinor;

    rows.push({
      month,
      openingCashMinor: runningCash,
      inflowsMinor,
      outflowsMinor,
      netChangeMinor,
      closingCashMinor,
      belowSafetyBuffer: closingCashMinor < params.safetyBufferMinor,
    });
    runningCash = closingCashMinor;
  }

  return rows;
}

export function summarizeCashRunway(forecast: ForecastMonth[]): {
  lowestCashMinor: number;
  lowestMonth: string;
  breachMonths: string[];
  runwayMonths: number | null;
} {
  if (forecast.length === 0) {
    return { lowestCashMinor: 0, lowestMonth: '', breachMonths: [], runwayMonths: null };
  }
  let lowest = forecast[0].closingCashMinor;
  let lowestMonth = forecast[0].month;
  const breachMonths: string[] = [];
  let runwayMonths: number | null = null;

  for (let i = 0; i < forecast.length; i += 1) {
    const f = forecast[i];
    if (f.closingCashMinor < lowest) {
      lowest = f.closingCashMinor;
      lowestMonth = f.month;
    }
    if (f.belowSafetyBuffer) {
      breachMonths.push(f.month);
    }
    if (runwayMonths === null && f.closingCashMinor <= 0) {
      runwayMonths = i + 1;
    }
  }

  return { lowestCashMinor: lowest, lowestMonth, breachMonths, runwayMonths };
}

