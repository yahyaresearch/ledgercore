export interface PrintSectionConfig {
  key: 'header' | 'party' | 'items' | 'tax_summary' | 'totals' | 'bank_details' | 'terms' | 'signature' | 'footer';
  label: string;
  visible: boolean;
  order: number;
  fontSizePx: number;
  align: 'left' | 'center' | 'right';
}

export interface PrintPreset {
  id: string;
  name: string;
  docType: 'INVOICE' | 'QUOTATION' | 'RECEIPT' | 'CREDIT_NOTE' | 'PO' | 'GRN' | 'PAYSLIP' | 'STATEMENT' | 'DELIVERY_CHALLAN' | 'PROFORMA';
  paperSize: 'A4' | '80MM';
  accentColor: string;
  showLogo: boolean;
  showQrCode: boolean;
  showAmountInWords: boolean;
  sections: PrintSectionConfig[];
}

function makeSections(compact: boolean, labels: Partial<Record<PrintSectionConfig['key'], string>> = {}): PrintSectionConfig[] {
  const fs = compact ? 10 : 12;
  return [
    { key: 'header', label: labels.header ?? 'Header', visible: true, order: 1, fontSizePx: fs + 2, align: compact ? 'center' : 'left' },
    { key: 'party', label: labels.party ?? 'Party Details', visible: true, order: 2, fontSizePx: fs, align: 'left' },
    { key: 'items', label: labels.items ?? 'Line Items', visible: true, order: 3, fontSizePx: fs, align: 'left' },
    { key: 'tax_summary', label: labels.tax_summary ?? 'GST / Tax Summary', visible: !compact, order: 4, fontSizePx: fs - 1, align: 'left' },
    { key: 'totals', label: labels.totals ?? 'Totals', visible: true, order: 5, fontSizePx: fs + 1, align: 'right' },
    { key: 'bank_details', label: labels.bank_details ?? 'Bank Details', visible: !compact, order: 6, fontSizePx: fs - 1, align: 'left' },
    { key: 'terms', label: labels.terms ?? 'Terms & Conditions', visible: !compact, order: 7, fontSizePx: fs - 1, align: 'left' },
    { key: 'signature', label: labels.signature ?? 'Authorized Signatory', visible: !compact, order: 8, fontSizePx: fs, align: 'right' },
    { key: 'footer', label: labels.footer ?? 'Footer Note', visible: true, order: 9, fontSizePx: fs - 1, align: 'center' },
  ];
}

const DOC_TYPES: Array<{ type: PrintPreset['docType']; label: string }> = [
  { type: 'INVOICE', label: 'Tax Invoice' },
  { type: 'QUOTATION', label: 'Quotation' },
  { type: 'RECEIPT', label: 'Payment Receipt' },
  { type: 'CREDIT_NOTE', label: 'Credit Note' },
  { type: 'PO', label: 'Purchase Order' },
  { type: 'GRN', label: 'Goods Receipt Note' },
  { type: 'PAYSLIP', label: 'Salary Payslip' },
  { type: 'STATEMENT', label: 'Account Statement' },
  { type: 'DELIVERY_CHALLAN', label: 'Delivery Challan' },
  { type: 'PROFORMA', label: 'Proforma Invoice' },
];

export const PRINT_PRESETS: PrintPreset[] = DOC_TYPES.flatMap((d) => [
  {
    id: `${d.type.toLowerCase()}_a4_classic`,
    name: `${d.label} (A4 Classic)`,
    docType: d.type,
    paperSize: 'A4' as const,
    accentColor: '#0f2f63',
    showLogo: true,
    showQrCode: d.type === 'INVOICE' || d.type === 'PROFORMA',
    showAmountInWords: true,
    sections: makeSections(false),
  },
  {
    id: `${d.type.toLowerCase()}_a4_modern`,
    name: `${d.label} (A4 Modern Emerald)`,
    docType: d.type,
    paperSize: 'A4' as const,
    accentColor: '#047857',
    showLogo: true,
    showQrCode: d.type === 'INVOICE' || d.type === 'RECEIPT',
    showAmountInWords: true,
    sections: makeSections(false, { party: 'Bill To / Ship To', header: d.label }),
  },
  {
    id: `${d.type.toLowerCase()}_80mm_thermal`,
    name: `${d.label} (80mm Thermal)`,
    docType: d.type,
    paperSize: '80MM' as const,
    accentColor: '#111827',
    showLogo: false,
    showQrCode: d.type === 'INVOICE' || d.type === 'RECEIPT',
    showAmountInWords: false,
    sections: makeSections(true),
  },
]);

export function getPrintPresetById(id: string): PrintPreset | undefined {
  return PRINT_PRESETS.find((p) => p.id === id);
}

export function listPrintPresets(docType?: PrintPreset['docType'], paperSize?: 'A4' | '80MM'): PrintPreset[] {
  return PRINT_PRESETS.filter((p) => {
    if (docType && p.docType !== docType) return false;
    if (paperSize && p.paperSize !== paperSize) return false;
    return true;
  });
}

