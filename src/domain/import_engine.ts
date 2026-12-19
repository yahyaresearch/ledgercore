import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import { buildCsvDocument } from './csv_writer.ts';

export type ImportEntityType =
  | 'CUSTOMERS'
  | 'VENDORS'
  | 'ACCOUNTS'
  | 'ITEMS'
  | 'OPENING_BALANCES'
  | 'EMPLOYEES'
  | 'BANK_STATEMENTS'
  | 'JOURNALS';

export type DuplicatePolicy = 'SKIP' | 'UPDATE' | 'FAIL';

export interface ImportFieldError {
  field: string;
  code:
    | 'REQ_MISSING'
    | 'BAD_GSTIN'
    | 'BAD_PAN'
    | 'BAD_IFSC'
    | 'BAD_EMAIL'
    | 'BAD_PHONE'
    | 'BAD_DATE'
    | 'BAD_AMOUNT'
    | 'BAD_ENUM'
    | 'DUPLICATE_IN_FILE'
    | 'DUPLICATE_IN_DB'
    | 'UNBALANCED_JOURNAL';
  message: string;
}

export interface ImportRowValidation {
  rowNumber: number;
  valid: boolean;
  error: string;
  errors: ImportFieldError[];
  data: Record<string, string>;
  duplicateInDb?: boolean;
}

export interface ImportPreviewResult {
  delimiter: string;
  encoding: string;
  totalRows: number;
  validCount: number;
  errorCount: number;
  duplicateCount: number;
  suggestedMapping: Record<string, string>;
  rows: ImportRowValidation[];
  errorCsv: string;
}

export interface ImportCommitResult {
  jobId: string;
  importedCount: number;
  updatedCount: number;
  skippedCount: number;
  errorCount: number;
}

export interface ImportHistoryRecord {
  id: string;
  entityType: ImportEntityType;
  filename: string;
  totalRows: number;
  validRows: number;
  errorRows: number;
  status: string;
  importedBy: string;
  createdAt: string;
}

export function isValidGstin(v: string): boolean {
  return !v || /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(v.trim().toUpperCase());
}

export function isValidPan(v: string): boolean {
  return !v || /^[A-Z]{5}[0-9]{4}[A-Z]$/.test(v.trim().toUpperCase());
}

export function isValidIfsc(v: string): boolean {
  return !v || /^[A-Z]{4}0[A-Z0-9]{6}$/.test(v.trim().toUpperCase());
}

export function isValidPhone(v: string): boolean {
  return !v || /^[0-9+\-\s]{7,15}$/.test(v.trim());
}

export function isValidEmail(v: string): boolean {
  return !v || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());
}

export function isValidIsoDate(v: string): boolean {
  if (!v) return true;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v.trim())) return false;
  const d = new Date(`${v.trim()}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v.trim();
}

export function normalizeDateToIso(raw: string): string | null {
  const s = raw.trim();
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    return isValidIsoDate(s) ? s : null;
  }
  const slashOrDash = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(s);
  if (slashOrDash) {
    const day = Number(slashOrDash[1]);
    const month = Number(slashOrDash[2]);
    const year = Number(slashOrDash[3]);
    const iso = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    return isValidIsoDate(iso) ? iso : null;
  }
  return null;
}

export function parseIndianAmountToMinor(raw: string, alreadyMinor: boolean = false): number | null {
  const cleaned = raw.trim().replace(/^Rs\.?\s*/i, '').replace(/,/g, '').trim();
  if (!cleaned) return 0;
  if (!/^-?\d+(?:\.\d{1,2})?$/.test(cleaned)) return null;
  if (alreadyMinor) {
    if (cleaned.includes('.')) return null;
    return Number(cleaned);
  }
  const negative = cleaned.startsWith('-');
  const absStr = negative ? cleaned.slice(1) : cleaned;
  const [whole, frac = ''] = absStr.split('.');
  const minor = Number(whole) * 100 + Number(frac.padEnd(2, '0'));
  return negative ? -minor : minor;
}

export function detectCsvEncoding(bufOrStr: Buffer | string): { encoding: 'utf8' | 'utf8-bom' | 'utf16le'; text: string } {
  if (typeof bufOrStr === 'string') {
    if (bufOrStr.startsWith('\uFEFF')) return { encoding: 'utf8-bom', text: bufOrStr.slice(1) };
    return { encoding: 'utf8', text: bufOrStr };
  }
  if (bufOrStr.length >= 3 && bufOrStr[0] === 0xef && bufOrStr[1] === 0xbb && bufOrStr[2] === 0xbf) {
    return { encoding: 'utf8-bom', text: bufOrStr.subarray(3).toString('utf8') };
  }
  if (bufOrStr.length >= 2 && bufOrStr[0] === 0xff && bufOrStr[1] === 0xfe) {
    return { encoding: 'utf16le', text: bufOrStr.subarray(2).toString('utf16le') };
  }
  return { encoding: 'utf8', text: bufOrStr.toString('utf8') };
}

export function detectCsvDelimiter(csvText: string): ',' | ';' | '\t' | '|' {
  const firstLine = csvText.replace(/^\uFEFF/, '').split(/\r?\n/)[0] ?? '';
  const candidates: Array<',' | ';' | '\t' | '|'> = [',', ';', '\t', '|'];
  let best: ',' | ';' | '\t' | '|' = ',';
  let bestCount = -1;
  for (const delim of candidates) {
    const count = firstLine.split(delim).length - 1;
    if (count > bestCount) {
      bestCount = count;
      best = delim;
    }
  }
  return best;
}

export function parseCsvRows(csvText: string, delimiter?: string): { headers: string[]; rows: string[][]; delimiter: string } {
  const clean = csvText.replace(/^\uFEFF/, '');
  const delim = delimiter ?? detectCsvDelimiter(clean);
  const lines = clean
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return { headers: [], rows: [], delimiter: delim };

  const splitLine = (line: string): string[] => {
    const out: string[] = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (ch === delim && !inQuotes) {
        out.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  };

  return { headers: splitLine(lines[0]), rows: lines.slice(1).map(splitLine), delimiter: delim };
}

export const ENTITY_FIELD_ALIASES: Record<ImportEntityType, Record<string, string[]>> = {
  CUSTOMERS: {
    name: ['name', 'customer_name', 'customer', 'company', 'party_name'],
    email: ['email', 'email_id', 'mail'],
    phone: ['phone', 'mobile', 'contact', 'tel'],
    gstin: ['gstin', 'gst_no', 'tax_id', 'gst'],
    pan: ['pan', 'pan_no'],
    ifsc: ['ifsc', 'ifsc_code'],
    currency: ['currency', 'curr'],
  },
  VENDORS: {
    name: ['name', 'vendor_name', 'vendor', 'supplier', 'party_name'],
    email: ['email', 'email_id', 'mail'],
    phone: ['phone', 'mobile', 'contact', 'tel'],
    gstin: ['gstin', 'gst_no', 'tax_id', 'gst'],
    pan: ['pan', 'pan_no'],
    ifsc: ['ifsc', 'ifsc_code'],
    currency: ['currency', 'curr'],
  },
  ACCOUNTS: {
    code: ['code', 'account_code', 'acc_code', 'gl_code'],
    name: ['name', 'account_name', 'title'],
    accountType: ['accounttype', 'account_type', 'type', 'category'],
    currency: ['currency', 'curr'],
  },
  ITEMS: {
    sku: ['sku', 'item_code', 'code'],
    name: ['name', 'item_name', 'product'],
    hsnCode: ['hsncode', 'hsn_code', 'hsn', 'sac'],
    unit: ['unit', 'uom'],
    valuationMethod: ['valuationmethod', 'valuation_method', 'valuation'],
    reorderLevel: ['reorderlevel', 'reorder_level', 'min_stock'],
  },
  OPENING_BALANCES: {
    accountCode: ['accountcode', 'account_code', 'code', 'gl_code'],
    side: ['side', 'drcr', 'type'],
    amountMinor: ['amountminor', 'amount_minor', 'amount', 'balance'],
    entryDate: ['entrydate', 'entry_date', 'date', 'as_of'],
    currency: ['currency', 'curr'],
  },
  EMPLOYEES: {
    empCode: ['empcode', 'emp_code', 'employee_code', 'code'],
    fullName: ['fullname', 'full_name', 'name', 'employee_name'],
    department: ['department', 'dept'],
    stateCode: ['statecode', 'state_code', 'state'],
    basicMinor: ['basicminor', 'basic_minor', 'basic'],
    hraMinor: ['hraminor', 'hra_minor', 'hra'],
  },
  BANK_STATEMENTS: {
    bankAccountId: ['bankaccountid', 'bank_account_id', 'account_id'],
    txnDate: ['txndate', 'txn_date', 'date', 'value_date'],
    amountMinor: ['amountminor', 'amount_minor', 'amount'],
    direction: ['direction', 'type', 'drcr'],
    rawReference: ['rawreference', 'raw_reference', 'reference', 'utr', 'ref'],
    counterparty: ['counterparty', 'narration', 'description', 'payee'],
  },
  JOURNALS: {
    reference: ['reference', 'ref', 'voucher_no', 'journal_no'],
    entryDate: ['entrydate', 'entry_date', 'date'],
    description: ['description', 'narration', 'memo'],
    accountCode: ['accountcode', 'account_code', 'gl_code'],
    side: ['side', 'drcr'],
    amountMinor: ['amountminor', 'amount_minor', 'amount'],
    currency: ['currency', 'curr'],
  },
};

export function autoMatchHeaders(entityType: ImportEntityType, csvHeaders: string[]): Record<string, string> {
  const aliases = ENTITY_FIELD_ALIASES[entityType] ?? {};
  const normalizedCsv = csvHeaders.map((h) => ({ raw: h, norm: h.toLowerCase().replace(/[^a-z0-9]/g, '') }));
  const mapping: Record<string, string> = {};

  for (const [targetField, candidateList] of Object.entries(aliases)) {
    const cleanCandidates = candidateList.map((c) => c.toLowerCase().replace(/[^a-z0-9]/g, ''));
    const match = normalizedCsv.find((h) => cleanCandidates.includes(h.norm));
    if (match) {
      mapping[targetField] = match.raw;
    }
  }
  return mapping;
}

export class ImportEngine {
  private readonly db: DatabaseSync;

  constructor(db: DatabaseSync) {
    this.db = db;
    this.ensureSchema();
  }

  private ensureSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS import_job_records (
        id TEXT PRIMARY KEY,
        job_id TEXT NOT NULL,
        target_table TEXT NOT NULL,
        record_id TEXT NOT NULL
      );
    `);
  }

  private checkExistsInDb(entityType: ImportEntityType, data: Record<string, string>): string | null {
    if (entityType === 'ACCOUNTS' && data.code) {
      const row = this.db.prepare('SELECT id FROM accounts WHERE code = ?').get(data.code) as { id: string } | undefined;
      return row ? row.id : null;
    }
    if (entityType === 'ITEMS' && data.sku) {
      const row = this.db.prepare('SELECT id FROM items WHERE sku = ?').get(data.sku) as { id: string } | undefined;
      return row ? row.id : null;
    }
    if (entityType === 'EMPLOYEES' && data.empCode) {
      const row = this.db.prepare('SELECT id FROM employees WHERE emp_code = ?').get(data.empCode.toUpperCase()) as { id: string } | undefined;
      return row ? row.id : null;
    }
    if ((entityType === 'CUSTOMERS' || entityType === 'VENDORS') && data.name) {
      const kind = entityType === 'CUSTOMERS' ? 'CUSTOMER' : 'VENDOR';
      const row = this.db.prepare('SELECT id FROM contacts WHERE kind = ? AND lower(name) = lower(?)').get(kind, data.name) as { id: string } | undefined;
      return row ? row.id : null;
    }
    return null;
  }

  public previewImport(
    entityType: ImportEntityType,
    csvText: string,
    mapping?: Record<string, string>,
    options?: { duplicatePolicy?: DuplicatePolicy; amountAlreadyMinor?: boolean },
  ): ImportPreviewResult {
    const parsed = parseCsvRows(csvText);
    const { headers, rows, delimiter } = parsed;
    const effectiveMapping = mapping && Object.keys(mapping).length > 0 ? mapping : autoMatchHeaders(entityType, headers);
    const dupPolicy: DuplicatePolicy = options?.duplicatePolicy ?? 'FAIL';
    const seenKeys = new Set<string>();
    let duplicateCount = 0;

    const validated: ImportRowValidation[] = rows.map((cols, idx) => {
      const obj: Record<string, string> = {};
      for (const [targetField, sourceHeader] of Object.entries(effectiveMapping)) {
        const colIdx = headers.indexOf(sourceHeader);
        obj[targetField] = colIdx >= 0 ? (cols[colIdx] ?? '') : '';
      }

      const errors: ImportFieldError[] = [];
      let dedupeKey = '';

      if (entityType === 'ACCOUNTS') {
        if (!obj.code) errors.push({ field: 'code', code: 'REQ_MISSING', message: 'code is required' });
        if (!obj.name) errors.push({ field: 'name', code: 'REQ_MISSING', message: 'name is required' });
        const t = (obj.accountType || 'ASSET').toUpperCase();
        if (!['ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE'].includes(t)) {
          errors.push({ field: 'accountType', code: 'BAD_ENUM', message: `Invalid accountType: ${t}` });
        }
        dedupeKey = (obj.code || '').toUpperCase();
      } else if (entityType === 'ITEMS') {
        if (!obj.sku) errors.push({ field: 'sku', code: 'REQ_MISSING', message: 'sku is required' });
        if (!obj.name) errors.push({ field: 'name', code: 'REQ_MISSING', message: 'name is required' });
        if (obj.valuationMethod && !['FIFO', 'WEIGHTED_AVG'].includes(obj.valuationMethod.toUpperCase())) {
          errors.push({ field: 'valuationMethod', code: 'BAD_ENUM', message: 'valuationMethod must be FIFO or WEIGHTED_AVG' });
        }
        dedupeKey = (obj.sku || '').toUpperCase();
      } else if (entityType === 'EMPLOYEES') {
        if (!obj.empCode) errors.push({ field: 'empCode', code: 'REQ_MISSING', message: 'empCode is required' });
        if (!obj.fullName) errors.push({ field: 'fullName', code: 'REQ_MISSING', message: 'fullName is required' });
        if (obj.basicMinor) {
          const parsedAmt = parseIndianAmountToMinor(obj.basicMinor, options?.amountAlreadyMinor ?? true);
          if (parsedAmt === null || parsedAmt < 0) errors.push({ field: 'basicMinor', code: 'BAD_AMOUNT', message: 'invalid basicMinor' });
        }
        dedupeKey = (obj.empCode || '').toUpperCase();
      } else if (entityType === 'OPENING_BALANCES') {
        if (!obj.accountCode) errors.push({ field: 'accountCode', code: 'REQ_MISSING', message: 'accountCode is required' });
        const parsedAmt = parseIndianAmountToMinor(obj.amountMinor || '', options?.amountAlreadyMinor ?? true);
        if (!obj.amountMinor || parsedAmt === null || parsedAmt <= 0) {
          errors.push({ field: 'amountMinor', code: 'BAD_AMOUNT', message: 'positive amountMinor is required' });
        }
        const side = (obj.side || 'DEBIT').toUpperCase();
        if (!['DEBIT', 'CREDIT'].includes(side)) errors.push({ field: 'side', code: 'BAD_ENUM', message: 'side must be DEBIT or CREDIT' });
        if (obj.entryDate && normalizeDateToIso(obj.entryDate) === null) {
          errors.push({ field: 'entryDate', code: 'BAD_DATE', message: `invalid date: ${obj.entryDate}` });
        }
        dedupeKey = `${obj.accountCode}:${side}`;
      } else if (entityType === 'BANK_STATEMENTS') {
        if (!obj.txnDate || normalizeDateToIso(obj.txnDate) === null) {
          errors.push({ field: 'txnDate', code: 'BAD_DATE', message: 'valid txnDate is required' });
        }
        const parsedAmt = parseIndianAmountToMinor(obj.amountMinor || '', options?.amountAlreadyMinor ?? true);
        if (!obj.amountMinor || parsedAmt === null || parsedAmt <= 0) {
          errors.push({ field: 'amountMinor', code: 'BAD_AMOUNT', message: 'positive amountMinor is required' });
        }
        const dir = (obj.direction || 'INFLOW').toUpperCase();
        if (!['INFLOW', 'OUTFLOW'].includes(dir)) errors.push({ field: 'direction', code: 'BAD_ENUM', message: 'direction must be INFLOW or OUTFLOW' });
        dedupeKey = `${obj.txnDate}:${obj.rawReference || idx}:${parsedAmt ?? 0}`;
      } else if (entityType === 'JOURNALS') {
        if (!obj.reference) errors.push({ field: 'reference', code: 'REQ_MISSING', message: 'reference is required' });
        if (!obj.entryDate || normalizeDateToIso(obj.entryDate) === null) {
          errors.push({ field: 'entryDate', code: 'BAD_DATE', message: 'valid entryDate is required' });
        }
        if (!obj.accountCode) errors.push({ field: 'accountCode', code: 'REQ_MISSING', message: 'accountCode is required' });
        const parsedAmt = parseIndianAmountToMinor(obj.amountMinor || '', options?.amountAlreadyMinor ?? true);
        if (!obj.amountMinor || parsedAmt === null || parsedAmt <= 0) {
          errors.push({ field: 'amountMinor', code: 'BAD_AMOUNT', message: 'positive amountMinor is required' });
        }
      } else {
        if (!obj.name) errors.push({ field: 'name', code: 'REQ_MISSING', message: 'name is required' });
        if (!isValidEmail(obj.email || '')) errors.push({ field: 'email', code: 'BAD_EMAIL', message: 'invalid email' });
        if (!isValidPhone(obj.phone || '')) errors.push({ field: 'phone', code: 'BAD_PHONE', message: 'invalid phone' });
        if (!isValidGstin(obj.gstin || '')) errors.push({ field: 'gstin', code: 'BAD_GSTIN', message: 'invalid GSTIN' });
        if (!isValidPan(obj.pan || '')) errors.push({ field: 'pan', code: 'BAD_PAN', message: 'invalid PAN' });
        if (!isValidIfsc(obj.ifsc || '')) errors.push({ field: 'ifsc', code: 'BAD_IFSC', message: 'invalid IFSC' });
        dedupeKey = (obj.email || obj.name || '').toLowerCase();
      }

      if (dedupeKey) {
        if (seenKeys.has(dedupeKey)) {
          duplicateCount += 1;
          errors.push({ field: 'row', code: 'DUPLICATE_IN_FILE', message: `duplicate key: ${dedupeKey}` });
        } else {
          seenKeys.add(dedupeKey);
        }
      }

      const existingId = errors.length === 0 ? this.checkExistsInDb(entityType, obj) : null;
      if (existingId && dupPolicy === 'FAIL') {
        duplicateCount += 1;
        errors.push({ field: 'row', code: 'DUPLICATE_IN_DB', message: `already exists in database (${existingId})` });
      }

      return {
        rowNumber: idx + 2,
        valid: errors.length === 0,
        error: errors.map((e) => e.message).join('; '),
        errors,
        data: obj,
        duplicateInDb: Boolean(existingId),
      };
    });

    if (entityType === 'JOURNALS') {
      const grouped = new Map<string, { dr: number; cr: number; rowIndices: number[] }>();
      for (let i = 0; i < validated.length; i += 1) {
        const r = validated[i];
        const ref = r.data.reference;
        if (!ref) continue;
        const g = grouped.get(ref) ?? { dr: 0, cr: 0, rowIndices: [] };
        const amt = parseIndianAmountToMinor(r.data.amountMinor || '0', options?.amountAlreadyMinor ?? true) ?? 0;
        if ((r.data.side || 'DEBIT').toUpperCase() === 'CREDIT') g.cr += amt;
        else g.dr += amt;
        g.rowIndices.push(i);
        grouped.set(ref, g);
      }
      for (const [ref, g] of grouped.entries()) {
        if (g.dr !== g.cr) {
          for (const idx of g.rowIndices) {
            const err: ImportFieldError = {
              field: 'amountMinor',
              code: 'UNBALANCED_JOURNAL',
              message: `Journal ${ref} unbalanced: DR ${g.dr} != CR ${g.cr}`,
            };
            validated[idx].errors.push(err);
            validated[idx].valid = false;
            validated[idx].error = validated[idx].errors.map((e) => e.message).join('; ');
          }
        }
      }
    }

    const invalid = validated.filter((r) => !r.valid);
    const errorCsv = buildCsvDocument(
      ['row_number', 'codes', 'error', 'raw'],
      invalid.map((r) => [r.rowNumber, r.errors.map((e) => e.code).join(','), r.error, JSON.stringify(r.data)]),
    );

    return {
      delimiter,
      encoding: 'utf8',
      totalRows: validated.length,
      validCount: validated.length - invalid.length,
      errorCount: invalid.length,
      duplicateCount,
      suggestedMapping: effectiveMapping,
      rows: validated,
      errorCsv,
    };
  }

  public commitImport(
    entityType: ImportEntityType,
    filename: string,
    csvText: string,
    mapping: Record<string, string> | undefined,
    actorId: string,
    options?: { duplicatePolicy?: DuplicatePolicy; amountAlreadyMinor?: boolean },
  ): ImportCommitResult {
    const dupPolicy: DuplicatePolicy = options?.duplicatePolicy ?? 'SKIP';
    const preview = this.previewImport(entityType, csvText, mapping, { ...options, duplicatePolicy: dupPolicy });
    const validRows = preview.rows.filter((r) => r.valid);
    const now = new Date().toISOString();
    const jobId = randomUUID();

    let importedCount = 0;
    let updatedCount = 0;
    let skippedCount = 0;

    this.db.exec('BEGIN IMMEDIATE;');
    try {
      const trackRecord = this.db.prepare('INSERT INTO import_job_records (id, job_id, target_table, record_id) VALUES (?, ?, ?, ?)');

      if (entityType === 'JOURNALS') {
        const byRef = new Map<string, ImportRowValidation[]>();
        for (const r of validRows) {
          const list = byRef.get(r.data.reference) ?? [];
          list.push(r);
          byRef.set(r.data.reference, list);
        }
        for (const [ref, rows] of byRef.entries()) {
          const entryId = randomUUID();
          const isoDate = normalizeDateToIso(rows[0].data.entryDate) || now.slice(0, 10);
          this.db
            .prepare("INSERT INTO journal_entries (id, entry_date, reference, description, currency, status, created_by, created_at) VALUES (?, ?, ?, ?, ?, 'POSTED', ?, ?)")
            .run(entryId, isoDate, ref, rows[0].data.description || `Imported ${ref}`, rows[0].data.currency || 'INR', actorId, now);
          trackRecord.run(randomUUID(), jobId, 'journal_entries', entryId);

          for (const row of rows) {
            const acc = this.db.prepare('SELECT id FROM accounts WHERE code = ?').get(row.data.accountCode) as { id: string } | undefined;
            if (!acc) throw new Error(`Unknown accountCode in journal import: ${row.data.accountCode}`);
            const amt = parseIndianAmountToMinor(row.data.amountMinor, options?.amountAlreadyMinor ?? true) ?? 0;
            this.db
              .prepare('INSERT INTO journal_lines (id, entry_id, account_id, side, amount_minor, line_memo) VALUES (?, ?, ?, ?, ?, ?)')
              .run(randomUUID(), entryId, acc.id, (row.data.side || 'DEBIT').toUpperCase(), amt, row.data.description || '');
          }
          importedCount += rows.length;
        }
      } else {
        for (const row of validRows) {
          const existingId = this.checkExistsInDb(entityType, row.data);
          if (existingId) {
            if (dupPolicy === 'SKIP') {
              skippedCount += 1;
              continue;
            }
            if (dupPolicy === 'UPDATE') {
              if (entityType === 'ACCOUNTS') {
                this.db
                  .prepare('UPDATE accounts SET name = ?, account_type = ?, currency = ? WHERE id = ?')
                  .run(row.data.name, (row.data.accountType || 'ASSET').toUpperCase(), row.data.currency || 'INR', existingId);
              } else if (entityType === 'ITEMS') {
                this.db
                  .prepare('UPDATE items SET name = ?, hsn_code = ?, unit = ? WHERE id = ?')
                  .run(row.data.name, row.data.hsnCode || '', row.data.unit || 'PCS', existingId);
              } else if (entityType === 'CUSTOMERS' || entityType === 'VENDORS') {
                this.db
                  .prepare('UPDATE contacts SET email = ?, phone = ?, tax_id = ?, updated_at = ? WHERE id = ?')
                  .run(row.data.email || '', row.data.phone || '', row.data.gstin || '', now, existingId);
              } else if (entityType === 'EMPLOYEES') {
                this.db
                  .prepare('UPDATE employees SET full_name = ?, department = ?, state_code = ? WHERE id = ?')
                  .run(row.data.fullName, row.data.department || 'General', row.data.stateCode || 'KA', existingId);
              }
              updatedCount += 1;
              continue;
            }
          }

          if (entityType === 'ACCOUNTS') {
            const id = randomUUID();
            this.db
              .prepare('INSERT INTO accounts (id, code, name, account_type, currency, created_at) VALUES (?, ?, ?, ?, ?, ?)')
              .run(id, row.data.code, row.data.name, (row.data.accountType || 'ASSET').toUpperCase(), row.data.currency || 'INR', now);
            trackRecord.run(randomUUID(), jobId, 'accounts', id);
            importedCount += 1;
          } else if (entityType === 'ITEMS') {
            const id = randomUUID();
            this.db
              .prepare('INSERT INTO items (id, sku, name, hsn_code, unit, valuation_method, reorder_level, allow_negative, is_active, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 0, 1, ?)')
              .run(
                id,
                row.data.sku,
                row.data.name,
                row.data.hsnCode || '',
                row.data.unit || 'PCS',
                (row.data.valuationMethod || 'FIFO').toUpperCase(),
                Number(row.data.reorderLevel || 0),
                now,
              );
            trackRecord.run(randomUUID(), jobId, 'items', id);
            importedCount += 1;
          } else if (entityType === 'EMPLOYEES') {
            const empId = randomUUID();
            this.db
              .prepare('INSERT INTO employees (id, emp_code, full_name, department, state_code, is_active, created_at) VALUES (?, ?, ?, ?, ?, 1, ?)')
              .run(empId, row.data.empCode.toUpperCase(), row.data.fullName, row.data.department || 'General', row.data.stateCode || 'KA', now);
            this.db
              .prepare('INSERT INTO salary_structures (id, employee_id, basic_minor, hra_minor, special_allowance_minor, tds_monthly_minor, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
              .run(
                randomUUID(),
                empId,
                parseIndianAmountToMinor(row.data.basicMinor || '0', options?.amountAlreadyMinor ?? true) ?? 0,
                parseIndianAmountToMinor(row.data.hraMinor || '0', options?.amountAlreadyMinor ?? true) ?? 0,
                0,
                0,
                now,
              );
            trackRecord.run(randomUUID(), jobId, 'employees', empId);
            importedCount += 1;
          } else if (entityType === 'BANK_STATEMENTS') {
            const id = randomUUID();
            const iso = normalizeDateToIso(row.data.txnDate) || now.slice(0, 10);
            const amt = parseIndianAmountToMinor(row.data.amountMinor, options?.amountAlreadyMinor ?? true) ?? 0;
            this.db
              .prepare('INSERT INTO bank_transactions (id, bank_account_id, txn_date, amount_minor, direction, raw_reference, counterparty, reconciled, imported_at) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)')
              .run(
                id,
                row.data.bankAccountId || 'default-bank',
                iso,
                amt,
                (row.data.direction || 'INFLOW').toUpperCase(),
                row.data.rawReference || '',
                row.data.counterparty || '',
                now,
              );
            trackRecord.run(randomUUID(), jobId, 'bank_transactions', id);
            importedCount += 1;
          } else if (entityType === 'OPENING_BALANCES') {
            const acc = this.db.prepare('SELECT id FROM accounts WHERE code = ?').get(row.data.accountCode) as { id: string } | undefined;
            if (!acc) throw new Error(`Account ${row.data.accountCode} not found for opening balance`);
            const jId = randomUUID();
            const iso = normalizeDateToIso(row.data.entryDate || '') || now.slice(0, 10);
            const amt = parseIndianAmountToMinor(row.data.amountMinor, options?.amountAlreadyMinor ?? true) ?? 0;
            this.db
              .prepare("INSERT INTO journal_entries (id, entry_date, reference, description, currency, status, created_by, created_at) VALUES (?, ?, ?, 'Opening Balance Import', ?, 'POSTED', ?, ?)")
              .run(jId, iso, `OB-${row.data.accountCode}-${jId.slice(0, 4)}`, row.data.currency || 'INR', actorId, now);
            this.db
              .prepare('INSERT INTO journal_lines (id, entry_id, account_id, side, amount_minor, line_memo) VALUES (?, ?, ?, ?, ?, ?)')
              .run(randomUUID(), jId, acc.id, (row.data.side || 'DEBIT').toUpperCase(), amt, 'Opening balance');
            trackRecord.run(randomUUID(), jobId, 'journal_entries', jId);
            importedCount += 1;
          } else if (entityType === 'CUSTOMERS' || entityType === 'VENDORS') {
            const id = randomUUID();
            this.db
              .prepare('INSERT INTO contacts (id, kind, name, email, phone, tax_id, currency, is_active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)')
              .run(
                id,
                entityType === 'CUSTOMERS' ? 'CUSTOMER' : 'VENDOR',
                row.data.name,
                row.data.email || '',
                row.data.phone || '',
                row.data.gstin || '',
                row.data.currency || 'INR',
                now,
                now,
              );
            trackRecord.run(randomUUID(), jobId, 'contacts', id);
            importedCount += 1;
          }
        }
      }

      this.db
        .prepare('INSERT INTO import_jobs (id, entity_type, filename, total_rows, valid_rows, error_rows, status, imported_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run(jobId, entityType, filename, preview.totalRows, importedCount, preview.errorCount, 'COMPLETED', actorId, now);

      this.db.exec('COMMIT;');
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }

    return {
      jobId,
      importedCount,
      updatedCount,
      skippedCount,
      errorCount: preview.errorCount,
    };
  }

  public listImportHistory(limit: number = 50): ImportHistoryRecord[] {
    const rows = this.db
      .prepare('SELECT * FROM import_jobs ORDER BY created_at DESC LIMIT ?')
      .all(Math.min(Math.max(1, limit), 200)) as Record<string, unknown>[];
    return rows.map((r) => ({
      id: String(r.id),
      entityType: r.entity_type as ImportEntityType,
      filename: String(r.filename),
      totalRows: Number(r.total_rows),
      validRows: Number(r.valid_rows),
      errorRows: Number(r.error_rows),
      status: String(r.status),
      importedBy: String(r.imported_by),
      createdAt: String(r.created_at),
    }));
  }

  public undoImport(jobId: string): { deletedCount: number } {
    const job = this.db.prepare('SELECT status FROM import_jobs WHERE id = ?').get(jobId) as { status: string } | undefined;
    if (!job) throw new Error('Import job not found');
    if (job.status === 'UNDONE') throw new Error('Import job was already undone');

    const rows = this.db
      .prepare('SELECT target_table, record_id FROM import_job_records WHERE job_id = ?')
      .all(jobId) as Array<{ target_table: string; record_id: string }>;

    const allowedTables = new Set(['accounts', 'items', 'employees', 'contacts', 'bank_transactions', 'journal_entries']);
    let deletedCount = 0;

    this.db.exec('BEGIN IMMEDIATE;');
    try {
      for (const r of rows) {
        if (!allowedTables.has(r.target_table)) continue;
        if (r.target_table === 'employees') {
          this.db.prepare('DELETE FROM salary_structures WHERE employee_id = ?').run(r.record_id);
        } else if (r.target_table === 'journal_entries') {
          this.db.prepare('DELETE FROM journal_lines WHERE entry_id = ?').run(r.record_id);
        }
        const del = this.db.prepare(`DELETE FROM ${r.target_table} WHERE id = ?`).run(r.record_id);
        deletedCount += Number(del.changes);
      }
      this.db.prepare("UPDATE import_jobs SET status = 'UNDONE' WHERE id = ?").run(jobId);
      this.db.exec('COMMIT;');
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }

    return { deletedCount };
  }

  public validateColumnMapping(entityType: ImportEntityType, mapping: Record<string, string>): { valid: boolean; missingRequired: string[] } {
    const requiredByEntity: Record<ImportEntityType, string[]> = {
      CUSTOMERS: ['name'],
      VENDORS: ['name'],
      ACCOUNTS: ['code', 'name'],
      ITEMS: ['sku', 'name'],
      OPENING_BALANCES: ['accountCode', 'amountMinor'],
      EMPLOYEES: ['empCode', 'fullName'],
      BANK_STATEMENTS: ['txnDate', 'amountMinor'],
      JOURNALS: ['reference', 'entryDate', 'accountCode', 'amountMinor'],
    };
    const req = requiredByEntity[entityType] ?? [];
    const missingRequired = req.filter((field) => !mapping[field]);
    return { valid: missingRequired.length === 0, missingRequired };
  }

  public detectDateFormat(samples: string[]): 'ISO_YYYY_MM_DD' | 'IN_DD_MM_YYYY' | 'UNKNOWN' {
    const nonEmpty = samples.map((s) => s.trim()).filter(Boolean);
    if (nonEmpty.length === 0) return 'UNKNOWN';
    if (nonEmpty.every((s) => /^\d{4}-\d{2}-\d{2}$/.test(s))) return 'ISO_YYYY_MM_DD';
    if (nonEmpty.every((s) => /^\d{1,2}[/-]\d{1,2}[/-]\d{4}$/.test(s))) return 'IN_DD_MM_YYYY';
    return 'UNKNOWN';
  }

  public detectNumberFormat(samples: string[]): 'MINOR_INT' | 'INDIAN_DECIMAL' | 'STANDARD_DECIMAL' | 'UNKNOWN' {
    const nonEmpty = samples.map((s) => s.trim().replace(/^Rs\.?\s*/i, '')).filter(Boolean);
    if (nonEmpty.length === 0) return 'UNKNOWN';
    if (nonEmpty.some((s) => /^\d{1,2}(,\d{2})*(,\d{3})(\.\d{1,2})?$/.test(s))) return 'INDIAN_DECIMAL';
    if (nonEmpty.some((s) => s.includes('.'))) return 'STANDARD_DECIMAL';
    if (nonEmpty.every((s) => /^-?\d+$/.test(s))) return 'MINOR_INT';
    return 'UNKNOWN';
  }

  public getImportTemplateCsv(entityType: ImportEntityType): string {
    const templates: Record<ImportEntityType, string[]> = {
      CUSTOMERS: ['name', 'email', 'phone', 'gstin', 'pan', 'ifsc', 'currency'],
      VENDORS: ['name', 'email', 'phone', 'gstin', 'pan', 'ifsc', 'currency'],
      ACCOUNTS: ['code', 'name', 'accountType', 'currency'],
      ITEMS: ['sku', 'name', 'hsnCode', 'unit', 'valuationMethod', 'reorderLevel'],
      OPENING_BALANCES: ['accountCode', 'side', 'amountMinor', 'entryDate', 'currency'],
      EMPLOYEES: ['empCode', 'fullName', 'department', 'stateCode', 'basicMinor', 'hraMinor'],
      BANK_STATEMENTS: ['bankAccountId', 'txnDate', 'amountMinor', 'direction', 'rawReference', 'counterparty'],
      JOURNALS: ['reference', 'entryDate', 'description', 'accountCode', 'side', 'amountMinor', 'currency'],
    };
    const headers = templates[entityType] ?? ['name'];
    return buildCsvDocument(headers, [], { includeBom: true });
  }

  public getImportJobDetails(jobId: string): { job: ImportHistoryRecord; trackedRecords: Array<{ targetTable: string; recordId: string }> } | null {
    const jobRow = this.db.prepare('SELECT * FROM import_jobs WHERE id = ?').get(jobId) as Record<string, unknown> | undefined;
    if (!jobRow) return null;
    const recRows = this.db.prepare('SELECT target_table, record_id FROM import_job_records WHERE job_id = ?').all(jobId) as Array<{
      target_table: string;
      record_id: string;
    }>;
    return {
      job: {
        id: String(jobRow.id),
        entityType: jobRow.entity_type as ImportEntityType,
        filename: String(jobRow.filename),
        totalRows: Number(jobRow.total_rows),
        validRows: Number(jobRow.valid_rows),
        errorRows: Number(jobRow.error_rows),
        status: String(jobRow.status),
        importedBy: String(jobRow.imported_by),
        createdAt: String(jobRow.created_at),
      },
      trackedRecords: recRows.map((r) => ({ targetTable: r.target_table, recordId: r.record_id })),
    };
  }

  public summarizeErrorCodes(preview: ImportPreviewResult): Record<string, number> {
    const counts: Record<string, number> = {};
    for (const row of preview.rows) {
      for (const err of row.errors) {
        counts[err.code] = (counts[err.code] ?? 0) + 1;
      }
    }
    return counts;
  }

  public splitIntoChunks<T>(items: T[], chunkSize: number = 100): T[][] {
    const safeSize = Math.max(1, chunkSize);
    const out: T[][] = [];
    for (let i = 0; i < items.length; i += safeSize) {
      out.push(items.slice(i, i + safeSize));
    }
    return out;
  }
}

export async function registerImportRoutes(
  req: IncomingMessage,
  res: ServerResponse,
  method: string,
  pathname: string,
  readJsonBody: <T>(r: IncomingMessage) => Promise<T>,
  sendJson: (r: ServerResponse, status: number, payload: unknown) => void,
  db: DatabaseSync,
  actorId: string,
): Promise<boolean> {
  if (!pathname.startsWith('/api/import-engine/')) return false;
  const eng = new ImportEngine(db);

  if (method === 'GET' && pathname === '/api/import-engine/history') {
    sendJson(res, 200, { jobs: eng.listImportHistory() });
    return true;
  }
  if (method === 'GET' && pathname.startsWith('/api/import-engine/job/')) {
    const jobId = decodeURIComponent(pathname.slice('/api/import-engine/job/'.length));
    const details = eng.getImportJobDetails(jobId);
    if (!details) {
      sendJson(res, 404, { error: 'Import job not found' });
      return true;
    }
    sendJson(res, 200, details);
    return true;
  }
  if (method === 'GET' && pathname.startsWith('/api/import-engine/template/')) {
    const entityType = decodeURIComponent(pathname.slice('/api/import-engine/template/'.length)).toUpperCase() as ImportEntityType;
    const csv = eng.getImportTemplateCsv(entityType);
    const buf = Buffer.from(csv, 'utf8');
    res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Length': buf.length });
    res.end(buf);
    return true;
  }
  if (method === 'POST' && pathname === '/api/import-engine/detect') {
    const body = await readJsonBody<{ entityType: ImportEntityType; csvText: string }>(req);
    const parsed = parseCsvRows(body.csvText);
    const mapping = autoMatchHeaders(body.entityType, parsed.headers);
    const mapCheck = eng.validateColumnMapping(body.entityType, mapping);
    sendJson(res, 200, {
      delimiter: parsed.delimiter,
      headers: parsed.headers,
      suggestedMapping: mapping,
      mappingValidation: mapCheck,
      rowCount: parsed.rows.length,
    });
    return true;
  }
  if (method === 'POST' && pathname === '/api/import-engine/preview') {
    const body = await readJsonBody<{
      entityType: ImportEntityType;
      csvText: string;
      mapping?: Record<string, string>;
      duplicatePolicy?: DuplicatePolicy;
      amountAlreadyMinor?: boolean;
    }>(req);
    sendJson(
      res,
      200,
      eng.previewImport(body.entityType, body.csvText, body.mapping, {
        duplicatePolicy: body.duplicatePolicy,
        amountAlreadyMinor: body.amountAlreadyMinor,
      }),
    );
    return true;
  }
  if (method === 'POST' && pathname === '/api/import-engine/commit') {
    const body = await readJsonBody<{
      entityType: ImportEntityType;
      filename?: string;
      csvText: string;
      mapping?: Record<string, string>;
      duplicatePolicy?: DuplicatePolicy;
      amountAlreadyMinor?: boolean;
    }>(req);
    sendJson(
      res,
      201,
      eng.commitImport(body.entityType, body.filename || 'upload.csv', body.csvText, body.mapping, actorId, {
        duplicatePolicy: body.duplicatePolicy,
        amountAlreadyMinor: body.amountAlreadyMinor,
      }),
    );
    return true;
  }
  if (method === 'POST' && pathname === '/api/import-engine/undo') {
    const body = await readJsonBody<{ jobId: string }>(req);
    sendJson(res, 200, eng.undoImport(body.jobId));
    return true;
  }
  return false;
}
