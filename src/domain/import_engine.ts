import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import { buildCsvDocument } from './csv_writer.ts';

export type ImportEntityType = 'CUSTOMERS' | 'VENDORS' | 'ACCOUNTS' | 'ITEMS' | 'OPENING_BALANCES' | 'EMPLOYEES';

export interface ImportRowValidation {
  rowNumber: number;
  valid: boolean;
  error: string;
  data: Record<string, string>;
}

export interface ImportPreviewResult {
  totalRows: number;
  validCount: number;
  errorCount: number;
  duplicateCount: number;
  rows: ImportRowValidation[];
  errorCsv: string;
}

export interface ImportCommitResult {
  jobId: string;
  importedCount: number;
  errorCount: number;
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
  return !v || /^\d{4}-\d{2}-\d{2}$/.test(v.trim());
}

export function parseCsvRows(csvText: string): { headers: string[]; rows: string[][] } {
  const lines = csvText
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return { headers: [], rows: [] };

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
      } else if (ch === ',' && !inQuotes) {
        out.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  };

  return { headers: splitLine(lines[0]), rows: lines.slice(1).map(splitLine) };
}

export class ImportEngine {
  private readonly db: DatabaseSync;

  constructor(db: DatabaseSync) {
    this.db = db;
  }

  public previewImport(entityType: ImportEntityType, csvText: string, mapping: Record<string, string>): ImportPreviewResult {
    const { headers, rows } = parseCsvRows(csvText);
    const seenKeys = new Set<string>();
    let duplicateCount = 0;

    const validated: ImportRowValidation[] = rows.map((cols, idx) => {
      const obj: Record<string, string> = {};
      for (const [targetField, sourceHeader] of Object.entries(mapping)) {
        const colIdx = headers.indexOf(sourceHeader);
        obj[targetField] = colIdx >= 0 ? (cols[colIdx] ?? '') : '';
      }

      const errors: string[] = [];
      let dedupeKey = '';

      if (entityType === 'ACCOUNTS') {
        if (!obj.code || !obj.name) errors.push('code and name are required');
        dedupeKey = (obj.code || '').toUpperCase();
      } else if (entityType === 'ITEMS') {
        if (!obj.sku || !obj.name) errors.push('sku and name are required');
        dedupeKey = (obj.sku || '').toUpperCase();
      } else if (entityType === 'EMPLOYEES') {
        if (!obj.empCode || !obj.fullName) errors.push('empCode and fullName are required');
        if (obj.basicMinor && !/^\d+$/.test(obj.basicMinor)) errors.push('basicMinor must be integer minor units');
        dedupeKey = (obj.empCode || '').toUpperCase();
      } else if (entityType === 'OPENING_BALANCES') {
        if (!obj.accountCode || !obj.amountMinor) errors.push('accountCode and amountMinor are required');
        if (obj.amountMinor && !/^\d+$/.test(obj.amountMinor)) errors.push('amountMinor must be integer');
        if (!isValidIsoDate(obj.entryDate || '')) errors.push('invalid entryDate');
        dedupeKey = `${obj.accountCode}:${obj.side || 'DEBIT'}`;
      } else {
        if (!obj.name) errors.push('name is required');
        if (!isValidEmail(obj.email || '')) errors.push('invalid email');
        if (!isValidPhone(obj.phone || '')) errors.push('invalid phone');
        if (!isValidGstin(obj.gstin || '')) errors.push('invalid GSTIN');
        if (!isValidPan(obj.pan || '')) errors.push('invalid PAN');
        if (!isValidIfsc(obj.ifsc || '')) errors.push('invalid IFSC');
        dedupeKey = (obj.email || obj.name || '').toLowerCase();
      }

      if (dedupeKey) {
        if (seenKeys.has(dedupeKey)) {
          duplicateCount += 1;
          errors.push(`duplicate key: ${dedupeKey}`);
        } else {
          seenKeys.add(dedupeKey);
        }
      }

      return { rowNumber: idx + 2, valid: errors.length === 0, error: errors.join('; '), data: obj };
    });

    const invalid = validated.filter((r) => !r.valid);
    const errorCsv = buildCsvDocument(
      ['row_number', 'error', 'raw'],
      invalid.map((r) => [r.rowNumber, r.error, JSON.stringify(r.data)]),
    );

    return {
      totalRows: validated.length,
      validCount: validated.length - invalid.length,
      errorCount: invalid.length,
      duplicateCount,
      rows: validated,
      errorCsv,
    };
  }

  public commitImport(
    entityType: ImportEntityType,
    filename: string,
    csvText: string,
    mapping: Record<string, string>,
    actorId: string,
  ): ImportCommitResult {
    const preview = this.previewImport(entityType, csvText, mapping);
    const validRows = preview.rows.filter((r) => r.valid);
    const now = new Date().toISOString();
    const jobId = randomUUID();

    this.db.exec('BEGIN IMMEDIATE;');
    try {
      for (const row of validRows) {
        if (entityType === 'ACCOUNTS') {
          this.db
            .prepare('INSERT OR IGNORE INTO accounts (id, code, name, account_type, currency, created_at) VALUES (?, ?, ?, ?, ?, ?)')
            .run(randomUUID(), row.data.code, row.data.name, row.data.accountType || 'ASSET', row.data.currency || 'INR', now);
        } else if (entityType === 'ITEMS') {
          this.db
            .prepare('INSERT OR IGNORE INTO items (id, sku, name, hsn_code, unit, valuation_method, reorder_level, allow_negative, is_active, created_at) VALUES (?, ?, ?, ?, ?, ?, 0, 0, 1, ?)')
            .run(randomUUID(), row.data.sku, row.data.name, row.data.hsnCode || '', row.data.unit || 'PCS', 'FIFO', now);
        } else if (entityType === 'EMPLOYEES') {
          const empId = randomUUID();
          this.db
            .prepare('INSERT OR IGNORE INTO employees (id, emp_code, full_name, department, state_code, is_active, created_at) VALUES (?, ?, ?, ?, ?, 1, ?)')
            .run(empId, row.data.empCode.toUpperCase(), row.data.fullName, row.data.department || 'General', row.data.stateCode || 'KA', now);
          this.db
            .prepare('INSERT OR IGNORE INTO salary_structures (id, employee_id, basic_minor, hra_minor, special_allowance_minor, tds_monthly_minor, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
            .run(randomUUID(), empId, Number(row.data.basicMinor || 0), Number(row.data.hraMinor || 0), 0, 0, now);
        } else if (entityType === 'CUSTOMERS' || entityType === 'VENDORS') {
          this.db
            .prepare('INSERT OR IGNORE INTO contacts (id, kind, name, email, phone, tax_id, currency, is_active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)')
            .run(randomUUID(), entityType === 'CUSTOMERS' ? 'CUSTOMER' : 'VENDOR', row.data.name, row.data.email || '', row.data.phone || '', row.data.gstin || '', 'INR', now, now);
        }
      }

      this.db
        .prepare('INSERT INTO import_jobs (id, entity_type, filename, total_rows, valid_rows, error_rows, status, imported_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run(jobId, entityType, filename, preview.totalRows, validRows.length, preview.errorCount, 'COMPLETED', actorId, now);

      this.db.exec('COMMIT;');
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }

    return { jobId, importedCount: validRows.length, errorCount: preview.errorCount };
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
  if (method === 'POST' && pathname === '/api/import-engine/preview') {
    const body = await readJsonBody<{ entityType: ImportEntityType; csvText: string; mapping: Record<string, string> }>(req);
    sendJson(res, 200, eng.previewImport(body.entityType, body.csvText, body.mapping));
    return true;
  }
  if (method === 'POST' && pathname === '/api/import-engine/commit') {
    const body = await readJsonBody<{ entityType: ImportEntityType; filename: string; csvText: string; mapping: Record<string, string> }>(req);
    sendJson(res, 201, eng.commitImport(body.entityType, body.filename || 'upload.csv', body.csvText, body.mapping, actorId));
    return true;
  }
  return false;
}
