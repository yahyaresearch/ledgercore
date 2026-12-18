import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';

export class InventoryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InventoryError';
  }
}

export class InventoryCogsService {
  private readonly db: DatabaseSync;

  constructor(db: DatabaseSync) {
    this.db = db;
  }

  public createWarehouse(code: string, name: string): { id: string; code: string; name: string } {
    const id = randomUUID();
    this.db
      .prepare('INSERT INTO warehouses (id, code, name, is_active, created_at) VALUES (?, ?, ?, 1, ?)')
      .run(id, code.trim().toUpperCase(), name.trim(), new Date().toISOString());
    return { id, code: code.trim().toUpperCase(), name: name.trim() };
  }

  public createItem(params: {
    sku: string;
    name: string;
    hsnCode?: string;
    unit?: string;
    valuationMethod?: 'FIFO' | 'WEIGHTED_AVG';
    reorderLevel?: number;
    allowNegative?: boolean;
  }): { id: string; sku: string; name: string; valuationMethod: 'FIFO' | 'WEIGHTED_AVG' } {
    const id = randomUUID();
    const method = params.valuationMethod ?? 'FIFO';
    this.db
      .prepare(
        `INSERT INTO items (id, sku, name, hsn_code, unit, valuation_method, reorder_level, allow_negative, is_active, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
      )
      .run(
        id,
        params.sku.trim().toUpperCase(),
        params.name.trim(),
        params.hsnCode ?? '',
        params.unit ?? 'PCS',
        method,
        params.reorderLevel ?? 0,
        params.allowNegative ? 1 : 0,
        new Date().toISOString(),
      );
    return { id, sku: params.sku.trim().toUpperCase(), name: params.name.trim(), valuationMethod: method };
  }

  public receiveStock(params: {
    warehouseId: string;
    itemId: string;
    qty: number;
    unitCostMinor: number;
    referenceId: string;
    idempotencyKey?: string;
  }): { totalCostMinor: number } {
    if (params.qty <= 0) throw new InventoryError('Receive qty must be positive');
    if (params.idempotencyKey) {
      const existing = this.db
        .prepare('SELECT total_cost_minor FROM stock_ledger WHERE idempotency_key = ?')
        .get(params.idempotencyKey) as { total_cost_minor: number } | undefined;
      if (existing) return { totalCostMinor: Number(existing.total_cost_minor) };
    }

    const totalCostMinor = params.qty * params.unitCostMinor;
    const now = new Date().toISOString();

    this.db.exec('BEGIN IMMEDIATE;');
    try {
      this.db
        .prepare(
          `INSERT INTO stock_batches (id, warehouse_id, item_id, received_at, qty_received, qty_remaining, unit_cost_minor, idempotency_key)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(randomUUID(), params.warehouseId, params.itemId, now, params.qty, params.qty, params.unitCostMinor, params.idempotencyKey ?? null);

      this.db
        .prepare(
          `INSERT INTO stock_ledger (id, warehouse_id, item_id, movement_type, qty_delta, unit_cost_minor, total_cost_minor, reference_id, idempotency_key, created_at)
           VALUES (?, ?, ?, 'IN', ?, ?, ?, ?, ?, ?)`,
        )
        .run(randomUUID(), params.warehouseId, params.itemId, params.qty, params.unitCostMinor, totalCostMinor, params.referenceId, params.idempotencyKey ?? null, now);

      this.db.exec('COMMIT;');
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }
    return { totalCostMinor };
  }

  public issueStock(params: {
    warehouseId: string;
    itemId: string;
    qty: number;
    referenceId: string;
    idempotencyKey?: string;
  }): { cogsMinor: number } {
    if (params.qty <= 0) throw new InventoryError('Issue qty must be positive');
    if (params.idempotencyKey) {
      const existing = this.db
        .prepare('SELECT total_cost_minor FROM stock_ledger WHERE idempotency_key = ?')
        .get(params.idempotencyKey) as { total_cost_minor: number } | undefined;
      if (existing) return { cogsMinor: Number(existing.total_cost_minor) };
    }

    const item = this.db
      .prepare('SELECT valuation_method, allow_negative FROM items WHERE id = ?')
      .get(params.itemId) as { valuation_method: 'FIFO' | 'WEIGHTED_AVG'; allow_negative: number } | undefined;
    if (!item) throw new InventoryError('Item not found');

    const batches = this.db
      .prepare('SELECT * FROM stock_batches WHERE warehouse_id = ? AND item_id = ? AND qty_remaining > 0 ORDER BY received_at ASC')
      .all(params.warehouseId, params.itemId) as Record<string, unknown>[];

    const available = batches.reduce((s, b) => s + Number(b.qty_remaining), 0);
    if (available < params.qty && Number(item.allow_negative) !== 1) {
      throw new InventoryError(`Insufficient stock: requested ${params.qty}, available ${available}`);
    }

    let cogsMinor = 0;
    const now = new Date().toISOString();

    this.db.exec('BEGIN IMMEDIATE;');
    try {
      if (item.valuation_method === 'WEIGHTED_AVG' && available > 0) {
        const totalVal = batches.reduce((s, b) => s + Number(b.qty_remaining) * Number(b.unit_cost_minor), 0);
        const avgUnit = Math.round(totalVal / available);
        cogsMinor = params.qty * avgUnit;
      }

      let remaining = params.qty;
      for (const b of batches) {
        if (remaining <= 0) break;
        const bRem = Number(b.qty_remaining);
        const take = Math.min(bRem, remaining);
        if (item.valuation_method === 'FIFO') {
          cogsMinor += take * Number(b.unit_cost_minor);
        }
        this.db.prepare('UPDATE stock_batches SET qty_remaining = qty_remaining - ? WHERE id = ?').run(take, String(b.id));
        remaining -= take;
      }

      const unitCost = Math.round(cogsMinor / params.qty);
      this.db
        .prepare(
          `INSERT INTO stock_ledger (id, warehouse_id, item_id, movement_type, qty_delta, unit_cost_minor, total_cost_minor, reference_id, idempotency_key, created_at)
           VALUES (?, ?, ?, 'OUT', ?, ?, ?, ?, ?, ?)`,
        )
        .run(randomUUID(), params.warehouseId, params.itemId, -params.qty, unitCost, cogsMinor, params.referenceId, params.idempotencyKey ?? null, now);

      this.db.exec('COMMIT;');
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }

    return { cogsMinor };
  }

  public transferStock(params: {
    fromWarehouseId: string;
    toWarehouseId: string;
    itemId: string;
    qty: number;
    createdBy: string;
  }): { totalCostMinor: number } {
    const { cogsMinor } = this.issueStock({
      warehouseId: params.fromWarehouseId,
      itemId: params.itemId,
      qty: params.qty,
      referenceId: `XFER-${params.fromWarehouseId}-${params.toWarehouseId}`,
    });
    const unitCost = Math.round(cogsMinor / params.qty);
    this.receiveStock({
      warehouseId: params.toWarehouseId,
      itemId: params.itemId,
      qty: params.qty,
      unitCostMinor: unitCost,
      referenceId: `XFER-IN-${params.fromWarehouseId}`,
    });
    this.db
      .prepare(
        'INSERT INTO stock_transfers (id, from_warehouse_id, to_warehouse_id, item_id, qty, total_cost_minor, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      )
      .run(randomUUID(), params.fromWarehouseId, params.toWarehouseId, params.itemId, params.qty, cogsMinor, params.createdBy, new Date().toISOString());
    return { totalCostMinor: cogsMinor };
  }

  public getValuationSummary(): Array<{ itemId: string; sku: string; name: string; qtyOnHand: number; valueMinor: number }> {
    const rows = this.db
      .prepare(
        `SELECT i.id AS item_id, i.sku, i.name,
                COALESCE(SUM(b.qty_remaining), 0) AS qty_on_hand,
                COALESCE(SUM(b.qty_remaining * b.unit_cost_minor), 0) AS value_minor
         FROM items i
         LEFT JOIN stock_batches b ON b.item_id = i.id
         GROUP BY i.id, i.sku, i.name
         ORDER BY i.sku ASC`,
      )
      .all() as Record<string, unknown>[];

    return rows.map((r) => ({
      itemId: String(r.item_id),
      sku: String(r.sku),
      name: String(r.name),
      qtyOnHand: Number(r.qty_on_hand),
      valueMinor: Number(r.value_minor),
    }));
  }
}

