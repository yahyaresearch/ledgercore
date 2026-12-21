export interface EntityTrialBalanceLine {
  entityId: string;
  accountCode: string;
  accountName: string;
  accountType: 'ASSET' | 'LIABILITY' | 'EQUITY' | 'REVENUE' | 'EXPENSE';
  currency: string;
  debitMinor: number;
  creditMinor: number;
  isIntercompany?: boolean;
  counterpartyEntityId?: string | null;
}

export interface IntercompanyPair {
  id: string;
  fromEntityId: string;
  toEntityId: string;
  category: 'AR_AP' | 'REVENUE_COGS' | 'LOAN' | 'DIVIDEND' | 'MANAGEMENT_FEE';
  fromAmountMinor: number;
  toAmountMinor: number;
  currency: string;
  description: string;
}

export interface IntercompanyMatchResult {
  pairId: string;
  matched: boolean;
  varianceMinor: number;
  eliminationAmountMinor: number;
  status: 'MATCHED' | 'FX_TOLERANCE' | 'MISMATCH';
  note: string;
}

export interface ConsolidatedAccountRow {
  accountCode: string;
  accountName: string;
  accountType: EntityTrialBalanceLine['accountType'];
  standaloneDebitMinor: number;
  standaloneCreditMinor: number;
  eliminationDebitMinor: number;
  eliminationCreditMinor: number;
  consolidatedDebitMinor: number;
  consolidatedCreditMinor: number;
}

export interface ConsolidationResult {
  reportingCurrency: string;
  entityCount: number;
  rows: ConsolidatedAccountRow[];
  totalStandaloneDebitMinor: number;
  totalStandaloneCreditMinor: number;
  totalEliminationDebitMinor: number;
  totalEliminationCreditMinor: number;
  totalConsolidatedDebitMinor: number;
  totalConsolidatedCreditMinor: number;
  balanced: boolean;
  minorityInterestMinor: number;
  translationAdjustmentMinor: number;
}

export function translateAmountMinor(amountMinor: number, fxRateMicro: number): number {
  // fxRateMicro: 1 unit of source currency = fxRateMicro / 1_000_000 units of reporting currency.
  return Math.round((Math.trunc(amountMinor) * Math.max(0, Math.trunc(fxRateMicro))) / 1_000_000);
}

export function matchIntercompanyPairs(
  pairs: IntercompanyPair[],
  toleranceMinor = 100,
): IntercompanyMatchResult[] {
  return pairs.map((pair) => {
    const a = Math.max(0, Math.trunc(pair.fromAmountMinor));
    const b = Math.max(0, Math.trunc(pair.toAmountMinor));
    const variance = a - b;
    const absVar = Math.abs(variance);

    if (absVar === 0) {
      return {
        pairId: pair.id,
        matched: true,
        varianceMinor: 0,
        eliminationAmountMinor: a,
        status: 'MATCHED',
        note: `Exact intercompany match (${pair.category}).`,
      };
    }
    if (absVar <= Math.max(0, toleranceMinor)) {
      return {
        pairId: pair.id,
        matched: true,
        varianceMinor: variance,
        eliminationAmountMinor: Math.min(a, b),
        status: 'FX_TOLERANCE',
        note: `Within tolerance (${absVar} minor units); minor rounding/FX variance.`,
      };
    }
    return {
      pairId: pair.id,
      matched: false,
      varianceMinor: variance,
      eliminationAmountMinor: Math.min(a, b),
      status: 'MISMATCH',
      note: `Unreconciled intercompany variance of ${variance} minor units between ${pair.fromEntityId} and ${pair.toEntityId}.`,
    };
  });
}

export function computeUnrealizedInventoryProfit(
  intercompanyTransferPriceMinor: number,
  sellerCostMinor: number,
  percentStillInInventoryBps: number,
): number {
  const grossProfit = Math.max(0, Math.trunc(intercompanyTransferPriceMinor) - Math.trunc(sellerCostMinor));
  const pct = Math.max(0, Math.min(10000, Math.trunc(percentStillInInventoryBps)));
  return Math.round((grossProfit * pct) / 10000);
}

export function buildConsolidatedTrialBalance(params: {
  reportingCurrency: string;
  lines: EntityTrialBalanceLine[];
  fxClosingRateMicroByCurrency: Record<string, number>;
  fxAverageRateMicroByCurrency: Record<string, number>;
  eliminations?: Array<{ accountCode: string; debitMinor: number; creditMinor: number }>;
  minorityInterestPctBps?: number; // e.g. 2000 = 20%
}): ConsolidationResult {
  const entities = new Set<string>();
  const map = new Map<string, ConsolidatedAccountRow>();
  let translationAdjustmentMinor = 0;

  for (const line of params.lines) {
    entities.add(line.entityId);
    const isPl = line.accountType === 'REVENUE' || line.accountType === 'EXPENSE';
    const rate =
      line.currency === params.reportingCurrency
        ? 1_000_000
        : isPl
          ? (params.fxAverageRateMicroByCurrency[line.currency] ?? 1_000_000)
          : (params.fxClosingRateMicroByCurrency[line.currency] ?? 1_000_000);

    const dr = translateAmountMinor(line.debitMinor, rate);
    const cr = translateAmountMinor(line.creditMinor, rate);

    const closingRate =
      line.currency === params.reportingCurrency
        ? 1_000_000
        : (params.fxClosingRateMicroByCurrency[line.currency] ?? 1_000_000);
    if (isPl && closingRate !== rate) {
      translationAdjustmentMinor += (translateAmountMinor(line.creditMinor - line.debitMinor, closingRate) - (cr - dr));
    }

    let row = map.get(line.accountCode);
    if (!row) {
      row = {
        accountCode: line.accountCode,
        accountName: line.accountName,
        accountType: line.accountType,
        standaloneDebitMinor: 0,
        standaloneCreditMinor: 0,
        eliminationDebitMinor: 0,
        eliminationCreditMinor: 0,
        consolidatedDebitMinor: 0,
        consolidatedCreditMinor: 0,
      };
      map.set(line.accountCode, row);
    }
    row.standaloneDebitMinor += dr;
    row.standaloneCreditMinor += cr;
  }

  for (const elim of params.eliminations ?? []) {
    const row = map.get(elim.accountCode);
    if (!row) continue;
    row.eliminationDebitMinor += Math.max(0, Math.trunc(elim.debitMinor));
    row.eliminationCreditMinor += Math.max(0, Math.trunc(elim.creditMinor));
  }

  let totalStandaloneDebitMinor = 0;
  let totalStandaloneCreditMinor = 0;
  let totalEliminationDebitMinor = 0;
  let totalEliminationCreditMinor = 0;
  let totalConsolidatedDebitMinor = 0;
  let totalConsolidatedCreditMinor = 0;
  let consolidatedProfitMinor = 0;

  const rows = [...map.values()].sort((a, b) => a.accountCode.localeCompare(b.accountCode));
  for (const row of rows) {
    const net =
      row.standaloneDebitMinor +
      row.eliminationDebitMinor -
      (row.standaloneCreditMinor + row.eliminationCreditMinor);
    row.consolidatedDebitMinor = net > 0 ? net : 0;
    row.consolidatedCreditMinor = net < 0 ? Math.abs(net) : 0;

    totalStandaloneDebitMinor += row.standaloneDebitMinor;
    totalStandaloneCreditMinor += row.standaloneCreditMinor;
    totalEliminationDebitMinor += row.eliminationDebitMinor;
    totalEliminationCreditMinor += row.eliminationCreditMinor;
    totalConsolidatedDebitMinor += row.consolidatedDebitMinor;
    totalConsolidatedCreditMinor += row.consolidatedCreditMinor;

    if (row.accountType === 'REVENUE') {
      consolidatedProfitMinor += row.consolidatedCreditMinor - row.consolidatedDebitMinor;
    } else if (row.accountType === 'EXPENSE') {
      consolidatedProfitMinor -= row.consolidatedDebitMinor - row.consolidatedCreditMinor;
    }
  }

  const minorityBps = Math.max(0, Math.min(4999, Math.trunc(params.minorityInterestPctBps ?? 0)));
  const minorityInterestMinor =
    consolidatedProfitMinor > 0 ? Math.round((consolidatedProfitMinor * minorityBps) / 10000) : 0;

  return {
    reportingCurrency: params.reportingCurrency,
    entityCount: entities.size,
    rows,
    totalStandaloneDebitMinor,
    totalStandaloneCreditMinor,
    totalEliminationDebitMinor,
    totalEliminationCreditMinor,
    totalConsolidatedDebitMinor,
    totalConsolidatedCreditMinor,
    balanced: totalConsolidatedDebitMinor === totalConsolidatedCreditMinor,
    minorityInterestMinor,
    translationAdjustmentMinor,
  };
}

