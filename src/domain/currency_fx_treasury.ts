export interface FxRateQuote {
  fromCurrency: string;
  toCurrency: string;
  rateMicro: number; // 1 fromCurrency = rateMicro / 1_000_000 toCurrency
  asOfDate: string; // YYYY-MM-DD
  source: 'RBI' | 'MANUAL' | 'BANK' | 'ECB';
}

export interface FxRevaluationPosition {
  accountCode: string;
  documentId: string;
  currency: string;
  foreignAmountMinor: number;
  bookedBaseMinor: number;
  closingRateMicro: number;
}

export interface FxRevaluationResultLine {
  accountCode: string;
  documentId: string;
  currency: string;
  foreignAmountMinor: number;
  bookedBaseMinor: number;
  revaluedBaseMinor: number;
  unrealizedGainLossMinor: number; // positive = gain, negative = loss
}

export interface ForwardHedgeContract {
  id: string;
  bankName: string;
  pair: string; // e.g. 'USD/INR'
  direction: 'BUY' | 'SELL';
  notionalForeignMinor: number;
  contractRateMicro: number;
  maturityDate: string;
}

export function resolveFxRateMicro(
  quotes: FxRateQuote[],
  fromCurrency: string,
  toCurrency: string,
  asOfDate: string,
): number | null {
  const from = fromCurrency.trim().toUpperCase();
  const to = toCurrency.trim().toUpperCase();
  if (from === to) return 1_000_000;

  const eligible = quotes
    .filter((q) => q.asOfDate <= asOfDate)
    .sort((a, b) => b.asOfDate.localeCompare(a.asOfDate));

  const direct = eligible.find((q) => q.fromCurrency.toUpperCase() === from && q.toCurrency.toUpperCase() === to);
  if (direct && direct.rateMicro > 0) return direct.rateMicro;

  const inverse = eligible.find((q) => q.fromCurrency.toUpperCase() === to && q.toCurrency.toUpperCase() === from);
  if (inverse && inverse.rateMicro > 0) {
    return Math.round((1_000_000 * 1_000_000) / inverse.rateMicro);
  }

  // Triangulate via USD or INR if no direct/inverse quote exists.
  for (const pivot of ['USD', 'INR', 'EUR']) {
    if (pivot === from || pivot === to) continue;
    const legA = eligible.find((q) => q.fromCurrency.toUpperCase() === from && q.toCurrency.toUpperCase() === pivot);
    const legB = eligible.find((q) => q.fromCurrency.toUpperCase() === pivot && q.toCurrency.toUpperCase() === to);
    if (legA && legB && legA.rateMicro > 0 && legB.rateMicro > 0) {
      return Math.round((legA.rateMicro * legB.rateMicro) / 1_000_000);
    }
  }
  return null;
}

export function convertCurrencyMinor(amountMinor: number, rateMicro: number): number {
  return Math.round((Math.trunc(amountMinor) * Math.max(0, Math.trunc(rateMicro))) / 1_000_000);
}

export function runUnrealizedFxRevaluation(
  positions: FxRevaluationPosition[],
): { lines: FxRevaluationResultLine[]; totalGainLossMinor: number } {
  let totalGainLossMinor = 0;
  const lines = positions.map((pos) => {
    const revaluedBaseMinor = convertCurrencyMinor(pos.foreignAmountMinor, pos.closingRateMicro);
    const unrealizedGainLossMinor = revaluedBaseMinor - Math.trunc(pos.bookedBaseMinor);
    totalGainLossMinor += unrealizedGainLossMinor;
    return {
      accountCode: pos.accountCode,
      documentId: pos.documentId,
      currency: pos.currency,
      foreignAmountMinor: pos.foreignAmountMinor,
      bookedBaseMinor: pos.bookedBaseMinor,
      revaluedBaseMinor,
      unrealizedGainLossMinor,
    };
  });
  return { lines, totalGainLossMinor };
}

export function markForwardHedgeToMarket(
  contract: ForwardHedgeContract,
  spotRateMicro: number,
): { contractId: string; contractValueMinor: number; marketValueMinor: number; mtmGainLossMinor: number } {
  const contractValueMinor = convertCurrencyMinor(contract.notionalForeignMinor, contract.contractRateMicro);
  const marketValueMinor = convertCurrencyMinor(contract.notionalForeignMinor, spotRateMicro);
  const mtmGainLossMinor =
    contract.direction === 'BUY'
      ? marketValueMinor - contractValueMinor
      : contractValueMinor - marketValueMinor;
  return {
    contractId: contract.id,
    contractValueMinor,
    marketValueMinor,
    mtmGainLossMinor,
  };
}

