export interface GstStateInfo {
  code: string;
  name: string;
  shortName: string;
  isUnionTerritory: boolean;
}

export const GST_STATES: GstStateInfo[] = [
  { code: '01', name: 'Jammu and Kashmir', shortName: 'JK', isUnionTerritory: true },
  { code: '02', name: 'Himachal Pradesh', shortName: 'HP', isUnionTerritory: false },
  { code: '03', name: 'Punjab', shortName: 'PB', isUnionTerritory: false },
  { code: '04', name: 'Chandigarh', shortName: 'CH', isUnionTerritory: true },
  { code: '05', name: 'Uttarakhand', shortName: 'UK', isUnionTerritory: false },
  { code: '06', name: 'Haryana', shortName: 'HR', isUnionTerritory: false },
  { code: '07', name: 'Delhi', shortName: 'DL', isUnionTerritory: true },
  { code: '08', name: 'Rajasthan', shortName: 'RJ', isUnionTerritory: false },
  { code: '09', name: 'Uttar Pradesh', shortName: 'UP', isUnionTerritory: false },
  { code: '10', name: 'Bihar', shortName: 'BR', isUnionTerritory: false },
  { code: '11', name: 'Sikkim', shortName: 'SK', isUnionTerritory: false },
  { code: '12', name: 'Arunachal Pradesh', shortName: 'AR', isUnionTerritory: false },
  { code: '13', name: 'Nagaland', shortName: 'NL', isUnionTerritory: false },
  { code: '14', name: 'Manipur', shortName: 'MN', isUnionTerritory: false },
  { code: '15', name: 'Mizoram', shortName: 'MZ', isUnionTerritory: false },
  { code: '16', name: 'Tripura', shortName: 'TR', isUnionTerritory: false },
  { code: '17', name: 'Meghalaya', shortName: 'ML', isUnionTerritory: false },
  { code: '18', name: 'Assam', shortName: 'AS', isUnionTerritory: false },
  { code: '19', name: 'West Bengal', shortName: 'WB', isUnionTerritory: false },
  { code: '20', name: 'Jharkhand', shortName: 'JH', isUnionTerritory: false },
  { code: '21', name: 'Odisha', shortName: 'OD', isUnionTerritory: false },
  { code: '22', name: 'Chhattisgarh', shortName: 'CG', isUnionTerritory: false },
  { code: '23', name: 'Madhya Pradesh', shortName: 'MP', isUnionTerritory: false },
  { code: '24', name: 'Gujarat', shortName: 'GJ', isUnionTerritory: false },
  { code: '26', name: 'Dadra and Nagar Haveli and Daman and Diu', shortName: 'DN', isUnionTerritory: true },
  { code: '27', name: 'Maharashtra', shortName: 'MH', isUnionTerritory: false },
  { code: '29', name: 'Karnataka', shortName: 'KA', isUnionTerritory: false },
  { code: '30', name: 'Goa', shortName: 'GA', isUnionTerritory: false },
  { code: '31', name: 'Lakshadweep', shortName: 'LD', isUnionTerritory: true },
  { code: '32', name: 'Kerala', shortName: 'KL', isUnionTerritory: false },
  { code: '33', name: 'Tamil Nadu', shortName: 'TN', isUnionTerritory: false },
  { code: '34', name: 'Puducherry', shortName: 'PY', isUnionTerritory: true },
  { code: '35', name: 'Andaman and Nicobar Islands', shortName: 'AN', isUnionTerritory: true },
  { code: '36', name: 'Telangana', shortName: 'TS', isUnionTerritory: false },
  { code: '37', name: 'Andhra Pradesh', shortName: 'AP', isUnionTerritory: false },
  { code: '38', name: 'Ladakh', shortName: 'LA', isUnionTerritory: true },
  { code: '97', name: 'Other Territory', shortName: 'OT', isUnionTerritory: true },
  { code: '99', name: 'Centre Jurisdiction', shortName: 'CJ', isUnionTerritory: true },
];

const STATE_BY_CODE = new Map(GST_STATES.map((s) => [s.code, s]));
const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

export function getGstStateByCode(code: string): GstStateInfo | undefined {
  return STATE_BY_CODE.get(code.trim().padStart(2, '0'));
}

export function validateGstinFormat(gstin: string): { valid: boolean; stateCode?: string; stateName?: string; error?: string } {
  const clean = gstin.trim().toUpperCase();
  if (!GSTIN_REGEX.test(clean)) {
    return { valid: false, error: 'GSTIN must be 15 uppercase alphanumeric characters matching the standard format.' };
  }
  const stateCode = clean.slice(0, 2);
  const state = STATE_BY_CODE.get(stateCode);
  if (!state) {
    return { valid: false, error: `Unknown GST state code: ${stateCode}` };
  }
  return { valid: true, stateCode, stateName: state.name };
}

export function determineTaxType(supplierStateCode: string, placeOfSupplyCode: string): 'INTRA_STATE' | 'INTER_STATE' {
  const a = supplierStateCode.trim().padStart(2, '0');
  const b = placeOfSupplyCode.trim().padStart(2, '0');
  return a === b ? 'INTRA_STATE' : 'INTER_STATE';
}

