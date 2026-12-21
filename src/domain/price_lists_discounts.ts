export interface PriceTierSlab {
  minQty: number;
  unitPriceMinor: number;
}

export interface PriceListItem {
  sku: string;
  baseUnitPriceMinor: number;
  minAllowedUnitPriceMinor: number;
  costUnitMinor: number;
  slabs: PriceTierSlab[];
}

export interface PriceList {
  id: string;
  name: string;
  customerGroup: string | null; // null = default list
  currency: string;
  validFrom: string; // YYYY-MM-DD
  validTo: string | null;
  active: boolean;
  items: PriceListItem[];
}

export interface DiscountRule {
  id: string;
  name: string;
  scope: 'LINE' | 'ORDER';
  sku: string | null;
  customerGroup: string | null;
  minQty: number;
  minAmountMinor: number;
  kind: 'PERCENT_BPS' | 'FLAT_MINOR';
  value: number; // bps if PERCENT_BPS, minor units if FLAT_MINOR
  stackable: boolean;
  priority: number;
  validFrom: string;
  validTo: string | null;
  active: boolean;
}

export interface PricedLineResult {
  sku: string;
  qty: number;
  listUnitPriceMinor: number;
  grossLineMinor: number;
  discountMinor: number;
  netLineMinor: number;
  effectiveUnitPriceMinor: number;
  appliedDiscounts: string[];
  marginFloorViolated: boolean;
  costTotalMinor: number;
  grossProfitMinor: number;
}

function isWithinDateWindow(dateIso: string, validFrom: string, validTo: string | null): boolean {
  if (dateIso < validFrom) return false;
  if (validTo && dateIso > validTo) return false;
  return true;
}

export function selectActivePriceList(
  lists: PriceList[],
  customerGroup: string | null,
  asOfDate: string,
): PriceList | null {
  const active = lists.filter((pl) => pl.active && isWithinDateWindow(asOfDate, pl.validFrom, pl.validTo));
  if (customerGroup) {
    const exact = active.find((pl) => pl.customerGroup && pl.customerGroup.toLowerCase() === customerGroup.toLowerCase());
    if (exact) return exact;
  }
  return active.find((pl) => pl.customerGroup === null) ?? active[0] ?? null;
}

export function resolveSlabUnitPrice(item: PriceListItem, qty: number): number {
  const sorted = [...item.slabs].sort((a, b) => b.minQty - a.minQty);
  for (const slab of sorted) {
    if (qty >= slab.minQty) {
      return Math.max(0, Math.trunc(slab.unitPriceMinor));
    }
  }
  return Math.max(0, Math.trunc(item.baseUnitPriceMinor));
}

export function priceQuoteLine(
  item: PriceListItem,
  qty: number,
  customerGroup: string | null,
  asOfDate: string,
  rules: DiscountRule[],
): PricedLineResult {
  const cleanQty = Math.max(0, qty);
  const unitPrice = resolveSlabUnitPrice(item, cleanQty);
  const grossLineMinor = Math.round(cleanQty * unitPrice);

  const matchingRules = rules
    .filter((r) => {
      if (!r.active || r.scope !== 'LINE') return false;
      if (!isWithinDateWindow(asOfDate, r.validFrom, r.validTo)) return false;
      if (r.sku && r.sku.toLowerCase() !== item.sku.toLowerCase()) return false;
      if (r.customerGroup && (!customerGroup || r.customerGroup.toLowerCase() !== customerGroup.toLowerCase())) {
        return false;
      }
      if (cleanQty < r.minQty) return false;
      if (grossLineMinor < r.minAmountMinor) return false;
      return true;
    })
    .sort((a, b) => a.priority - b.priority);

  let discountMinor = 0;
  let remaining = grossLineMinor;
  const appliedDiscounts: string[] = [];

  for (const rule of matchingRules) {
    const d =
      rule.kind === 'PERCENT_BPS'
        ? Math.round((remaining * Math.max(0, Math.min(10000, rule.value))) / 10000)
        : Math.min(remaining, Math.max(0, Math.trunc(rule.value)));
    if (d <= 0) continue;
    discountMinor += d;
    remaining -= d;
    appliedDiscounts.push(rule.name);
    if (!rule.stackable) break;
  }

  const netLineMinor = Math.max(0, grossLineMinor - discountMinor);
  const effectiveUnitPriceMinor = cleanQty > 0 ? Math.round(netLineMinor / cleanQty) : 0;
  const costTotalMinor = Math.round(cleanQty * Math.max(0, item.costUnitMinor));
  const grossProfitMinor = netLineMinor - costTotalMinor;
  const marginFloorViolated =
    item.minAllowedUnitPriceMinor > 0 && effectiveUnitPriceMinor < item.minAllowedUnitPriceMinor;

  return {
    sku: item.sku,
    qty: cleanQty,
    listUnitPriceMinor: unitPrice,
    grossLineMinor,
    discountMinor,
    netLineMinor,
    effectiveUnitPriceMinor,
    appliedDiscounts,
    marginFloorViolated,
    costTotalMinor,
    grossProfitMinor,
  };
}

