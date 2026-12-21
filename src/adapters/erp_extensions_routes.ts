import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import { AuthError, type AuthSession } from '../domain/auth_rbac.ts';
import {
  DEFAULT_EXPENSE_POLICIES,
  evaluateExpenseClaim,
  buildReimbursementBatch,
  type ExpenseClaimCandidate,
} from '../domain/expense_policies.ts';
import {
  IT_ACT_ASSET_BLOCKS,
  computeItActBlockDepreciation,
  computeDeferredTaxTiming,
  getItAssetBlockByCode,
  type BlockAddition,
  type BlockDisposal,
} from '../domain/fixed_asset_tax.ts';
import {
  BANK_PRESETS,
  parseBankStatementText,
  type BankPresetId,
} from '../domain/bank_statement_parser.ts';
import {
  buildEInvoiceJsonPayload,
  buildEWayBillPayload,
  computeEWayBillValidityDays,
  type EInvoiceInput,
  type EWayBillInput,
} from '../domain/gst_einvoice_eway.ts';
import {
  verifyAuditChain,
  buildPeriodSealCertificate,
  type ChainedAuditEvent,
} from '../domain/audit_trail_integrity.ts';
import {
  buildRepCommissionStatement,
  type CommissionPlan,
  type CommissionSaleInput,
} from '../domain/commission_engine.ts';
import {
  summarizeProjectFinancials,
  buildUnbilledInvoiceLines,
  computeEmployeeUtilization,
  type ProjectRecord,
  type TimesheetEntry,
  type ProjectExpense,
} from '../domain/projects_timesheets.ts';
import {
  buildDeferredRevenueSchedule,
  buildContractBillingSchedule,
  evaluateRenewalAlerts,
  calculateTerminationQuote,
  type ServiceContract,
} from '../domain/contracts_amc.ts';
import {
  evaluateCustomerCredit,
  computeCreditRiskScore,
  computeDueDateFromTerms,
  type CustomerCreditProfile,
  type CreditExposureSnapshot,
} from '../domain/credit_control.ts';
import {
  priceQuoteLine,
  selectActivePriceList,
  type PriceList,
  type PriceListItem,
  type DiscountRule,
} from '../domain/price_lists_discounts.ts';
import {
  FULL_HSN_SAC_CATALOG,
  searchFullHsnSac,
  summarizeCatalogByRate,
} from '../reference/hsn_sac_extended.ts';
import {
  EXTENDED_COA_PACKS,
  getExtendedCoaPackById,
  listExtendedCoaSummary,
} from '../reference/industry_coa_extended.ts';

type SendJson = (res: ServerResponse, status: number, body: unknown) => void;
type ReadJsonBody = (req: IncomingMessage) => Promise<unknown>;

export async function handleErpExtensionsRoutes(
  req: IncomingMessage,
  res: ServerResponse,
  method: string,
  pathname: string,
  parsedUrl: URL,
  readJsonBody: ReadJsonBody,
  sendJson: SendJson,
  db: DatabaseSync,
  currentSession: AuthSession | null,
): Promise<boolean> {
  if (!pathname.startsWith('/api/erp/')) return false;
  if (!currentSession) {
    throw new AuthError(401, 'UNAUTHORIZED', 'Authentication required.');
  }

  // Extended HSN / SAC catalog
  if (method === 'GET' && pathname === '/api/erp/hsn/search') {
    const q = parsedUrl.searchParams.get('q') ?? '';
    const kindParam = parsedUrl.searchParams.get('kind');
    const kind = kindParam === 'HSN' || kindParam === 'SAC' ? kindParam : undefined;
    const rateRaw = parsedUrl.searchParams.get('rateBps');
    const rateBps = rateRaw !== null && rateRaw !== '' ? Number(rateRaw) : undefined;
    const limit = Number(parsedUrl.searchParams.get('limit') ?? 60);
    const items = searchFullHsnSac(q, {
      kind,
      rateBps: Number.isFinite(rateBps) ? rateBps : undefined,
      limit: Number.isFinite(limit) ? limit : 60,
    });
    sendJson(res, 200, { totalCatalog: FULL_HSN_SAC_CATALOG.length, items });
    return true;
  }

  if (method === 'GET' && pathname === '/api/erp/hsn/summary') {
    sendJson(res, 200, { total: FULL_HSN_SAC_CATALOG.length, slabs: summarizeCatalogByRate() });
    return true;
  }

  // Extended Industry COA packs
  if (method === 'GET' && pathname === '/api/erp/coa-packs') {
    sendJson(res, 200, { packs: listExtendedCoaSummary() });
    return true;
  }

  if (method === 'GET' && pathname.startsWith('/api/erp/coa-packs/')) {
    const packId = decodeURIComponent(pathname.slice('/api/erp/coa-packs/'.length));
    const pack = getExtendedCoaPackById(packId);
    if (!pack) {
      sendJson(res, 404, { code: 'NOT_FOUND', message: `COA pack "${packId}" not found.` });
      return true;
    }
    sendJson(res, 200, pack);
    return true;
  }

  if (method === 'POST' && pathname === '/api/erp/coa-packs/apply') {
    if (currentSession.user.role !== 'ADMIN') {
      throw new AuthError(403, 'FORBIDDEN', 'Only ADMIN can apply an extended COA pack.');
    }
    const body = (await readJsonBody(req)) as { packId?: string };
    const pack = getExtendedCoaPackById(String(body?.packId ?? ''));
    if (!pack) {
      sendJson(res, 404, { code: 'NOT_FOUND', message: 'COA pack not found.' });
      return true;
    }
    let inserted = 0;
    db.exec('BEGIN IMMEDIATE');
    try {
      const stmt = db.prepare(
        `INSERT OR IGNORE INTO accounts (code, name, type, parent_code, is_active) VALUES (?, ?, ?, ?, 1)`,
      );
      for (const a of pack.accounts) {
        const result = stmt.run(a.code, a.name, a.type, a.parentCode);
        if (Number(result.changes ?? 0) > 0) inserted += 1;
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
    sendJson(res, 200, {
      packId: pack.id,
      totalInPack: pack.accounts.length,
      inserted,
      availablePacks: EXTENDED_COA_PACKS.length,
    });
    return true;
  }

  // Expense Policy Engine
  if (method === 'GET' && pathname === '/api/erp/expense-policies') {
    sendJson(res, 200, { rules: DEFAULT_EXPENSE_POLICIES });
    return true;
  }

  if (method === 'POST' && pathname === '/api/erp/expense-policies/evaluate') {
    const body = (await readJsonBody(req)) as {
      claim?: ExpenseClaimCandidate;
      existingClaims?: ExpenseClaimCandidate[];
    };
    if (!body?.claim) {
      sendJson(res, 400, { code: 'VALIDATION_ERROR', message: 'claim object is required.' });
      return true;
    }
    const result = evaluateExpenseClaim(body.claim, DEFAULT_EXPENSE_POLICIES, body.existingClaims ?? []);
    sendJson(res, 200, result);
    return true;
  }

  if (method === 'POST' && pathname === '/api/erp/expense-policies/batch') {
    const body = (await readJsonBody(req)) as { claims?: ExpenseClaimCandidate[]; batchDate?: string };
    const claims = Array.isArray(body?.claims) ? body.claims : [];
    const batchDate = body?.batchDate ?? new Date().toISOString().slice(0, 10);
    sendJson(res, 200, buildReimbursementBatch(claims, DEFAULT_EXPENSE_POLICIES, batchDate));
    return true;
  }

  // Income Tax Act WDV Block Depreciation & Deferred Tax
  if (method === 'GET' && pathname === '/api/erp/asset-tax/blocks') {
    sendJson(res, 200, { blocks: IT_ACT_ASSET_BLOCKS });
    return true;
  }

  if (method === 'POST' && pathname === '/api/erp/asset-tax/compute') {
    const body = (await readJsonBody(req)) as {
      blockCode?: string;
      financialYear?: string;
      fyStartDate?: string;
      fyEndDate?: string;
      openingWdvMinor?: number;
      additions?: BlockAddition[];
      disposals?: BlockDisposal[];
      bookDepreciationMinor?: number;
      effectiveTaxRateBps?: number;
    };
    const block = getItAssetBlockByCode(String(body?.blockCode ?? ''));
    if (!block) {
      sendJson(res, 404, { code: 'NOT_FOUND', message: 'Unknown IT Act asset block code.' });
      return true;
    }
    const fy = body?.financialYear ?? '2025-26';
    const dep = computeItActBlockDepreciation({
      block,
      financialYear: fy,
      fyStartDate: body?.fyStartDate ?? '2025-04-01',
      fyEndDate: body?.fyEndDate ?? '2026-03-31',
      openingWdvMinor: Number(body?.openingWdvMinor ?? 0),
      additions: Array.isArray(body?.additions) ? body.additions : [],
      disposals: Array.isArray(body?.disposals) ? body.disposals : [],
    });
    const deferredTax =
      typeof body?.bookDepreciationMinor === 'number'
        ? computeDeferredTaxTiming(fy, body.bookDepreciationMinor, dep.totalDepreciationMinor, body.effectiveTaxRateBps)
        : null;
    sendJson(res, 200, { depreciation: dep, deferredTax });
    return true;
  }

  // Multi-bank Statement Parser
  if (method === 'GET' && pathname === '/api/erp/bank-parser/presets') {
    sendJson(res, 200, { presets: BANK_PRESETS.map((p) => ({ id: p.id, label: p.label })) });
    return true;
  }

  if (method === 'POST' && pathname === '/api/erp/bank-parser/parse') {
    const body = (await readJsonBody(req)) as { text?: string; presetId?: BankPresetId };
    const text = String(body?.text ?? '');
    if (!text.trim()) {
      sendJson(res, 400, { code: 'VALIDATION_ERROR', message: 'Bank statement text is required.' });
      return true;
    }
    sendJson(res, 200, parseBankStatementText(text, body?.presetId ?? 'AUTO'));
    return true;
  }

  // India e-Invoice & e-Way Bill
  if (method === 'POST' && pathname === '/api/erp/gst/einvoice/build') {
    const body = (await readJsonBody(req)) as EInvoiceInput;
    if (!body?.seller || !body?.buyer || !Array.isArray(body?.lines)) {
      sendJson(res, 400, { code: 'VALIDATION_ERROR', message: 'seller, buyer, and lines are required.' });
      return true;
    }
    sendJson(res, 200, buildEInvoiceJsonPayload(body));
    return true;
  }

  if (method === 'POST' && pathname === '/api/erp/gst/eway/build') {
    const body = (await readJsonBody(req)) as EWayBillInput;
    if (!body?.fromGstin || !body?.toGstin) {
      sendJson(res, 400, { code: 'VALIDATION_ERROR', message: 'fromGstin and toGstin are required.' });
      return true;
    }
    sendJson(res, 200, buildEWayBillPayload(body));
    return true;
  }

  if (method === 'GET' && pathname === '/api/erp/gst/eway/validity') {
    const km = Number(parsedUrl.searchParams.get('km') ?? 0);
    const isOdc = parsedUrl.searchParams.get('odc') === 'true';
    sendJson(res, 200, { distanceKm: km, isOdc, validityDays: computeEWayBillValidityDays(km, isOdc) });
    return true;
  }

  // Tamper-Evident Audit Hash Chain
  if (method === 'POST' && pathname === '/api/erp/audit-chain/verify') {
    if (currentSession.user.role !== 'ADMIN' && currentSession.user.role !== 'ACCOUNTANT') {
      throw new AuthError(403, 'FORBIDDEN', 'Audit chain verification requires ADMIN or ACCOUNTANT role.');
    }
    const body = (await readJsonBody(req)) as { events?: ChainedAuditEvent[]; periodLabel?: string };
    const events = Array.isArray(body?.events) ? body.events : [];
    const verification = verifyAuditChain(events);
    const certificate = body?.periodLabel
      ? buildPeriodSealCertificate(body.periodLabel, events, currentSession.user.id)
      : null;
    sendJson(res, 200, { verification, certificate });
    return true;
  }

  // Sales Commissions
  if (method === 'POST' && pathname === '/api/erp/commissions/statement') {
    if (currentSession.user.role !== 'ADMIN' && currentSession.user.role !== 'ACCOUNTANT') {
      throw new AuthError(403, 'FORBIDDEN', 'Commission statements are restricted to ADMIN and ACCOUNTANT.');
    }
    const body = (await readJsonBody(req)) as {
      repId?: string;
      plan?: CommissionPlan;
      sales?: CommissionSaleInput[];
    };
    if (!body?.repId || !body?.plan || !Array.isArray(body?.sales)) {
      sendJson(res, 400, { code: 'VALIDATION_ERROR', message: 'repId, plan, and sales are required.' });
      return true;
    }
    sendJson(res, 200, buildRepCommissionStatement(body.repId, body.plan, body.sales));
    return true;
  }

  // Projects & Timesheets
  if (method === 'POST' && pathname === '/api/erp/projects/summary') {
    const body = (await readJsonBody(req)) as {
      project?: ProjectRecord;
      timesheets?: TimesheetEntry[];
      expenses?: ProjectExpense[];
      capacityByEmployee?: Record<string, number>;
    };
    if (!body?.project) {
      sendJson(res, 400, { code: 'VALIDATION_ERROR', message: 'project object is required.' });
      return true;
    }
    const ts = Array.isArray(body.timesheets) ? body.timesheets : [];
    const ex = Array.isArray(body.expenses) ? body.expenses : [];
    sendJson(res, 200, {
      summary: summarizeProjectFinancials(body.project, ts, ex),
      unbilledLines: buildUnbilledInvoiceLines(body.project, ts, ex),
      utilization: computeEmployeeUtilization(ts, body.capacityByEmployee ?? {}),
    });
    return true;
  }

  // Service Contracts / AMC
  if (method === 'POST' && pathname === '/api/erp/contracts/schedules') {
    const body = (await readJsonBody(req)) as {
      contract?: ServiceContract;
      terminationDate?: string;
      alreadyBilledMinor?: number;
    };
    if (!body?.contract) {
      sendJson(res, 400, { code: 'VALIDATION_ERROR', message: 'contract object is required.' });
      return true;
    }
    sendJson(res, 200, {
      deferredRevenue: buildDeferredRevenueSchedule(body.contract),
      billingSchedule: buildContractBillingSchedule(body.contract),
      terminationQuote: body.terminationDate
        ? calculateTerminationQuote(body.contract, body.terminationDate, Number(body.alreadyBilledMinor ?? 0))
        : null,
    });
    return true;
  }

  if (method === 'POST' && pathname === '/api/erp/contracts/renewals') {
    const body = (await readJsonBody(req)) as {
      contracts?: ServiceContract[];
      asOfDate?: string;
      upcomingWindowDays?: number;
    };
    const contracts = Array.isArray(body?.contracts) ? body.contracts : [];
    const asOfDate = body?.asOfDate ?? new Date().toISOString().slice(0, 10);
    sendJson(res, 200, { alerts: evaluateRenewalAlerts(contracts, asOfDate, body?.upcomingWindowDays ?? 60) });
    return true;
  }

  // Credit Control
  if (method === 'POST' && pathname === '/api/erp/credit-control/evaluate') {
    const body = (await readJsonBody(req)) as {
      profile?: CustomerCreditProfile;
      exposure?: CreditExposureSnapshot;
      proposedOrderMinor?: number;
      avgDaysLate?: number;
      disputedInvoices?: number;
      issueDate?: string;
    };
    if (!body?.profile || !body?.exposure) {
      sendJson(res, 400, { code: 'VALIDATION_ERROR', message: 'profile and exposure are required.' });
      return true;
    }
    const decision = evaluateCustomerCredit(body.profile, body.exposure, Number(body.proposedOrderMinor ?? 0));
    const risk = computeCreditRiskScore(
      body.profile,
      body.exposure,
      Number(body.avgDaysLate ?? 0),
      Number(body.disputedInvoices ?? 0),
    );
    const dueDate = body.issueDate
      ? computeDueDateFromTerms(body.issueDate, body.profile.paymentTermsDays)
      : null;
    sendJson(res, 200, { decision, risk, computedDueDate: dueDate });
    return true;
  }

  // Price Lists & Discount Rules
  if (method === 'POST' && pathname === '/api/erp/pricing/quote-line') {
    const body = (await readJsonBody(req)) as {
      priceLists?: PriceList[];
      item?: PriceListItem;
      qty?: number;
      customerGroup?: string | null;
      asOfDate?: string;
      rules?: DiscountRule[];
    };
    if (!body?.item) {
      sendJson(res, 400, { code: 'VALIDATION_ERROR', message: 'item is required.' });
      return true;
    }
    const asOfDate = body.asOfDate ?? new Date().toISOString().slice(0, 10);
    const selectedList = Array.isArray(body.priceLists)
      ? selectActivePriceList(body.priceLists, body.customerGroup ?? null, asOfDate)
      : null;
    const priced = priceQuoteLine(
      body.item,
      Number(body.qty ?? 1),
      body.customerGroup ?? null,
      asOfDate,
      Array.isArray(body.rules) ? body.rules : [],
    );
    sendJson(res, 200, { selectedListId: selectedList?.id ?? null, priced });
    return true;
  }

  return false;
}

