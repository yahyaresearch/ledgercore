import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import { AuthError, type AuthRbacService } from '../domain/auth_rbac.ts';
import { buildSessionCookie } from './auth_routes.ts';
import { validatePayload } from './validation.ts';

export async function handleSetupRoutes(
  req: IncomingMessage,
  res: ServerResponse,
  method: string,
  pathname: string,
  readJsonBody: <T>(r: IncomingMessage) => Promise<T>,
  sendJson: (r: ServerResponse, status: number, payload: unknown) => void,
  db: DatabaseSync,
  auth: AuthRbacService,
  isAuthenticated: boolean = false,
): Promise<boolean> {
  if (method === 'GET' && pathname === '/api/setup/status') {
    const userCount = auth.countUsers();
    const row = db
      .prepare('SELECT setup_completed FROM app_settings WHERE id = 1')
      .get() as { setup_completed: number } | undefined;
    const setupRequired = userCount === 0 && (!row || Number(row.setup_completed) !== 1);
    sendJson(res, 200, { setupRequired, authenticated: isAuthenticated });
    return true;
  }

  if (method === 'POST' && pathname === '/api/setup') {
    const userCount = auth.countUsers();
    const row = db
      .prepare('SELECT setup_completed FROM app_settings WHERE id = 1')
      .get() as { setup_completed: number } | undefined;

    if (userCount > 0 || (row && Number(row.setup_completed) === 1)) {
      throw new AuthError(403, 'SETUP_LOCKED', 'Initial setup has already been completed');
    }

    const raw = await readJsonBody<Record<string, unknown>>(req);
    const body = validatePayload<{
      businessName: string;
      ownerName: string;
      email: string;
      password: string;
      confirmPassword: string;
      gstin?: string;
      pan?: string;
      address?: string;
      baseCurrency?: string;
      fiscalYearStartMonth?: number;
      invoicePrefix?: string;
      defaultBillFormat?: string;
    }>(raw, {
      businessName: { type: 'string', required: true, minLength: 2, maxLength: 140 },
      ownerName: { type: 'string', required: true, minLength: 2, maxLength: 120 },
      email: { type: 'email', required: true },
      password: { type: 'string', required: true, minLength: 8, maxLength: 200 },
      confirmPassword: { type: 'string', required: true, minLength: 8, maxLength: 200 },
      gstin: { type: 'gstin', required: false },
      pan: { type: 'string', required: false, maxLength: 16 },
      address: { type: 'string', required: false, maxLength: 300 },
      baseCurrency: { type: 'string', required: false, minLength: 3, maxLength: 3 },
      fiscalYearStartMonth: { type: 'integer', required: false, min: 1, max: 12 },
      invoicePrefix: { type: 'string', required: false, minLength: 1, maxLength: 16 },
      defaultBillFormat: { type: 'string', required: false, maxLength: 8 },
    });

    if (body.password !== body.confirmPassword) {
      throw new AuthError(400, 'PASSWORD_MISMATCH', 'Password and confirmation do not match');
    }

    const now = new Date().toISOString();
    const adminUser = auth.createUser({
      email: body.email,
      fullName: body.ownerName,
      password: body.password,
      role: 'ADMIN',
    });

    db.prepare(
      `INSERT OR REPLACE INTO app_settings (
         id, business_name, owner_name, address, gstin, pan,
         base_currency, fiscal_year_start_month, invoice_prefix, invoice_next_seq,
         default_bill_format, logo_data_url, setup_completed, setup_completed_at, updated_at
       ) VALUES (1, ?, ?, '', ?, '', ?, ?, ?, 1001, 'A4', '', 1, ?, ?)`,
    ).run(
      body.businessName,
      body.ownerName,
      body.gstin ?? '',
      (body.baseCurrency ?? 'INR').toUpperCase(),
      body.fiscalYearStartMonth ?? 4,
      body.invoicePrefix ?? 'INV-',
      now,
      now,
    );

    const { rawToken, session } = auth.login({
      email: body.email,
      password: body.password,
      userAgent: req.headers['user-agent'],
      ipAddress: req.socket.remoteAddress,
    });

    res.setHeader('Set-Cookie', buildSessionCookie(rawToken, 43200));
    sendJson(res, 201, {
      setupCompleted: true,
      user: adminUser,
      expiresAt: session.expiresAt,
    });
    return true;
  }

  return false;
}

