import { randomUUID } from 'node:crypto';
import { roundHalfEven } from '../tax.ts';

export type DepreciationMethod = 'STRAIGHT_LINE' | 'WRITTEN_DOWN_VALUE';

export type AssetStatus =
  | 'ACTIVE'
  | 'FULLY_DEPRECIATED'
  | 'DISPOSED'
  | 'IMPAIRED'
  | 'UNDER_MAINTENANCE';

export interface DepreciationScheduleEntry {
  periodIndex: number; // 1..usefulLifeMonths
  periodKey: string; // YYYY-MM
  openingNbvMinor: number;
  depreciationMinor: number;
  accumulatedDepreciationMinor: number;
  closingNbvMinor: number;
  posted: boolean;
  postedAt?: string;
}

export interface FixedAsset {
  id: string;
  assetCode: string;
  name: string;
  category: string;
  department: string;
  location: string;
  custodian: string;
  currency: string;
  acquisitionDate: string; // YYYY-MM-DD
  inServiceDate: string; // YYYY-MM-DD
  acquisitionCostMinor: number;
  salvageValueMinor: number;
  usefulLifeMonths: number;
  depreciationMethod: DepreciationMethod;
  wdvAnnualRatePct?: number;
  accumulatedDepreciationMinor: number;
  impairmentLossMinor: number;
  netBookValueMinor: number;
  status: AssetStatus;
  schedule: DepreciationScheduleEntry[];
  disposal?: AssetDisposalRecord;
  createdAt: string;
  updatedAt: string;
}

export interface AssetDisposalRecord {
  id: string;
  assetId: string;
  disposalDate: string; // YYYY-MM-DD
  proceedsMinor: number;
  disposalCostsMinor: number;
  netProceedsMinor: number;
  nbvAtDisposalMinor: number;
  gainOrLossMinor: number; // positive = gain, negative = loss
  isGain: boolean;
  buyerOrReason: string;
  createdAt: string;
}

export interface RegisterAssetInput {
  assetCode: string;
  name: string;
  category: string;
  department: string;
  location?: string;
  custodian?: string;
  currency?: string;
  acquisitionDate: string;
  inServiceDate?: string;
  acquisitionCostMinor: number;
  salvageValueMinor?: number;
  usefulLifeMonths: number;
  depreciationMethod: DepreciationMethod;
  wdvAnnualRatePct?: number;
}

export interface DisposeAssetInput {
  assetId: string;
  disposalDate: string;
  proceedsMinor: number;
  disposalCostsMinor?: number;
  buyerOrReason: string;
}

export interface DepreciationRunResult {
  periodKey: string;
  processedAssets: number;
  totalDepreciationMinor: number;
  entries: Array<{
    assetId: string;
    assetCode: string;
    name: string;
    depreciationMinor: number;
    closingNbvMinor: number;
  }>;
}

export interface AssetRegisterSummary {
  totalAssets: number;
  activeAssets: number;
  fullyDepreciatedAssets: number;
  disposedAssets: number;
  totalAcquisitionCostMinor: number;
  totalAccumulatedDepreciationMinor: number;
  totalImpairmentMinor: number;
  totalNetBookValueMinor: number;
  byCategory: Array<{
    category: string;
    count: number;
    acquisitionCostMinor: number;
    netBookValueMinor: number;
  }>;
}

function assertNonNegativeInt(value: number, label: string): void {
  if (!Number.isInteger(value) || value < 0) {
    throw new Error(`${label} must be a non-negative integer in minor units`);
  }
}

function assertPositiveInt(value: number, label: string): void {
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`${label} must be a positive integer`);
  }
}

function parseIsoDate(dateStr: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    throw new Error(`Invalid ISO date "${dateStr}"; expected YYYY-MM-DD`);
  }
  const d = new Date(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) {
    throw new Error(`Invalid calendar date "${dateStr}"`);
  }
  return d;
}

function addMonthsToPeriodKey(startDate: string, offset: number): string {
  const d = parseIsoDate(startDate);
  const year = d.getUTCFullYear();
  const month = d.getUTCMonth(); // 0..11
  const total = year * 12 + month + offset;
  const targetYear = Math.floor(total / 12);
  const targetMonth = (total % 12) + 1;
  return `${String(targetYear).padStart(4, '0')}-${String(targetMonth).padStart(2, '0')}`;
}

export class FixedAssetsEngine {
  private readonly assets: Map<string, FixedAsset> = new Map();
  private readonly nowFn: () => Date;

  constructor(nowFn: () => Date = () => new Date()) {
    this.nowFn = nowFn;
  }

  private nowIso(): string {
    return this.nowFn().toISOString();
  }

  registerAsset(input: RegisterAssetInput): FixedAsset {
    if (!input.assetCode.trim() || !input.name.trim() || !input.category.trim()) {
      throw new Error('assetCode, name, and category are required');
    }
    for (const existing of this.assets.values()) {
      if (existing.assetCode === input.assetCode.trim()) {
        throw new Error(`Asset with code "${input.assetCode.trim()}" already exists`);
      }
    }

    parseIsoDate(input.acquisitionDate);
    const inServiceDate = input.inServiceDate ?? input.acquisitionDate;
    parseIsoDate(inServiceDate);
    if (inServiceDate < input.acquisitionDate) {
      throw new Error('inServiceDate cannot precede acquisitionDate');
    }

    assertPositiveInt(input.acquisitionCostMinor, 'acquisitionCostMinor');
    const salvageValueMinor = input.salvageValueMinor ?? 0;
    assertNonNegativeInt(salvageValueMinor, 'salvageValueMinor');
    if (salvageValueMinor >= input.acquisitionCostMinor) {
      throw new Error('salvageValueMinor must be strictly less than acquisitionCostMinor');
    }

    assertPositiveInt(input.usefulLifeMonths, 'usefulLifeMonths');

    let wdvAnnualRatePct = input.wdvAnnualRatePct;
    if (input.depreciationMethod === 'WRITTEN_DOWN_VALUE') {
      if (wdvAnnualRatePct === undefined) {
        // Default double-declining style annual rate: 200% / usefulLifeYears, capped at 95%
        const years = input.usefulLifeMonths / 12;
        wdvAnnualRatePct = Math.min(95, roundHalfEven((2 / years) * 100, 2));
      }
      if (wdvAnnualRatePct <= 0 || wdvAnnualRatePct >= 100) {
        throw new Error('wdvAnnualRatePct must be between 0 and 100 (exclusive)');
      }
    }

    const schedule = this.buildSchedule({
      inServiceDate,
      acquisitionCostMinor: input.acquisitionCostMinor,
      salvageValueMinor,
      usefulLifeMonths: input.usefulLifeMonths,
      method: input.depreciationMethod,
      wdvAnnualRatePct,
    });

    const now = this.nowIso();
    const asset: FixedAsset = {
      id: randomUUID(),
      assetCode: input.assetCode.trim(),
      name: input.name.trim(),
      category: input.category.trim(),
      department: input.department.trim() || 'GENERAL',
      location: input.location?.trim() || 'HQ',
      custodian: input.custodian?.trim() || 'UNASSIGNED',
      currency: (input.currency ?? 'INR').toUpperCase(),
      acquisitionDate: input.acquisitionDate,
      inServiceDate,
      acquisitionCostMinor: input.acquisitionCostMinor,
      salvageValueMinor,
      usefulLifeMonths: input.usefulLifeMonths,
      depreciationMethod: input.depreciationMethod,
      wdvAnnualRatePct,
      accumulatedDepreciationMinor: 0,
      impairmentLossMinor: 0,
      netBookValueMinor: input.acquisitionCostMinor,
      status: 'ACTIVE',
      schedule,
      createdAt: now,
      updatedAt: now,
    };

    this.assets.set(asset.id, asset);
    return asset;
  }

  private buildSchedule(params: {
    inServiceDate: string;
    acquisitionCostMinor: number;
    salvageValueMinor: number;
    usefulLifeMonths: number;
    method: DepreciationMethod;
    wdvAnnualRatePct?: number;
  }): DepreciationScheduleEntry[] {
    const {
      inServiceDate,
      acquisitionCostMinor,
      salvageValueMinor,
      usefulLifeMonths,
      method,
      wdvAnnualRatePct,
    } = params;

    const depreciableBase = acquisitionCostMinor - salvageValueMinor;
    const entries: DepreciationScheduleEntry[] = [];
    let openingNbv = acquisitionCostMinor;
    let accumulated = 0;

    if (method === 'STRAIGHT_LINE') {
      const baseMonthly = Math.floor(depreciableBase / usefulLifeMonths);
      const remainder = depreciableBase - baseMonthly * usefulLifeMonths;

      for (let i = 0; i < usefulLifeMonths; i += 1) {
        const dep = i === usefulLifeMonths - 1 ? baseMonthly + remainder : baseMonthly;
        accumulated += dep;
        const closingNbv = openingNbv - dep;
        entries.push({
          periodIndex: i + 1,
          periodKey: addMonthsToPeriodKey(inServiceDate, i),
          openingNbvMinor: openingNbv,
          depreciationMinor: dep,
          accumulatedDepreciationMinor: accumulated,
          closingNbvMinor: closingNbv,
          posted: false,
        });
        openingNbv = closingNbv;
      }
      return entries;
    }

    // WRITTEN_DOWN_VALUE (monthly compounding from annual rate)
    const monthlyRate = (wdvAnnualRatePct ?? 20) / 100 / 12;
    for (let i = 0; i < usefulLifeMonths; i += 1) {
      let dep = Math.round(openingNbv * monthlyRate);
      if (i === usefulLifeMonths - 1) {
        // Final period brings NBV down to salvageValueMinor
        dep = Math.max(0, openingNbv - salvageValueMinor);
      } else if (openingNbv - dep < salvageValueMinor) {
        dep = Math.max(0, openingNbv - salvageValueMinor);
      }
      accumulated += dep;
      const closingNbv = openingNbv - dep;
      entries.push({
        periodIndex: i + 1,
        periodKey: addMonthsToPeriodKey(inServiceDate, i),
        openingNbvMinor: openingNbv,
        depreciationMinor: dep,
        accumulatedDepreciationMinor: accumulated,
        closingNbvMinor: closingNbv,
        posted: false,
      });
      openingNbv = closingNbv;
    }

    return entries;
  }

  getAsset(assetId: string): FixedAsset {
    const asset = this.assets.get(assetId);
    if (!asset) {
      throw new Error(`Fixed asset ${assetId} not found`);
    }
    return asset;
  }

  listAssets(filter?: { status?: AssetStatus; department?: string; category?: string }): FixedAsset[] {
    let items = Array.from(this.assets.values());
    if (filter?.status) {
      items = items.filter((a) => a.status === filter.status);
    }
    if (filter?.department) {
      items = items.filter((a) => a.department === filter.department);
    }
    if (filter?.category) {
      items = items.filter((a) => a.category === filter.category);
    }
    return items;
  }

  runDepreciationForPeriod(periodKey: string): DepreciationRunResult {
    if (!/^\d{4}-\d{2}$/.test(periodKey)) {
      throw new Error(`Invalid periodKey "${periodKey}"; expected YYYY-MM`);
    }

    const entries: DepreciationRunResult['entries'] = [];
    let totalDepreciationMinor = 0;
    const now = this.nowIso();

    for (const asset of this.assets.values()) {
      if (asset.status !== 'ACTIVE') {
        continue;
      }
      const scheduleEntry = asset.schedule.find((s) => s.periodKey === periodKey && !s.posted);
      if (!scheduleEntry) {
        continue;
      }

      scheduleEntry.posted = true;
      scheduleEntry.postedAt = now;
      asset.accumulatedDepreciationMinor += scheduleEntry.depreciationMinor;
      asset.netBookValueMinor = Math.max(
        asset.salvageValueMinor,
        asset.acquisitionCostMinor - asset.accumulatedDepreciationMinor - asset.impairmentLossMinor,
      );

      if (asset.netBookValueMinor <= asset.salvageValueMinor) {
        asset.status = 'FULLY_DEPRECIATED';
      }
      asset.updatedAt = now;

      totalDepreciationMinor += scheduleEntry.depreciationMinor;
      entries.push({
        assetId: asset.id,
        assetCode: asset.assetCode,
        name: asset.name,
        depreciationMinor: scheduleEntry.depreciationMinor,
        closingNbvMinor: asset.netBookValueMinor,
      });
    }

    return {
      periodKey,
      processedAssets: entries.length,
      totalDepreciationMinor,
      entries,
    };
  }

  recordImpairment(assetId: string, impairmentMinor: number): FixedAsset {
    const asset = this.getAsset(assetId);
    if (asset.status === 'DISPOSED') {
      throw new Error('Cannot impair a DISPOSED asset');
    }
    assertPositiveInt(impairmentMinor, 'impairmentMinor');
    if (impairmentMinor > asset.netBookValueMinor) {
      throw new Error(
        `Impairment (${impairmentMinor}) cannot exceed current NBV (${asset.netBookValueMinor})`,
      );
    }

    asset.impairmentLossMinor += impairmentMinor;
    asset.netBookValueMinor -= impairmentMinor;
    if (asset.netBookValueMinor === 0) {
      asset.status = 'IMPAIRED';
    }
    asset.updatedAt = this.nowIso();
    return asset;
  }

  disposeAsset(input: DisposeAssetInput): AssetDisposalRecord {
    const asset = this.getAsset(input.assetId);
    if (asset.status === 'DISPOSED') {
      throw new Error(`Asset ${asset.assetCode} is already DISPOSED`);
    }
    parseIsoDate(input.disposalDate);
    if (input.disposalDate < asset.acquisitionDate) {
      throw new Error('disposalDate cannot precede acquisitionDate');
    }
    assertNonNegativeInt(input.proceedsMinor, 'proceedsMinor');
    const disposalCostsMinor = input.disposalCostsMinor ?? 0;
    assertNonNegativeInt(disposalCostsMinor, 'disposalCostsMinor');

    const netProceedsMinor = input.proceedsMinor - disposalCostsMinor;
    const nbvAtDisposalMinor = asset.netBookValueMinor;
    const gainOrLossMinor = netProceedsMinor - nbvAtDisposalMinor;

    const now = this.nowIso();
    const disposal: AssetDisposalRecord = {
      id: randomUUID(),
      assetId: asset.id,
      disposalDate: input.disposalDate,
      proceedsMinor: input.proceedsMinor,
      disposalCostsMinor,
      netProceedsMinor,
      nbvAtDisposalMinor,
      gainOrLossMinor,
      isGain: gainOrLossMinor >= 0,
      buyerOrReason: input.buyerOrReason.trim(),
      createdAt: now,
    };

    asset.disposal = disposal;
    asset.status = 'DISPOSED';
    asset.netBookValueMinor = 0;
    asset.updatedAt = now;
    return disposal;
  }

  getRegisterSummary(): AssetRegisterSummary {
    const all = Array.from(this.assets.values());
    const catMap = new Map<
      string,
      { count: number; acquisitionCostMinor: number; netBookValueMinor: number }
    >();

    let activeAssets = 0;
    let fullyDepreciatedAssets = 0;
    let disposedAssets = 0;
    let totalAcquisitionCostMinor = 0;
    let totalAccumulatedDepreciationMinor = 0;
    let totalImpairmentMinor = 0;
    let totalNetBookValueMinor = 0;

    for (const asset of all) {
      if (asset.status === 'ACTIVE') activeAssets += 1;
      if (asset.status === 'FULLY_DEPRECIATED') fullyDepreciatedAssets += 1;
      if (asset.status === 'DISPOSED') disposedAssets += 1;

      totalAcquisitionCostMinor += asset.acquisitionCostMinor;
      totalAccumulatedDepreciationMinor += asset.accumulatedDepreciationMinor;
      totalImpairmentMinor += asset.impairmentLossMinor;
      totalNetBookValueMinor += asset.netBookValueMinor;

      const entry = catMap.get(asset.category) ?? {
        count: 0,
        acquisitionCostMinor: 0,
        netBookValueMinor: 0,
      };
      entry.count += 1;
      entry.acquisitionCostMinor += asset.acquisitionCostMinor;
      entry.netBookValueMinor += asset.netBookValueMinor;
      catMap.set(asset.category, entry);
    }

    const byCategory = Array.from(catMap.entries()).map(([category, data]) => ({
      category,
      ...data,
    }));

    return {
      totalAssets: all.length,
      activeAssets,
      fullyDepreciatedAssets,
      disposedAssets,
      totalAcquisitionCostMinor,
      totalAccumulatedDepreciationMinor,
      totalImpairmentMinor,
      totalNetBookValueMinor,
      byCategory,
    };
  }

  exportRegisterCsv(): string {
    const headers = [
      'asset_code',
      'name',
      'category',
      'department',
      'status',
      'method',
      'acquisition_cost_minor',
      'accumulated_depreciation_minor',
      'impairment_loss_minor',
      'net_book_value_minor',
    ];
    const rows = Array.from(this.assets.values()).map((a) =>
      [
        a.assetCode,
        a.name,
        a.category,
        a.department,
        a.status,
        a.depreciationMethod,
        a.acquisitionCostMinor,
        a.accumulatedDepreciationMinor,
        a.impairmentLossMinor,
        a.netBookValueMinor,
      ].join(','),
    );
    return [headers.join(','), ...rows].join('\n');
  }
}
