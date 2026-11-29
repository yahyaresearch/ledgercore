import { randomUUID } from 'node:crypto';
import type { LedgerService } from '../ledger.ts';
import type { ExtendedAccountingPort, LedgerRepositoryPort } from '../ports/ledger_port.ts';
import { roundHalfEven } from '../tax.ts';
import type {
  FxLookupResult,
  FxRateRecord,
  FxRevaluationAccountResult,
  FxRevaluationReport,
} from '../types.ts';

export const FX_MICROS_SCALE = 1_000_000;

/**
 * Converts a decimal exchange rate (e.g., 83.4525) into integer micro-units.
 */
export function decimalRateToMicros(rate: number): number {
  if (!Number.isFinite(rate) || rate <= 0) {
    throw new Error(`Invalid FX rate: ${rate}`);
  }
  return roundHalfEven(rate * FX_MICROS_SCALE);
}

/**
 * Converts minor units between currencies using micro-scaled integer FX rate
 * and banker's rounding (`roundHalfEven`).
 */
export function convertMinorUnits(amountMinor: number, rateMicros: number): number {
  if (!Number.isSafeInteger(amountMinor)) {
    throw new Error(`Amount must be an integer in minor units; got ${amountMinor}`);
  }
  if (!Number.isSafeInteger(rateMicros) || rateMicros <= 0) {
    throw new Error(`Rate micros must be a positive integer; got ${rateMicros}`);
  }
  const sign = amountMinor < 0 ? -1 : 1;
  const absConverted = roundHalfEven((Math.abs(amountMinor) * rateMicros) / FX_MICROS_SCALE);
  return sign * absConverted;
}

/**
 * Computes realized FX gain or loss when settling a foreign-currency receivable or
 * payable at a settlement rate different from the initial booking rate.
 * Positive = gain, negative = loss (for an asset/receivable).
 */
export function computeRealizedFxGainLoss(params: {
  foreignAmountMinor: number;
  bookingRateMicros: number;
  settlementRateMicros: number;
  positionSide: 'ASSET_RECEIVABLE' | 'LIABILITY_PAYABLE';
}): {
  bookedFunctionalMinor: number;
  settledFunctionalMinor: number;
  realizedGainLossMinor: number;
} {
  const bookedFunctionalMinor = convertMinorUnits(params.foreignAmountMinor, params.bookingRateMicros);
  const settledFunctionalMinor = convertMinorUnits(params.foreignAmountMinor, params.settlementRateMicros);
  const rawDelta = settledFunctionalMinor - bookedFunctionalMinor;
  const realizedGainLossMinor = params.positionSide === 'ASSET_RECEIVABLE' ? rawDelta : -rawDelta;
  return {
    bookedFunctionalMinor,
    settledFunctionalMinor,
    realizedGainLossMinor,
  };
}

interface RateEdge {
  to: string;
  rateMicros: number;
  effectiveDate: string;
}

/**
 * Multi-currency FX Engine supporting direct lookup, inverse derivation,
 * BFS cross-currency triangulation, and period-end unrealized FX revaluation.
 */
export class FxEngine {
  private readonly repo: LedgerRepositoryPort & ExtendedAccountingPort;
  private readonly ledger: LedgerService;

  constructor(repo: LedgerRepositoryPort & ExtendedAccountingPort, ledger: LedgerService) {
    this.repo = repo;
    this.ledger = ledger;
  }

  public recordRate(params: {
    baseCurrency: string;
    quoteCurrency: string;
    rateMicros: number;
    effectiveDate: string;
    source?: string;
    actorId: string;
  }): FxRateRecord {
    const base = params.baseCurrency.trim().toUpperCase();
    const quote = params.quoteCurrency.trim().toUpperCase();
    if (base.length !== 3 || quote.length !== 3 || base === quote) {
      throw new Error(`Invalid currency pair ${base}/${quote}`);
    }
    if (!Number.isSafeInteger(params.rateMicros) || params.rateMicros <= 0) {
      throw new Error(`rateMicros must be a positive safe integer; got ${params.rateMicros}`);
    }

    const record: FxRateRecord = {
      id: randomUUID(),
      baseCurrency: base,
      quoteCurrency: quote,
      rateMicros: params.rateMicros,
      effectiveDate: params.effectiveDate,
      source: params.source ?? 'MANUAL',
      createdAt: new Date().toISOString(),
    };

    this.repo.upsertFxRate(record, params.actorId);
    return record;
  }

  /**
   * Resolves an FX rate between any two currencies as of `asOfDate`.
   * Checks direct pair, inverse pair, and shortest-path cross-currency triangulation.
   */
  public resolveRate(baseCurrency: string, quoteCurrency: string, asOfDate: string): FxLookupResult {
    const base = baseCurrency.trim().toUpperCase();
    const quote = quoteCurrency.trim().toUpperCase();
    if (base === quote) {
      return {
        baseCurrency: base,
        quoteCurrency: quote,
        rateMicros: FX_MICROS_SCALE,
        effectiveDate: asOfDate,
        path: [base],
        triangulated: false,
      };
    }

    const allRates = this.repo.listFxRates(asOfDate);
    // Keep only the latest rate per directed pair on or before asOfDate.
    const latestPairs = new Map<string, FxRateRecord>();
    for (const r of allRates) {
      const key = `${r.baseCurrency}->${r.quoteCurrency}`;
      const prev = latestPairs.get(key);
      if (!prev || r.effectiveDate > prev.effectiveDate) {
        latestPairs.set(key, r);
      }
    }

    const direct = latestPairs.get(`${base}->${quote}`);
    if (direct) {
      return {
        baseCurrency: base,
        quoteCurrency: quote,
        rateMicros: direct.rateMicros,
        effectiveDate: direct.effectiveDate,
        path: [base, quote],
        triangulated: false,
      };
    }

    const inverse = latestPairs.get(`${quote}->${base}`);
    if (inverse) {
      return {
        baseCurrency: base,
        quoteCurrency: quote,
        rateMicros: roundHalfEven((FX_MICROS_SCALE * FX_MICROS_SCALE) / inverse.rateMicros),
        effectiveDate: inverse.effectiveDate,
        path: [base, quote],
        triangulated: false,
      };
    }

    // Build undirected graph with forward and inverse edges for BFS triangulation.
    const graph = new Map<string, RateEdge[]>();
    const addEdge = (from: string, edge: RateEdge): void => {
      let list = graph.get(from);
      if (!list) {
        list = [];
        graph.set(from, list);
      }
      list.push(edge);
    };

    for (const r of latestPairs.values()) {
      addEdge(r.baseCurrency, { to: r.quoteCurrency, rateMicros: r.rateMicros, effectiveDate: r.effectiveDate });
      addEdge(r.quoteCurrency, {
        to: r.baseCurrency,
        rateMicros: roundHalfEven((FX_MICROS_SCALE * FX_MICROS_SCALE) / r.rateMicros),
        effectiveDate: r.effectiveDate,
      });
    }

    const queue: Array<{ currency: string; rateFactor: number; path: string[]; minDate: string }> = [
      { currency: base, rateFactor: 1, path: [base], minDate: asOfDate },
    ];
    const visited = new Set<string>([base]);

    while (queue.length > 0) {
      const current = queue.shift()!;
      const edges = graph.get(current.currency) ?? [];
      for (const edge of edges) {
        if (visited.has(edge.to)) {
          continue;
        }
        const nextFactor = current.rateFactor * (edge.rateMicros / FX_MICROS_SCALE);
        const nextPath = [...current.path, edge.to];
        const nextDate = edge.effectiveDate < current.minDate ? edge.effectiveDate : current.minDate;

        if (edge.to === quote) {
          return {
            baseCurrency: base,
            quoteCurrency: quote,
            rateMicros: roundHalfEven(nextFactor * FX_MICROS_SCALE),
            effectiveDate: nextDate,
            path: nextPath,
            triangulated: nextPath.length > 2,
          };
        }
        visited.add(edge.to);
        queue.push({ currency: edge.to, rateFactor: nextFactor, path: nextPath, minDate: nextDate });
      }
    }

    throw new Error(`No FX conversion path found from ${base} to ${quote} as of ${asOfDate}`);
  }

  /**
   * Revalues all active foreign-currency monetary accounts (ASSET/LIABILITY) into
   * functional currency and posts an unrealized FX gain/loss entry when non-zero.
   */
  public revalueMonetaryAccounts(params: {
    asOfDate: string;
    functionalCurrency: string;
    fxRevaluationAssetAccountId: string;
    fxGainAccountId: string;
    fxLossAccountId: string;
    bookedRatesByAccountId?: Record<string, number>;
    actorId: string;
  }): FxRevaluationReport {
    const functional = params.functionalCurrency.trim().toUpperCase();
    const accounts = this.repo.listAccounts().filter(
      (a) =>
        a.isActive &&
        a.currency !== functional &&
        (a.accountType === 'ASSET' || a.accountType === 'LIABILITY'),
    );

    const accountResults: FxRevaluationAccountResult[] = [];
    let netUnrealizedGainLossMinor = 0;

    for (const acc of accounts) {
      const bal = this.ledger.getAccountBalance(acc.id);
      if (bal.netBalanceMinor === 0) {
        continue;
      }

      const closingRate = this.resolveRate(acc.currency, functional, params.asOfDate);
      const bookedRateMicros = params.bookedRatesByAccountId?.[acc.id] ?? closingRate.rateMicros;
      const bookedFunctionalMinor = convertMinorUnits(bal.netBalanceMinor, bookedRateMicros);
      const revaluedFunctionalMinor = convertMinorUnits(bal.netBalanceMinor, closingRate.rateMicros);
      const rawDelta = revaluedFunctionalMinor - bookedFunctionalMinor;
      const unrealizedGainLossMinor = acc.accountType === 'ASSET' ? rawDelta : -rawDelta;

      netUnrealizedGainLossMinor += unrealizedGainLossMinor;
      accountResults.push({
        accountId: acc.id,
        code: acc.code,
        currency: acc.currency,
        foreignBalanceMinor: bal.netBalanceMinor,
        bookedFunctionalMinor,
        revaluedFunctionalMinor,
        unrealizedGainLossMinor,
      });
    }

    let journalEntryId: string | null = null;
    if (netUnrealizedGainLossMinor !== 0) {
      const absAmount = Math.abs(netUnrealizedGainLossMinor);
      const isGain = netUnrealizedGainLossMinor > 0;
      const entry = this.ledger.postEntry({
        entryDate: params.asOfDate,
        reference: `FX-REVAL-${params.asOfDate}`,
        description: `Unrealized FX revaluation as of ${params.asOfDate} (${functional})`,
        currency: functional,
        createdBy: params.actorId,
        idempotencyKey: `fx-reval:${functional}:${params.asOfDate}`,
        lines: isGain
          ? [
              { accountId: params.fxRevaluationAssetAccountId, side: 'DEBIT', amountMinor: absAmount, memo: 'FX revaluation adjustment' },
              { accountId: params.fxGainAccountId, side: 'CREDIT', amountMinor: absAmount, memo: 'Unrealized FX gain' },
            ]
          : [
              { accountId: params.fxLossAccountId, side: 'DEBIT', amountMinor: absAmount, memo: 'Unrealized FX loss' },
              { accountId: params.fxRevaluationAssetAccountId, side: 'CREDIT', amountMinor: absAmount, memo: 'FX revaluation adjustment' },
            ],
      });
      journalEntryId = entry.id;
    }

    return {
      asOfDate: params.asOfDate,
      functionalCurrency: functional,
      accountResults,
      netUnrealizedGainLossMinor,
      journalEntryId,
    };
  }
}
