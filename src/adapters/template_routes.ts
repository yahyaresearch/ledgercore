import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import { PrintTemplateService } from '../domain/print_templates.ts';
import { validatePayload } from './validation.ts';

export async function handleTemplateRoutes(
  req: IncomingMessage,
  res: ServerResponse,
  method: string,
  pathname: string,
  readJsonBody: <T>(r: IncomingMessage) => Promise<T>,
  sendJson: (r: ServerResponse, status: number, payload: unknown) => void,
  db: DatabaseSync,
): Promise<boolean> {
  if (!pathname.startsWith('/api/templates')) {
    return false;
  }

  const svc = new PrintTemplateService(db);
  svc.seedBuiltinDefaults();

  if (method === 'GET' && pathname === '/api/templates') {
    sendJson(res, 200, { templates: svc.listTemplates() });
    return true;
  }

  if (method === 'POST' && pathname === '/api/templates/clone') {
    const raw = await readJsonBody<Record<string, unknown>>(req);
    const body = validatePayload<{ sourceId: string; newName: string }>(raw, {
      sourceId: { type: 'string', required: true },
      newName: { type: 'string', required: true, minLength: 2, maxLength: 80 },
    });
    const template = svc.cloneTemplate(body.sourceId, body.newName);
    sendJson(res, 201, { template });
    return true;
  }

  if (method === 'GET' && pathname.startsWith('/api/templates/preview/')) {
    const id = pathname.slice('/api/templates/preview/'.length);
    const pdf = svc.renderSamplePdf(id);
    res.writeHead(200, { 'Content-Type': 'application/pdf', 'Content-Length': pdf.length });
    res.end(pdf);
    return true;
  }

  return false;
}

