import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import { AuthError, type AuthSession } from '../domain/auth_rbac.ts';
import { searchHsnSac, lookupHsnSac, groupByChapter } from '../reference/hsn_sac_catalog.ts';
import { GST_STATES, validateGstinFormat } from '../reference/gst_states.ts';
import { TDS_SECTIONS_CATALOG } from '../reference/tds_sections.ts';
import { COA_TEMPLATES, getCoaTemplateById } from '../reference/coa_templates.ts';

type SendJson = (res: ServerResponse, status: number, body: unknown) => void;
type ReadJsonBody = (req: IncomingMessage) => Promise<unknown>;

export async function handleReferenceRoutes(
  req: IncomingMessage,
  res: ServerResponse,
  method: string,
  pathname: string,
  parsedUrl: URL,
  readJsonBody: ReadJsonBody,
  sendJson: SendJson,
  db: DatabaseSync,
  currentSession: AuthSession | null,
): Promise<boolean> {
  if (!pathname.startsWith('/api/reference/')) return false;

  if (method === 'GET' && pathname === '/api/reference/hsn') {
    const q = parsedUrl.searchParams.get('q') ?? '';
    const kindParam = parsedUrl.searchParams.get('kind');
    const kind = kindParam === 'HSN' || kindParam === 'SAC' ? kindParam : undefined;
    const limit = Number(parsedUrl.searchParams.get('limit') ?? 50);
    sendJson(res, 200, { items: searchHsnSac(q, kind, Number.isFinite(limit) ? limit : 50) });
    return true;
  }

  if (method === 'GET' && pathname === '/api/reference/hsn/chapters') {
    const kindParam = parsedUrl.searchParams.get('kind');
    const kind = kindParam === 'HSN' || kindParam === 'SAC' ? kindParam : undefined;
    sendJson(res, 200, { chapters: groupByChapter(kind) });
    return true;
  }

  if (method === 'GET' && pathname.startsWith('/api/reference/hsn/')) {
    const code = decodeURIComponent(pathname.slice('/api/reference/hsn/'.length));
    const entry = lookupHsnSac(code);
    if (!entry) {
      sendJson(res, 404, { code: 'NOT_FOUND', message: `HSN/SAC code ${code} not found.` });
      return true;
    }
    sendJson(res, 200, entry);
    return true;
  }

  if (method === 'GET' && pathname === '/api/reference/states') {
    sendJson(res, 200, { states: GST_STATES });
    return true;
  }

  if (method === 'GET' && pathname === '/api/reference/gstin/validate') {
    const gstin = parsedUrl.searchParams.get('gstin') ?? '';
    sendJson(res, 200, validateGstinFormat(gstin));
    return true;
  }

  if (method === 'GET' && pathname === '/api/reference/tds-sections') {
    sendJson(res, 200, { sections: TDS_SECTIONS_CATALOG });
    return true;
  }

  if (method === 'GET' && pathname === '/api/reference/coa-templates') {
    sendJson(res, 200, {
      templates: COA_TEMPLATES.map((t) => ({
        id: t.id,
        industry: t.industry,
        description: t.description,
        accountCount: t.accounts.length,
      })),
    });
    return true;
  }

  if (method === 'POST' && pathname === '/api/reference/coa-templates/apply') {
    if (!currentSession || currentSession.user.role !== 'ADMIN') {
      throw new AuthError(403, 'FORBIDDEN', 'Only ADMIN can apply a Chart of Accounts template.');
    }
    const body = (await readJsonBody(req)) as { templateId?: string };
    const template = getCoaTemplateById(String(body?.templateId ?? ''));
    if (!template) {
      sendJson(res, 404, { code: 'NOT_FOUND', message: 'COA template not found.' });
      return true;
    }
    let inserted = 0;
    db.exec('BEGIN IMMEDIATE');
    try {
      const stmt = db.prepare(
        `INSERT OR IGNORE INTO accounts (code, name, type, parent_code, is_active) VALUES (?, ?, ?, ?, 1)`,
      );
      for (const acc of template.accounts) {
        const result = stmt.run(acc.code, acc.name, acc.type, acc.parentCode);
        if (Number(result.changes ?? 0) > 0) inserted += 1;
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
    sendJson(res, 200, { templateId: template.id, totalInTemplate: template.accounts.length, inserted });
    return true;
  }

  return false;
}

