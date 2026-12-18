export class ValidationError extends Error {
  public readonly fields: string[];

  constructor(message: string, fields: string[] = []) {
    super(message);
    this.name = 'ValidationError';
    this.fields = fields;
  }
}

export type FieldKind = 'string' | 'number' | 'integer' | 'boolean' | 'email' | 'gstin' | 'pan' | 'enum';

export interface FieldRule {
  type: FieldKind;
  required?: boolean;
  minLength?: number;
  maxLength?: number;
  min?: number;
  max?: number;
  values?: readonly string[];
  pattern?: RegExp;
}

export type ObjectSchema = Record<string, FieldRule>;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
const PAN_RE = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/;

/**
 * Lightweight schema validator for HTTP request payloads.
 * Avoids external validation libraries while enforcing strict bounds.
 */
export function validatePayload<T extends Record<string, unknown>>(
  raw: unknown,
  schema: ObjectSchema,
): T {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new ValidationError('Request body must be a JSON object');
  }

  const input = raw as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  const failedFields: string[] = [];

  for (const [key, rule] of Object.entries(schema)) {
    const val = input[key];

    if (val === undefined || val === null || val === '') {
      if (rule.required) {
        failedFields.push(key);
      }
      continue;
    }

    if (rule.type === 'string' || rule.type === 'email' || rule.type === 'gstin' || rule.type === 'pan' || rule.type === 'enum') {
      if (typeof val !== 'string') {
        failedFields.push(key);
        continue;
      }
      const trimmed = val.trim();
      if (rule.minLength !== undefined && trimmed.length < rule.minLength) {
        failedFields.push(key);
        continue;
      }
      if (rule.maxLength !== undefined && trimmed.length > rule.maxLength) {
        failedFields.push(key);
        continue;
      }
      if (rule.type === 'email' && !EMAIL_RE.test(trimmed)) {
        failedFields.push(key);
        continue;
      }
      if (rule.type === 'gstin' && !GSTIN_RE.test(trimmed.toUpperCase())) {
        failedFields.push(key);
        continue;
      }
      if (rule.type === 'pan' && !PAN_RE.test(trimmed.toUpperCase())) {
        failedFields.push(key);
        continue;
      }
      if (rule.type === 'enum' && rule.values && !rule.values.includes(trimmed)) {
        failedFields.push(key);
        continue;
      }
      if (rule.pattern && !rule.pattern.test(trimmed)) {
        failedFields.push(key);
        continue;
      }
      out[key] = rule.type === 'gstin' || rule.type === 'pan' ? trimmed.toUpperCase() : trimmed;
      continue;
    }

    if (rule.type === 'number' || rule.type === 'integer') {
      const num = typeof val === 'number' ? val : Number(val);
      if (!Number.isFinite(num) || (rule.type === 'integer' && !Number.isInteger(num))) {
        failedFields.push(key);
        continue;
      }
      if (rule.min !== undefined && num < rule.min) {
        failedFields.push(key);
        continue;
      }
      if (rule.max !== undefined && num > rule.max) {
        failedFields.push(key);
        continue;
      }
      out[key] = num;
      continue;
    }

    if (rule.type === 'boolean') {
      if (typeof val !== 'boolean') {
        failedFields.push(key);
        continue;
      }
      out[key] = val;
    }
  }

  if (failedFields.length > 0) {
    throw new ValidationError(`Invalid or missing fields: ${failedFields.join(', ')}`, failedFields);
  }

  return out as T;
}

/**
 * Prevents spreadsheet formula injection (CSV cells starting with =, +, -, @, tab, or CR).
 */
export function sanitizeCsvCell(value: unknown): string {
  const str = value === null || value === undefined ? '' : String(value);
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

