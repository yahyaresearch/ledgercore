import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';

const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024;

export function detectAllowedMimeFromBytes(buf: Buffer): 'application/pdf' | 'image/png' | 'image/jpeg' | null {
  if (buf.length >= 4 && buf.subarray(0, 4).toString('ascii') === '%PDF') return 'application/pdf';
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'image/png';
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  return null;
}

export class AttachmentsService {
  private readonly db: DatabaseSync;
  private readonly baseDir: string;

  constructor(db: DatabaseSync, baseDir: string) {
    this.db = db;
    this.baseDir = baseDir;
    if (!existsSync(baseDir)) {
      mkdirSync(baseDir, { recursive: true });
    }
  }

  public saveAttachment(params: {
    entityType: string;
    entityId: string;
    originalName: string;
    bytes: Buffer;
    uploadedBy: string;
    extractedVendor?: string;
    extractedDate?: string;
    extractedAmountMinor?: number;
    extractedBillNo?: string;
  }): { id: string; mimeType: string; sha256Hex: string } {
    if (params.bytes.length === 0 || params.bytes.length > MAX_ATTACHMENT_BYTES) {
      throw new Error('Attachment must be between 1 byte and 5 MB');
    }
    const mimeType = detectAllowedMimeFromBytes(params.bytes);
    if (!mimeType) {
      throw new Error('Invalid file signature; only PDF, PNG, and JPG are allowed');
    }

    const id = randomUUID();
    const sha256Hex = createHash('sha256').update(params.bytes).digest('hex');
    const relName = `${id}.bin`;
    writeFileSync(join(this.baseDir, relName), params.bytes);

    this.db
      .prepare(
        `INSERT INTO attachments (
           id, entity_type, entity_id, original_name, mime_type, size_bytes, sha256_hex,
           storage_rel_path, extracted_vendor, extracted_date, extracted_amount_minor,
           extracted_bill_no, uploaded_by, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        params.entityType,
        params.entityId,
        params.originalName,
        mimeType,
        params.bytes.length,
        sha256Hex,
        relName,
        params.extractedVendor ?? '',
        params.extractedDate ?? '',
        params.extractedAmountMinor ?? 0,
        params.extractedBillNo ?? '',
        params.uploadedBy,
        new Date().toISOString(),
      );

    return { id, mimeType, sha256Hex };
  }

  public readAttachment(id: string): { bytes: Buffer; mimeType: string; originalName: string } {
    const row = this.db.prepare('SELECT * FROM attachments WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    if (!row) throw new Error('Attachment not found');
    const bytes = readFileSync(join(this.baseDir, String(row.storage_rel_path)));
    return { bytes, mimeType: String(row.mime_type), originalName: String(row.original_name) };
  }

  public deleteAttachment(id: string): void {
    const row = this.db.prepare('SELECT storage_rel_path FROM attachments WHERE id = ?').get(id) as { storage_rel_path: string } | undefined;
    if (!row) return;
    const full = join(this.baseDir, row.storage_rel_path);
    if (existsSync(full)) unlinkSync(full);
    this.db.prepare('DELETE FROM attachments WHERE id = ?').run(id);
  }
}

