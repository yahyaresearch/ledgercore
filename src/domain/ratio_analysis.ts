export interface RatioInput {
  currentAssetsMinor: number;
  inventoryMinor: number;
  currentLiabilitiesMinor: number;
  cashAndEquivalentsMinor: number;
  totalAssetsMinor: number;
  totalLiabilitiesMinor: number;
  totalEquityMinor: number;
  revenueMinor: number;
  cogsMinor: number;
  operatingProfitMinor: number;
  netProfitMinor: number;
  interestExpenseMinor: number;
  accountsReceivableMinor: number;
  accountsPayableMinor: number;
}

export interface RatioMetric {
  code: string;
  label: string;
  category: 'liquidity' | 'leverage' | 'profitability' | 'efficiency';
  value: number | null;
  unit: 'x' | '%' | 'days';
  benchmark: string;
  status: 'healthy' | 'watch' | 'risk' | 'na';
}

function safeDiv(num: number, den: number): number | null {
  if (!Number.isFinite(num) || !Number.isFinite(den) || den === 0) return null;
  return num / den;
}

function round2(n: number | null): number | null {
  if (n === null || !Number.isFinite(n)) return null;
  return Math.round(n * 100) / 100;
}

function classifyRange(val: number | null, goodMin: number, watchMin: number): 'healthy' | 'watch' | 'risk' | 'na' {
  if (val === null) return 'na';
  if (val >= goodMin) return 'healthy';
  if (val >= watchMin) return 'watch';
  return 'risk';
}

function classifyMax(val: number | null, goodMax: number, watchMax: number): 'healthy' | 'watch' | 'risk' | 'na' {
  if (val === null) return 'na';
  if (val <= goodMax) return 'healthy';
  if (val <= watchMax) return 'watch';
  return 'risk';
}

export function computeFinancialRatios(input: RatioInput): RatioMetric[] {
  const currentRatio = round2(safeDiv(input.currentAssetsMinor, input.currentLiabilitiesMinor));
  const quickRatio = round2(safeDiv(input.currentAssetsMinor - input.inventoryMinor, input.currentLiabilitiesMinor));
  const cashRatio = round2(safeDiv(input.cashAndEquivalentsMinor, input.currentLiabilitiesMinor));
  const debtToEquity = round2(safeDiv(input.totalLiabilitiesMinor, input.totalEquityMinor));
  const debtToAssets = round2(safeDiv(input.totalLiabilitiesMinor, input.totalAssetsMinor));
  const interestCoverage = round2(safeDiv(input.operatingProfitMinor, input.interestExpenseMinor));

  const grossProfitMinor = input.revenueMinor - input.cogsMinor;
  const grossMarginPct = round2(safeDiv(grossProfitMinor * 100, input.revenueMinor));
  const operatingMarginPct = round2(safeDiv(input.operatingProfitMinor * 100, input.revenueMinor));
  const netMarginPct = round2(safeDiv(input.netProfitMinor * 100, input.revenueMinor));
  const roaPct = round2(safeDiv(input.netProfitMinor * 100, input.totalAssetsMinor));
  const roePct = round2(safeDiv(input.netProfitMinor * 100, input.totalEquityMinor));

  const dso = round2(safeDiv(input.accountsReceivableMinor * 365, input.revenueMinor));
  const dio = round2(safeDiv(input.inventoryMinor * 365, input.cogsMinor));
  const dpo = round2(safeDiv(input.accountsPayableMinor * 365, input.cogsMinor));
  const ccc = dso !== null && dio !== null && dpo !== null ? round2(dso + dio - dpo) : null;

  return [
    { code: 'current_ratio', label: 'Current Ratio', category: 'liquidity', value: currentRatio, unit: 'x', benchmark: '>= 1.5x', status: classifyRange(currentRatio, 1.5, 1.0) },
    { code: 'quick_ratio', label: 'Quick Ratio', category: 'liquidity', value: quickRatio, unit: 'x', benchmark: '>= 1.0x', status: classifyRange(quickRatio, 1.0, 0.7) },
    { code: 'cash_ratio', label: 'Cash Ratio', category: 'liquidity', value: cashRatio, unit: 'x', benchmark: '>= 0.5x', status: classifyRange(cashRatio, 0.5, 0.2) },
    { code: 'debt_to_equity', label: 'Debt to Equity', category: 'leverage', value: debtToEquity, unit: 'x', benchmark: '<= 1.5x', status: classifyMax(debtToEquity, 1.5, 2.5) },
    { code: 'debt_to_assets', label: 'Debt to Assets', category: 'leverage', value: debtToAssets, unit: 'x', benchmark: '<= 0.6x', status: classifyMax(debtToAssets, 0.6, 0.8) },
    { code: 'interest_coverage', label: 'Interest Coverage', category: 'leverage', value: interestCoverage, unit: 'x', benchmark: '>= 3.0x', status: classifyRange(interestCoverage, 3.0, 1.5) },
    { code: 'gross_margin', label: 'Gross Margin', category: 'profitability', value: grossMarginPct, unit: '%', benchmark: '>= 30%', status: classifyRange(grossMarginPct, 30, 15) },
    { code: 'operating_margin', label: 'Operating Margin', category: 'profitability', value: operatingMarginPct, unit: '%', benchmark: '>= 15%', status: classifyRange(operatingMarginPct, 15, 5) },
    { code: 'net_margin', label: 'Net Margin', category: 'profitability', value: netMarginPct, unit: '%', benchmark: '>= 10%', status: classifyRange(netMarginPct, 10, 3) },
    { code: 'roa', label: 'Return on Assets', category: 'profitability', value: roaPct, unit: '%', benchmark: '>= 8%', status: classifyRange(roaPct, 8, 3) },
    { code: 'roe', label: 'Return on Equity', category: 'profitability', value: roePct, unit: '%', benchmark: '>= 12%', status: classifyRange(roePct, 12, 5) },
    { code: 'dso', label: 'Days Sales Outstanding', category: 'efficiency', value: dso, unit: 'days', benchmark: '<= 45d', status: classifyMax(dso, 45, 75) },
    { code: 'dio', label: 'Days Inventory Outstanding', category: 'efficiency', value: dio, unit: 'days', benchmark: '<= 60d', status: classifyMax(dio, 60, 90) },
    { code: 'dpo', label: 'Days Payable Outstanding', category: 'efficiency', value: dpo, unit: 'days', benchmark: '>= 30d', status: classifyRange(dpo, 30, 15) },
    { code: 'ccc', label: 'Cash Conversion Cycle', category: 'efficiency', value: ccc, unit: 'days', benchmark: '<= 60d', status: classifyMax(ccc, 60, 90) },
  ];
}

