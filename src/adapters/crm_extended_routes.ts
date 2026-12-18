import type { IncomingMessage, ServerResponse } from 'node:http';
import { CrmAnalyticsEngine } from '../domain/crm_analytics.ts';
import {
  ExpensesBillsEngine,
  ExpensesBillsValidationError,
  type ExpenseCategory,
  type ExpenseClaimStatus,
  type VendorBillStatus,
} from '../domain/expenses_bills.ts';
import {
  SubscriptionsEngine,
  SubscriptionValidationError,
  type BillingCycle,
  type ReminderChannel,
  type ReminderTriggerEvent,
  type SubscriptionStatus,
} from '../domain/subscriptions.ts';

type ReadJsonBodyFn = <T>(req: IncomingMessage) => Promise<T>;
type SendJsonFn = (res: ServerResponse, status: number, payload: unknown) => void;

const subscriptionsEngine = new SubscriptionsEngine();
const expensesBillsEngine = new ExpensesBillsEngine();
const analyticsEngine = new CrmAnalyticsEngine();

export function getExtendedCrmEngines(): {
  subscriptionsEngine: SubscriptionsEngine;
  expensesBillsEngine: ExpensesBillsEngine;
  analyticsEngine: CrmAnalyticsEngine;
} {
  return { subscriptionsEngine, expensesBillsEngine, analyticsEngine };
}

function sendCsv(res: ServerResponse, filename: string, csv: string): void {
  res.writeHead(200, {
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': `attachment; filename="${filename}"`,
  });
  res.end(csv);
}

/**
 * Handles extended CRM & ERP routes under `/api/crm-ext/*`:
 * - Subscriptions & billing runs
 * - Reminder templates
 * - Expense claims
 * - Vendor bills & AP aging
 * - Executive KPI analytics
 */
export async function handleCrmExtendedRoutes(
  req: IncomingMessage,
  res: ServerResponse,
  method: string,
  pathname: string,
  parsedUrl: URL,
  readJsonBody: ReadJsonBodyFn,
  sendJson: SendJsonFn,
): Promise<boolean> {
  if (!pathname.startsWith('/api/crm-ext/')) {
    return false;
  }

  try {
    // --- Subscriptions ---
    if (method === 'GET' && pathname === '/api/crm-ext/subscriptions') {
      const status = parsedUrl.searchParams.get('status') as SubscriptionStatus | null;
      const customerName = parsedUrl.searchParams.get('customerName') ?? undefined;
      const subscriptions = subscriptionsEngine.listSubscriptions({
        status: status ?? undefined,
        customerName,
      });
      return sendJson(res, 200, { subscriptions, metrics: subscriptionsEngine.computeMetrics() }), true;
    }

    if (method === 'POST' && pathname === '/api/crm-ext/subscriptions') {
      const body = await readJsonBody<Record<string, unknown>>(req);
      const subscription = subscriptionsEngine.createSubscription({
        customerName: String(body.customerName ?? ''),
        customerEmail: body.customerEmail ? String(body.customerEmail) : undefined,
        planName: String(body.planName ?? ''),
        billingCycle: (body.billingCycle ? String(body.billingCycle) : 'MONTHLY') as BillingCycle,
        currency: body.currency ? String(body.currency) : 'INR',
        baseAmountMinor: Number(body.baseAmountMinor ?? 0),
        discountBps: body.discountBps !== undefined ? Number(body.discountBps) : 0,
        taxRateBps: body.taxRateBps !== undefined ? Number(body.taxRateBps) : 1800,
        startDate: String(body.startDate ?? new Date().toISOString().slice(0, 10)),
        trialEndDate: body.trialEndDate ? String(body.trialEndDate) : null,
        autoRenew: body.autoRenew !== undefined ? Boolean(body.autoRenew) : true,
        notes: body.notes ? String(body.notes) : '',
      });
      return sendJson(res, 201, { subscription }), true;
    }

    if (method === 'POST' && pathname === '/api/crm-ext/subscriptions/run-billing') {
      const body = await readJsonBody<Record<string, unknown>>(req);
      const asOfDate = String(body.asOfDate ?? new Date().toISOString().slice(0, 10));
      const result = subscriptionsEngine.runBillingDue(asOfDate);
      return sendJson(res, 200, { result }), true;
    }

    if (method === 'GET' && pathname === '/api/crm-ext/subscriptions/export.csv') {
      sendCsv(res, 'subscriptions.csv', subscriptionsEngine.exportSubscriptionsCsv());
      return true;
    }

    const subStatusMatch = pathname.match(/^\/api\/crm-ext\/subscriptions\/([^/]+)\/status$/);
    if (method === 'PUT' && subStatusMatch) {
      const body = await readJsonBody<Record<string, unknown>>(req);
      const subscription = subscriptionsEngine.transitionStatus(
        subStatusMatch[1],
        String(body.status ?? '') as SubscriptionStatus,
      );
      return sendJson(res, 200, { subscription }), true;
    }

    // --- Reminder Templates ---
    if (method === 'GET' && pathname === '/api/crm-ext/reminders') {
      const onlyActive = parsedUrl.searchParams.get('active') === 'true';
      return sendJson(res, 200, { templates: subscriptionsEngine.listReminderTemplates(onlyActive) }), true;
    }

    if (method === 'POST' && pathname === '/api/crm-ext/reminders') {
      const body = await readJsonBody<Record<string, unknown>>(req);
      const template = subscriptionsEngine.createReminderTemplate({
        templateCode: String(body.templateCode ?? ''),
        name: String(body.name ?? ''),
        channel: (body.channel ? String(body.channel) : 'EMAIL') as ReminderChannel,
        triggerEvent: (body.triggerEvent ? String(body.triggerEvent) : 'INVOICE_DUE') as ReminderTriggerEvent,
        daysOffset: body.daysOffset !== undefined ? Number(body.daysOffset) : 0,
        subjectTemplate: body.subjectTemplate ? String(body.subjectTemplate) : '',
        bodyTemplate: String(body.bodyTemplate ?? ''),
        isActive: body.isActive !== undefined ? Boolean(body.isActive) : true,
      });
      return sendJson(res, 201, { template }), true;
    }

    // --- Expense Claims ---
    if (method === 'GET' && pathname === '/api/crm-ext/expenses') {
      const status = parsedUrl.searchParams.get('status') as ExpenseClaimStatus | null;
      const department = parsedUrl.searchParams.get('department') ?? undefined;
      return (
        sendJson(res, 200, {
          claims: expensesBillsEngine.listExpenseClaims({ status: status ?? undefined, department }),
          summary: expensesBillsEngine.summarizeExpenses(),
        }),
        true
      );
    }

    if (method === 'POST' && pathname === '/api/crm-ext/expenses') {
      const body = await readJsonBody<Record<string, unknown>>(req);
      const claim = expensesBillsEngine.createExpenseClaim({
        employeeName: String(body.employeeName ?? ''),
        employeeEmail: body.employeeEmail ? String(body.employeeEmail) : undefined,
        department: body.department ? String(body.department) : 'General',
        category: (body.category ? String(body.category) : 'OTHER') as ExpenseCategory,
        currency: body.currency ? String(body.currency) : 'INR',
        amountMinor: Number(body.amountMinor ?? 0),
        taxAmountMinor: body.taxAmountMinor !== undefined ? Number(body.taxAmountMinor) : 0,
        expenseDate: String(body.expenseDate ?? new Date().toISOString().slice(0, 10)),
        merchantName: body.merchantName ? String(body.merchantName) : '',
        receiptRef: body.receiptRef ? String(body.receiptRef) : '',
        description: body.description ? String(body.description) : '',
      });
      return sendJson(res, 201, { claim }), true;
    }

    if (method === 'GET' && pathname === '/api/crm-ext/expenses/export.csv') {
      sendCsv(res, 'expense-claims.csv', expensesBillsEngine.exportExpensesCsv());
      return true;
    }

    const expActionMatch = pathname.match(/^\/api\/crm-ext\/expenses\/([^/]+)\/(approve|reject|reimburse)$/);
    if (method === 'POST' && expActionMatch) {
      const [, id, action] = expActionMatch;
      const body = await readJsonBody<Record<string, unknown>>(req);
      let claim;
      if (action === 'approve') {
        claim = expensesBillsEngine.approveExpenseClaim(id, String(body.approver ?? 'finance-approver'));
      } else if (action === 'reject') {
        claim = expensesBillsEngine.rejectExpenseClaim(id, String(body.approver ?? 'finance-approver'));
      } else {
        claim = expensesBillsEngine.reimburseExpenseClaim(
          id,
          body.journalEntryId ? String(body.journalEntryId) : undefined,
        );
      }
      return sendJson(res, 200, { claim }), true;
    }

    // --- Vendor Bills ---
    if (method === 'GET' && pathname === '/api/crm-ext/bills') {
      const status = parsedUrl.searchParams.get('status') as VendorBillStatus | null;
      const vendorName = parsedUrl.searchParams.get('vendorName') ?? undefined;
      return (
        sendJson(res, 200, {
          bills: expensesBillsEngine.listVendorBills({ status: status ?? undefined, vendorName }),
          aging: expensesBillsEngine.computeApAging(),
        }),
        true
      );
    }

    if (method === 'POST' && pathname === '/api/crm-ext/bills') {
      const body = await readJsonBody<Record<string, unknown>>(req);
      const bill = expensesBillsEngine.createVendorBill({
        vendorName: String(body.vendorName ?? ''),
        vendorGstin: body.vendorGstin ? String(body.vendorGstin) : '',
        currency: body.currency ? String(body.currency) : 'INR',
        subtotalMinor: Number(body.subtotalMinor ?? 0),
        taxAmountMinor: body.taxAmountMinor !== undefined ? Number(body.taxAmountMinor) : 0,
        tdsAmountMinor: body.tdsAmountMinor !== undefined ? Number(body.tdsAmountMinor) : 0,
        issueDate: String(body.issueDate ?? new Date().toISOString().slice(0, 10)),
        paymentTermsDays: body.paymentTermsDays !== undefined ? Number(body.paymentTermsDays) : 30,
        category: body.category ? String(body.category) : 'OPERATIONS',
        notes: body.notes ? String(body.notes) : '',
      });
      return sendJson(res, 201, { bill }), true;
    }

    if (method === 'GET' && pathname === '/api/crm-ext/bills/export.csv') {
      sendCsv(res, 'vendor-bills.csv', expensesBillsEngine.exportVendorBillsCsv());
      return true;
    }

    const billActionMatch = pathname.match(/^\/api\/crm-ext\/bills\/([^/]+)\/(approve|pay)$/);
    if (method === 'POST' && billActionMatch) {
      const [, id, action] = billActionMatch;
      const body = await readJsonBody<Record<string, unknown>>(req);
      const bill =
        action === 'approve'
          ? expensesBillsEngine.approveVendorBill(id)
          : expensesBillsEngine.recordBillPayment(
              id,
              Number(body.paymentMinor ?? 0),
              body.journalEntryId ? String(body.journalEntryId) : undefined,
            );
      return sendJson(res, 200, { bill }), true;
    }

    // --- Executive KPIs ---
    if (method === 'GET' && pathname === '/api/crm-ext/kpis') {
      const report = analyticsEngine.buildExecutiveReport({
        leads: [],
        quotes: [],
        tickets: [],
        subscriptionMetrics: subscriptionsEngine.computeMetrics(),
        apAging: expensesBillsEngine.computeApAging(),
        expenseSummary: expensesBillsEngine.summarizeExpenses(),
      });
      return sendJson(res, 200, { report }), true;
    }

    return sendJson(res, 404, { error: `Unknown extended CRM route: ${method} ${pathname}` }), true;
  } catch (err) {
    if (err instanceof SubscriptionValidationError || err instanceof ExpensesBillsValidationError) {
      return sendJson(res, 400, { error: err.message }), true;
    }
    throw err;
  }
}
