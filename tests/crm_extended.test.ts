import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { describe, it } from 'node:test';
import { CrmAnalyticsEngine } from '../src/domain/crm_analytics.ts';
import { ExpensesBillsEngine } from '../src/domain/expenses_bills.ts';
import { SubscriptionsEngine } from '../src/domain/subscriptions.ts';
import { handleCrmExtendedRoutes } from '../src/adapters/crm_extended_routes.ts';

describe('SubscriptionsEngine unit', () => {
  it('creates subscriptions, runs billing due, computes MRR/ARR, and renders reminder templates', () => {
    const engine = new SubscriptionsEngine();
    const sub = engine.createSubscription({
      customerName: 'Acme Corp',
      customerEmail: 'billing@acme.test',
      planName: 'Enterprise',
      billingCycle: 'MONTHLY',
      baseAmountMinor: 100000,
      discountBps: 1000,
      taxRateBps: 1800,
      startDate: '2026-12-01',
    });

    assert.equal(sub.status, 'ACTIVE');
    assert.equal(sub.netAmountMinor, 106200);

    const run = engine.runBillingDue('2026-12-01');
    assert.equal(run.processedCount, 1);
    assert.equal(run.totalBilledMinor, 106200);
    assert.equal(run.generatedInvoices[0].nextBillingDate, '2027-01-01');

    const metrics = engine.computeMetrics('2026-12-01');
    assert.equal(metrics.activeCount, 1);
    assert.equal(metrics.mrrMinor, 106200);
    assert.equal(metrics.arrMinor, 1274400);

    const tpl = engine.createReminderTemplate({
      templateCode: 'REM-CUSTOM-1',
      name: 'Custom Reminder',
      channel: 'EMAIL',
      triggerEvent: 'INVOICE_OVERDUE',
      subjectTemplate: 'Overdue {{invoiceNumber}}',
      bodyTemplate: 'Hello {{customerName}}, please pay {{amount}}.',
    });
    const rendered = engine.renderReminder(tpl.id, {
      invoiceNumber: 'INV-42',
      customerName: 'Acme Corp',
      amount: 'INR 1062.00',
    });
    assert.equal(rendered.subject, 'Overdue INV-42');
    assert.equal(rendered.body, 'Hello Acme Corp, please pay INR 1062.00.');
  });
});

describe('ExpensesBillsEngine unit', () => {
  it('manages expense claim approval/reimbursement and vendor bill AP aging', () => {
    const engine = new ExpensesBillsEngine();
    const claim = engine.createExpenseClaim({
      employeeName: 'Priya Sharma',
      department: 'Engineering',
      category: 'TRAVEL',
      amountMinor: 50000,
      taxAmountMinor: 2500,
      expenseDate: '2026-11-20',
    });
    assert.equal(claim.totalAmountMinor, 52500);

    const approved = engine.approveExpenseClaim(claim.id, 'cfo@ledgercore.test');
    assert.equal(approved.status, 'APPROVED');
    const reimbursed = engine.reimburseExpenseClaim(claim.id, 'JRN-101');
    assert.equal(reimbursed.status, 'REIMBURSED');

    const bill = engine.createVendorBill({
      vendorName: 'CloudHost India',
      subtotalMinor: 200000,
      taxAmountMinor: 36000,
      tdsAmountMinor: 20000,
      issueDate: '2026-10-01',
      paymentTermsDays: 30,
    });
    assert.equal(bill.totalPayableMinor, 216000);
    assert.equal(bill.dueDate, '2026-10-31');

    engine.approveVendorBill(bill.id);
    const partial = engine.recordBillPayment(bill.id, 100000);
    assert.equal(partial.status, 'PARTIALLY_PAID');

    const aging = engine.computeApAging('2026-12-01');
    assert.equal(aging.totalOutstandingMinor, 116000);
    assert.equal(aging.overdueCount, 1);
  });
});

describe('CrmAnalyticsEngine unit', () => {
  it('aggregates executive KPIs across CRM and finance', () => {
    const analytics = new CrmAnalyticsEngine();
    const report = analytics.buildExecutiveReport({
      leads: [{ stage: 'NEGOTIATION', estimatedValueMinor: 100000 }],
      quotes: [{ status: 'ACCEPTED', totalMinor: 80000 }],
      tickets: [{ status: 'OPEN', priority: 'URGENT' }],
      subscriptionMetrics: {
        totalSubscriptions: 2,
        activeCount: 2,
        pausedCount: 0,
        cancelledCount: 0,
        pastDueCount: 0,
        mrrMinor: 150000,
        arrMinor: 1800000,
        churnRatePct: 0,
        upcomingRenewalsCount: 1,
      },
      apAging: {
        asOfDate: '2026-12-01',
        totalOutstandingMinor: 50000,
        bucket0To30Minor: 50000,
        bucket31To60Minor: 0,
        bucket61To90Minor: 0,
        bucketOver90Minor: 0,
        overdueCount: 0,
      },
      expenseSummary: {
        totalClaims: 1,
        totalApprovedMinor: 20000,
        totalReimbursedMinor: 20000,
        pendingApprovalCount: 0,
        byCategory: { TRAVEL: 20000 },
        byDepartment: { Engineering: 20000 },
      },
    });

    assert.equal(report.revenue.pipelineWeightedMinor, 75000);
    assert.equal(report.revenue.quoteConversionRatePct, 100);
    assert.equal(report.operations.urgentTicketsCount, 1);
    assert.equal(report.netMonthlyRunRateMinor, 130000);
  });
});

describe('Extended CRM HTTP E2E', () => {
  it('serves /api/crm-ext/* endpoints for subscriptions, expenses, bills, and KPIs', async () => {
    const server = createServer(async (req, res) => {
      const method = req.method ?? 'GET';
      const parsedUrl = new URL(req.url ?? '/', 'http://127.0.0.1');
      const readJsonBody = async <T>(r: typeof req): Promise<T> => {
        const chunks: Buffer[] = [];
        for await (const chunk of r) chunks.push(Buffer.from(chunk));
        const raw = Buffer.concat(chunks).toString('utf8').trim();
        return (raw ? JSON.parse(raw) : {}) as T;
      };
      const sendJson = (r: typeof res, status: number, payload: unknown): void => {
        r.writeHead(status, { 'Content-Type': 'application/json' });
        r.end(JSON.stringify(payload));
      };
      const handled = await handleCrmExtendedRoutes(
        req,
        res,
        method,
        parsedUrl.pathname,
        parsedUrl,
        readJsonBody,
        sendJson,
      );
      if (!handled) {
        sendJson(res, 404, { error: 'Not found' });
      }
    });

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const address = server.address();
    const port = typeof address === 'object' && address ? address.port : 0;
    const baseUrl = `http://127.0.0.1:${port}`;

    try {
      const subRes = await fetch(`${baseUrl}/api/crm-ext/subscriptions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName: 'Beta Ltd',
          planName: 'Pro',
          billingCycle: 'MONTHLY',
          baseAmountMinor: 50000,
          startDate: '2026-12-01',
        }),
      });
      assert.equal(subRes.status, 201);

      const expRes = await fetch(`${baseUrl}/api/crm-ext/expenses`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          employeeName: 'Aarav',
          category: 'SOFTWARE',
          amountMinor: 12000,
          expenseDate: '2026-12-01',
        }),
      });
      assert.equal(expRes.status, 201);

      const billRes = await fetch(`${baseUrl}/api/crm-ext/bills`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          vendorName: 'NetGrid',
          subtotalMinor: 30000,
          issueDate: '2026-12-01',
        }),
      });
      assert.equal(billRes.status, 201);

      const kpiRes = await fetch(`${baseUrl}/api/crm-ext/kpis`);
      assert.equal(kpiRes.status, 200);
      const kpiData = (await kpiRes.json()) as { report: { operations: { activeSubscriptions: number } } };
      assert.equal(kpiData.report.operations.activeSubscriptions, 1);
    } finally {
      await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
    }
  });
});

describe('SubscriptionsEngine extended edge cases', () => {
  it('computes proration for mid-cycle upgrades and downgrades', () => {
    const engine = new SubscriptionsEngine();
    const upgrade = engine.calculateProration(100000, 200000, 15, 30);
    assert.equal(upgrade.creditMinor, 50000);
    assert.equal(upgrade.chargeMinor, 100000);
    assert.equal(upgrade.netAdjustmentMinor, 50000);

    const downgrade = engine.calculateProration(200000, 100000, 15, 30);
    assert.equal(downgrade.netAdjustmentMinor, -50000);

    assert.throws(() => engine.calculateProration(100000, 200000, 40, 30));
  });

  it('previews upcoming renewals within horizon and exports CSV', () => {
    const engine = new SubscriptionsEngine();
    engine.createSubscription({
      customerName: 'Renewal Corp',
      planName: 'Growth',
      billingCycle: 'QUARTERLY',
      baseAmountMinor: 300000,
      startDate: '2026-12-10',
    });
    const upcoming = engine.previewUpcomingRenewals('2026-12-01', 15);
    assert.equal(upcoming.length, 1);
    assert.equal(upcoming[0].customerName, 'Renewal Corp');

    const csv = engine.exportSubscriptionsCsv();
    assert.ok(csv.includes('Renewal Corp'));
    assert.ok(csv.includes('QUARTERLY'));
  });

  it('enforces subscription status transitions and validation', () => {
    const engine = new SubscriptionsEngine();
    const sub = engine.createSubscription({
      customerName: 'Delta Inc',
      planName: 'Starter',
      billingCycle: 'ANNUAL',
      baseAmountMinor: 120000,
      startDate: '2026-12-01',
    });
    const paused = engine.transitionStatus(sub.id, 'PAUSED');
    assert.equal(paused.status, 'PAUSED');
    const cancelled = engine.transitionStatus(sub.id, 'CANCELLED');
    assert.equal(cancelled.status, 'CANCELLED');
    assert.throws(() => engine.transitionStatus(sub.id, 'ACTIVE'));
  });
});

describe('ExpensesBillsEngine extended edge cases', () => {
  it('evaluates expense policy limits and forecasts cash outflow', () => {
    const engine = new ExpensesBillsEngine();
    const nonCompliant = engine.createExpenseClaim({
      employeeName: 'Rohan',
      category: 'MEALS',
      amountMinor: 30000,
      expenseDate: '2026-12-01',
    });
    const policy = engine.evaluateExpensePolicy(nonCompliant);
    assert.equal(policy.compliant, false);
    assert.equal(policy.warnings.length, 2);

    engine.approveExpenseClaim(nonCompliant.id, 'manager@ledgercore.test');
    engine.createVendorBill({
      vendorName: 'AWS India',
      subtotalMinor: 100000,
      issueDate: '2026-12-01',
      paymentTermsDays: 15,
    });

    const forecast = engine.forecastCashOutflow('2026-12-01', 30);
    assert.equal(forecast.dueVendorBillsMinor, 100000);
    assert.equal(forecast.approvedUnreimbursedClaimsMinor, 30000);
    assert.equal(forecast.totalProjectedOutflowMinor, 130000);
  });
});
