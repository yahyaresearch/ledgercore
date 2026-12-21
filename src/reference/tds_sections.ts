export interface TdsSectionRef {
  section: string;
  kind: 'TDS' | 'TCS';
  natureOfPayment: string;
  singleThresholdMinor: number;
  annualThresholdMinor: number;
  residentIndividualRateBps: number;
  residentOtherRateBps: number;
  nonResidentRateBps: number;
  noPanRateBps: number;
  returnForm: string;
  depositDueRule: string;
}

export const TDS_SECTIONS_CATALOG: TdsSectionRef[] = [
  { section: '192', kind: 'TDS', natureOfPayment: 'Salary', singleThresholdMinor: 0, annualThresholdMinor: 0, residentIndividualRateBps: 0, residentOtherRateBps: 0, nonResidentRateBps: 0, noPanRateBps: 2000, returnForm: '24Q', depositDueRule: '7th of next month (30th Apr for Mar)' },
  { section: '194A', kind: 'TDS', natureOfPayment: 'Interest other than securities', singleThresholdMinor: 0, annualThresholdMinor: 500000, residentIndividualRateBps: 1000, residentOtherRateBps: 1000, nonResidentRateBps: 2000, noPanRateBps: 2000, returnForm: '26Q', depositDueRule: '7th of next month' },
  { section: '194C', kind: 'TDS', natureOfPayment: 'Payments to contractors and sub-contractors', singleThresholdMinor: 3000000, annualThresholdMinor: 10000000, residentIndividualRateBps: 100, residentOtherRateBps: 200, nonResidentRateBps: 200, noPanRateBps: 2000, returnForm: '26Q', depositDueRule: '7th of next month' },
  { section: '194H', kind: 'TDS', natureOfPayment: 'Commission or brokerage', singleThresholdMinor: 0, annualThresholdMinor: 1500000, residentIndividualRateBps: 500, residentOtherRateBps: 500, nonResidentRateBps: 2000, noPanRateBps: 2000, returnForm: '26Q', depositDueRule: '7th of next month' },
  { section: '194I(a)', kind: 'TDS', natureOfPayment: 'Rent on plant, machinery or equipment', singleThresholdMinor: 0, annualThresholdMinor: 24000000, residentIndividualRateBps: 200, residentOtherRateBps: 200, nonResidentRateBps: 2000, noPanRateBps: 2000, returnForm: '26Q', depositDueRule: '7th of next month' },
  { section: '194I(b)', kind: 'TDS', natureOfPayment: 'Rent on land, building or furniture', singleThresholdMinor: 0, annualThresholdMinor: 24000000, residentIndividualRateBps: 1000, residentOtherRateBps: 1000, nonResidentRateBps: 2000, noPanRateBps: 2000, returnForm: '26Q', depositDueRule: '7th of next month' },
  { section: '194IA', kind: 'TDS', natureOfPayment: 'Transfer of immovable property', singleThresholdMinor: 500000000, annualThresholdMinor: 500000000, residentIndividualRateBps: 100, residentOtherRateBps: 100, nonResidentRateBps: 2000, noPanRateBps: 2000, returnForm: '26QB', depositDueRule: '30 days from end of month' },
  { section: '194J(a)', kind: 'TDS', natureOfPayment: 'Fees for technical services / call centre / royalty', singleThresholdMinor: 0, annualThresholdMinor: 3000000, residentIndividualRateBps: 200, residentOtherRateBps: 200, nonResidentRateBps: 1000, noPanRateBps: 2000, returnForm: '26Q', depositDueRule: '7th of next month' },
  { section: '194J(b)', kind: 'TDS', natureOfPayment: 'Fees for professional services', singleThresholdMinor: 0, annualThresholdMinor: 3000000, residentIndividualRateBps: 1000, residentOtherRateBps: 1000, nonResidentRateBps: 2000, noPanRateBps: 2000, returnForm: '26Q', depositDueRule: '7th of next month' },
  { section: '194O', kind: 'TDS', natureOfPayment: 'Payment by e-commerce operator to participant', singleThresholdMinor: 0, annualThresholdMinor: 50000000, residentIndividualRateBps: 100, residentOtherRateBps: 100, nonResidentRateBps: 500, noPanRateBps: 500, returnForm: '26Q', depositDueRule: '7th of next month' },
  { section: '194Q', kind: 'TDS', natureOfPayment: 'Purchase of goods exceeding Rs. 50 lakh', singleThresholdMinor: 0, annualThresholdMinor: 500000000, residentIndividualRateBps: 10, residentOtherRateBps: 10, nonResidentRateBps: 0, noPanRateBps: 500, returnForm: '26Q', depositDueRule: '7th of next month' },
  { section: '195', kind: 'TDS', natureOfPayment: 'Payment to non-resident (other sums)', singleThresholdMinor: 0, annualThresholdMinor: 0, residentIndividualRateBps: 0, residentOtherRateBps: 0, nonResidentRateBps: 2000, noPanRateBps: 2000, returnForm: '27Q', depositDueRule: '7th of next month' },
  { section: '206C(1H)', kind: 'TCS', natureOfPayment: 'Sale of goods exceeding Rs. 50 lakh', singleThresholdMinor: 0, annualThresholdMinor: 500000000, residentIndividualRateBps: 10, residentOtherRateBps: 10, nonResidentRateBps: 10, noPanRateBps: 100, returnForm: '27EQ', depositDueRule: '7th of next month' },
];

export function lookupTdsSection(section: string): TdsSectionRef | undefined {
  const clean = section.trim().toUpperCase();
  return TDS_SECTIONS_CATALOG.find((s) => s.section.toUpperCase() === clean);
}

export function resolveTdsRateBps(
  section: string,
  payeeType: 'RESIDENT_INDIVIDUAL' | 'RESIDENT_OTHER' | 'NON_RESIDENT',
  hasPan: boolean,
  overrideRateBps?: number,
): number {
  const ref = lookupTdsSection(section);
  if (!ref) return overrideRateBps ?? 0;
  if (typeof overrideRateBps === 'number' && overrideRateBps >= 0) return overrideRateBps;
  if (!hasPan) return ref.noPanRateBps;
  if (payeeType === 'RESIDENT_INDIVIDUAL') return ref.residentIndividualRateBps;
  if (payeeType === 'NON_RESIDENT') return ref.nonResidentRateBps;
  return ref.residentOtherRateBps;
}

