import { readFile } from 'node:fs/promises';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { extname, normalize, resolve, sep } from 'node:path';
import type { AccrualEngine } from '../domain/accruals.ts';
import type { AuditVerifier } from '../domain/audit_verifier.ts';
import type { DunningEngine } from '../domain/dunning.ts';
import type { FxEngine } from '../domain/fx_engine.ts';
import type { FinancialStatementsEngine } from '../domain/statements.ts';
import {
  aggregateHsnSummary, buildTaxInvoiceRecord, calculateTdsWithholding,
  evaluateItcEligibility, type BlockedItcCategory,
} from '../domain/tax_compliance.ts';
import { ClosedFiscalPeriodError, LedgerService, LedgerValidationError } from '../ledger.ts';
import { InProcessCqrsBus } from '../ports/ledger_port.ts';
import { BankReconciliationEngine, parseBankStatementCsv } from '../reconcile.ts';
import { handleCrudRoutes } from './crud_routes.ts';
import type { LedgerStorage } from '../storage.ts';
import { calculateInvoiceTaxes } from '../tax.ts';
import type {
  AccountType, AccrualMethod, AccrualScheduleType, InvoiceDirection,
  InvoiceLineItem, JournalLineInput, TaxSupplyType, TdsSectionCode,
} from '../types.ts';
import type { SqliteExtendedRepo } from './sqlite_extended_repo.ts';

export interface LedgerCoreContext {
  storage: LedgerStorage;
  repo: SqliteExtendedRepo;
  ledger: LedgerService;
  reconciler: BankReconciliationEngine;
  fxEngine: FxEngine;
  accrualEngine: AccrualEngine;
  dunningEngine: DunningEngine;
  statements: FinancialStatementsEngine;
  auditVerifier: AuditVerifier;
  cqrs: InProcessCqrsBus;
  webRootDir: string;
}

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

const MAX_BODY_BYTES = 1_048_576;

class HttpStatusError extends Error {
  public readonly statusCode: number;
  constructor(statusCode: number, message: string) {
    super(message);
    this.statusCode = statusCode;
  }
}

async function readJsonBody<T>(req: IncomingMessage): Promise<T> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > MAX_BODY_BYTES) throw new HttpStatusError(413, 'Request payload exceeds 1 MiB limit');
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {} as T;
  try {
    return JSON.parse(raw) as T;
  } catch {
    throw new HttpStatusError(400, 'Malformed JSON request body');
  }
}

function sendJson(res: ServerResponse, statusCode: number, data: unknown): void {
  const body = JSON.stringify(data);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function mapDomainErrorStatus(err: unknown): { status: number; message: string } {
  if (err instanceof HttpStatusError) return { status: err.statusCode, message: err.message };
  if (err instanceof ClosedFiscalPeriodError) return { status: 409, message: err.message };
  if (err instanceof LedgerValidationError) return { status: 422, message: err.message };
  if (err instanceof Error) {
    if (/not found/i.test(err.message)) return { status: 404, message: err.message };
    if (/UNIQUE constraint|already exists/i.test(err.message)) return { status: 409, message: err.message };
    return { status: 400, message: err.message };
  }
  return { status: 500, message: 'Internal server error' };
}

/**
 * Registers CQRS command & query handlers on the shared bus so HTTP and desktop
 * callers exercise the same application boundary.
 */
export function wireCqrsHandlers(ctx: Omit<LedgerCoreContext, 'cqrs'>): InProcessCqrsBus {
  const cqrs = new InProcessCqrsBus();

  cqrs.registerCommand('CREATE_ACCOUNT', (cmd) => {
    const p = cmd.payload as { code: string; name: string; accountType: AccountType; currency?: string };
    return ctx.ledger.createAccount({ ...p, actorId: cmd.actorId });
  });
  cqrs.registerCommand('POST_JOURNAL', (cmd) => {
    const p = cmd.payload as { entryDate: string; reference: string; description: string; currency: string; idempotencyKey?: string; lines: JournalLineInput[] };
    return ctx.ledger.postEntry({ ...p, createdBy: cmd.actorId });
  });
  cqrs.registerCommand('REVERSE_JOURNAL', (cmd) => {
    const p = cmd.payload as { entryId: string; reversalDate: string; reason: string };
    return ctx.ledger.reverseEntry(p.entryId, p.reversalDate, cmd.actorId, p.reason);
  });
  cqrs.registerCommand('LOCK_PERIOD', (cmd) => {
    const p = cmd.payload as { periodKey: string; lockedAt?: string };
    const lockedAt = p.lockedAt ?? new Date().toISOString();
    ctx.repo.lockFiscalPeriod(p.periodKey, cmd.actorId, lockedAt);
    return { periodKey: p.periodKey, status: 'LOCKED', lockedAt };
  });
  cqrs.registerCommand('UPSERT_FX_RATE', (cmd) => {
    const p = cmd.payload as { baseCurrency: string; quoteCurrency: string; rateMicros: number; effectiveDate: string; source?: string };
    return ctx.fxEngine.recordRate({ ...p, actorId: cmd.actorId });
  });
  cqrs.registerCommand('REVALUE_FX', (cmd) => {
    const p = cmd.payload as { asOfDate: string; functionalCurrency?: string; fxRevaluationAssetAccountId?: string; fxGainAccountId?: string; fxLossAccountId?: string; bookedRatesByAccountId?: Record<string, number> };
    const accounts = ctx.repo.listAccounts();
    const findByCode = (code: string) => accounts.find((a) => a.code === code)?.id;
    const assetId = p.fxRevaluationAssetAccountId ?? findByCode('1010') ?? accounts[0]?.id;
    const gainId = p.fxGainAccountId ?? findByCode('4910') ?? accounts.find((a) => a.accountType === 'REVENUE')?.id;
    const lossId = p.fxLossAccountId ?? findByCode('5920') ?? accounts.find((a) => a.accountType === 'EXPENSE')?.id;
    if (!assetId || !gainId || !lossId) throw new HttpStatusError(400, 'Missing FX revaluation, gain, or loss account IDs');
    return ctx.fxEngine.revalueMonetaryAccounts({
      asOfDate: p.asOfDate, functionalCurrency: p.functionalCurrency ?? 'INR',
      fxRevaluationAssetAccountId: assetId, fxGainAccountId: gainId, fxLossAccountId: lossId,
      bookedRatesByAccountId: p.bookedRatesByAccountId, actorId: cmd.actorId,
    });
  });
  cqrs.registerCommand('CREATE_ACCRUAL_SCHEDULE', (cmd) => {
    const p = cmd.payload as { scheduleType: AccrualScheduleType; reference: string; description: string; totalAmountMinor: number; currency: string; startDate: string; endDate: string; sourceAccountId: string; targetAccountId: string; method: AccrualMethod };
    return ctx.accrualEngine.createSchedule({ ...p, actorId: cmd.actorId });
  });
  cqrs.registerCommand('RUN_ACCRUAL_PERIOD', (cmd) => ctx.accrualEngine.runPeriodAccruals((cmd.payload as { periodKey: string }).periodKey, cmd.actorId));
  cqrs.registerCommand('RECONCILE_CSV', (cmd) => {
    const p = cmd.payload as { bankAccountId: string; csvText: string; maxDateWindowDays?: number; minConfidence?: number };
    const rows = parseBankStatementCsv(p.csvText, p.bankAccountId);
    const importedAt = new Date().toISOString();
    for (const row of rows) ctx.repo.insertBankTransaction(row, importedAt, cmd.actorId);
    const matches = ctx.reconciler.reconcileBankAccount({ bankAccountId: p.bankAccountId, actorId: cmd.actorId, maxDateWindowDays: p.maxDateWindowDays, minConfidence: p.minConfidence });
    return { importedCount: rows.length, matchedCount: matches.length, matches, unreconciledCount: ctx.repo.listUnreconciledBankTransactions(p.bankAccountId).length };
  });
  cqrs.registerCommand('CREATE_TAX_INVOICE', (cmd) => {
    const p = cmd.payload as {
      invoiceNumber: string; direction: InvoiceDirection; counterpartyName: string; counterpartyGstin?: string; counterpartyEmail?: string;
      supplyType: TaxSupplyType; currency: string; issueDate: string; dueDate: string; taxInclusive: boolean; reverseCharge: boolean;
      tdsSection?: TdsSectionCode; panProvided?: boolean; items: InvoiceLineItem[]; blockedItcCategory?: BlockedItcCategory; gstr2bMatched?: boolean;
    };
    const invoice = buildTaxInvoiceRecord(p);
    ctx.repo.saveTaxInvoice(invoice, cmd.actorId);
    let itc = null;
    if (invoice.direction === 'INBOUND') {
      itc = evaluateItcEligibility({ invoice, blockedCategory: p.blockedItcCategory ?? 'NONE', gstr2bMatched: p.gstr2bMatched ?? true, isReverseCharge: p.reverseCharge, reverseChargePaid: !p.reverseCharge });
      ctx.repo.saveItcCredit(itc, cmd.actorId);
    }
    return { invoice, itc };
  });
  cqrs.registerCommand('EVALUATE_DUNNING', (cmd) => {
    const p = cmd.payload as { asOfDate: string; annualLateFeeRateBps?: number };
    const accounts = ctx.repo.listAccounts();
    return ctx.dunningEngine.evaluateAllReceivables({
      asOfDate: p.asOfDate, annualLateFeeRateBps: p.annualLateFeeRateBps, actorId: cmd.actorId,
      arAccountId: accounts.find((a) => a.code === '1200')?.id, lateFeeIncomeAccountId: accounts.find((a) => a.code === '4090')?.id,
    });
  });
  cqrs.registerCommand('SETTLE_INVOICE', (cmd) => {
    const p = cmd.payload as { invoiceId: string; paymentAmountMinor: number; settlementDate: string };
    return ctx.dunningEngine.settleInvoice({ ...p, actorId: cmd.actorId });
  });

  cqrs.registerQuery('LIST_ACCOUNTS', () => ctx.repo.listAccounts().map((acc) => ({ ...acc, balance: ctx.ledger.getAccountBalance(acc.id) })));
  cqrs.registerQuery('LIST_JOURNALS', (q) => ctx.repo.listJournalEntries(((q.params ?? {}) as { limit?: number }).limit ?? 100));
  cqrs.registerQuery('TRIAL_BALANCE', (q) => ctx.statements.getTrialBalance((q.params ?? {}) as { asOfPeriod?: string; currency?: string }));
  cqrs.registerQuery('PNL', (q) => ctx.statements.getProfitAndLoss((q.params ?? {}) as { fromPeriod?: string; toPeriod?: string; currency?: string }));
  cqrs.registerQuery('BALANCE_SHEET', (q) => ctx.statements.getBalanceSheet((q.params ?? {}) as { asOfPeriod?: string; currency?: string }));
  cqrs.registerQuery('CASH_FLOW', (q) => ctx.statements.getCashFlowStatement((q.params ?? {}) as { fromPeriod?: string; toPeriod?: string; currency?: string }));
  cqrs.registerQuery('AUDIT_VERIFY', () => ctx.auditVerifier.verifyIntegrity());

  return cqrs;
}

async function serveStaticFile(res: ServerResponse, webRootDir: string, urlPath: string): Promise<void> {
  const cleanPath = urlPath === '/' ? '/index.html' : urlPath;
  const resolvedRoot = resolve(webRootDir);
  const candidate = normalize(resolve(resolvedRoot, `.${cleanPath}`));
  if (candidate !== resolvedRoot && !candidate.startsWith(`${resolvedRoot}${sep}`)) {
    sendJson(res, 403, { error: 'Forbidden path' });
    return;
  }
  try {
    const data = await readFile(candidate);
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[extname(candidate).toLowerCase()] ?? 'application/octet-stream',
      'Content-Length': data.length,
      'X-Content-Type-Options': 'nosniff',
    });
    res.end(data);
  } catch {
    sendJson(res, 404, { error: `Asset not found: ${cleanPath}` });
  }
}

/**
 * Creates the pure `node:http` server serving both the CQRS JSON REST API and
 * the static Swiss Editorial Fintech web application from `web/`.
 */
export function createLedgerHttpServer(ctx: LedgerCoreContext): Server {
  return createServer(async (req, res) => {
    const method = (req.method ?? 'GET').toUpperCase();
    const parsedUrl = new URL(req.url ?? '/', 'http://127.0.0.1');
    const pathname = parsedUrl.pathname;

    try {
      if (!pathname.startsWith('/api/')) {
        if (method !== 'GET' && method !== 'HEAD') return sendJson(res, 405, { error: 'Method not allowed' });
        await serveStaticFile(res, ctx.webRootDir, pathname);
        return;
      }

      if (await handleCrudRoutes(req, res, method, pathname, parsedUrl, readJsonBody, sendJson)) {
        return;
      }

      if (method === 'GET' && pathname === '/api/health') {
        const audit = ctx.cqrs.executeQuery({ type: 'AUDIT_VERIFY', params: {} }) as { valid: boolean; totalEvents: number; latestChainHash: string };
        return sendJson(res, 200, { status: 'ok', service: 'ledgercore', auditValid: audit.valid, auditEvents: audit.totalEvents, latestChainHash: audit.latestChainHash, timestamp: new Date().toISOString() });
      }
      if (method === 'GET' && pathname === '/api/accounts') return sendJson(res, 200, { accounts: ctx.cqrs.executeQuery({ type: 'LIST_ACCOUNTS', params: {} }) });
      if (method === 'POST' && pathname === '/api/accounts') {
        const body = await readJsonBody<Record<string, unknown>>(req);
        return sendJson(res, 201, { account: ctx.cqrs.dispatchCommand({ type: 'CREATE_ACCOUNT', actorId: String(body.actorId ?? 'web-controller'), payload: body }) });
      }
      if (method === 'GET' && pathname === '/api/journals') {
        const limit = Number(parsedUrl.searchParams.get('limit') ?? '100');
        return sendJson(res, 200, { entries: ctx.cqrs.executeQuery({ type: 'LIST_JOURNALS', params: { limit: Number.isFinite(limit) && limit > 0 ? limit : 100 } }) });
      }
      if (method === 'POST' && pathname === '/api/journals') {
        const body = await readJsonBody<Record<string, unknown>>(req);
        return sendJson(res, 201, { entry: ctx.cqrs.dispatchCommand({ type: 'POST_JOURNAL', actorId: String(body.createdBy ?? body.actorId ?? 'web-controller'), payload: body }) });
      }
      if (method === 'POST' && pathname === '/api/journals/reverse') {
        const body = await readJsonBody<Record<string, unknown>>(req);
        return sendJson(res, 201, { reversal: ctx.cqrs.dispatchCommand({ type: 'REVERSE_JOURNAL', actorId: String(body.actorId ?? 'web-controller'), payload: body }) });
      }
      if (method === 'GET' && pathname === '/api/periods') return sendJson(res, 200, { periods: ctx.repo.listFiscalPeriods() });
      if (method === 'POST' && pathname === '/api/periods/lock') {
        const body = await readJsonBody<Record<string, unknown>>(req);
        return sendJson(res, 200, ctx.cqrs.dispatchCommand({ type: 'LOCK_PERIOD', actorId: String(body.actorId ?? 'web-controller'), payload: body }));
      }
      if (method === 'POST' && pathname === '/api/tax/calculate') {
        const body = await readJsonBody<{ currency?: string; supplyType?: TaxSupplyType; taxInclusive?: boolean; reverseCharge?: boolean; tdsSection?: TdsSectionCode; panProvided?: boolean; items?: InvoiceLineItem[] }>(req);
        const items = Array.isArray(body.items) ? body.items : [];
        const computed = calculateInvoiceTaxes({ currency: body.currency ?? 'INR', supplyType: body.supplyType ?? 'INTRA_STATE', taxInclusive: Boolean(body.taxInclusive), reverseCharge: Boolean(body.reverseCharge), items });
        const tds = calculateTdsWithholding({ section: body.tdsSection ?? 'NONE', taxableBaseMinor: computed.subtotalTaxableMinor, grossTotalMinor: computed.payableByRecipientMinor, panProvided: body.panProvided ?? true });
        return sendJson(res, 200, { computed, tds, hsnSummary: aggregateHsnSummary([{ items, computed }]) });
      }
      if (method === 'GET' && pathname === '/api/tax/invoices') {
        const dir = parsedUrl.searchParams.get('direction') as InvoiceDirection | null;
        return sendJson(res, 200, { invoices: ctx.repo.listTaxInvoices(dir ?? undefined) });
      }
      if (method === 'POST' && pathname === '/api/tax/invoices') {
        const body = await readJsonBody<Record<string, unknown>>(req);
        return sendJson(res, 201, ctx.cqrs.dispatchCommand({ type: 'CREATE_TAX_INVOICE', actorId: String(body.actorId ?? 'web-controller'), payload: body }));
      }
      if (method === 'GET' && pathname === '/api/tax/itc') {
        return sendJson(res, 200, { itcCredits: ctx.repo.listItcCredits(parsedUrl.searchParams.get('periodKey') ?? undefined) });
      }
      if (method === 'GET' && pathname === '/api/fx/rates') {
        return sendJson(res, 200, { rates: ctx.repo.listFxRates(parsedUrl.searchParams.get('asOfDate') ?? undefined) });
      }
      if (method === 'POST' && pathname === '/api/fx/rates') {
        const body = await readJsonBody<Record<string, unknown>>(req);
        return sendJson(res, 201, { rate: ctx.cqrs.dispatchCommand({ type: 'UPSERT_FX_RATE', actorId: String(body.actorId ?? 'treasury-desk'), payload: body }) });
      }
      if (method === 'POST' && pathname === '/api/fx/revalue') {
        const body = await readJsonBody<Record<string, unknown>>(req);
        return sendJson(res, 200, { report: ctx.cqrs.dispatchCommand({ type: 'REVALUE_FX', actorId: String(body.actorId ?? 'treasury-desk'), payload: { asOfDate: body.asOfDate ?? new Date().toISOString().slice(0, 10), ...body } }) });
      }
      if (method === 'GET' && pathname === '/api/accruals') return sendJson(res, 200, { schedules: ctx.repo.listAccrualSchedules() });
      if (method === 'POST' && pathname === '/api/accruals/schedule') {
        const body = await readJsonBody<Record<string, unknown>>(req);
        return sendJson(res, 201, { schedule: ctx.cqrs.dispatchCommand({ type: 'CREATE_ACCRUAL_SCHEDULE', actorId: String(body.actorId ?? 'web-controller'), payload: body }) });
      }
      if (method === 'POST' && pathname === '/api/accruals/run') {
        const body = await readJsonBody<Record<string, unknown>>(req);
        return sendJson(res, 200, ctx.cqrs.dispatchCommand({ type: 'RUN_ACCRUAL_PERIOD', actorId: String(body.actorId ?? 'web-controller'), payload: body }));
      }
      if (method === 'GET' && pathname === '/api/statements/trial-balance') {
        return sendJson(res, 200, ctx.cqrs.executeQuery({ type: 'TRIAL_BALANCE', params: { asOfPeriod: parsedUrl.searchParams.get('asOfPeriod') ?? undefined, currency: parsedUrl.searchParams.get('currency') ?? 'INR' } }));
      }
      if (method === 'GET' && pathname === '/api/statements/pnl') {
        return sendJson(res, 200, ctx.cqrs.executeQuery({ type: 'PNL', params: { fromPeriod: parsedUrl.searchParams.get('fromPeriod') ?? undefined, toPeriod: parsedUrl.searchParams.get('toPeriod') ?? undefined, currency: parsedUrl.searchParams.get('currency') ?? 'INR' } }));
      }
      if (method === 'GET' && pathname === '/api/statements/balance-sheet') {
        return sendJson(res, 200, ctx.cqrs.executeQuery({ type: 'BALANCE_SHEET', params: { asOfPeriod: parsedUrl.searchParams.get('asOfPeriod') ?? undefined, currency: parsedUrl.searchParams.get('currency') ?? 'INR' } }));
      }
      if (method === 'GET' && pathname === '/api/statements/cash-flow') {
        return sendJson(res, 200, ctx.cqrs.executeQuery({ type: 'CASH_FLOW', params: { fromPeriod: parsedUrl.searchParams.get('fromPeriod') ?? undefined, toPeriod: parsedUrl.searchParams.get('toPeriod') ?? undefined, currency: parsedUrl.searchParams.get('currency') ?? 'INR' } }));
      }
      if (method === 'GET' && pathname === '/api/reconcile/transactions') return sendJson(res, 200, { transactions: ctx.storage.listAllBankTransactions() });
      if (method === 'POST' && pathname === '/api/reconcile/csv') {
        const body = await readJsonBody<Record<string, unknown>>(req);
        return sendJson(res, 200, ctx.cqrs.dispatchCommand({ type: 'RECONCILE_CSV', actorId: String(body.actorId ?? 'treasury-reconciler'), payload: body }));
      }
      if (method === 'GET' && pathname === '/api/dunning') {
        const asOfDate = parsedUrl.searchParams.get('asOfDate') ?? new Date().toISOString().slice(0, 10);
        return sendJson(res, 200, { cases: ctx.repo.listDunningCases(), summary: ctx.dunningEngine.summarizeAging(asOfDate) });
      }
      if (method === 'POST' && pathname === '/api/dunning/evaluate') {
        const body = await readJsonBody<Record<string, unknown>>(req);
        return sendJson(res, 200, { cases: ctx.cqrs.dispatchCommand({ type: 'EVALUATE_DUNNING', actorId: String(body.actorId ?? 'ar-dunning-bot'), payload: { asOfDate: body.asOfDate ?? new Date().toISOString().slice(0, 10), ...body } }) });
      }
      if (method === 'POST' && pathname === '/api/dunning/settle') {
        const body = await readJsonBody<Record<string, unknown>>(req);
        return sendJson(res, 200, ctx.cqrs.dispatchCommand({ type: 'SETTLE_INVOICE', actorId: String(body.actorId ?? 'ar-controller'), payload: body }));
      }
      if (method === 'GET' && pathname === '/api/audit/verify') return sendJson(res, 200, ctx.cqrs.executeQuery({ type: 'AUDIT_VERIFY', params: {} }));
      if (method === 'GET' && pathname === '/api/audit/events') {
        const limit = Number(parsedUrl.searchParams.get('limit') ?? '100');
        const safeLimit = Number.isFinite(limit) && limit > 0 ? limit : 100;
        return sendJson(res, 200, { events: ctx.repo.listAllAuditEvents(safeLimit), anchors: ctx.repo.listAuditAnchors(safeLimit) });
      }

      sendJson(res, 404, { error: `Unknown API route: ${method} ${pathname}` });
    } catch (err) {
      const mapped = mapDomainErrorStatus(err);
      sendJson(res, mapped.status, { error: mapped.message });
    }
  });
}
