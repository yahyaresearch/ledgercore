export interface StockBatchLot {
  batchId: string;
  sku: string;
  warehouseId: string;
  qtyAvailable: number;
  unitCostMinor: number;
  expiryDate: string | null; // YYYY-MM-DD
  receivedDate: string;
}

export interface FefoAllocationLine {
  batchId: string;
  qtyAllocated: number;
  unitCostMinor: number;
  totalCostMinor: number;
  expiryDate: string | null;
}

export interface AbcItemInput {
  sku: string;
  annualConsumptionValueMinor: number;
  demandStdDevPct: number; // e.g. 15 = 15% CV for XYZ classification
}

export interface AbcXyzResult {
  sku: string;
  annualValueMinor: number;
  cumulativeSharePct: number;
  abcClass: 'A' | 'B' | 'C';
  xyzClass: 'X' | 'Y' | 'Z';
  matrixCell: string;
}

export interface LandedCostLineInput {
  sku: string;
  qty: number;
  baseValueMinor: number;
  weightKg: number;
}

export interface LandedCostAllocationRow {
  sku: string;
  qty: number;
  baseValueMinor: number;
  allocatedChargeMinor: number;
  totalLandedValueMinor: number;
  landedUnitCostMinor: number;
}

export function computeEoq(annualDemandUnits: number, orderingCostMinor: number, annualHoldingCostPerUnitMinor: number): number {
  const d = Math.max(0, annualDemandUnits);
  const s = Math.max(0, orderingCostMinor);
  const h = Math.max(0, annualHoldingCostPerUnitMinor);
  if (d === 0 || s === 0 || h === 0) return 0;
  return Math.ceil(Math.sqrt((2 * d * s) / h));
}

export function computeReorderPoint(params: {
  avgDailyDemand: number;
  leadTimeDays: number;
  maxDailyDemand: number;
  maxLeadTimeDays: number;
}): { safetyStockUnits: number; reorderPointUnits: number } {
  const avg = Math.max(0, params.avgDailyDemand);
  const lt = Math.max(0, params.leadTimeDays);
  const maxD = Math.max(avg, params.maxDailyDemand);
  const maxLt = Math.max(lt, params.maxLeadTimeDays);
  const safety = Math.ceil(maxD * maxLt - avg * lt);
  return {
    safetyStockUnits: safety,
    reorderPointUnits: Math.ceil(avg * lt + safety),
  };
}

export function allocateFefoBatches(
  batches: StockBatchLot[],
  requiredQty: number,
  asOfDate: string,
): { allocated: FefoAllocationLine[]; shortfallQty: number; totalCostMinor: number } {
  const eligible = batches
    .filter((b) => b.qtyAvailable > 0 && (!b.expiryDate || b.expiryDate >= asOfDate))
    .sort((a, b) => {
      if (a.expiryDate && b.expiryDate) {
        const cmp = a.expiryDate.localeCompare(b.expiryDate);
        if (cmp !== 0) return cmp;
      } else if (a.expiryDate) {
        return -1;
      } else if (b.expiryDate) {
        return 1;
      }
      return a.receivedDate.localeCompare(b.receivedDate);
    });

  let remaining = Math.max(0, requiredQty);
  const allocated: FefoAllocationLine[] = [];
  let totalCostMinor = 0;

  for (const batch of eligible) {
    if (remaining <= 0) break;
    const take = Math.min(batch.qtyAvailable, remaining);
    const cost = Math.round(take * Math.max(0, batch.unitCostMinor));
    allocated.push({
      batchId: batch.batchId,
      qtyAllocated: take,
      unitCostMinor: batch.unitCostMinor,
      totalCostMinor: cost,
      expiryDate: batch.expiryDate,
    });
    totalCostMinor += cost;
    remaining -= take;
  }

  return { allocated, shortfallQty: remaining, totalCostMinor };
}

export function classifyAbcXyz(items: AbcItemInput[]): AbcXyzResult[] {
  const sorted = [...items].sort((a, b) => b.annualConsumptionValueMinor - a.annualConsumptionValueMinor);
  const grandTotal = sorted.reduce((s, i) => s + Math.max(0, i.annualConsumptionValueMinor), 0);
  let cumulative = 0;

  return sorted.map((item) => {
    const val = Math.max(0, item.annualConsumptionValueMinor);
    cumulative += val;
    const sharePct = grandTotal > 0 ? Math.round((cumulative * 10000) / grandTotal) / 100 : 100;
    const abcClass: 'A' | 'B' | 'C' = sharePct <= 70 ? 'A' : sharePct <= 90 ? 'B' : 'C';
    const cv = Math.max(0, item.demandStdDevPct);
    const xyzClass: 'X' | 'Y' | 'Z' = cv <= 20 ? 'X' : cv <= 50 ? 'Y' : 'Z';
    return {
      sku: item.sku,
      annualValueMinor: val,
      cumulativeSharePct: sharePct,
      abcClass,
      xyzClass,
      matrixCell: `${abcClass}${xyzClass}`,
    };
  });
}

export function allocateLandedCosts(
  lines: LandedCostLineInput[],
  totalChargeMinor: number,
  method: 'BY_VALUE' | 'BY_QTY' | 'BY_WEIGHT',
): LandedCostAllocationRow[] {
  const charge = Math.max(0, Math.trunc(totalChargeMinor));
  if (lines.length === 0) return [];

  const basis = lines.map((l) => {
    if (method === 'BY_QTY') return Math.max(0, l.qty);
    if (method === 'BY_WEIGHT') return Math.max(0, l.weightKg);
    return Math.max(0, l.baseValueMinor);
  });
  const totalBasis = basis.reduce((s, b) => s + b, 0);
  let allocatedSum = 0;

  return lines.map((line, i) => {
    const isLast = i === lines.length - 1;
    const share = isLast
      ? charge - allocatedSum
      : totalBasis > 0
        ? Math.round((charge * basis[i]) / totalBasis)
        : 0;
    allocatedSum += share;
    const totalLandedValueMinor = Math.trunc(line.baseValueMinor) + share;
    const landedUnitCostMinor = line.qty > 0 ? Math.round(totalLandedValueMinor / line.qty) : 0;
    return {
      sku: line.sku,
      qty: line.qty,
      baseValueMinor: Math.trunc(line.baseValueMinor),
      allocatedChargeMinor: share,
      totalLandedValueMinor,
      landedUnitCostMinor,
    };
  });
}

export function computeCycleCountVariance(
  items: Array<{ sku: string; systemQty: number; countedQty: number; unitCostMinor: number }>,
): {
  totalVarianceValueMinor: number;
  rows: Array<{ sku: string; systemQty: number; countedQty: number; qtyVariance: number; valueVarianceMinor: number; status: 'MATCH' | 'SHORTAGE' | 'SURPLUS' }>;
} {
  let totalVarianceValueMinor = 0;
  const rows = items.map((item) => {
    const qtyVariance = item.countedQty - item.systemQty;
    const valueVarianceMinor = Math.round(qtyVariance * Math.max(0, item.unitCostMinor));
    totalVarianceValueMinor += valueVarianceMinor;
    const status: 'MATCH' | 'SHORTAGE' | 'SURPLUS' = qtyVariance === 0 ? 'MATCH' : qtyVariance < 0 ? 'SHORTAGE' : 'SURPLUS';
    return {
      sku: item.sku,
      systemQty: item.systemQty,
      countedQty: item.countedQty,
      qtyVariance,
      valueVarianceMinor,
      status,
    };
  });
  return { totalVarianceValueMinor, rows };
}

