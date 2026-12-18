import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { InventoryCogsService } from './inventory_cogs.ts';

export class ProcurementService {
  private readonly db: DatabaseSync;
  private readonly inventory: InventoryCogsService;

  constructor(db: DatabaseSync, inventory: InventoryCogsService) {
    this.db = db;
    this.inventory = inventory;
  }

  public createPurchaseOrder(params: {
    poNumber: string;
    vendorId: string;
    warehouseId: string;
    createdBy: string;
    lines: Array<{ itemId: string; qtyOrdered: number; unitCostMinor: number }>;
  }): { id: string; totalMinor: number; status: string } {
    const id = randomUUID();
    const totalMinor = params.lines.reduce((s, l) => s + l.qtyOrdered * l.unitCostMinor, 0);
    const now = new Date().toISOString();

    this.db.exec('BEGIN IMMEDIATE;');
    try {
      this.db
        .prepare(
          `INSERT INTO purchase_orders (id, po_number, vendor_id, warehouse_id, status, total_minor, created_by, created_at)
           VALUES (?, ?, ?, ?, 'DRAFT', ?, ?, ?)`,
        )
        .run(id, params.poNumber.trim(), params.vendorId, params.warehouseId, totalMinor, params.createdBy, now);

      const lineStmt = this.db.prepare(
        'INSERT INTO purchase_order_lines (id, po_id, item_id, qty_ordered, qty_received, unit_cost_minor) VALUES (?, ?, ?, ?, 0, ?)',
      );
      for (const l of params.lines) {
        lineStmt.run(randomUUID(), id, l.itemId, l.qtyOrdered, l.unitCostMinor);
      }
      this.db.exec('COMMIT;');
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }

    return { id, totalMinor, status: 'DRAFT' };
  }

  public approvePurchaseOrder(poId: string, approverId: string): void {
    const res = this.db
      .prepare("UPDATE purchase_orders SET status = 'APPROVED', approved_by = ? WHERE id = ? AND status = 'DRAFT'")
      .run(approverId, poId);
    if (res.changes === 0) throw new Error('PO not found or not in DRAFT status');
  }

  public receiveGoods(params: {
    grnNumber: string;
    poId: string;
    receivedBy: string;
    overReceiptTolerancePct?: number;
    lines: Array<{ poLineId: string; qtyReceived: number }>;
  }): { grnId: string; totalReceivedMinor: number } {
    const po = this.db.prepare('SELECT * FROM purchase_orders WHERE id = ?').get(params.poId) as Record<string, unknown> | undefined;
    if (!po || (po.status !== 'APPROVED' && po.status !== 'PARTIALLY_RECEIVED')) {
      throw new Error('PO must be APPROVED before receiving goods');
    }

    const tolPct = params.overReceiptTolerancePct ?? 5;
    const grnId = randomUUID();
    const now = new Date().toISOString();
    let totalReceivedMinor = 0;

    this.db.exec('BEGIN IMMEDIATE;');
    try {
      this.db
        .prepare('INSERT INTO goods_receipts (id, grn_number, po_id, warehouse_id, received_by, received_at) VALUES (?, ?, ?, ?, ?, ?)')
        .run(grnId, params.grnNumber, params.poId, String(po.warehouse_id), params.receivedBy, now);

      for (const line of params.lines) {
        const poLine = this.db.prepare('SELECT * FROM purchase_order_lines WHERE id = ? AND po_id = ?').get(line.poLineId, params.poId) as Record<string, unknown> | undefined;
        if (!poLine) throw new Error(`PO line ${line.poLineId} not found`);

        const maxAllowed = Math.floor((Number(poLine.qty_ordered) * (100 + tolPct)) / 100);
        const nextQty = Number(poLine.qty_received) + line.qtyReceived;
        if (nextQty > maxAllowed) {
          throw new Error(`Over-receipt exceeds tolerance (${tolPct}%) on PO line ${line.poLineId}`);
        }

        this.db.prepare('UPDATE purchase_order_lines SET qty_received = ? WHERE id = ?').run(nextQty, line.poLineId);
        this.db
          .prepare('INSERT INTO goods_receipt_lines (id, grn_id, po_line_id, item_id, qty_received, unit_cost_minor) VALUES (?, ?, ?, ?, ?, ?)')
          .run(randomUUID(), grnId, line.poLineId, String(poLine.item_id), line.qtyReceived, Number(poLine.unit_cost_minor));

        totalReceivedMinor += line.qtyReceived * Number(poLine.unit_cost_minor);
      }

      const allLines = this.db.prepare('SELECT qty_ordered, qty_received FROM purchase_order_lines WHERE po_id = ?').all(params.poId) as Array<{ qty_ordered: number; qty_received: number }>;
      const allClosed = allLines.every((l) => Number(l.qty_received) >= Number(l.qty_ordered));
      this.db
        .prepare('UPDATE purchase_orders SET status = ? WHERE id = ?')
        .run(allClosed ? 'CLOSED' : 'PARTIALLY_RECEIVED', params.poId);

      this.db.exec('COMMIT;');
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }

    for (const line of params.lines) {
      const poLine = this.db.prepare('SELECT item_id, unit_cost_minor FROM purchase_order_lines WHERE id = ?').get(line.poLineId) as { item_id: string; unit_cost_minor: number };
      this.inventory.receiveStock({
        warehouseId: String(po.warehouse_id),
        itemId: poLine.item_id,
        qty: line.qtyReceived,
        unitCostMinor: Number(poLine.unit_cost_minor),
        referenceId: params.grnNumber,
      });
    }

    return { grnId, totalReceivedMinor };
  }

  public threeWayMatch(poId: string, billedTotalMinor: number): { matched: boolean; poMinor: number; grnMinor: number; billMinor: number } {
    const po = this.db.prepare('SELECT total_minor FROM purchase_orders WHERE id = ?').get(poId) as { total_minor: number } | undefined;
    if (!po) throw new Error('PO not found');
    const grnRow = this.db
      .prepare(
        `SELECT COALESCE(SUM(grl.qty_received * grl.unit_cost_minor), 0) AS total
         FROM goods_receipt_lines grl
         JOIN goods_receipts gr ON gr.id = grl.grn_id
         WHERE gr.po_id = ?`,
      )
      .get(poId) as { total: number };
    const poMinor = Number(po.total_minor);
    const grnMinor = Number(grnRow.total);
    return {
      matched: poMinor === grnMinor && grnMinor === billedTotalMinor,
      poMinor,
      grnMinor,
      billMinor: billedTotalMinor,
    };
  }
}

