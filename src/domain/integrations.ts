import { createHash, createHmac, randomBytes, randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';

export class IntegrationsService {
  private readonly db: DatabaseSync;

  constructor(db: DatabaseSync) {
    this.db = db;
  }

  public registerWebhook(eventType: string, targetUrl: string, secret: string): { id: string } {
    const id = randomUUID();
    const secretHash = createHash('sha256').update(secret).digest('hex');
    this.db
      .prepare('INSERT INTO outbound_webhooks (id, event_type, target_url, secret_hash, is_active, created_at) VALUES (?, ?, ?, ?, 1, ?)')
      .run(id, eventType, targetUrl, secretHash, new Date().toISOString());
    return { id };
  }

  public signWebhookPayload(payloadJson: string, secret: string): string {
    return createHmac('sha256', secret).update(payloadJson).digest('hex');
  }

  public createApiKey(name: string, scope: 'READ' | 'WRITE', expiresInDays: number, actorId: string): { id: string; rawKey: string; expiresAt: string } {
    const id = randomUUID();
    const rawKey = `lc_${randomBytes(24).toString('base64url')}`;
    const keyHash = createHash('sha256').update(rawKey).digest('hex');
    const expiresAt = new Date(Date.now() + expiresInDays * 86_400_000).toISOString();
    this.db
      .prepare('INSERT INTO api_keys (id, name, key_hash, scope, expires_at, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(id, name.trim(), keyHash, scope, expiresAt, actorId, new Date().toISOString());
    return { id, rawKey, expiresAt };
  }

  public verifyApiKey(rawKey: string): { id: string; scope: string } | null {
    const hash = createHash('sha256').update(rawKey).digest('hex');
    const row = this.db.prepare('SELECT id, scope, expires_at, revoked_at FROM api_keys WHERE key_hash = ?').get(hash) as Record<string, unknown> | undefined;
    if (!row || row.revoked_at !== null || Date.parse(String(row.expires_at)) <= Date.now()) return null;
    this.db.prepare('UPDATE api_keys SET last_used_at = ? WHERE id = ?').run(new Date().toISOString(), String(row.id));
    return { id: String(row.id), scope: String(row.scope) };
  }

  public renderMessageTemplate(body: string, vars: Record<string, string>): string {
    return body.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_m, k) => vars[k] ?? '');
  }

  public buildWhatsAppLink(phone: string, text: string): string {
    const digits = phone.replace(/[^0-9]/g, '');
    return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
  }
}

