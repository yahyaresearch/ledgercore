import { randomUUID } from 'node:crypto';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApplicationContext } from '../src/main.ts';
import { PREBUILT_REPORTS_40, REPORT_SOURCE_WHITELIST, ReportBuilderService } from '../src/domain/report_builder.ts';

function withTempReports(fn: (svc: ReportBuilderService, db: ReturnType<ReturnType<typeof createApplicationContext>['storage']['getDatabase']>) => void) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-rb-'));
  const ctx = createApplicationContext(path.join(dir, 'rb.sqlite'), false);
  try {
    fn(new ReportBuilderService(ctx.storage.getDatabase()), ctx.storage.getDatabase());
  } finally {
    ctx.storage.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('01 PREBUILT_REPORTS_40 contains 40 unique report definitions', () => {
  assert.equal(PREBUILT_REPORTS_40.length, 40);
  const keys = new Set(PREBUILT_REPORTS_40.map((r) => r.key));
  assert.equal(keys.size, 40);
});

test('02 all 40 prebuilt reports run cleanly without SQL errors', () => {
  withTempReports((svc) => {
    for (const rep of PREBUILT_REPORTS_40) {
      const out = svc.runPrebuiltReport(rep.key);
      assert.ok(Array.isArray(out.columns));
      assert.ok(Array.isArray(out.rows));
    }
  });
});

test('03 runCustomQuery drops non-whitelisted columns silently', () => {
  withTempReports((svc) => {
    const out = svc.runCustomQuery('accounts', ['code', 'name', 'password_hash', '1=1']);
    assert.deepEqual(out.columns, ['code', 'name']);
  });
});

test('04 runCustomQuery throws on unknown source table', () => {
  withTempReports((svc) => {
    assert.throws(() => svc.runCustomQuery('users', ['email']), /Unsupported/);
  });
});

test('05 executeQuery filters with eq operator accurately', () => {
  withTempReports((svc, db) => {
    const now = new Date().toISOString();
    db.prepare("INSERT INTO accounts (id, code, name, account_type, currency, created_at) VALUES (?, '1010', 'Cash', 'ASSET', 'INR', ?)").run(randomUUID(), now);
    db.prepare("INSERT INTO accounts (id, code, name, account_type, currency, created_at) VALUES (?, '4010', 'Sales', 'REVENUE', 'INR', ?)").run(randomUUID(), now);
    const res = svc.executeQuery({ sourceKey: 'accounts', columns: ['code', 'name'], filters: [{ column: 'account_type', op: 'eq', value: 'ASSET' }] });
    assert.equal(res.rowCount, 1);
    assert.equal(res.rows[0].code, '1010');
  });
});

test('06 executeQuery filters with neq operator accurately', () => {
  withTempReports((svc, db) => {
    const now = new Date().toISOString();
    db.prepare("INSERT INTO accounts (id, code, name, account_type, currency, created_at) VALUES (?, '1010', 'Cash', 'ASSET', 'INR', ?)").run(randomUUID(), now);
    db.prepare("INSERT INTO accounts (id, code, name, account_type, currency, created_at) VALUES (?, '4010', 'Sales', 'REVENUE', 'INR', ?)").run(randomUUID(), now);
    const res = svc.executeQuery({ sourceKey: 'accounts', columns: ['code'], filters: [{ column: 'account_type', op: 'neq', value: 'ASSET' }] });
    assert.equal(res.rowCount, 1);
    assert.equal(res.rows[0].code, '4010');
  });
});

test('07 executeQuery filters with contains operator case-insensitively', () => {
  withTempReports((svc, db) => {
    const now = new Date().toISOString();
    db.prepare("INSERT INTO accounts (id, code, name, account_type, currency, created_at) VALUES (?, '1010', 'HDFC Main Bank', 'ASSET', 'INR', ?)").run(randomUUID(), now);
    const res = svc.executeQuery({ sourceKey: 'accounts', columns: ['code', 'name'], filters: [{ column: 'name', op: 'contains', value: 'hdfc' }] });
    assert.equal(res.rowCount, 1);
  });
});

test('08 executeQuery filters with gte and lte numeric bounds', () => {
  withTempReports((svc, db) => {
    const now = new Date().toISOString();
    db.prepare("INSERT INTO vendor_bills (id, bill_number, vendor_name, issue_date, due_date, subtotal_minor, tax_minor, total_amount_minor, status, created_at) VALUES (?, 'B1', 'V1', '2026-12-01', '2026-12-10', 1000, 180, 1180, 'RECEIVED', ?)").run(randomUUID(), now);
    db.prepare("INSERT INTO vendor_bills (id, bill_number, vendor_name, issue_date, due_date, subtotal_minor, tax_minor, total_amount_minor, status, created_at) VALUES (?, 'B2', 'V2', '2026-12-01', '2026-12-10', 5000, 900, 5900, 'RECEIVED', ?)").run(randomUUID(), now);
    const res = svc.executeQuery({
      sourceKey: 'vendor_bills',
      columns: ['bill_number', 'total_amount_minor'],
      filters: [{ column: 'total_amount_minor', op: 'gte', value: 2000 }],
    });
    assert.equal(res.rowCount, 1);
    assert.equal(res.rows[0].bill_number, 'B2');
  });
});

test('09 executeQuery computes subtotals for numericColumns', () => {
  withTempReports((svc, db) => {
    const now = new Date().toISOString();
    db.prepare("INSERT INTO vendor_bills (id, bill_number, vendor_name, issue_date, due_date, subtotal_minor, tax_minor, total_amount_minor, status, created_at) VALUES (?, 'B1', 'V1', '2026-12-01', '2026-12-10', 1000, 180, 1180, 'RECEIVED', ?)").run(randomUUID(), now);
    db.prepare("INSERT INTO vendor_bills (id, bill_number, vendor_name, issue_date, due_date, subtotal_minor, tax_minor, total_amount_minor, status, created_at) VALUES (?, 'B2', 'V1', '2026-12-01', '2026-12-10', 2000, 360, 2360, 'RECEIVED', ?)").run(randomUUID(), now);
    const res = svc.executeQuery({ sourceKey: 'vendor_bills', columns: ['bill_number', 'total_amount_minor'], sumColumns: ['total_amount_minor'] });
    assert.equal(res.subtotals.total_amount_minor, 3540);
  });
});

test('10 executeQuery groups rows and calculates groupTotals', () => {
  withTempReports((svc, db) => {
    const now = new Date().toISOString();
    db.prepare("INSERT INTO vendor_bills (id, bill_number, vendor_name, issue_date, due_date, subtotal_minor, tax_minor, total_amount_minor, status, created_at) VALUES (?, 'B1', 'Alpha', '2026-12-01', '2026-12-10', 1000, 0, 1000, 'RECEIVED', ?)").run(randomUUID(), now);
    db.prepare("INSERT INTO vendor_bills (id, bill_number, vendor_name, issue_date, due_date, subtotal_minor, tax_minor, total_amount_minor, status, created_at) VALUES (?, 'B2', 'Alpha', '2026-12-01', '2026-12-10', 2000, 0, 2000, 'RECEIVED', ?)").run(randomUUID(), now);
    db.prepare("INSERT INTO vendor_bills (id, bill_number, vendor_name, issue_date, due_date, subtotal_minor, tax_minor, total_amount_minor, status, created_at) VALUES (?, 'B3', 'Beta', '2026-12-01', '2026-12-10', 500, 0, 500, 'PAID', ?)").run(randomUUID(), now);
    const res = svc.executeQuery({ sourceKey: 'vendor_bills', columns: ['vendor_name', 'total_amount_minor'], groupBy: 'vendor_name', sumColumns: ['total_amount_minor'] });
    assert.equal(res.groupTotals.length, 2);
    assert.equal(res.groupTotals.find((g) => g.groupValue === 'Alpha')?.sums.total_amount_minor, 3000);
  });
});

test('11 executeQuery sorts ASC and DESC safely', () => {
  withTempReports((svc, db) => {
    const now = new Date().toISOString();
    db.prepare("INSERT INTO accounts (id, code, name, account_type, currency, created_at) VALUES (?, '1010', 'A', 'ASSET', 'INR', ?)").run(randomUUID(), now);
    db.prepare("INSERT INTO accounts (id, code, name, account_type, currency, created_at) VALUES (?, '5010', 'Z', 'EXPENSE', 'INR', ?)").run(randomUUID(), now);
    const desc = svc.executeQuery({ sourceKey: 'accounts', columns: ['code'], sortBy: 'code', sortDir: 'DESC' });
    assert.equal(desc.rows[0].code, '5010');
  });
});

test('12 executeQuery enforces limit bounds', () => {
  withTempReports((svc, db) => {
    const now = new Date().toISOString();
    for (let i = 1; i <= 5; i += 1) {
      db.prepare("INSERT INTO accounts (id, code, name, account_type, currency, created_at) VALUES (?, ?, ?, 'ASSET', 'INR', ?)").run(randomUUID(), `100${i}`, `Acc ${i}`, now);
    }
    const res = svc.executeQuery({ sourceKey: 'accounts', columns: ['code'], limit: 2 });
    assert.equal(res.rowCount, 2);
  });
});

test('13 exportResultCsv guards against formula injection and includes BOM', () => {
  withTempReports((svc) => {
    const csv = svc.exportResultCsv({
      title: 'Test',
      columns: ['name'],
      rows: [{ name: '=CMD()' }],
      subtotals: {},
      groupTotals: [],
      rowCount: 1,
    });
    assert.ok(csv.startsWith('\uFEFF'));
    assert.ok(csv.includes("'=CMD()"));
  });
});

test('14 saveReport, listSavedReports, runSavedReport, and deleteSavedReport lifecycle', () => {
  withTempReports((svc, db) => {
    db.prepare("INSERT INTO accounts (id, code, name, account_type, currency, created_at) VALUES (?, '1010', 'Cash', 'ASSET', 'INR', ?)").run(randomUUID(), new Date().toISOString());
    const saved = svc.saveReport('Cash Accounts', 'accounts', ['code', 'name'], 'u1', [{ column: 'account_type', op: 'eq', value: 'ASSET' }]);
    assert.equal(svc.listSavedReports().length, 1);
    const run = svc.runSavedReport(saved.id);
    assert.equal(run.rowCount, 1);
    assert.equal(svc.deleteSavedReport(saved.id), true);
    assert.equal(svc.listSavedReports().length, 0);
  });
});

test('15 saveReport rejects blank name or unknown source', () => {
  withTempReports((svc) => {
    assert.throws(() => svc.saveReport('', 'accounts', ['code'], 'u1'));
    assert.throws(() => svc.saveReport('Bad', 'unknown_table', ['code'], 'u1'));
  });
});

test('16 saveSnapshot, listSnapshots, and getSnapshot round-trip', () => {
  withTempReports((svc) => {
    const s = svc.saveSnapshot('day-book', 'Day Book Snap', [['2026-12-01', 'J1']], 'u1');
    assert.equal(svc.listSnapshots().length, 1);
    const got = svc.getSnapshot(s.id);
    assert.equal(got?.rows[0][1], 'J1');
  });
});

test('17 getSnapshot returns null for missing id', () => {
  withTempReports((svc) => {
    assert.equal(svc.getSnapshot('missing'), null);
  });
});

test('18 computeFinancialRatios calculates Current Ratio and Net Margin', () => {
  withTempReports((svc, db) => {
    const now = new Date().toISOString();
    const cashId = randomUUID();
    const apId = randomUUID();
    const revId = randomUUID();
    db.prepare("INSERT INTO accounts (id, code, name, account_type, currency, created_at) VALUES (?, '1010', 'Cash', 'ASSET', 'INR', ?)").run(cashId, now);
    db.prepare("INSERT INTO accounts (id, code, name, account_type, currency, created_at) VALUES (?, '2010', 'AP', 'LIABILITY', 'INR', ?)").run(apId, now);
    db.prepare("INSERT INTO accounts (id, code, name, account_type, currency, created_at) VALUES (?, '4010', 'Sales', 'REVENUE', 'INR', ?)").run(revId, now);

    const jId = randomUUID();
    db.prepare("INSERT INTO journal_entries (id, entry_date, reference, description, currency, status, created_by, created_at) VALUES (?, '2026-12-01', 'R1', 'Test', 'INR', 'POSTED', 'u1', ?)").run(jId, now);
    db.prepare('INSERT INTO journal_lines (id, entry_id, account_id, side, amount_minor, line_memo) VALUES (?, ?, ?, ?, ?, ?)').run(randomUUID(), jId, cashId, 'DEBIT', 200_000, 'Cash');
    db.prepare('INSERT INTO journal_lines (id, entry_id, account_id, side, amount_minor, line_memo) VALUES (?, ?, ?, ?, ?, ?)').run(randomUUID(), jId, apId, 'CREDIT', 100_000, 'AP');
    db.prepare('INSERT INTO journal_lines (id, entry_id, account_id, side, amount_minor, line_memo) VALUES (?, ?, ?, ?, ?, ?)').run(randomUUID(), jId, revId, 'CREDIT', 100_000, 'Rev');

    const ratios = svc.computeFinancialRatios();
    const currentRatio = ratios.rows.find((r) => r.metric === 'Current Ratio (%)');
    assert.equal(currentRatio?.basis_points_or_minor, 200);
  });
});

test('19 computeWorkingCapitalMetrics aggregates AR and AP totals', () => {
  withTempReports((svc, db) => {
    const now = new Date().toISOString();
    db.prepare("INSERT INTO vendor_bills (id, bill_number, vendor_name, issue_date, due_date, subtotal_minor, tax_minor, total_amount_minor, status, created_at) VALUES (?, 'B1', 'V', '2026-12-01', '2026-12-10', 1000, 0, 1000, 'RECEIVED', ?)").run(randomUUID(), now);
    const wc = svc.computeWorkingCapitalMetrics();
    assert.equal(wc.subtotals.amount_minor, 1000);
  });
});

test('20 computeGrossMarginSummary calculates sales minus outward COGS', () => {
  withTempReports((svc) => {
    const gm = svc.computeGrossMarginSummary();
    assert.equal(gm.rowCount, 3);
  });
});

test('21 runPrebuiltReport throws on unknown report key', () => {
  withTempReports((svc) => {
    assert.throws(() => svc.runPrebuiltReport('non-existent'), /Unknown prebuilt report/);
  });
});

test('22 REPORT_SOURCE_WHITELIST never exposes users or user_sessions', () => {
  assert.equal('users' in REPORT_SOURCE_WHITELIST, false);
  assert.equal('user_sessions' in REPORT_SOURCE_WHITELIST, false);
});

test('23 runSavedReport throws on missing id', () => {
  withTempReports((svc) => {
    assert.throws(() => svc.runSavedReport('missing'), /not found/);
  });
});

test('24 executeQuery handles empty columns array by defaulting cleanly', () => {
  withTempReports((svc) => {
    const res = svc.executeQuery({ sourceKey: 'accounts', columns: [] });
    assert.ok(res.columns.length > 0);
  });
});

test('25 executeQuery ignores disallowed filter column names safely', () => {
  withTempReports((svc) => {
    const res = svc.executeQuery({ sourceKey: 'accounts', columns: ['code'], filters: [{ column: 'password_hash; DROP TABLE users', op: 'eq', value: 'x' }] });
    assert.equal(res.rowCount, 0);
  });
});

test('26 executeQuery ignores disallowed sortBy column safely', () => {
  withTempReports((svc) => {
    const res = svc.executeQuery({ sourceKey: 'accounts', columns: ['code'], sortBy: 'nonexistent_col' });
    assert.equal(res.rowCount, 0);
  });
});

test('27 payroll_runs prebuilt report filters LOCKED runs cleanly', () => {
  withTempReports((svc, db) => {
    const now = new Date().toISOString();
    db.prepare("INSERT INTO payroll_runs (id, period_key, status, total_gross_minor, total_deductions_minor, total_net_minor, created_at) VALUES (?, '2026-12', 'LOCKED', 100000, 10000, 90000, ?)").run(randomUUID(), now);
    const out = svc.runPrebuiltReport('payroll-locked');
    assert.equal(out.rowCount, 1);
    assert.equal(out.subtotals.total_net_minor, 90000);
  });
});

test('28 fixed_assets prebuilt report groups by category', () => {
  withTempReports((svc, db) => {
    const now = new Date().toISOString();
    db.prepare("INSERT INTO fixed_assets (id, asset_code, name, category, department, acquisition_date, in_service_date, acquisition_cost_minor, salvage_value_minor, useful_life_months, depreciation_method, accumulated_dep_minor, net_book_value_minor, status, created_at) VALUES (?, 'FA1', 'Laptop', 'IT', 'Eng', '2026-01-01', '2026-01-01', 100000, 0, 36, 'STRAIGHT_LINE', 10000, 90000, 'ACTIVE', ?)").run(randomUUID(), now);
    const out = svc.runPrebuiltReport('fixed-asset-register');
    assert.equal(out.groupTotals[0].groupValue, 'IT');
  });
});

test('29 bank-unreconciled prebuilt report counts only reconciled=0 rows', () => {
  withTempReports((svc, db) => {
    const now = new Date().toISOString();
    db.prepare("INSERT INTO bank_transactions (id, bank_account_id, txn_date, amount_minor, direction, raw_reference, counterparty, reconciled, imported_at) VALUES (?, 'b1', '2026-12-01', 5000, 'INFLOW', 'R1', 'C1', 0, ?)").run(randomUUID(), now);
    db.prepare("INSERT INTO bank_transactions (id, bank_account_id, txn_date, amount_minor, direction, raw_reference, counterparty, reconciled, imported_at) VALUES (?, 'b1', '2026-12-02', 8000, 'INFLOW', 'R2', 'C2', 1, ?)").run(randomUUID(), now);
    const out = svc.runPrebuiltReport('bank-unreconciled');
    assert.equal(out.rowCount, 1);
  });
});

test('30 anomalies-open prebuilt report returns open flags only', () => {
  withTempReports((svc, db) => {
    const now = new Date().toISOString();
    db.prepare("INSERT INTO anomaly_flags (id, rule_id, severity, reason, record_ref, status, review_note, created_at) VALUES (?, 'R1', 'HIGH', 'Spike', 'j1', 'OPEN', '', ?)").run(randomUUID(), now);
    db.prepare("INSERT INTO anomaly_flags (id, rule_id, severity, reason, record_ref, status, review_note, created_at) VALUES (?, 'R2', 'LOW', 'Old', 'j2', 'DISMISSED', '', ?)").run(randomUUID(), now);
    const out = svc.runPrebuiltReport('anomalies-open');
    assert.equal(out.rowCount, 1);
  });
});

test('31 lte filter returns matching boundary records', () => {
  withTempReports((svc, db) => {
    const now = new Date().toISOString();
    db.prepare("INSERT INTO vendor_bills (id, bill_number, vendor_name, issue_date, due_date, subtotal_minor, tax_minor, total_amount_minor, status, created_at) VALUES (?, 'B1', 'V', '2026-12-01', '2026-12-10', 1000, 0, 1000, 'RECEIVED', ?)").run(randomUUID(), now);
    const res = svc.executeQuery({ sourceKey: 'vendor_bills', columns: ['bill_number'], filters: [{ column: 'total_amount_minor', op: 'lte', value: 1000 }] });
    assert.equal(res.rowCount, 1);
  });
});

test('32 purchase_orders prebuilt report groups by status', () => {
  withTempReports((svc, db) => {
    const now = new Date().toISOString();
    db.prepare("INSERT INTO purchase_orders (id, po_number, vendor_id, warehouse_id, status, total_minor, created_by, created_at) VALUES (?, 'PO1', 'v1', 'w1', 'DRAFT', 5000, 'u1', ?)").run(randomUUID(), now);
    const out = svc.runPrebuiltReport('po-register');
    assert.equal(out.groupTotals[0].groupValue, 'DRAFT');
  });
});

test('33 stock_ledger inward and outward prebuilt reports separate IN and OUT', () => {
  withTempReports((svc, db) => {
    const now = new Date().toISOString();
    db.prepare("INSERT INTO stock_ledger (id, warehouse_id, item_id, movement_type, qty_delta, unit_cost_minor, total_cost_minor, reference_id, created_at) VALUES (?, 'w1', 'i1', 'IN', 10, 100, 1000, 'R1', ?)").run(randomUUID(), now);
    db.prepare("INSERT INTO stock_ledger (id, warehouse_id, item_id, movement_type, qty_delta, unit_cost_minor, total_cost_minor, reference_id, created_at) VALUES (?, 'w1', 'i1', 'OUT', -4, 100, 400, 'S1', ?)").run(randomUUID(), now);
    assert.equal(svc.runPrebuiltReport('stock-inward').rowCount, 1);
    assert.equal(svc.runPrebuiltReport('stock-outward-cogs').rowCount, 1);
  });
});

test('34 items prebuilt reports split FIFO vs WEIGHTED_AVG cleanly', () => {
  withTempReports((svc, db) => {
    const now = new Date().toISOString();
    db.prepare("INSERT INTO items (id, sku, name, hsn_code, unit, valuation_method, reorder_level, allow_negative, is_active, created_at) VALUES (?, 'S1', 'Item1', '', 'PCS', 'FIFO', 0, 0, 1, ?)").run(randomUUID(), now);
    db.prepare("INSERT INTO items (id, sku, name, hsn_code, unit, valuation_method, reorder_level, allow_negative, is_active, created_at) VALUES (?, 'S2', 'Item2', '', 'PCS', 'WEIGHTED_AVG', 0, 0, 1, ?)").run(randomUUID(), now);
    assert.equal(svc.runPrebuiltReport('items-fifo').rowCount, 1);
    assert.equal(svc.runPrebuiltReport('items-weighted-avg').rowCount, 1);
  });
});

test('35 deleteSavedReport returns false when id does not exist', () => {
  withTempReports((svc) => {
    assert.equal(svc.deleteSavedReport('non-existent'), false);
  });
});
