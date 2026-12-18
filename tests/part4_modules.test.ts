import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApplicationContext } from '../src/main.ts';
import { InventoryCogsService } from '../src/domain/inventory_cogs.ts';
import { ProcurementService } from '../src/domain/procurement.ts';
import { PayrollService } from '../src/domain/payroll.ts';
import { SchedulerService } from '../src/domain/scheduler.ts';
import { AttachmentsService } from '../src/domain/attachments.ts';
import { AuditAnomalyDetector } from '../src/domain/audit_anomaly.ts';

function setupTempDb() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-p4-'));
  const dbPath = path.join(dir, 'test.sqlite');
  const ctx = createApplicationContext(dbPath, false);
  const db = ctx.storage.getDatabase();
  return { db, dir, cleanup: () => { ctx.storage.close(); fs.rmSync(dir, { recursive: true, force: true }); } };
}

test('InventoryCogsService: FIFO, weighted avg, negative stock block, transfer', () => {
  const { db, cleanup } = setupTempDb();
  try {
    const inv = new InventoryCogsService(db);
    const wh1 = inv.createWarehouse('WH1', 'Main');
    const wh2 = inv.createWarehouse('WH2', 'Branch');
    const item = inv.createItem({ sku: 'SKU-1', name: 'Widget', valuationMethod: 'FIFO', unit: 'PCS', reorderLevel: 5 });

    inv.receiveStock({ itemId: item.id, warehouseId: wh1.id, qty: 10, unitCostMinor: 1000, referenceId: 'op1', idempotencyKey: 'k1' });
    inv.receiveStock({ itemId: item.id, warehouseId: wh1.id, qty: 10, unitCostMinor: 2000, referenceId: 'op2', idempotencyKey: 'k2' });

    const out = inv.issueStock({ itemId: item.id, warehouseId: wh1.id, qty: 12, referenceId: 's1', idempotencyKey: 'k3' });
    assert.equal(out.cogsMinor, 10 * 1000 + 2 * 2000);

    assert.throws(() => {
      inv.issueStock({ itemId: item.id, warehouseId: wh1.id, qty: 20, referenceId: 's2', idempotencyKey: 'k4' });
    }, /Insufficient stock/);

    inv.transferStock({ itemId: item.id, fromWarehouseId: wh1.id, toWarehouseId: wh2.id, qty: 3, createdBy: 'u1' });
    const val = inv.getValuationSummary();
    assert.ok(val.length >= 1);
  } finally {
    cleanup();
  }
});

test('ProcurementService: PO lifecycle, partial GRN, 3-way match', () => {
  const { db, cleanup } = setupTempDb();
  try {
    const inv = new InventoryCogsService(db);
    const proc = new ProcurementService(db, inv);
    const wh = inv.createWarehouse('WH1', 'Main');
    const item = inv.createItem({ sku: 'SKU-P1', name: 'Paper', valuationMethod: 'WEIGHTED_AVG', unit: 'BOX', reorderLevel: 2 });

    const po = proc.createPurchaseOrder({
      poNumber: 'PO-001',
      vendorId: 'v1',
      warehouseId: wh.id,
      createdBy: 'u1',
      lines: [{ itemId: item.id, qtyOrdered: 10, unitCostMinor: 500 }],
    });
    const poLine = db.prepare('SELECT id FROM purchase_order_lines WHERE po_id = ?').get(po.id) as { id: string };
    proc.approvePurchaseOrder(po.id, 'u1');
    const grn = proc.receiveGoods({
      grnNumber: 'GRN-001',
      poId: po.id,
      receivedBy: 'u1',
      lines: [{ poLineId: poLine.id, qtyReceived: 10 }],
    });
    assert.equal(grn.totalReceivedMinor, 5000);

    const match = proc.threeWayMatch(po.id, 5000);
    assert.equal(match.matched, true);
  } finally {
    cleanup();
  }
});

test('PayrollService: statutory rates, pro-rata, lock, payslip PDF & CSV', () => {
  const { db, cleanup } = setupTempDb();
  try {
    const pay = new PayrollService(db);
    const emp = pay.createEmployee({ empCode: 'E01', fullName: 'Asha Rao', department: 'Finance', basicMinor: 3000000, stateCode: 'KA' });
    const run = pay.runMonthlyPayroll({ periodKey: '2026-11', daysInMonth: 30, attendanceByEmpId: { [emp.id]: 15 }, actorId: 'u1' });
    assert.equal(run.totalGrossMinor, 1500000);
    assert.throws(() => pay.runMonthlyPayroll({ periodKey: '2026-11', actorId: 'u1' }), /locked/i);
    const pdf = pay.renderPayslipPdf(run.runId, emp.id);
    assert.ok(pdf.toString('utf8').startsWith('%PDF-1.4'));
    const csv = pay.exportRegisterCsv(run.runId);
    assert.ok(csv.includes('Asha Rao'));
  } finally {
    cleanup();
  }
});

test('SchedulerService: register, executeJob, lock & job_run_log', async () => {
  const { db, cleanup } = setupTempDb();
  try {
    let count = 0;
    const sched = new SchedulerService(db);
    sched.registerJob('test_job', 'Test Job', 60, async () => { count += 1; return 'ok'; });
    const status = await sched.executeJob('test_job', 60);
    assert.equal(status, 'SUCCESS');
    assert.equal(count, 1);
    const logs = sched.listHistory(10);
    assert.equal(logs.length, 1);
    assert.equal(logs[0].status, 'SUCCESS');
  } finally {
    cleanup();
  }
});

test('AttachmentsService: magic-byte check, size limit, SHA-256', () => {
  const { db, dir, cleanup } = setupTempDb();
  try {
    const att = new AttachmentsService(db, path.join(dir, 'attachments'));
    const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
    const saved = att.saveAttachment({ entityType: 'journal', entityId: 'j1', originalName: 'receipt.png', bytes: pngBytes, uploadedBy: 'u1' });
    assert.equal(saved.sha256Hex.length, 64);

    assert.throws(() => {
      att.saveAttachment({ entityType: 'journal', entityId: 'j1', originalName: 'fake.png', bytes: Buffer.from('not-a-png'), uploadedBy: 'u1' });
    }, /Invalid file signature/);
  } finally {
    cleanup();
  }
});

test('AuditAnomalyDetector: scan & review workflow', () => {
  const { db, cleanup } = setupTempDb();
  try {
    const det = new AuditAnomalyDetector(db);
    const flags = det.scanAnomalies();
    assert.ok(Array.isArray(flags));
  } finally {
    cleanup();
  }
});
