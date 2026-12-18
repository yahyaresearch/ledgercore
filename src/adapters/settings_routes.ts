import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import { AuthError, type AuthSession } from '../domain/auth_rbac.ts';
import type { LedgerStorage } from '../storage.ts';
import { validatePayload } from './validation.ts';

export interface AppSettingsRecord {
  businessName: string;
  ownerName: string;
  address: string;
  gstin: string;
  pan: string;
  baseCurrency: string;
  fiscalYearStartMonth: number;
  invoicePrefix: string;
  invoiceNextSeq: number;
  defaultBillFormat: 'A4' | '80mm';
  logoDataUrl: string;
  setupCompleted: boolean;
}

const MAX_LOGO_BYTES = 300 * 1024;

export function getAppSettings(db: DatabaseSync): AppSettingsRecord {
  const row = db.prepare('SELECT * FROM app_settings WHERE id = 1').get() as Record<string, unknown> | undefined;
  if (!row) {
    return {
      businessName: 'My Business',
      ownerName: '',
      address: '',
      gstin: '',
      pan: '',
      baseCurrency: 'INR',
      fiscalYearStartMonth: 4,
      invoicePrefix: 'INV-',
      invoiceNextSeq: 1001,
      defaultBillFormat: 'A4',
      logoDataUrl: '',
      setupCompleted: false,
    };
  }
  return {
    businessName: String(row.business_name),
    ownerName: String(row.owner_name),
    address: String(row.address),
    gstin: String(row.gstin),
    pan: String(row.pan),
    baseCurrency: String(row.base_currency),
    fiscalYearStartMonth: Number(row.fiscal_year_start_month),
    invoicePrefix: String(row.invoice_prefix),
    invoiceNextSeq: Number(row.invoice_next_seq),
    defaultBillFormat: row.default_bill_format as 'A4' | '80mm',
    logoDataUrl: String(row.logo_data_url),
    setupCompleted: Number(row.setup_completed) === 1,
  };
}

export async function handleSettingsRoutes(
  req: IncomingMessage,
  res: ServerResponse,
  method: string,
  pathname: string,
  readJsonBody: <T>(r: IncomingMessage) => Promise<T>,
  sendJson: (r: ServerResponse, status: number, payload: unknown) => void,
  storage: LedgerStorage,
  currentSession: AuthSession | null,
): Promise<boolean> {
  const db = storage.getDatabase();

  if (method === 'GET' && pathname === '/api/settings') {
    sendJson(res, 200, { settings: getAppSettings(db) });
    return true;
  }

  if (method === 'PUT' && pathname === '/api/settings') {
    if (!currentSession || currentSession.user.role !== 'ADMIN') {
      throw new AuthError(403, 'FORBIDDEN', 'Only ADMIN can modify business settings');
    }

    const raw = await readJsonBody<Record<string, unknown>>(req);
    const body = validatePayload<{
      businessName: string;
      ownerName?: string;
      address?: string;
      gstin?: string;
      pan?: string;
      baseCurrency?: string;
      fiscalYearStartMonth?: number;
      invoicePrefix?: string;
      invoiceNextSeq?: number;
      defaultBillFormat?: 'A4' | '80mm';
      logoDataUrl?: string;
    }>(raw, {
      businessName: { type: 'string', required: true, minLength: 2, maxLength: 140 },
      ownerName: { type: 'string', required: false, maxLength: 120 },
      address: { type: 'string', required: false, maxLength: 500 },
      gstin: { type: 'gstin', required: false },
      pan: { type: 'pan', required: false },
      baseCurrency: { type: 'string', required: false, minLength: 3, maxLength: 3 },
      fiscalYearStartMonth: { type: 'integer', required: false, min: 1, max: 12 },
      invoicePrefix: { type: 'string', required: false, minLength: 1, maxLength: 16 },
      invoiceNextSeq: { type: 'integer', required: false, min: 1, max: 99999999 },
      defaultBillFormat: { type: 'enum', required: false, values: ['A4', '80mm'] },
      logoDataUrl: { type: 'string', required: false, maxLength: 450000 },
    });

    if (body.logoDataUrl) {
      if (!/^data:image\/(png|jpeg|jpg);base64,/.test(body.logoDataUrl)) {
        throw new AuthError(400, 'INVALID_LOGO', 'Logo must be a PNG or JPG base64 data URL');
      }
      const b64 = body.logoDataUrl.split(',')[1] ?? '';
      if (Buffer.byteLength(b64, 'base64') > MAX_LOGO_BYTES) {
        throw new AuthError(400, 'LOGO_TOO_LARGE', 'Logo exceeds 300KB limit');
      }
    }

    const current = getAppSettings(db);
    const now = new Date().toISOString();
    db.prepare(
      `INSERT OR REPLACE INTO app_settings (
         id, business_name, owner_name, address, gstin, pan,
         base_currency, fiscal_year_start_month, invoice_prefix, invoice_next_seq,
         default_bill_format, logo_data_url, setup_completed, setup_completed_at, updated_at
       ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      body.businessName,
      body.ownerName ?? current.ownerName,
      body.address ?? current.address,
      body.gstin ?? current.gstin,
      body.pan ?? current.pan,
      (body.baseCurrency ?? current.baseCurrency).toUpperCase(),
      body.fiscalYearStartMonth ?? current.fiscalYearStartMonth,
      body.invoicePrefix ?? current.invoicePrefix,
      body.invoiceNextSeq ?? current.invoiceNextSeq,
      body.defaultBillFormat ?? current.defaultBillFormat,
      body.logoDataUrl ?? current.logoDataUrl,
      current.setupCompleted ? 1 : 0,
      current.setupCompleted ? now : null,
      now,
    );

    storage.appendAuditEvent('SETTINGS', 'app_settings', 'UPDATE', currentSession.user.id, {
      businessName: body.businessName,
    });
    sendJson(res, 200, { settings: getAppSettings(db) });
    return true;
  }

  return false;
}

