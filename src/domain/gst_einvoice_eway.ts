import { validateGstinFormat } from '../reference/gst_states.ts';

export interface PartyAddress {
  gstin: string;
  legalName: string;
  address1: string;
  location: string;
  pincode: string;
  stateCode: string;
}

export interface EInvoiceLineInput {
  slNo: number;
  description: string;
  isService: boolean;
  hsnCode: string;
  quantity: number;
  unit: string;
  unitPriceMinor: number;
  discountMinor?: number;
  gstRateBps: number;
}

export interface EInvoiceInput {
  supplyType: 'B2B' | 'SEZWP' | 'SEZWOP' | 'EXPWP' | 'EXPWOP';
  reverseCharge: boolean;
  documentType: 'INV' | 'CRN' | 'DBN';
  documentNumber: string;
  documentDate: string; // YYYY-MM-DD
  seller: PartyAddress;
  buyer: PartyAddress;
  lines: EInvoiceLineInput[];
  roundOffMinor?: number;
}

export interface ValidationIssue {
  field: string;
  message: string;
}

export interface EWayBillInput {
  supplyType: 'O' | 'I'; // Outward or Inward
  subSupplyType: number; // 1 = Supply, 2 = Import, 3 = Export, 4 = Job Work
  docType: 'INV' | 'CHL' | 'BIL' | 'BOE';
  docNumber: string;
  docDate: string;
  fromGstin: string;
  fromStateCode: string;
  fromPincode: string;
  toGstin: string;
  toStateCode: string;
  toPincode: string;
  totalValueMinor: number;
  cgstMinor: number;
  sgstMinor: number;
  igstMinor: number;
  transMode: '1' | '2' | '3' | '4'; // Road, Rail, Air, Ship
  transDistanceKm: number;
  isOdc?: boolean;
  transporterId?: string;
  vehicleNumber?: string;
}

const PINCODE_REGEX = /^[1-9][0-9]{5}$/;
const VEHICLE_REGEX = /^[A-Z]{2}[0-9]{1,2}[A-Z]{0,3}[0-9]{4}$/;

function toRupees2(minor: number): number {
  return Math.round(minor) / 100;
}

function toDdMmYyyy(isoDate: string): string {
  const parts = isoDate.slice(0, 10).split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function validateEInvoiceInput(input: EInvoiceInput): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  if (!input.documentNumber.trim() || input.documentNumber.length > 16) {
    issues.push({ field: 'documentNumber', message: 'Document number is required and must be 16 characters or fewer.' });
  }
  const sellerCheck = validateGstinFormat(input.seller.gstin);
  if (!sellerCheck.valid) {
    issues.push({ field: 'seller.gstin', message: sellerCheck.error ?? 'Invalid seller GSTIN.' });
  }
  if (!PINCODE_REGEX.test(input.seller.pincode)) {
    issues.push({ field: 'seller.pincode', message: 'Seller pincode must be 6 digits.' });
  }

  if (input.supplyType === 'B2B' || input.supplyType === 'SEZWP' || input.supplyType === 'SEZWOP') {
    const buyerCheck = validateGstinFormat(input.buyer.gstin);
    if (!buyerCheck.valid) {
      issues.push({ field: 'buyer.gstin', message: buyerCheck.error ?? 'Invalid buyer GSTIN for B2B/SEZ supply.' });
    }
  }
  if (!PINCODE_REGEX.test(input.buyer.pincode) && input.supplyType !== 'EXPWP' && input.supplyType !== 'EXPWOP') {
    issues.push({ field: 'buyer.pincode', message: 'Buyer pincode must be 6 digits.' });
  }
  if (input.lines.length === 0) {
    issues.push({ field: 'lines', message: 'At least one invoice line item is required.' });
  }
  for (const line of input.lines) {
    if (!/^\d{4,8}$/.test(line.hsnCode.trim())) {
      issues.push({ field: `lines[${line.slNo}].hsnCode`, message: `Invalid HSN/SAC "${line.hsnCode}". Must be 4-8 digits.` });
    }
    if (line.quantity <= 0) {
      issues.push({ field: `lines[${line.slNo}].quantity`, message: 'Quantity must be positive.' });
    }
  }
  return issues;
}

export function buildEInvoiceJsonPayload(input: EInvoiceInput): {
  valid: boolean;
  issues: ValidationIssue[];
  payload: Record<string, unknown>;
} {
  const issues = validateEInvoiceInput(input);
  const isInterState =
    input.seller.stateCode.trim().padStart(2, '0') !== input.buyer.stateCode.trim().padStart(2, '0') ||
    input.supplyType === 'EXPWP' ||
    input.supplyType === 'EXPWOP' ||
    input.supplyType === 'SEZWP' ||
    input.supplyType === 'SEZWOP';

  let assValMinor = 0;
  let cgstValMinor = 0;
  let sgstValMinor = 0;
  let igstValMinor = 0;

  const itemList = input.lines.map((line) => {
    const totAmtMinor = Math.round(line.quantity * line.unitPriceMinor);
    const discountMinor = Math.max(0, Math.trunc(line.discountMinor ?? 0));
    const taxableMinor = Math.max(0, totAmtMinor - discountMinor);
    const taxMinor = Math.round((taxableMinor * Math.max(0, line.gstRateBps)) / 10000);
    const igstMinor = isInterState ? taxMinor : 0;
    const cgstMinor = isInterState ? 0 : Math.floor(taxMinor / 2);
    const sgstMinor = isInterState ? 0 : taxMinor - cgstMinor;

    assValMinor += taxableMinor;
    igstValMinor += igstMinor;
    cgstValMinor += cgstMinor;
    sgstValMinor += sgstMinor;

    return {
      SlNo: String(line.slNo),
      PrdDesc: line.description,
      IsServc: line.isService ? 'Y' : 'N',
      HsnCd: line.hsnCode.trim(),
      Qty: line.quantity,
      Unit: line.unit || 'NOS',
      UnitPrice: toRupees2(line.unitPriceMinor),
      TotAmt: toRupees2(totAmtMinor),
      Discount: toRupees2(discountMinor),
      AssAmt: toRupees2(taxableMinor),
      GstRt: line.gstRateBps / 100,
      IgstAmt: toRupees2(igstMinor),
      CgstAmt: toRupees2(cgstMinor),
      SgstAmt: toRupees2(sgstMinor),
      TotItemVal: toRupees2(taxableMinor + taxMinor),
    };
  });

  const roundOffMinor = Math.trunc(input.roundOffMinor ?? 0);
  const totInvValMinor = assValMinor + igstValMinor + cgstValMinor + sgstValMinor + roundOffMinor;

  const payload = {
    Version: '1.1',
    TranDtls: {
      TaxSch: 'GST',
      SupTyp: input.supplyType,
      RegRev: input.reverseCharge ? 'Y' : 'N',
    },
    DocDtls: {
      Typ: input.documentType,
      No: input.documentNumber,
      Dt: toDdMmYyyy(input.documentDate),
    },
    SellerDtls: {
      Gstin: input.seller.gstin.toUpperCase(),
      LglNm: input.seller.legalName,
      Addr1: input.seller.address1,
      Loc: input.seller.location,
      Pin: Number(input.seller.pincode),
      Stcd: input.seller.stateCode.padStart(2, '0'),
    },
    BuyerDtls: {
      Gstin: input.buyer.gstin.toUpperCase() || 'URP',
      LglNm: input.buyer.legalName,
      Pos: input.buyer.stateCode.padStart(2, '0'),
      Addr1: input.buyer.address1,
      Loc: input.buyer.location,
      Pin: Number(input.buyer.pincode) || 999999,
      Stcd: input.buyer.stateCode.padStart(2, '0'),
    },
    ItemList: itemList,
    ValDtls: {
      AssVal: toRupees2(assValMinor),
      CgstVal: toRupees2(cgstValMinor),
      SgstVal: toRupees2(sgstValMinor),
      IgstVal: toRupees2(igstValMinor),
      RndOffAmt: toRupees2(roundOffMinor),
      TotInvVal: toRupees2(totInvValMinor),
    },
  };

  return { valid: issues.length === 0, issues, payload };
}

export function computeEWayBillValidityDays(distanceKm: number, isOdc = false): number {
  const dist = Math.max(1, Math.ceil(distanceKm));
  // NIC rule: normal cargo 200 km/day; over-dimensional cargo (ODC) 20 km/day.
  const perDay = isOdc ? 20 : 200;
  return Math.max(1, Math.ceil(dist / perDay));
}

export function validateEWayBillInput(input: EWayBillInput): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  if (input.fromGstin !== 'URP' && !validateGstinFormat(input.fromGstin).valid) {
    issues.push({ field: 'fromGstin', message: 'Invalid consignor GSTIN.' });
  }
  if (input.toGstin !== 'URP' && !validateGstinFormat(input.toGstin).valid) {
    issues.push({ field: 'toGstin', message: 'Invalid consignee GSTIN.' });
  }
  if (input.transDistanceKm <= 0 || input.transDistanceKm > 4000) {
    issues.push({ field: 'transDistanceKm', message: 'Distance must be between 1 and 4000 km.' });
  }
  if (input.transMode === '1' && input.vehicleNumber) {
    const cleanVeh = input.vehicleNumber.replace(/[\s\-]/g, '').toUpperCase();
    if (!VEHICLE_REGEX.test(cleanVeh)) {
      issues.push({ field: 'vehicleNumber', message: `Invalid Indian vehicle registration number: ${input.vehicleNumber}` });
    }
  }
  return issues;
}

export function buildEWayBillPayload(input: EWayBillInput): {
  valid: boolean;
  issues: ValidationIssue[];
  validityDays: number;
  mandatoryThresholdMinor: number;
  isMandatory: boolean;
  payload: Record<string, unknown>;
} {
  const issues = validateEWayBillInput(input);
  const validityDays = computeEWayBillValidityDays(input.transDistanceKm, input.isOdc);
  const isInterState = input.fromStateCode !== input.toStateCode;
  const mandatoryThresholdMinor = isInterState ? 5000000 : 10000000; // Rs 50k inter-state, Rs 1L intra-state typical
  const grandTotalMinor = input.totalValueMinor + input.cgstMinor + input.sgstMinor + input.igstMinor;

  const payload = {
    supplyType: input.supplyType,
    subSupplyType: String(input.subSupplyType),
    docType: input.docType,
    docNo: input.docNumber,
    docDate: toDdMmYyyy(input.docDate),
    fromGstin: input.fromGstin.toUpperCase(),
    fromPincode: Number(input.fromPincode),
    fromStateCode: Number(input.fromStateCode),
    toGstin: input.toGstin.toUpperCase(),
    toPincode: Number(input.toPincode),
    toStateCode: Number(input.toStateCode),
    totalValue: toRupees2(input.totalValueMinor),
    cgstValue: toRupees2(input.cgstMinor),
    sgstValue: toRupees2(input.sgstMinor),
    igstValue: toRupees2(input.igstMinor),
    totInvValue: toRupees2(grandTotalMinor),
    transMode: input.transMode,
    transDistance: String(Math.ceil(input.transDistanceKm)),
    transporterId: input.transporterId?.toUpperCase() ?? '',
    vehicleNo: input.vehicleNumber ? input.vehicleNumber.replace(/[\s\-]/g, '').toUpperCase() : '',
    vehicleType: input.isOdc ? 'O' : 'R',
  };

  return {
    valid: issues.length === 0,
    issues,
    validityDays,
    mandatoryThresholdMinor,
    isMandatory: grandTotalMinor > mandatoryThresholdMinor,
    payload,
  };
}

