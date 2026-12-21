export interface ItAssetBlock {
  blockCode: string;
  label: string;
  rateBps: number; // 1500 = 15%, 4000 = 40%
  eligibleForAdditionalDep: boolean;
}

export const IT_ACT_ASSET_BLOCKS: ItAssetBlock[] = [
  { blockCode: 'BLDG_RES', label: 'Buildings (Residential)', rateBps: 500, eligibleForAdditionalDep: false },
  { blockCode: 'BLDG_COM', label: 'Buildings (Non-Residential / Office / Factory)', rateBps: 1000, eligibleForAdditionalDep: false },
  { blockCode: 'FURN', label: 'Furniture & Fittings', rateBps: 1000, eligibleForAdditionalDep: false },
  { blockCode: 'PM_STD', label: 'Plant & Machinery (General)', rateBps: 1500, eligibleForAdditionalDep: true },
  { blockCode: 'PM_VEH_HIRE', label: 'Commercial Vehicles (Used for Hire)', rateBps: 3000, eligibleForAdditionalDep: false },
  { blockCode: 'COMP_SW', label: 'Computers & Computer Software', rateBps: 4000, eligibleForAdditionalDep: false },
  { blockCode: 'SOLAR_RENEW', label: 'Renewable Energy / Solar Equipment', rateBps: 4000, eligibleForAdditionalDep: true },
  { blockCode: 'INTANGIBLE', label: 'Intangible Assets (Patents, Know-how, Licenses)', rateBps: 2500, eligibleForAdditionalDep: false },
];

export interface BlockAddition {
  id: string;
  description: string;
  putToUseDate: string; // YYYY-MM-DD
  costMinor: number;
  isNewManufacturingAsset?: boolean;
}

export interface BlockDisposal {
  id: string;
  description: string;
  disposalDate: string; // YYYY-MM-DD
  saleProceedsMinor: number;
}

export interface BlockComputationInput {
  block: ItAssetBlock;
  financialYear: string; // e.g. '2025-26'
  fyStartDate: string; // e.g. '2025-04-01'
  fyEndDate: string; // e.g. '2026-03-31'
  openingWdvMinor: number;
  additions: BlockAddition[];
  disposals: BlockDisposal[];
}

export interface BlockComputationResult {
  blockCode: string;
  label: string;
  ratePct: number;
  openingWdvMinor: number;
  additionsFullYearMinor: number;
  additionsHalfYearMinor: number;
  totalAdditionsMinor: number;
  disposalProceedsMinor: number;
  baseBeforeDepMinor: number;
  normalDepFullMinor: number;
  normalDepHalfMinor: number;
  additionalDepMinor: number;
  totalDepreciationMinor: number;
  closingWdvMinor: number;
  shortTermCapitalGainMinor: number;
  blockCeased: boolean;
}

export interface DeferredTaxComparison {
  financialYear: string;
  bookDepreciationMinor: number;
  taxDepreciationMinor: number;
  timingDifferenceMinor: number; // positive = tax dep higher -> DTL creation
  effectiveTaxRateBps: number;
  deferredTaxImpactMinor: number;
  classification: 'DTL_CREATION' | 'DTA_CREATION' | 'NEUTRAL';
}

function daysInclusive(aIso: string, bIso: string): number {
  const a = Date.parse(`${aIso.slice(0, 10)}T00:00:00Z`);
  const b = Date.parse(`${bIso.slice(0, 10)}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b) || b < a) return 0;
  return Math.floor((b - a) / 86400000) + 1;
}

export function isHalfYearAddition(putToUseDate: string, fyEndDate: string): boolean {
  return daysInclusive(putToUseDate, fyEndDate) < 180;
}

export function computeItActBlockDepreciation(input: BlockComputationInput): BlockComputationResult {
  const openingWdvMinor = Math.max(0, Math.trunc(input.openingWdvMinor));
  let additionsFullYearMinor = 0;
  let additionsHalfYearMinor = 0;
  let addlFullBase = 0;
  let addlHalfBase = 0;

  for (const add of input.additions) {
    const cost = Math.max(0, Math.trunc(add.costMinor));
    if (isHalfYearAddition(add.putToUseDate, input.fyEndDate)) {
      additionsHalfYearMinor += cost;
      if (input.block.eligibleForAdditionalDep && add.isNewManufacturingAsset) {
        addlHalfBase += cost;
      }
    } else {
      additionsFullYearMinor += cost;
      if (input.block.eligibleForAdditionalDep && add.isNewManufacturingAsset) {
        addlFullBase += cost;
      }
    }
  }

  const totalAdditionsMinor = additionsFullYearMinor + additionsHalfYearMinor;
  const disposalProceedsMinor = input.disposals.reduce((s, d) => s + Math.max(0, Math.trunc(d.saleProceedsMinor)), 0);
  const grossPool = openingWdvMinor + totalAdditionsMinor;

  // When sale proceeds exceed the block pool, the excess is STCG and WDV drops to zero.
  if (disposalProceedsMinor >= grossPool) {
    return {
      blockCode: input.block.blockCode,
      label: input.block.label,
      ratePct: input.block.rateBps / 100,
      openingWdvMinor,
      additionsFullYearMinor,
      additionsHalfYearMinor,
      totalAdditionsMinor,
      disposalProceedsMinor,
      baseBeforeDepMinor: 0,
      normalDepFullMinor: 0,
      normalDepHalfMinor: 0,
      additionalDepMinor: 0,
      totalDepreciationMinor: 0,
      closingWdvMinor: 0,
      shortTermCapitalGainMinor: disposalProceedsMinor - grossPool,
      blockCeased: true,
    };
  }

  const baseBeforeDepMinor = grossPool - disposalProceedsMinor;
  // Half-year additions are restricted to 50% rate up to the remaining block WDV.
  const halfYearBase = Math.min(baseBeforeDepMinor, additionsHalfYearMinor);
  const fullYearBase = Math.max(0, baseBeforeDepMinor - halfYearBase);

  const normalDepFullMinor = Math.round((fullYearBase * input.block.rateBps) / 10000);
  const normalDepHalfMinor = Math.round((halfYearBase * input.block.rateBps) / 20000);

  // Additional depreciation under Section 32(1)(iia): 20% full-year, 10% half-year.
  const additionalDepFull = Math.round((addlFullBase * 2000) / 10000);
  const additionalDepHalf = Math.round((addlHalfBase * 1000) / 10000);
  const rawAdditional = additionalDepFull + additionalDepHalf;
  const maxRemainingAfterNormal = Math.max(0, baseBeforeDepMinor - normalDepFullMinor - normalDepHalfMinor);
  const additionalDepMinor = Math.min(rawAdditional, maxRemainingAfterNormal);

  const totalDepreciationMinor = normalDepFullMinor + normalDepHalfMinor + additionalDepMinor;
  const closingWdvMinor = Math.max(0, baseBeforeDepMinor - totalDepreciationMinor);

  return {
    blockCode: input.block.blockCode,
    label: input.block.label,
    ratePct: input.block.rateBps / 100,
    openingWdvMinor,
    additionsFullYearMinor,
    additionsHalfYearMinor,
    totalAdditionsMinor,
    disposalProceedsMinor,
    baseBeforeDepMinor,
    normalDepFullMinor,
    normalDepHalfMinor,
    additionalDepMinor,
    totalDepreciationMinor,
    closingWdvMinor,
    shortTermCapitalGainMinor: 0,
    blockCeased: false,
  };
}

export function computeDeferredTaxTiming(
  financialYear: string,
  bookDepreciationMinor: number,
  taxDepreciationMinor: number,
  effectiveTaxRateBps = 2517, // 25.17% domestic corporate regime incl. surcharge & cess
): DeferredTaxComparison {
  const book = Math.trunc(bookDepreciationMinor);
  const tax = Math.trunc(taxDepreciationMinor);
  const timingDifferenceMinor = tax - book;
  const deferredTaxImpactMinor = Math.round((Math.abs(timingDifferenceMinor) * Math.max(0, effectiveTaxRateBps)) / 10000);
  let classification: DeferredTaxComparison['classification'] = 'NEUTRAL';
  if (timingDifferenceMinor > 0) classification = 'DTL_CREATION';
  else if (timingDifferenceMinor < 0) classification = 'DTA_CREATION';

  return {
    financialYear,
    bookDepreciationMinor: book,
    taxDepreciationMinor: tax,
    timingDifferenceMinor,
    effectiveTaxRateBps,
    deferredTaxImpactMinor,
    classification,
  };
}

export function getItAssetBlockByCode(code: string): ItAssetBlock | undefined {
  return IT_ACT_ASSET_BLOCKS.find((b) => b.blockCode.toUpperCase() === code.trim().toUpperCase());
}

