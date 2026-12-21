export interface CommissionSlab {
  minAmountMinor: number;
  maxAmountMinor: number | null; // null = unbounded
  rateBps: number; // 500 = 5%
}

export interface CommissionPlan {
  id: string;
  name: string;
  model: 'FLAT' | 'TIERED_PROGRESSIVE' | 'TIERED_CLIFF' | 'MARGIN_SHARE';
  slabs: CommissionSlab[];
  clawbackDays: number;
  recoverableDrawMinor?: number;
}

export interface CommissionSaleInput {
  invoiceId: string;
  repId: string;
  invoiceDate: string;
  netSalesMinor: number;
  grossMarginMinor: number;
  splitPctBps?: number; // default 10000 = 100%
  isCreditedOrRefunded?: boolean;
  daysOverdue?: number;
}

export interface CommissionPayoutLine {
  invoiceId: string;
  creditedSalesMinor: number;
  creditedMarginMinor: number;
  commissionMinor: number;
  clawbackMinor: number;
  reason: string;
}

export interface RepCommissionStatement {
  repId: string;
  planId: string;
  planName: string;
  totalCreditedSalesMinor: number;
  totalGrossCommissionMinor: number;
  totalClawbackMinor: number;
  drawRecoveryMinor: number;
  netPayableMinor: number;
  lines: CommissionPayoutLine[];
}

export function computeProgressiveCommission(amountMinor: number, slabs: CommissionSlab[]): number {
  const amt = Math.max(0, Math.trunc(amountMinor));
  if (amt === 0 || slabs.length === 0) return 0;

  const sorted = [...slabs].sort((a, b) => a.minAmountMinor - b.minAmountMinor);
  let total = 0;

  for (const slab of sorted) {
    const lower = Math.max(0, Math.trunc(slab.minAmountMinor));
    const upper = slab.maxAmountMinor === null ? amt : Math.min(amt, Math.trunc(slab.maxAmountMinor));
    if (upper <= lower) continue;
    const slice = upper - lower;
    total += Math.round((slice * Math.max(0, slab.rateBps)) / 10000);
  }
  return total;
}

export function computeCliffCommission(amountMinor: number, slabs: CommissionSlab[]): number {
  const amt = Math.max(0, Math.trunc(amountMinor));
  if (amt === 0 || slabs.length === 0) return 0;

  const sorted = [...slabs].sort((a, b) => b.minAmountMinor - a.minAmountMinor);
  for (const slab of sorted) {
    if (amt >= slab.minAmountMinor) {
      return Math.round((amt * Math.max(0, slab.rateBps)) / 10000);
    }
  }
  return 0;
}

export function calculateCommissionForBase(
  plan: CommissionPlan,
  salesMinor: number,
  marginMinor: number,
): number {
  if (plan.model === 'FLAT') {
    const rate = plan.slabs[0]?.rateBps ?? 0;
    return Math.round((Math.max(0, salesMinor) * Math.max(0, rate)) / 10000);
  }
  if (plan.model === 'TIERED_PROGRESSIVE') {
    return computeProgressiveCommission(salesMinor, plan.slabs);
  }
  if (plan.model === 'TIERED_CLIFF') {
    return computeCliffCommission(salesMinor, plan.slabs);
  }
  // MARGIN_SHARE pays only on positive gross margin.
  const rate = plan.slabs[0]?.rateBps ?? 0;
  return Math.round((Math.max(0, marginMinor) * Math.max(0, rate)) / 10000);
}

export function buildRepCommissionStatement(
  repId: string,
  plan: CommissionPlan,
  sales: CommissionSaleInput[],
): RepCommissionStatement {
  const repSales = sales.filter((s) => s.repId === repId);
  const lines: CommissionPayoutLine[] = [];
  let totalCreditedSalesMinor = 0;
  let totalCreditedMarginMinor = 0;
  let clawbackMinorTotal = 0;

  const activeSales: Array<{ sale: CommissionSaleInput; creditedSales: number; creditedMargin: number }> = [];

  for (const sale of repSales) {
    const splitBps = Math.max(0, Math.min(10000, sale.splitPctBps ?? 10000));
    const creditedSales = Math.round((Math.max(0, sale.netSalesMinor) * splitBps) / 10000);
    const creditedMargin = Math.round((Math.max(0, sale.grossMarginMinor) * splitBps) / 10000);

    const overdueBreach = typeof sale.daysOverdue === 'number' && plan.clawbackDays > 0 && sale.daysOverdue > plan.clawbackDays;
    if (sale.isCreditedOrRefunded || overdueBreach) {
      const clawedBase = calculateCommissionForBase(
        { ...plan, model: plan.model === 'MARGIN_SHARE' ? 'MARGIN_SHARE' : 'FLAT' },
        creditedSales,
        creditedMargin,
      );
      clawbackMinorTotal += clawedBase;
      lines.push({
        invoiceId: sale.invoiceId,
        creditedSalesMinor: creditedSales,
        creditedMarginMinor: creditedMargin,
        commissionMinor: 0,
        clawbackMinor: clawedBase,
        reason: sale.isCreditedOrRefunded ? 'Credit note / refund clawback' : `Overdue beyond ${plan.clawbackDays} days`,
      });
    } else {
      totalCreditedSalesMinor += creditedSales;
      totalCreditedMarginMinor += creditedMargin;
      activeSales.push({ sale, creditedSales, creditedMargin });
    }
  }

  const totalGrossCommissionMinor = calculateCommissionForBase(
    plan,
    totalCreditedSalesMinor,
    totalCreditedMarginMinor,
  );

  // Allocate aggregate commission proportionally across active invoices for audit transparency.
  let allocated = 0;
  const allocDenom = plan.model === 'MARGIN_SHARE' ? totalCreditedMarginMinor : totalCreditedSalesMinor;

  for (let i = 0; i < activeSales.length; i += 1) {
    const item = activeSales[i];
    const isLast = i === activeSales.length - 1;
    const shareNum = plan.model === 'MARGIN_SHARE' ? item.creditedMargin : item.creditedSales;
    const share = isLast
      ? totalGrossCommissionMinor - allocated
      : allocDenom > 0
        ? Math.round((totalGrossCommissionMinor * shareNum) / allocDenom)
        : 0;
    allocated += share;

    lines.push({
      invoiceId: item.sale.invoiceId,
      creditedSalesMinor: item.creditedSales,
      creditedMarginMinor: item.creditedMargin,
      commissionMinor: share,
      clawbackMinor: 0,
      reason: `${plan.model} (${plan.name})`,
    });
  }

  const afterClawback = Math.max(0, totalGrossCommissionMinor - clawbackMinorTotal);
  const drawRecoveryMinor = Math.min(afterClawback, Math.max(0, Math.trunc(plan.recoverableDrawMinor ?? 0)));
  const netPayableMinor = Math.max(0, afterClawback - drawRecoveryMinor);

  return {
    repId,
    planId: plan.id,
    planName: plan.name,
    totalCreditedSalesMinor,
    totalGrossCommissionMinor,
    totalClawbackMinor: clawbackMinorTotal,
    drawRecoveryMinor,
    netPayableMinor,
    lines,
  };
}

