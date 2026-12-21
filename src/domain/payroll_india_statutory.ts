export type TaxRegime = 'NEW' | 'OLD';

export interface IncomeTaxSlab {
  minMinor: number;
  maxMinor: number | null;
  rateBps: number;
}

export interface AnnualTaxBreakdown {
  regime: TaxRegime;
  grossIncomeMinor: number;
  standardDeductionMinor: number;
  otherDeductionsMinor: number;
  taxableIncomeMinor: number;
  baseTaxMinor: number;
  rebate87aMinor: number;
  taxAfterRebateMinor: number;
  surchargeMinor: number;
  cessMinor: number;
  totalAnnualTaxMinor: number;
  monthlyTdsMinor: number;
}

export interface PtSlab {
  minMonthlyGrossMinor: number;
  maxMonthlyGrossMinor: number | null;
  taxMinor: number;
  februaryAdjustmentMinor?: number;
}

export interface PfEsiBreakdown {
  pfWagesMinor: number;
  employeeEpfMinor: number;
  employerEpsMinor: number;
  employerEpfMinor: number;
  edliAdminMinor: number;
  esiEligible: boolean;
  employeeEsiMinor: number;
  employerEsiMinor: number;
}

const NEW_REGIME_SLABS: IncomeTaxSlab[] = [
  { minMinor: 0, maxMinor: 40000000, rateBps: 0 }, // up to 4L
  { minMinor: 40000000, maxMinor: 80000000, rateBps: 500 }, // 4L - 8L: 5%
  { minMinor: 80000000, maxMinor: 120000000, rateBps: 1000 }, // 8L - 12L: 10%
  { minMinor: 120000000, maxMinor: 160000000, rateBps: 1500 }, // 12L - 16L: 15%
  { minMinor: 160000000, maxMinor: 200000000, rateBps: 2000 }, // 16L - 20L: 20%
  { minMinor: 200000000, maxMinor: 240000000, rateBps: 2500 }, // 20L - 24L: 25%
  { minMinor: 240000000, maxMinor: null, rateBps: 3000 }, // > 24L: 30%
];

const OLD_REGIME_SLABS: IncomeTaxSlab[] = [
  { minMinor: 0, maxMinor: 25000000, rateBps: 0 }, // up to 2.5L
  { minMinor: 25000000, maxMinor: 50000000, rateBps: 500 }, // 2.5L - 5L: 5%
  { minMinor: 50000000, maxMinor: 100000000, rateBps: 2000 }, // 5L - 10L: 20%
  { minMinor: 100000000, maxMinor: null, rateBps: 3000 }, // > 10L: 30%
];

export const STATE_PT_SLABS: Record<string, PtSlab[]> = {
  MH: [
    { minMonthlyGrossMinor: 0, maxMonthlyGrossMinor: 750000, taxMinor: 0 },
    { minMonthlyGrossMinor: 750001, maxMonthlyGrossMinor: 1000000, taxMinor: 17500 },
    { minMonthlyGrossMinor: 1000001, maxMonthlyGrossMinor: null, taxMinor: 20000, februaryAdjustmentMinor: 30000 },
  ],
  KA: [
    { minMonthlyGrossMinor: 0, maxMonthlyGrossMinor: 2499999, taxMinor: 0 },
    { minMonthlyGrossMinor: 2500000, maxMonthlyGrossMinor: null, taxMinor: 20000 },
  ],
  TS: [
    { minMonthlyGrossMinor: 0, maxMonthlyGrossMinor: 1500000, taxMinor: 0 },
    { minMonthlyGrossMinor: 1500001, maxMonthlyGrossMinor: 2000000, taxMinor: 15000 },
    { minMonthlyGrossMinor: 2000001, maxMonthlyGrossMinor: null, taxMinor: 20000 },
  ],
  TN: [
    { minMonthlyGrossMinor: 0, maxMonthlyGrossMinor: 350000, taxMinor: 0 },
    { minMonthlyGrossMinor: 350001, maxMonthlyGrossMinor: 500000, taxMinor: 2250 },
    { minMonthlyGrossMinor: 500001, maxMonthlyGrossMinor: 750000, taxMinor: 5250 },
    { minMonthlyGrossMinor: 750001, maxMonthlyGrossMinor: 1000000, taxMinor: 10500 },
    { minMonthlyGrossMinor: 1000001, maxMonthlyGrossMinor: 1250000, taxMinor: 15500 },
    { minMonthlyGrossMinor: 1250001, maxMonthlyGrossMinor: null, taxMinor: 20800 },
  ],
  WB: [
    { minMonthlyGrossMinor: 0, maxMonthlyGrossMinor: 1000000, taxMinor: 0 },
    { minMonthlyGrossMinor: 1000001, maxMonthlyGrossMinor: 1500000, taxMinor: 11000 },
    { minMonthlyGrossMinor: 1500001, maxMonthlyGrossMinor: 2500000, taxMinor: 13000 },
    { minMonthlyGrossMinor: 2500001, maxMonthlyGrossMinor: 4000000, taxMinor: 15000 },
    { minMonthlyGrossMinor: 4000001, maxMonthlyGrossMinor: null, taxMinor: 20000 },
  ],
  GJ: [
    { minMonthlyGrossMinor: 0, maxMonthlyGrossMinor: 1200000, taxMinor: 0 },
    { minMonthlyGrossMinor: 1200001, maxMonthlyGrossMinor: null, taxMinor: 20000 },
  ],
};

function computeSlabTax(taxableMinor: number, slabs: IncomeTaxSlab[]): number {
  let tax = 0;
  for (const s of slabs) {
    if (taxableMinor <= s.minMinor) continue;
    const upper = s.maxMinor === null ? taxableMinor : Math.min(taxableMinor, s.maxMinor);
    const slice = upper - s.minMinor;
    tax += Math.round((slice * s.rateBps) / 10000);
  }
  return tax;
}

function surchargeRateBps(taxableMinor: number, regime: TaxRegime): number {
  if (taxableMinor > 500000000) return regime === 'NEW' ? 2500 : 3700; // > 5 Cr
  if (taxableMinor > 200000000) return 2500; // > 2 Cr
  if (taxableMinor > 100000000) return 1500; // > 1 Cr
  if (taxableMinor > 50000000) return 1000; // > 50 L
  return 0;
}

export function calculateAnnualSalaryTax(
  grossAnnualMinor: number,
  regime: TaxRegime,
  chapter6ADeductionsMinor = 0,
): AnnualTaxBreakdown {
  const gross = Math.max(0, Math.trunc(grossAnnualMinor));
  const standardDeductionMinor = regime === 'NEW' ? 7500000 : 5000000; // Rs 75k / Rs 50k
  const otherDeductionsMinor = regime === 'OLD' ? Math.max(0, Math.trunc(chapter6ADeductionsMinor)) : 0;
  const taxableIncomeMinor = Math.max(0, gross - standardDeductionMinor - otherDeductionsMinor);

  const baseTaxMinor = computeSlabTax(taxableIncomeMinor, regime === 'NEW' ? NEW_REGIME_SLABS : OLD_REGIME_SLABS);

  let rebate87aMinor = 0;
  if (regime === 'NEW' && taxableIncomeMinor <= 120000000) {
    rebate87aMinor = Math.min(baseTaxMinor, 6000000); // full rebate up to Rs 12L taxable
  } else if (regime === 'OLD' && taxableIncomeMinor <= 50000000) {
    rebate87aMinor = Math.min(baseTaxMinor, 1250000); // up to Rs 12.5k rebate
  }

  const taxAfterRebateMinor = Math.max(0, baseTaxMinor - rebate87aMinor);
  const surchargeMinor = Math.round((taxAfterRebateMinor * surchargeRateBps(taxableIncomeMinor, regime)) / 10000);
  const cessMinor = Math.round(((taxAfterRebateMinor + surchargeMinor) * 400) / 10000); // 4% H&E cess
  const totalAnnualTaxMinor = taxAfterRebateMinor + surchargeMinor + cessMinor;

  return {
    regime,
    grossIncomeMinor: gross,
    standardDeductionMinor,
    otherDeductionsMinor,
    taxableIncomeMinor,
    baseTaxMinor,
    rebate87aMinor,
    taxAfterRebateMinor,
    surchargeMinor,
    cessMinor,
    totalAnnualTaxMinor,
    monthlyTdsMinor: Math.round(totalAnnualTaxMinor / 12),
  };
}

export function calculateHraExemptionMinor(params: {
  annualBasicMinor: number;
  annualHraReceivedMinor: number;
  annualRentPaidMinor: number;
  isMetroCity: boolean;
}): number {
  const basic = Math.max(0, Math.trunc(params.annualBasicMinor));
  const hra = Math.max(0, Math.trunc(params.annualHraReceivedMinor));
  const rent = Math.max(0, Math.trunc(params.annualRentPaidMinor));
  const c1 = hra;
  const c2 = Math.max(0, rent - Math.round((basic * 1000) / 10000));
  const c3 = Math.round((basic * (params.isMetroCity ? 5000 : 4000)) / 10000);
  return Math.max(0, Math.min(c1, c2, c3));
}

export function calculateGratuityMinor(lastMonthlyBasicDaMinor: number, completedYears: number, capMinor = 200000000): number {
  const wage = Math.max(0, Math.trunc(lastMonthlyBasicDaMinor));
  const years = Math.max(0, Math.trunc(completedYears));
  if (years < 5) return 0;
  const raw = Math.round((wage * 15 * years) / 26);
  return Math.min(raw, Math.max(0, Math.trunc(capMinor)));
}

export function calculateProfessionalTaxMinor(stateCode: string, monthlyGrossMinor: number, monthNumber: number): number {
  const slabs = STATE_PT_SLABS[stateCode.trim().toUpperCase()];
  if (!slabs) return 0;
  const gross = Math.max(0, Math.trunc(monthlyGrossMinor));
  for (const s of slabs) {
    const matchesMax = s.maxMonthlyGrossMinor === null || gross <= s.maxMonthlyGrossMinor;
    if (gross >= s.minMonthlyGrossMinor && matchesMax) {
      if (monthNumber === 2 && typeof s.februaryAdjustmentMinor === 'number') {
        return s.februaryAdjustmentMinor;
      }
      return s.taxMinor;
    }
  }
  return 0;
}

export function calculatePfAndEsiBreakdown(params: {
  monthlyBasicDaMinor: number;
  monthlyGrossMinor: number;
  pfWageCeilingMinor?: number;
  restrictPfToCeiling?: boolean;
  esiWageCeilingMinor?: number;
}): PfEsiBreakdown {
  const pfCeiling = params.pfWageCeilingMinor ?? 1500000; // Rs 15,000
  const esiCeiling = params.esiWageCeilingMinor ?? 2100000; // Rs 21,000
  const basic = Math.max(0, Math.trunc(params.monthlyBasicDaMinor));
  const gross = Math.max(0, Math.trunc(params.monthlyGrossMinor));

  const pfWagesMinor = params.restrictPfToCeiling !== false ? Math.min(basic, pfCeiling) : basic;
  const epsWage = Math.min(pfWagesMinor, pfCeiling);
  const employeeEpfMinor = Math.round((pfWagesMinor * 1200) / 10000);
  const employerEpsMinor = Math.round((epsWage * 833) / 10000);
  const employerEpfMinor = Math.max(0, employeeEpfMinor - employerEpsMinor);
  const edliAdminMinor = Math.round((epsWage * 100) / 10000);

  const esiEligible = gross <= esiCeiling && gross > 0;
  const employeeEsiMinor = esiEligible ? Math.ceil((gross * 75) / 10000) : 0; // 0.75%
  const employerEsiMinor = esiEligible ? Math.ceil((gross * 325) / 10000) : 0; // 3.25%

  return {
    pfWagesMinor,
    employeeEpfMinor,
    employerEpsMinor,
    employerEpfMinor,
    edliAdminMinor,
    esiEligible,
    employeeEsiMinor,
    employerEsiMinor,
  };
}

