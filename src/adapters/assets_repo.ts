import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';

export interface PersistedAsset {
  id: string;
  assetCode: string;
  name: string;
  category: string;
  department: string;
  purchaseDate: string;
  costMinor: number;
  salvageValueMinor: number;
  usefulLifeMonths: number;
  method: 'STRAIGHT_LINE' | 'WRITTEN_DOWN_VALUE';
  wdvRateBps: number;
  accumulatedDepreciationMinor: number;
  netBookValueMinor: number;
  status: 'ACTIVE' | 'FULLY_DEPRECIATED' | 'DISPOSED';
}

export class SqliteAssetsRepo {
  private readonly db: DatabaseSync;

  constructor(db: DatabaseSync) {
    this.db = db;
  }

  public registerAsset(params: {
    assetCode: string;
    name: string;
    category: string;
    department: string;
    purchaseDate: string;
    costMinor: number;
    salvageValueMinor?: number;
    usefulLifeMonths: number;
    method: 'STRAIGHT_LINE' | 'WRITTEN_DOWN_VALUE';
    wdvRateBps?: number;
  }): PersistedAsset {
    const id = randomUUID();
    const salvage = params.salvageValueMinor ?? 0;
    const now = new Date().toISOString();

    this.db.exec('BEGIN IMMEDIATE;');
    try {
      this.db
        .prepare(
          `INSERT INTO fixed_assets (
             id, asset_code, name, category, department, purchase_date, cost_minor,
             salvage_value_minor, useful_life_months, method, wdv_rate_bps,
             accumulated_depreciation_minor, net_book_value_minor, status, created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, 'ACTIVE', ?, ?)`,
        )
        .run(
          id,
          params.assetCode.trim().toUpperCase(),
          params.name.trim(),
          params.category.trim(),
          params.department.trim(),
          params.purchaseDate,
          params.costMinor,
          salvage,
          params.usefulLifeMonths,
          params.method,
          params.wdvRateBps ?? 0,
          params.costMinor,
          now,
          now,
        );
      this.db.exec('COMMIT;');
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }

    return this.getAsset(id)!;
  }

  public getAsset(id: string): PersistedAsset | null {
    const r = this.db.prepare('SELECT * FROM fixed_assets WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    if (!r) return null;
    return {
      id: String(r.id),
      assetCode: String(r.asset_code),
      name: String(r.name),
      category: String(r.category),
      department: String(r.department),
      purchaseDate: String(r.purchase_date),
      costMinor: Number(r.cost_minor),
      salvageValueMinor: Number(r.salvage_value_minor),
      usefulLifeMonths: Number(r.useful_life_months),
      method: r.method as 'STRAIGHT_LINE' | 'WRITTEN_DOWN_VALUE',
      wdvRateBps: Number(r.wdv_rate_bps),
      accumulatedDepreciationMinor: Number(r.accumulated_depreciation_minor),
      netBookValueMinor: Number(r.net_book_value_minor),
      status: r.status as 'ACTIVE' | 'FULLY_DEPRECIATED' | 'DISPOSED',
    };
  }

  public listAssets(limit: number = 50, offset: number = 0): PersistedAsset[] {
    const rows = this.db
      .prepare('SELECT * FROM fixed_assets ORDER BY purchase_date DESC LIMIT ? OFFSET ?')
      .all(limit, offset) as Record<string, unknown>[];
    return rows.map((r) => this.getAsset(String(r.id))!);
  }

  public recordMonthlyDepreciation(params: {
    assetId: string;
    periodKey: string;
    journalId: string;
  }): { depreciationMinor: number; closingNbvMinor: number } {
    const asset = this.getAsset(params.assetId);
    if (!asset) throw new Error('Asset not found');
    if (asset.status !== 'ACTIVE') throw new Error(`Asset is ${asset.status}`);

    const existing = this.db
      .prepare('SELECT depreciation_minor, closing_nbv_minor FROM asset_depreciation_schedules WHERE asset_id = ? AND period_key = ?')
      .get(params.assetId, params.periodKey) as { depreciation_minor: number; closing_nbv_minor: number } | undefined;
    if (existing) {
      return { depreciationMinor: Number(existing.depreciation_minor), closingNbvMinor: Number(existing.closing_nbv_minor) };
    }

    const depreciable = Math.max(0, asset.netBookValueMinor - asset.salvageValueMinor);
    let dep = 0;
    if (asset.method === 'STRAIGHT_LINE') {
      const monthly = Math.floor((asset.costMinor - asset.salvageValueMinor) / asset.usefulLifeMonths);
      dep = Math.min(depreciable, monthly);
    } else {
      const monthlyRate = asset.wdvRateBps / 10000 / 12;
      dep = Math.min(depreciable, Math.round(asset.netBookValueMinor * monthlyRate));
    }

    const newAcc = asset.accumulatedDepreciationMinor + dep;
    const newNbv = asset.netBookValueMinor - dep;
    const newStatus = newNbv <= asset.salvageValueMinor ? 'FULLY_DEPRECIATED' : 'ACTIVE';
    const now = new Date().toISOString();

    this.db.exec('BEGIN IMMEDIATE;');
    try {
      this.db
        .prepare(
          `INSERT INTO asset_depreciation_schedules (id, asset_id, period_key, depreciation_minor, accumulated_minor, closing_nbv_minor, posted_journal_id, posted_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(randomUUID(), asset.id, params.periodKey, dep, newAcc, newNbv, params.journalId, now);
      this.db
        .prepare('UPDATE fixed_assets SET accumulated_depreciation_minor = ?, net_book_value_minor = ?, status = ?, updated_at = ? WHERE id = ?')
        .run(newAcc, newNbv, newStatus, now, asset.id);
      this.db.exec('COMMIT;');
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }

    return { depreciationMinor: dep, closingNbvMinor: newNbv };
  }
}

