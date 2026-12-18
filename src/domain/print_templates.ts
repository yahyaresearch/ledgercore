import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { MinimalPdfWriter } from './pdf_writer.ts';

export type PrintDocType = 'INVOICE' | 'QUOTE' | 'RECEIPT';
export type PaperSize = 'A4' | '80mm' | '58mm';

export interface PrintSectionConfig {
  key: 'header' | 'party' | 'items' | 'tax_summary' | 'totals' | 'bank' | 'terms' | 'signature' | 'footer';
  label: string;
  visible: boolean;
  order: number;
  fontSizePt: number;
  align: 'left' | 'center' | 'right';
}

export interface PrintTemplateConfig {
  sections: PrintSectionConfig[];
  logoSizePx: number;
  footerText: string;
}

export interface PrintTemplateRecord {
  id: string;
  name: string;
  docType: PrintDocType;
  paperSize: PaperSize;
  isBuiltin: boolean;
  isDefault: boolean;
  config: PrintTemplateConfig;
}

const DEFAULT_SECTIONS: PrintSectionConfig[] = [
  { key: 'header', label: 'Business Header', visible: true, order: 1, fontSizePt: 12, align: 'left' },
  { key: 'party', label: 'Bill To', visible: true, order: 2, fontSizePt: 10, align: 'left' },
  { key: 'items', label: 'Line Items', visible: true, order: 3, fontSizePt: 9, align: 'left' },
  { key: 'tax_summary', label: 'Tax Summary', visible: true, order: 4, fontSizePt: 9, align: 'right' },
  { key: 'totals', label: 'Grand Total', visible: true, order: 5, fontSizePt: 11, align: 'right' },
  { key: 'bank', label: 'Bank & UPI', visible: true, order: 6, fontSizePt: 9, align: 'left' },
  { key: 'terms', label: 'Terms & Conditions', visible: true, order: 7, fontSizePt: 8, align: 'left' },
  { key: 'signature', label: 'Authorized Signatory', visible: true, order: 8, fontSizePt: 9, align: 'right' },
  { key: 'footer', label: 'Footer', visible: true, order: 9, fontSizePt: 8, align: 'center' },
];

const ONES = [
  '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
  'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen',
];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

function twoDigits(n: number): string {
  if (n < 20) return ONES[n];
  return `${TENS[Math.floor(n / 10)]}${n % 10 ? ' ' + ONES[n % 10] : ''}`;
}

function threeDigits(n: number): string {
  const h = Math.floor(n / 100);
  const rem = n % 100;
  return `${h ? ONES[h] + ' Hundred' : ''}${h && rem ? ' ' : ''}${rem ? twoDigits(rem) : ''}`;
}

/**
 * Converts integer minor units into Indian numbering words (Lakh, Crore).
 */
export function amountInWordsIndian(minorUnits: number, currencyName: string = 'Rupees', subunitName: string = 'Paise'): string {
  const abs = Math.abs(Math.round(minorUnits));
  const major = Math.floor(abs / 100);
  const minor = abs % 100;

  if (major === 0 && minor === 0) {
    return `Zero ${currencyName} Only`;
  }

  const parts: string[] = [];
  let n = major;
  const crore = Math.floor(n / 10_000_000);
  n %= 10_000_000;
  const lakh = Math.floor(n / 100_000);
  n %= 100_000;
  const thousand = Math.floor(n / 1000);
  n %= 1000;

  if (crore) parts.push(`${twoDigits(crore)} Crore`);
  if (lakh) parts.push(`${twoDigits(lakh)} Lakh`);
  if (thousand) parts.push(`${twoDigits(thousand)} Thousand`);
  if (n) parts.push(threeDigits(n));

  const majorText = parts.length ? `${parts.join(' ')} ${currencyName}` : '';
  const minorText = minor ? `${twoDigits(minor)} ${subunitName}` : '';
  const joined = [majorText, minorText].filter(Boolean).join(' and ');
  return `${minorUnits < 0 ? 'Minus ' : ''}${joined} Only`;
}

export function buildUpiQrPayload(params: {
  vpa: string;
  payeeName: string;
  amountMinor: number;
  txnRef: string;
}): string {
  const amountMajor = (params.amountMinor / 100).toFixed(2);
  return `upi://pay?pa=${encodeURIComponent(params.vpa)}&pn=${encodeURIComponent(params.payeeName)}&am=${amountMajor}&cu=INR&tr=${encodeURIComponent(params.txnRef)}`;
}

export class PrintTemplateService {
  private readonly db: DatabaseSync;

  constructor(db: DatabaseSync) {
    this.db = db;
  }

  public seedBuiltinDefaults(): void {
    const builtins: Array<{ name: string; docType: PrintDocType; paperSize: PaperSize; isDefault: boolean }> = [
      { name: 'A4 Tax Invoice', docType: 'INVOICE', paperSize: 'A4', isDefault: true },
      { name: 'A4 Quotation', docType: 'QUOTE', paperSize: 'A4', isDefault: true },
      { name: 'A4 Receipt', docType: 'RECEIPT', paperSize: 'A4', isDefault: true },
      { name: '80mm Thermal Receipt', docType: 'RECEIPT', paperSize: '80mm', isDefault: false },
      { name: '80mm Short Bill', docType: 'INVOICE', paperSize: '80mm', isDefault: false },
    ];

    const now = new Date().toISOString();
    const stmt = this.db.prepare(
      `INSERT OR IGNORE INTO print_templates (id, name, doc_type, paper_size, is_builtin, is_default, config_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?)`,
    );

    for (const b of builtins) {
      const config: PrintTemplateConfig = {
        sections: DEFAULT_SECTIONS,
        logoSizePx: b.paperSize === 'A4' ? 64 : 40,
        footerText: 'Thank you for your business.',
      };
      stmt.run(randomUUID(), b.name, b.docType, b.paperSize, b.isDefault ? 1 : 0, JSON.stringify(config), now, now);
    }
  }

  public listTemplates(): PrintTemplateRecord[] {
    const rows = this.db.prepare('SELECT * FROM print_templates ORDER BY is_builtin DESC, name ASC').all() as Record<string, unknown>[];
    return rows.map((r) => ({
      id: String(r.id),
      name: String(r.name),
      docType: r.doc_type as PrintDocType,
      paperSize: r.paper_size as PaperSize,
      isBuiltin: Number(r.is_builtin) === 1,
      isDefault: Number(r.is_default) === 1,
      config: JSON.parse(String(r.config_json)) as PrintTemplateConfig,
    }));
  }

  public cloneTemplate(sourceId: string, newName: string): PrintTemplateRecord {
    const src = this.db.prepare('SELECT * FROM print_templates WHERE id = ?').get(sourceId) as Record<string, unknown> | undefined;
    if (!src) throw new Error('Template not found');
    const id = randomUUID();
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO print_templates (id, name, doc_type, paper_size, is_builtin, is_default, config_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, 0, 0, ?, ?, ?)`,
      )
      .run(id, newName.trim(), String(src.doc_type), String(src.paper_size), String(src.config_json), now, now);
    return this.listTemplates().find((t) => t.id === id)!;
  }

  public allocateNextInvoiceNumber(): string {
    this.db.exec('BEGIN IMMEDIATE;');
    try {
      const row = this.db
        .prepare('SELECT invoice_prefix, invoice_next_seq FROM app_settings WHERE id = 1')
        .get() as { invoice_prefix: string; invoice_next_seq: number } | undefined;
      const prefix = row?.invoice_prefix ?? 'INV-';
      const seq = row ? Number(row.invoice_next_seq) : 1001;
      if (row) {
        this.db
          .prepare('UPDATE app_settings SET invoice_next_seq = ?, updated_at = ? WHERE id = 1')
          .run(seq + 1, new Date().toISOString());
      }
      this.db.exec('COMMIT;');
      return `${prefix}${String(seq).padStart(5, '0')}`;
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }
  }

  public renderSamplePdf(templateId: string): Buffer {
    const tpl = this.listTemplates().find((t) => t.id === templateId);
    const paper = tpl?.paperSize === '80mm' || tpl?.paperSize === '58mm' ? '80mm' : 'A4';
    const pdf = new MinimalPdfWriter(paper);
    pdf.addHeading(`${tpl?.name ?? 'Invoice'} (SAMPLE)`, 13);
    pdf.addText('Sample Business | GSTIN: 29ABCDE1234F1Z5', 9);
    pdf.addHorizontalRule();
    pdf.addTable(['Item', 'Qty', 'Total'], [['Consulting Service', '1', 'Rs.1180.00']]);
    pdf.addHorizontalRule();
    pdf.addText(`In Words: ${amountInWordsIndian(118000)}`, 9);
    return pdf.build();
  }

  public renderEscPosText(params: { businessName: string; invoiceNo: string; totalMinor: number }): string {
    return [
      params.businessName.toUpperCase(),
      '--------------------------------',
      `Bill No: ${params.invoiceNo}`,
      `Total:   Rs.${(params.totalMinor / 100).toFixed(2)}`,
      `Words:   ${amountInWordsIndian(params.totalMinor)}`,
      '--------------------------------',
      'Thank you!',
      '\n\n',
    ].join('\n');
  }
}

