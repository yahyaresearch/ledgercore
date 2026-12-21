export type BankPresetId = 'AUTO' | 'HDFC' | 'ICICI' | 'SBI' | 'AXIS' | 'KOTAK' | 'YES';

export interface BankStatementPreset {
  id: BankPresetId;
  label: string;
  delimiter: ',' | '\t' | '|';
  dateHeaders: string[];
  narrationHeaders: string[];
  referenceHeaders: string[];
  debitHeaders: string[];
  creditHeaders: string[];
  amountHeaders: string[];
  balanceHeaders: string[];
}

export interface ParsedBankLine {
  lineNumber: number;
  date: string; // YYYY-MM-DD
  narration: string;
  reference: string;
  detectedChannel: 'UPI' | 'NEFT' | 'RTGS' | 'IMPS' | 'CHEQUE' | 'CARD' | 'CASH' | 'OTHER';
  amountMinor: number; // positive = credit/inflow, negative = debit/outflow
  balanceMinor: number | null;
  fingerprint: string;
}

export interface BankParseSummary {
  presetUsed: BankPresetId;
  totalLines: number;
  parsedCount: number;
  skippedCount: number;
  duplicateCount: number;
  totalCreditsMinor: number;
  totalDebitsMinor: number;
  netMovementMinor: number;
  openingBalanceMinor: number | null;
  closingBalanceMinor: number | null;
  lines: ParsedBankLine[];
  errors: Array<{ lineNumber: number; message: string }>;
}

export const BANK_PRESETS: BankStatementPreset[] = [
  {
    id: 'HDFC',
    label: 'HDFC Bank',
    delimiter: ',',
    dateHeaders: ['date', 'txn date', 'value dt'],
    narrationHeaders: ['narration', 'description'],
    referenceHeaders: ['chq./ref.no.', 'ref no', 'reference'],
    debitHeaders: ['withdrawal amt.', 'withdrawal amt', 'debit'],
    creditHeaders: ['deposit amt.', 'deposit amt', 'credit'],
    amountHeaders: ['amount'],
    balanceHeaders: ['closing balance', 'balance'],
  },
  {
    id: 'ICICI',
    label: 'ICICI Bank',
    delimiter: ',',
    dateHeaders: ['transaction date', 'value date', 'date'],
    narrationHeaders: ['transaction remarks', 'remarks', 'description'],
    referenceHeaders: ['cheque number', 'ref no', 'reference'],
    debitHeaders: ['withdrawal amount (inr )', 'withdrawal amount', 'debit'],
    creditHeaders: ['deposit amount (inr )', 'deposit amount', 'credit'],
    amountHeaders: ['amount'],
    balanceHeaders: ['balance (inr )', 'balance'],
  },
  {
    id: 'SBI',
    label: 'State Bank of India',
    delimiter: ',',
    dateHeaders: ['txn date', 'value date', 'date'],
    narrationHeaders: ['description', 'particulars'],
    referenceHeaders: ['ref no./cheque no.', 'ref no', 'cheque no'],
    debitHeaders: ['debit', 'withdrawal'],
    creditHeaders: ['credit', 'deposit'],
    amountHeaders: ['amount'],
    balanceHeaders: ['balance'],
  },
  {
    id: 'AXIS',
    label: 'Axis Bank',
    delimiter: ',',
    dateHeaders: ['tran date', 'date', 'value date'],
    narrationHeaders: ['particulars', 'description', 'narration'],
    referenceHeaders: ['chqno', 'ref no', 'reference'],
    debitHeaders: ['dr', 'debit', 'withdrawal'],
    creditHeaders: ['cr', 'credit', 'deposit'],
    amountHeaders: ['amount'],
    balanceHeaders: ['bal', 'balance'],
  },
  {
    id: 'KOTAK',
    label: 'Kotak Mahindra Bank',
    delimiter: ',',
    dateHeaders: ['transaction date', 'date'],
    narrationHeaders: ['description', 'narration'],
    referenceHeaders: ['chq / ref no.', 'ref no'],
    debitHeaders: ['debit', 'withdrawal'],
    creditHeaders: ['credit', 'deposit'],
    amountHeaders: ['amount'],
    balanceHeaders: ['balance'],
  },
  {
    id: 'YES',
    label: 'Yes Bank',
    delimiter: ',',
    dateHeaders: ['transaction date', 'value date', 'date'],
    narrationHeaders: ['description', 'narration'],
    referenceHeaders: ['reference no', 'cheque no'],
    debitHeaders: ['debit', 'withdrawal'],
    creditHeaders: ['credit', 'deposit'],
    amountHeaders: ['amount'],
    balanceHeaders: ['running balance', 'balance'],
  },
];

const MONTHS: Record<string, string> = {
  jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06',
  jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12',
};

function splitDelimitedLine(line: string, delimiter: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

export function parseIndianDate(raw: string): string | null {
  const s = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;

  const dmy = /^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})$/.exec(s);
  if (dmy) {
    const dd = dmy[1].padStart(2, '0');
    const mm = dmy[2].padStart(2, '0');
    const yyyy = dmy[3].length === 2 ? `20${dmy[3]}` : dmy[3];
    return `${yyyy}-${mm}-${dd}`;
  }

  const dMonY = /^(\d{1,2})[\s\-/]([A-Za-z]{3})[\s\-/](\d{2,4})$/.exec(s);
  if (dMonY) {
    const dd = dMonY[1].padStart(2, '0');
    const mm = MONTHS[dMonY[2].toLowerCase()];
    if (!mm) return null;
    const yyyy = dMonY[3].length === 2 ? `20${dMonY[3]}` : dMonY[3];
    return `${yyyy}-${mm}-${dd}`;
  }
  return null;
}

export function parseIndianAmountMinor(raw: string): number {
  const cleaned = raw
    .replace(/₹|rs\.?|inr/gi, '')
    .replace(/,/g, '')
    .replace(/\s+/g, '')
    .trim();
  if (!cleaned || cleaned === '-' || cleaned === '--') return 0;
  const isParenNeg = cleaned.startsWith('(') && cleaned.endsWith(')');
  const numericStr = isParenNeg ? cleaned.slice(1, -1) : cleaned;
  const n = Number(numericStr);
  if (!Number.isFinite(n)) return 0;
  const minor = Math.round(n * 100);
  return isParenNeg ? -Math.abs(minor) : minor;
}

export function detectPaymentChannel(narration: string, reference: string): {
  channel: ParsedBankLine['detectedChannel'];
  extractedRef: string;
} {
  const combined = `${narration} ${reference}`.toUpperCase();
  let channel: ParsedBankLine['detectedChannel'] = 'OTHER';
  if (combined.includes('UPI')) channel = 'UPI';
  else if (combined.includes('NEFT')) channel = 'NEFT';
  else if (combined.includes('RTGS')) channel = 'RTGS';
  else if (combined.includes('IMPS')) channel = 'IMPS';
  else if (combined.includes('CHQ') || combined.includes('CHEQUE') || combined.includes('CLG')) channel = 'CHEQUE';
  else if (combined.includes('POS') || combined.includes('CARD')) channel = 'CARD';
  else if (combined.includes('ATM') || combined.includes('CASH')) channel = 'CASH';

  let extractedRef = reference.trim();
  if (!extractedRef) {
    const utrMatch = /\b([A-Z]{4}\d{10,18}|\d{12,16})\b/.exec(combined);
    if (utrMatch) extractedRef = utrMatch[1];
  }
  return { channel, extractedRef };
}

function findHeaderIndex(headers: string[], candidates: string[]): number {
  const norm = headers.map((h) => h.trim().toLowerCase());
  for (const c of candidates) {
    const exact = norm.indexOf(c.toLowerCase());
    if (exact >= 0) return exact;
  }
  for (const c of candidates) {
    const partial = norm.findIndex((h) => h.includes(c.toLowerCase()));
    if (partial >= 0) return partial;
  }
  return -1;
}

function detectDelimiter(headerLine: string): ',' | '\t' | '|' {
  const tabs = (headerLine.match(/\t/g) ?? []).length;
  const pipes = (headerLine.match(/\|/g) ?? []).length;
  const commas = (headerLine.match(/,/g) ?? []).length;
  if (tabs >= pipes && tabs >= commas && tabs > 0) return '\t';
  if (pipes >= commas && pipes > 0) return '|';
  return ',';
}

export function parseBankStatementText(text: string, presetId: BankPresetId = 'AUTO'): BankParseSummary {
  const rawLines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (rawLines.length < 2) {
    return {
      presetUsed: presetId === 'AUTO' ? 'HDFC' : presetId,
      totalLines: rawLines.length,
      parsedCount: 0,
      skippedCount: rawLines.length,
      duplicateCount: 0,
      totalCreditsMinor: 0,
      totalDebitsMinor: 0,
      netMovementMinor: 0,
      openingBalanceMinor: null,
      closingBalanceMinor: null,
      lines: [],
      errors: [{ lineNumber: 1, message: 'Statement must include a header row and at least one transaction row.' }],
    };
  }

  const delimiter = detectDelimiter(rawLines[0]);
  const headers = splitDelimitedLine(rawLines[0], delimiter);

  const preset =
    presetId === 'AUTO'
      ? BANK_PRESETS.find((p) => findHeaderIndex(headers, p.dateHeaders) >= 0 && findHeaderIndex(headers, p.narrationHeaders) >= 0) ?? BANK_PRESETS[0]
      : BANK_PRESETS.find((p) => p.id === presetId) ?? BANK_PRESETS[0];

  const dateIdx = findHeaderIndex(headers, preset.dateHeaders);
  const narrIdx = findHeaderIndex(headers, preset.narrationHeaders);
  const refIdx = findHeaderIndex(headers, preset.referenceHeaders);
  const drIdx = findHeaderIndex(headers, preset.debitHeaders);
  const crIdx = findHeaderIndex(headers, preset.creditHeaders);
  const amtIdx = findHeaderIndex(headers, preset.amountHeaders);
  const balIdx = findHeaderIndex(headers, preset.balanceHeaders);

  const lines: ParsedBankLine[] = [];
  const errors: Array<{ lineNumber: number; message: string }> = [];
  const seen = new Set<string>();
  let skippedCount = 0;
  let duplicateCount = 0;
  let totalCreditsMinor = 0;
  let totalDebitsMinor = 0;

  for (let i = 1; i < rawLines.length; i += 1) {
    const cols = splitDelimitedLine(rawLines[i], delimiter);
    const dateRaw = dateIdx >= 0 ? (cols[dateIdx] ?? '') : '';
    const date = parseIndianDate(dateRaw);
    if (!date) {
      skippedCount += 1;
      errors.push({ lineNumber: i + 1, message: `Unrecognized date "${dateRaw}".` });
      continue;
    }

    const narration = narrIdx >= 0 ? (cols[narrIdx] ?? '') : '';
    const rawRef = refIdx >= 0 ? (cols[refIdx] ?? '') : '';
    let amountMinor = 0;

    if (drIdx >= 0 || crIdx >= 0) {
      const dr = drIdx >= 0 ? Math.abs(parseIndianAmountMinor(cols[drIdx] ?? '')) : 0;
      const cr = crIdx >= 0 ? Math.abs(parseIndianAmountMinor(cols[crIdx] ?? '')) : 0;
      amountMinor = cr > 0 ? cr : -dr;
    } else if (amtIdx >= 0) {
      amountMinor = parseIndianAmountMinor(cols[amtIdx] ?? '');
    }

    const balanceMinor = balIdx >= 0 && cols[balIdx] ? parseIndianAmountMinor(cols[balIdx]) : null;
    const { channel, extractedRef } = detectPaymentChannel(narration, rawRef);
    const fingerprint = `${date}|${amountMinor}|${extractedRef}|${narration.slice(0, 24).toLowerCase()}`;

    if (seen.has(fingerprint)) duplicateCount += 1;
    seen.add(fingerprint);

    if (amountMinor >= 0) totalCreditsMinor += amountMinor;
    else totalDebitsMinor += Math.abs(amountMinor);

    lines.push({
      lineNumber: i + 1,
      date,
      narration,
      reference: extractedRef,
      detectedChannel: channel,
      amountMinor,
      balanceMinor,
      fingerprint,
    });
  }

  return {
    presetUsed: preset.id,
    totalLines: rawLines.length - 1,
    parsedCount: lines.length,
    skippedCount,
    duplicateCount,
    totalCreditsMinor,
    totalDebitsMinor,
    netMovementMinor: totalCreditsMinor - totalDebitsMinor,
    openingBalanceMinor: lines.length > 0 && lines[0].balanceMinor !== null ? lines[0].balanceMinor - lines[0].amountMinor : null,
    closingBalanceMinor: lines.length > 0 ? lines[lines.length - 1].balanceMinor : null,
    lines,
    errors,
  };
}

