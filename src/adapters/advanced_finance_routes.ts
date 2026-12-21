import type { IncomingMessage, ServerResponse } from 'node:http';
import { AuthError, type AuthSession } from '../domain/auth_rbac.ts';
import {
  allocateTransactionPriceBySsp,
  buildObligationRevenueSchedule,
  computeContractPosition,
  computeContractModification,
  type RevenueContract,
} from '../domain/revenue_recognition.ts';
import {
  buildLeaseAmortization,
  buildLeaseMaturityAnalysis,
  type LeaseContractInput,
} from '../domain/lease_accounting.ts';
import {
  matchIntercompanyPairs,
  buildConsolidatedTrialBalance,
  computeUnrealizedInventoryProfit,
  type IntercompanyPair,
  type EntityTrialBalanceLine,
} from '../domain/intercompany_elim.ts';
import {
  calculateAnnualSalaryTax,
  calculateHraExemptionMinor,
  calculateGratuityMinor,
  calculateProfessionalTaxMinor,
  calculatePfAndEsiBreakdown,
  type TaxRegime,
} from '../domain/payroll_india_statutory.ts';
import {
  computeEoq,
  computeReorderPoint,
  allocateFefoBatches,
  classifyAbcXyz,
  allocateLandedCosts,
  computeCycleCountVariance,
  type StockBatchLot,
  type AbcItemInput,
  type LandedCostLineInput,
} from '../domain/inventory_advanced.ts';
import {
  reconcileGstr2b,
  type BookPurchaseRow,
  type Gstr2bRow,
} from '../domain/gst_reconcile_engine.ts';

type SendJson = (res: ServerResponse, status: number, body: unknown) => void;
type ReadJsonBody = (req: IncomingMessage) => Promise<unknown>;

export async function handleAdvancedFinanceRoutes(
  req: IncomingMessage,
  res: ServerResponse,
  method: string,
  pathname: string,
  readJsonBody: ReadJsonBody,
  sendJson: SendJson,
  currentSession: AuthSession | null,
): Promise<boolean> {
  if (!pathname.startsWith('/api/finance/')) return false;
  if (!currentSession) {
    throw new AuthError(401, 'UNAUTHORIZED', 'Authentication required.');
  }

  // Ind AS 115 / ASC 606 Revenue Recognition
  if (method === 'POST' && pathname === '/api/finance/revenue-rec/allocate') {
    const body = (await readJsonBody(req)) as {
      contract?: RevenueContract;
      recognizedToDateMinor?: number;
      billedToDateMinor?: number;
    };
    if (!body?.contract) {
      sendJson(res, 400, { code: 'VALIDATION_ERROR', message: 'contract is required.' });
      return true;
    }
    const allocated = allocateTransactionPriceBySsp(body.contract);
    const schedules = body.contract.obligations.flatMap((ob) => {
      const a = allocated.find((x) => x.obligationId === ob.id);
      return buildObligationRevenueSchedule(ob, a?.allocatedPriceMinor ?? 0);
    });
    const position = computeContractPosition(
      body.contract,
      Number(body.recognizedToDateMinor ?? 0),
      Number(body.billedToDateMinor ?? 0),
    );
    sendJson(res, 200, { allocated, schedules, position });
    return true;
  }

  if (method === 'POST' && pathname === '/api/finance/revenue-rec/modify') {
    const body = (await readJsonBody(req)) as {
      mode?: 'PROSPECTIVE' | 'CUMULATIVE_CATCH_UP';
      previousPriceMinor?: number;
      revisedPriceMinor?: number;
      recognizedBeforeMinor?: number;
      newPercentCompleteBps?: number;
    };
    sendJson(
      res,
      200,
      computeContractModification(
        body?.mode ?? 'PROSPECTIVE',
        Number(body?.previousPriceMinor ?? 0),
        Number(body?.revisedPriceMinor ?? 0),
        Number(body?.recognizedBeforeMinor ?? 0),
        Number(body?.newPercentCompleteBps ?? 0),
      ),
    );
    return true;
  }

  // Ind AS 116 / IFRS 16 Lease Accounting
  if (method === 'POST' && pathname === '/api/finance/leases/schedule') {
    const body = (await readJsonBody(req)) as LeaseContractInput;
    if (!body?.id || !body?.commencementDate) {
      sendJson(res, 400, { code: 'VALIDATION_ERROR', message: 'id and commencementDate are required.' });
      return true;
    }
    const summary = buildLeaseAmortization(body);
    const maturity = buildLeaseMaturityAnalysis(summary);
    sendJson(res, 200, { summary, maturity });
    return true;
  }

  // Intercompany Matching & Consolidation
  if (method === 'POST' && pathname === '/api/finance/consolidation/match') {
    const body = (await readJsonBody(req)) as { pairs?: IntercompanyPair[]; toleranceMinor?: number };
    sendJson(res, 200, { results: matchIntercompanyPairs(body?.pairs ?? [], body?.toleranceMinor ?? 100) });
    return true;
  }

  if (method === 'POST' && pathname === '/api/finance/consolidation/trial-balance') {
    const body = (await readJsonBody(req)) as {
      reportingCurrency?: string;
      lines?: EntityTrialBalanceLine[];
      fxClosingRateMicroByCurrency?: Record<string, number>;
      fxAverageRateMicroByCurrency?: Record<string, number>;
      eliminations?: Array<{ accountCode: string; debitMinor: number; creditMinor: number }>;
      minorityInterestPctBps?: number;
    };
    const result = buildConsolidatedTrialBalance({
      reportingCurrency: body?.reportingCurrency ?? 'INR',
      lines: Array.isArray(body?.lines) ? body.lines : [],
      fxClosingRateMicroByCurrency: body?.fxClosingRateMicroByCurrency ?? {},
      fxAverageRateMicroByCurrency: body?.fxAverageRateMicroByCurrency ?? {},
      eliminations: body?.eliminations,
      minorityInterestPctBps: body?.minorityInterestPctBps,
    });
    sendJson(res, 200, result);
    return true;
  }

  if (method === 'POST' && pathname === '/api/finance/consolidation/unrealized-profit') {
    const body = (await readJsonBody(req)) as {
      transferPriceMinor?: number;
      sellerCostMinor?: number;
      percentStillInInventoryBps?: number;
    };
    sendJson(res, 200, {
      unrealizedProfitMinor: computeUnrealizedInventoryProfit(
        Number(body?.transferPriceMinor ?? 0),
        Number(body?.sellerCostMinor ?? 0),
        Number(body?.percentStillInInventoryBps ?? 0),
      ),
    });
    return true;
  }

  // Indian Payroll Statutory Calculator (ADMIN & ACCOUNTANT only)
  if (pathname.startsWith('/api/finance/payroll-statutory/')) {
    if (currentSession.user.role !== 'ADMIN' && currentSession.user.role !== 'ACCOUNTANT') {
      throw new AuthError(403, 'FORBIDDEN', 'Payroll statutory calculators are restricted to ADMIN and ACCOUNTANT.');
    }
    if (method === 'POST' && pathname === '/api/finance/payroll-statutory/income-tax') {
      const body = (await readJsonBody(req)) as {
        grossAnnualMinor?: number;
        regime?: TaxRegime;
        chapter6ADeductionsMinor?: number;
      };
      sendJson(
        res,
        200,
        calculateAnnualSalaryTax(
          Number(body?.grossAnnualMinor ?? 0),
          body?.regime === 'OLD' ? 'OLD' : 'NEW',
          Number(body?.chapter6ADeductionsMinor ?? 0),
        ),
      );
      return true;
    }
    if (method === 'POST' && pathname === '/api/finance/payroll-statutory/hra') {
      const body = (await readJsonBody(req)) as {
        annualBasicMinor?: number;
        annualHraReceivedMinor?: number;
        annualRentPaidMinor?: number;
        isMetroCity?: boolean;
      };
      sendJson(res, 200, {
        exemptMinor: calculateHraExemptionMinor({
          annualBasicMinor: Number(body?.annualBasicMinor ?? 0),
          annualHraReceivedMinor: Number(body?.annualHraReceivedMinor ?? 0),
          annualRentPaidMinor: Number(body?.annualRentPaidMinor ?? 0),
          isMetroCity: Boolean(body?.isMetroCity),
        }),
      });
      return true;
    }
    if (method === 'POST' && pathname === '/api/finance/payroll-statutory/gratuity') {
      const body = (await readJsonBody(req)) as { lastMonthlyBasicDaMinor?: number; completedYears?: number };
      sendJson(res, 200, {
        gratuityMinor: calculateGratuityMinor(
          Number(body?.lastMonthlyBasicDaMinor ?? 0),
          Number(body?.completedYears ?? 0),
        ),
      });
      return true;
    }
    if (method === 'POST' && pathname === '/api/finance/payroll-statutory/pt') {
      const body = (await readJsonBody(req)) as { stateCode?: string; monthlyGrossMinor?: number; monthNumber?: number };
      sendJson(res, 200, {
        professionalTaxMinor: calculateProfessionalTaxMinor(
          String(body?.stateCode ?? ''),
          Number(body?.monthlyGrossMinor ?? 0),
          Number(body?.monthNumber ?? 1),
        ),
      });
      return true;
    }
    if (method === 'POST' && pathname === '/api/finance/payroll-statutory/pf-esi') {
      const body = (await readJsonBody(req)) as {
        monthlyBasicDaMinor?: number;
        monthlyGrossMinor?: number;
        restrictPfToCeiling?: boolean;
      };
      sendJson(
        res,
        200,
        calculatePfAndEsiBreakdown({
          monthlyBasicDaMinor: Number(body?.monthlyBasicDaMinor ?? 0),
          monthlyGrossMinor: Number(body?.monthlyGrossMinor ?? 0),
          restrictPfToCeiling: body?.restrictPfToCeiling,
        }),
      );
      return true;
    }
  }

  // Advanced Inventory Analytics
  if (method === 'POST' && pathname === '/api/finance/inventory/eoq') {
    const body = (await readJsonBody(req)) as {
      annualDemandUnits?: number;
      orderingCostMinor?: number;
      annualHoldingCostPerUnitMinor?: number;
      avgDailyDemand?: number;
      leadTimeDays?: number;
      maxDailyDemand?: number;
      maxLeadTimeDays?: number;
    };
    const eoq = computeEoq(
      Number(body?.annualDemandUnits ?? 0),
      Number(body?.orderingCostMinor ?? 0),
      Number(body?.annualHoldingCostPerUnitMinor ?? 0),
    );
    const rop = computeReorderPoint({
      avgDailyDemand: Number(body?.avgDailyDemand ?? 0),
      leadTimeDays: Number(body?.leadTimeDays ?? 0),
      maxDailyDemand: Number(body?.maxDailyDemand ?? 0),
      maxLeadTimeDays: Number(body?.maxLeadTimeDays ?? 0),
    });
    sendJson(res, 200, { eoqUnits: eoq, ...rop });
    return true;
  }

  if (method === 'POST' && pathname === '/api/finance/inventory/fefo') {
    const body = (await readJsonBody(req)) as { batches?: StockBatchLot[]; requiredQty?: number; asOfDate?: string };
    sendJson(
      res,
      200,
      allocateFefoBatches(
        Array.isArray(body?.batches) ? body.batches : [],
        Number(body?.requiredQty ?? 0),
        body?.asOfDate ?? new Date().toISOString().slice(0, 10),
      ),
    );
    return true;
  }

  if (method === 'POST' && pathname === '/api/finance/inventory/abc-xyz') {
    const body = (await readJsonBody(req)) as { items?: AbcItemInput[] };
    sendJson(res, 200, { items: classifyAbcXyz(Array.isArray(body?.items) ? body.items : []) });
    return true;
  }

  if (method === 'POST' && pathname === '/api/finance/inventory/landed-cost') {
    const body = (await readJsonBody(req)) as {
      lines?: LandedCostLineInput[];
      totalChargeMinor?: number;
      method?: 'BY_VALUE' | 'BY_QTY' | 'BY_WEIGHT';
    };
    sendJson(res, 200, {
      rows: allocateLandedCosts(
        Array.isArray(body?.lines) ? body.lines : [],
        Number(body?.totalChargeMinor ?? 0),
        body?.method ?? 'BY_VALUE',
      ),
    });
    return true;
  }

  if (method === 'POST' && pathname === '/api/finance/inventory/cycle-count') {
    const body = (await readJsonBody(req)) as {
      items?: Array<{ sku: string; systemQty: number; countedQty: number; unitCostMinor: number }>;
    };
    sendJson(res, 200, computeCycleCountVariance(Array.isArray(body?.items) ? body.items : []));
    return true;
  }

  // Deep GSTR-2B Reconciliation
  if (method === 'POST' && pathname === '/api/finance/gst/reconcile-2b') {
    if (currentSession.user.role !== 'ADMIN' && currentSession.user.role !== 'ACCOUNTANT') {
      throw new AuthError(403, 'FORBIDDEN', 'GSTR-2B reconciliation requires ADMIN or ACCOUNTANT role.');
    }
    const body = (await readJsonBody(req)) as {
      books?: BookPurchaseRow[];
      portal?: Gstr2bRow[];
      toleranceMinor?: number;
    };
    sendJson(
      res,
      200,
      reconcileGstr2b(
        Array.isArray(body?.books) ? body.books : [],
        Array.isArray(body?.portal) ? body.portal : [],
        body?.toleranceMinor ?? 200,
      ),
    );
    return true;
  }

  return false;
}

