export type NumberedDocType =
  | 'INVOICE'
  | 'QUOTATION'
  | 'RECEIPT'
  | 'CREDIT_NOTE'
  | 'DEBIT_NOTE'
  | 'PURCHASE_ORDER'
  | 'GRN'
  | 'DELIVERY_CHALLAN'
  | 'JOURNAL'
  | 'PAYSLIP';

export interface NumberSeriesConfig {
  docType: NumberedDocType;
  prefix: string;
  separator: string;
  includeFiscalYear: boolean;
  paddingDigits: number;
  resetRule: 'YEARLY' | 'MONTHLY' | 'NEVER';
  nextSequence: number;
  fiscalYearStartMonth: number; // 4 = April for India
}

export interface SequenceAuditResult {
  docType: NumberedDocType;
  checkedCount: number;
  duplicateNumbers: string[];
  missingSequences: number[];
  highestSequence: number;
  compliant: boolean;
}

export function computeFiscalYearLabel(isoDate: string, startMonth = 4): string {
  const d = new Date(`${isoDate.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return '2026-27';
  const year = d.getUTCFullYear();
  const month = d.getUTCMonth() + 1;
  const fyStart = month >= startMonth ? year : year - 1;
  const fyEndShort = String((fyStart + 1) % 100).padStart(2, '0');
  return `${fyStart}-${fyEndShort}`;
}

export function formatDocumentNumber(config: NumberSeriesConfig, isoDate: string, sequenceOverride?: number): string {
  const seq = Math.max(1, Math.trunc(sequenceOverride ?? config.nextSequence));
  const padded = String(seq).padStart(Math.max(1, Math.min(10, config.paddingDigits)), '0');
  const sep = config.separator ?? '-';
  const parts: string[] = [];
  if (config.prefix.trim()) parts.push(config.prefix.trim().toUpperCase());
  if (config.includeFiscalYear) {
    parts.push(computeFiscalYearLabel(isoDate, config.fiscalYearStartMonth));
  }
  if (config.resetRule === 'MONTHLY') {
    parts.push(isoDate.slice(0, 7).replace('-', ''));
  }
  parts.push(padded);
  return parts.join(sep);
}

export function auditDocumentSequence(
  docType: NumberedDocType,
  documentNumbers: string[],
): SequenceAuditResult {
  const counts = new Map<string, number>();
  const seqs: number[] = [];

  for (const raw of documentNumbers) {
    const clean = raw.trim().toUpperCase();
    counts.set(clean, (counts.get(clean) ?? 0) + 1);
    const tail = /(\d+)$/.exec(clean);
    if (tail) seqs.push(Number(tail[1]));
  }

  const duplicateNumbers = [...counts.entries()]
    .filter(([, c]) => c > 1)
    .map(([num]) => num);

  const uniqueSorted = [...new Set(seqs)].sort((a, b) => a - b);
  const missingSequences: number[] = [];
  for (let i = 1; i < uniqueSorted.length; i += 1) {
    const prev = uniqueSorted[i - 1];
    const curr = uniqueSorted[i];
    if (curr - prev > 1 && curr - prev <= 500) {
      for (let m = prev + 1; m < curr; m += 1) {
        missingSequences.push(m);
      }
    }
  }

  const highestSequence = uniqueSorted.length > 0 ? uniqueSorted[uniqueSorted.length - 1] : 0;
  return {
    docType,
    checkedCount: documentNumbers.length,
    duplicateNumbers,
    missingSequences,
    highestSequence,
    compliant: duplicateNumbers.length === 0 && missingSequences.length === 0,
  };
}

export const DEFAULT_NUMBER_SERIES: NumberSeriesConfig[] = [
  { docType: 'INVOICE', prefix: 'INV', separator: '-', includeFiscalYear: true, paddingDigits: 4, resetRule: 'YEARLY', nextSequence: 1, fiscalYearStartMonth: 4 },
  { docType: 'QUOTATION', prefix: 'QT', separator: '-', includeFiscalYear: true, paddingDigits: 4, resetRule: 'YEARLY', nextSequence: 1, fiscalYearStartMonth: 4 },
  { docType: 'RECEIPT', prefix: 'RCP', separator: '-', includeFiscalYear: true, paddingDigits: 4, resetRule: 'YEARLY', nextSequence: 1, fiscalYearStartMonth: 4 },
  { docType: 'CREDIT_NOTE', prefix: 'CN', separator: '-', includeFiscalYear: true, paddingDigits: 4, resetRule: 'YEARLY', nextSequence: 1, fiscalYearStartMonth: 4 },
  { docType: 'DEBIT_NOTE', prefix: 'DN', separator: '-', includeFiscalYear: true, paddingDigits: 4, resetRule: 'YEARLY', nextSequence: 1, fiscalYearStartMonth: 4 },
  { docType: 'PURCHASE_ORDER', prefix: 'PO', separator: '-', includeFiscalYear: true, paddingDigits: 4, resetRule: 'YEARLY', nextSequence: 1, fiscalYearStartMonth: 4 },
  { docType: 'GRN', prefix: 'GRN', separator: '-', includeFiscalYear: true, paddingDigits: 4, resetRule: 'YEARLY', nextSequence: 1, fiscalYearStartMonth: 4 },
  { docType: 'DELIVERY_CHALLAN', prefix: 'DC', separator: '-', includeFiscalYear: true, paddingDigits: 4, resetRule: 'YEARLY', nextSequence: 1, fiscalYearStartMonth: 4 },
  { docType: 'JOURNAL', prefix: 'JV', separator: '-', includeFiscalYear: true, paddingDigits: 5, resetRule: 'YEARLY', nextSequence: 1, fiscalYearStartMonth: 4 },
  { docType: 'PAYSLIP', prefix: 'PS', separator: '-', includeFiscalYear: false, paddingDigits: 4, resetRule: 'MONTHLY', nextSequence: 1, fiscalYearStartMonth: 4 },
];

