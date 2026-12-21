import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { extname, normalize, resolve, sep } from 'node:path';
import type { AccrualEngine } from '../domain/accruals.ts';
import type { AuditVerifier } from '../domain/audit_verifier.ts';
import { AuthError, type AuthRbacService, type AuthSession, type ResourceGroup } from '../domain/auth_rbac.ts';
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
import { registerApprovalsRoutes } from '../domain/approvals_workflow.ts';
import { registerImportRoutes } from '../domain/import_engine.ts';
import { registerLoansRoutes } from '../domain/loans_emi.ts';
import { registerMultiEntityRoutes } from '../domain/multi_entity.ts';
import { registerRecurringRoutes } from '../domain/recurring_engine.ts';
import { registerReportBuilderRoutes } from '../domain/report_builder.ts';
import { registerYearEndRoutes } from '../domain/year_end_close.ts';
import { handleAccountingDepthRoutes } from './accounting_depth_routes.ts';
import { handleAnomalyRoutes } from './anomaly_routes.ts';
import { handleAssetsRoutes } from './assets_routes.ts';
import { handleAdvancedFinanceRoutes } from './advanced_finance_routes.ts';
import { handleAuthRoutes, parseCookieHeader, SESSION_COOKIE_NAME } from './auth_routes.ts';
import { handleBackupRoutes } from './backup_routes.ts';
import { handleBudgetRoutes } from './budget_routes.ts';
import { handleCostCenterRoutes } from './cost_center_routes.ts';
import { handleCrudRoutes } from './crud_routes.ts';
import { handleCrmRoutes } from './crm_routes.ts';
import { handleCrmExtendedRoutes } from './crm_extended_routes.ts';
import { handleErpExtensionsRoutes } from './erp_extensions_routes.ts';
import { handleExportRoutes } from './export_routes.ts';
import { handleGstExportRoutes } from './gst_export_routes.ts';
import { handleFxAccrualRoutes } from './fx_accrual_routes.ts';
import { handleIntegrationsRoutes } from './integrations_routes.ts';
import { handleInventoryRoutes } from './inventory_routes.ts';
import type { StructuredLogger } from './logger.ts';
import { handlePayrollRoutes } from './payroll_routes.ts';
import { handlePortalRoutes } from './portal_routes.ts';
import { handleProcurementRoutes } from './procurement_routes.ts';
import { handleReconcileExtendedRoutes } from './reconcile_routes.ts';
import { handleReferenceRoutes } from './reference_routes.ts';
import { handleReportBuilderRoutes } from './report_builder_routes.ts';
import { handleRolesAndAdminRoutes } from './roles_routes.ts';
import { handleSchedulerRoutes } from './scheduler_routes.ts';
import { getAppSettings, handleSettingsRoutes } from './settings_routes.ts';
import { handleSetupRoutes } from './setup_routes.ts';
import { handleSyncRoutes } from './sync_routes.ts';
import { handleTaxReturnRoutes } from './tax_return_routes.ts';
import { handleTemplateRoutes } from './template_routes.ts';
import { handleUiDepthRoutes } from './ui_depth_routes.ts';
import type { LedgerStorage } from '../storage.ts';
import { calculateInvoiceTaxes } from '../tax.ts';
import type {
  AccountType, AccrualMethod, AccrualScheduleType, InvoiceDirection,
  InvoiceLineItem, JournalLineInput, TaxSupplyType, TdsSectionCode,
} from '../types.ts';
import type { SqliteExtendedRepo } from './sqlite_extended_repo.ts';
import { ValidationError } from './validation.ts';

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
  auth?: AuthRbacService;
  logger?: StructuredLogger;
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

async function readJsonBody<T>(req: IncomingMessage, maxBytes: number = MAX_BODY_BYTES): Promise<T> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > maxBytes) throw new HttpStatusError(413, `Request payload exceeds ${Math.round(maxBytes / 1048576)} MiB limit`);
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
function applySecurityHeaders(req: IncomingMessage, res: ServerResponse): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'",
  );

  const allowlist = (process.env.CORS_ORIGINS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const origin = req.headers.origin;
  if (origin && allowlist.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  }
}

function resolveResourceGroup(pathname: string): ResourceGroup | null {
  if (pathname.startsWith('/api/crm') || pathname.startsWith('/api/crud/contacts') || pathname.startsWith('/api/portal-tokens')) return 'crm';
  if (pathname.startsWith('/api/crm-ext/expenses') || pathname.startsWith('/api/crm-ext/bills')) return 'expenses';
  if (pathname.startsWith('/api/statements') || pathname.startsWith('/api/audit') || pathname.startsWith('/api/dunning') || pathname.startsWith('/api/export') || pathname.startsWith('/api/gst-export') || pathname.startsWith('/api/anomalies') || pathname.startsWith('/api/report-center') || pathname.startsWith('/api/report-builder')) return 'reports';
  if (pathname.startsWith('/api/settings') || pathname.startsWith('/api/sync') || pathname.startsWith('/api/reference') || pathname.startsWith('/api/roles') || pathname.startsWith('/api/data-quality') || pathname.startsWith('/api/compliance-calendar') || pathname.startsWith('/api/erp') || pathname.startsWith('/api/finance')) return 'settings';
  if (pathname.startsWith('/api/backup')) return 'backup';
  if (pathname.startsWith('/api/auth/users')) return 'users';
  if (
    pathname.startsWith('/api/accounts') ||
    pathname.startsWith('/api/journals') ||
    pathname.startsWith('/api/periods') ||
    pathname.startsWith('/api/fx') ||
    pathname.startsWith('/api/accruals') ||
    pathname.startsWith('/api/tax') ||
    pathname.startsWith('/api/reconcile') ||
    pathname.startsWith('/api/budgets') ||
    pathname.startsWith('/api/assets') ||
    pathname.startsWith('/api/cost-centers') ||
    pathname.startsWith('/api/templates') ||
    pathname.startsWith('/api/gst') ||
    pathname.startsWith('/api/tds') ||
    pathname.startsWith('/api/inventory') ||
    pathname.startsWith('/api/procurement') ||
    pathname.startsWith('/api/depth') ||
    pathname.startsWith('/api/import-engine') ||
    pathname.startsWith('/api/recurring') ||
    pathname.startsWith('/api/loans') ||
    pathname.startsWith('/api/approvals') ||
    pathname.startsWith('/api/year-end') ||
    pathname.startsWith('/api/entities') ||
    pathname.startsWith('/api/crud')
  ) {
    return 'journals';
  }
  return null;
}

const rateBuckets = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(ip: string): void {
  const maxPerMin = Number(process.env.RATE_LIMIT_MAX ?? '600');
  const now = Date.now();
  const bucket = rateBuckets.get(ip);
  if (!bucket || bucket.resetAt <= now) {
    rateBuckets.set(ip, { count: 1, resetAt: now + 60_000 });
    return;
  }
  bucket.count += 1;
  if (bucket.count > maxPerMin) {
    throw new AuthError(429, 'RATE_LIMITED', 'Too many requests; please slow down');
  }
}

export function createLedgerHttpServer(ctx: LedgerCoreContext): Server {
  return createServer(async (req, res) => {
    const requestId = randomUUID();
    const method = (req.method ?? 'GET').toUpperCase();
    const parsedUrl = new URL(req.url ?? '/', 'http://127.0.0.1');
    const pathname = parsedUrl.pathname;
    applySecurityHeaders(req, res);

    if (method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    let currentSession: AuthSession | null = null;

    try {
      checkRateLimit(req.socket.remoteAddress ?? '127.0.0.1');

      if (!pathname.startsWith('/api/')) {
        if (method !== 'GET' && method !== 'HEAD') {
          return sendJson(res, 405, { code: 'METHOD_NOT_ALLOWED', message: 'Method not allowed', requestId });
        }
        await serveStaticFile(res, ctx.webRootDir, pathname);
        return;
      }

      if (method === 'GET' && pathname === '/api/health') {
        const audit = ctx.cqrs.executeQuery({ type: 'AUDIT_VERIFY', params: {} }) as { valid: boolean; totalEvents: number; latestChainHash: string };
        return sendJson(res, 200, { status: 'ok', service: 'ledgercore', auditValid: audit.valid, auditEvents: audit.totalEvents, latestChainHash: audit.latestChainHash, timestamp: new Date().toISOString() });
      }

      if (ctx.auth) {
        const cookies = parseCookieHeader(req.headers.cookie);
        currentSession = cookies[SESSION_COOKIE_NAME]
          ? ctx.auth.authenticateToken(cookies[SESSION_COOKIE_NAME])
          : null;

        if (await handleSetupRoutes(req, res, method, pathname, readJsonBody, sendJson, ctx.storage.getDatabase(), ctx.auth, Boolean(currentSession))) {
          return;
        }
        if (await handleAuthRoutes(req, res, method, pathname, readJsonBody, sendJson, ctx.auth, currentSession)) {
          return;
        }
        if (pathname === '/api/portal/view') {
          if (await handlePortalRoutes(req, res, method, pathname, parsedUrl, readJsonBody, sendJson, ctx.storage.getDatabase(), currentSession)) {
            return;
          }
        }

        if (!currentSession) {
          throw new AuthError(401, 'UNAUTHORIZED', 'Authentication required');
        }

        const group = resolveResourceGroup(pathname);
        if (group) {
          const mode = method === 'GET' || method === 'HEAD' ? 'read' : 'write';
          if (!ctx.auth.hasPermission(currentSession.user.role, group, mode)) {
            throw new AuthError(403, 'FORBIDDEN', `Role ${currentSession.user.role} lacks ${mode} access to ${group}`);
          }
        }

        if (await handleSettingsRoutes(req, res, method, pathname, readJsonBody, sendJson, ctx.storage, currentSession)) {
          return;
        }
        // Backup restore uploads base64-encoded SQLite files which exceed the 1 MiB JSON cap.
        if (await handleBackupRoutes(req, res, method, pathname, parsedUrl, (r) => readJsonBody(r, 16 * 1024 * 1024), sendJson, ctx.storage, currentSession)) {
          return;
        }
      }

      if (await handleInventoryRoutes(req, res, method, pathname, readJsonBody, sendJson, ctx.storage.getDatabase())) {
        return;
      }
      if (await handleProcurementRoutes(req, res, method, pathname, readJsonBody, sendJson, ctx.storage.getDatabase(), currentSession)) {
        return;
      }
      if (await handlePayrollRoutes(req, res, method, pathname, readJsonBody, sendJson, ctx.storage.getDatabase(), currentSession)) {
        return;
      }
      if (await handleSchedulerRoutes(req, res, method, pathname, sendJson, ctx.storage.getDatabase(), currentSession)) {
        return;
      }
      if (await handlePortalRoutes(req, res, method, pathname, parsedUrl, readJsonBody, sendJson, ctx.storage.getDatabase(), currentSession)) {
        return;
      }
      if (await handleAnomalyRoutes(req, res, method, pathname, readJsonBody, sendJson, ctx.storage.getDatabase(), currentSession)) {
        return;
      }
      if (await handleExportRoutes(req, res, method, pathname, parsedUrl, ctx.storage.getDatabase(), currentSession)) {
        return;
      }
      if (await handleGstExportRoutes(req, res, method, pathname, parsedUrl, ctx.storage.getDatabase(), currentSession)) {
        return;
      }
      if (await handleReportBuilderRoutes(req, res, method, pathname, parsedUrl, readJsonBody, sendJson, ctx.storage.getDatabase(), currentSession)) {
        return;
      }
      if (await handleReferenceRoutes(req, res, method, pathname, parsedUrl, readJsonBody, sendJson, ctx.storage.getDatabase(), currentSession)) {
        return;
      }
      if (await handleRolesAndAdminRoutes(req, res, method, pathname, parsedUrl, readJsonBody, sendJson, ctx.storage.getDatabase(), currentSession)) {
        return;
      }
      if (await handleErpExtensionsRoutes(req, res, method, pathname, parsedUrl, readJsonBody, sendJson, ctx.storage.getDatabase(), currentSession)) {
        return;
      }
      if (await handleAdvancedFinanceRoutes(req, res, method, pathname, readJsonBody, sendJson, currentSession)) {
        return;
      }
      if (await handleTemplateRoutes(req, res, method, pathname, readJsonBody, sendJson, ctx.storage.getDatabase())) {
        return;
      }
      if (await handleTaxReturnRoutes(req, res, method, pathname, readJsonBody, sendJson, ctx.storage.getDatabase(), currentSession)) {
        return;
      }
      if (await handleCostCenterRoutes(req, res, method, pathname, readJsonBody, sendJson, ctx.storage.getDatabase())) {
        return;
      }
      if (await handleBudgetRoutes(req, res, method, pathname, parsedUrl, readJsonBody, sendJson, ctx.storage.getDatabase())) {
        return;
      }
      if (await handleAssetsRoutes(req, res, method, pathname, parsedUrl, readJsonBody, sendJson, ctx.storage.getDatabase())) {
        return;
      }
      if (await handleReconcileExtendedRoutes(req, res, method, pathname, readJsonBody, sendJson, ctx.storage.getDatabase())) {
        return;
      }
      if (await handleFxAccrualRoutes(req, res, method, pathname, readJsonBody, sendJson, ctx.repo, ctx.fxEngine, ctx.accrualEngine)) {
        return;
      }
      if (await handleSyncRoutes(req, res, method, pathname, readJsonBody, sendJson, ctx.storage.getDatabase())) {
        return;
      }
      if (await handleUiDepthRoutes(req, res, method, pathname, parsedUrl, readJsonBody, sendJson, ctx.storage.getDatabase(), currentSession)) {
        return;
      }
      if (await handleAccountingDepthRoutes(req, res, method, pathname, readJsonBody, sendJson, ctx.storage.getDatabase(), currentSession)) {
        return;
      }
      if (await handleIntegrationsRoutes(req, res, method, pathname, readJsonBody, sendJson, ctx.storage.getDatabase(), currentSession)) {
        return;
      }
      const actorId = currentSession?.user.id ?? 'system';
      if (await registerImportRoutes(req, res, method, pathname, readJsonBody, sendJson, ctx.storage.getDatabase(), actorId)) return;
      if (await registerRecurringRoutes(req, res, method, pathname, readJsonBody, sendJson, ctx.storage.getDatabase())) return;
      if (await registerLoansRoutes(req, res, method, pathname, readJsonBody, sendJson, ctx.storage.getDatabase())) return;
      if (await registerApprovalsRoutes(req, res, method, pathname, readJsonBody, sendJson, ctx.storage.getDatabase(), actorId)) return;
      if (await registerYearEndRoutes(req, res, method, pathname, readJsonBody, sendJson, ctx.storage.getDatabase(), actorId)) return;
      if (await registerMultiEntityRoutes(req, res, method, pathname, readJsonBody, sendJson, ctx.storage.getDatabase(), actorId)) return;
      if (await registerReportBuilderRoutes(req, res, method, pathname, parsedUrl, readJsonBody, sendJson, ctx.storage.getDatabase(), actorId)) return;
      if (await handleCrudRoutes(req, res, method, pathname, parsedUrl, readJsonBody, sendJson)) {
        return;
      }

      if (
        await handleCrmRoutes(req, res, method, pathname, parsedUrl, readJsonBody, sendJson, {
          ledger: ctx.ledger,
          storage: ctx.storage,
        })
      ) {
        return;
      }

      if (await handleCrmExtendedRoutes(req, res, method, pathname, parsedUrl, readJsonBody, sendJson)) {
        return;
      }

      if (method === 'POST' && pathname === '/api/workspace/clear') {
        if (ctx.auth) {
          if (!currentSession || currentSession.user.role !== 'ADMIN') {
            throw new AuthError(403, 'FORBIDDEN', 'Only ADMIN can clear the workspace');
          }
          const body = await readJsonBody<{ confirmBusinessName?: string }>(req);
          const settings = getAppSettings(ctx.storage.getDatabase());
          if (!body.confirmBusinessName || body.confirmBusinessName.trim() !== settings.businessName) {
            throw new AuthError(400, 'CONFIRMATION_MISMATCH', 'Type the exact business name to confirm workspace reset');
          }
        }
        const db = ctx.storage.getDatabase();
        const tables = db.prepare(
          "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name != 'schema_migrations'"
        ).all() as Array<{ name: string }>;
        db.exec('PRAGMA foreign_keys = OFF;');
        try {
          let clearedTables = 0;
          for (const { name } of tables) {
            const safeName = name.replace(/"/g, '""');
            db.exec(`DELETE FROM "${safeName}";`);
            clearedTables += 1;
          }
          return sendJson(res, 200, { ok: true, clearedTables, timestamp: new Date().toISOString() });
        } finally {
          db.exec('PRAGMA foreign_keys = ON;');
        }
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

      sendJson(res, 404, { code: 'NOT_FOUND', message: `Unknown API route: ${method} ${pathname}`, requestId });
    } catch (err) {
      if (err instanceof AuthError) {
        ctx.logger?.warn(err.message, { requestId, userId: currentSession?.user.id, meta: { code: err.code } });
        sendJson(res, err.statusCode, { code: err.code, message: err.message, error: err.message, requestId });
        return;
      }
      if (err instanceof ValidationError) {
        sendJson(res, 400, { code: 'VALIDATION_ERROR', message: err.message, error: err.message, requestId });
        return;
      }
      const mapped = mapDomainErrorStatus(err);
      ctx.logger?.error(mapped.message, { requestId, userId: currentSession?.user.id });
      sendJson(res, mapped.status, {
        code: mapped.status >= 500 ? 'INTERNAL_ERROR' : 'DOMAIN_ERROR',
        message: mapped.status >= 500 ? 'Internal server error' : mapped.message,
        error: mapped.status >= 500 ? 'Internal server error' : mapped.message,
        requestId,
      });
    }
  });
}
