import { createHash } from 'node:crypto';
import type { AuditAnchorPort } from '../ports/ledger_port.ts';
import type {
  AuditHashAnchorRecord,
  AuditLogRecord,
  AuditVerificationFailure,
  AuditVerificationReport,
} from '../types.ts';

export const AUDIT_GENESIS_HASH = '0'.repeat(64);

export function computeAuditPayloadChecksum(event: {
  entityType: string;
  entityId: string;
  action: string;
  actorId: string;
  payloadJson: string;
}): string {
  return createHash('sha256')
    .update(`${event.entityType}|${event.entityId}|${event.action}|${event.actorId}|${event.payloadJson}`)
    .digest('hex');
}

export function computeChainedAuditHash(params: {
  prevHash: string;
  seq: number;
  eventId: string;
  entryHash: string;
  recordedAt: string;
}): string {
  return createHash('sha256')
    .update(`${params.prevHash}|${params.seq}|${params.eventId}|${params.entryHash}|${params.recordedAt}`)
    .digest('hex');
}

/**
 * Verifies cryptographic integrity of `ledger_audit_log` and its chained
 * SHA-256 anchors in `audit_hash_anchor`, detecting payload tampering, missing
 * anchors, sequence gaps, or broken hash links.
 */
export class AuditVerifier {
  private readonly port: AuditAnchorPort;

  constructor(port: AuditAnchorPort) {
    this.port = port;
  }

  public verifyIntegrity(limit: number = 10_000): AuditVerificationReport {
    const events: AuditLogRecord[] = this.port.listAllAuditEvents(limit);
    const anchors: AuditHashAnchorRecord[] = this.port.listAuditAnchors(limit);
    const anchorBySeq = new Map<number, AuditHashAnchorRecord>();
    for (const anchor of anchors) {
      anchorBySeq.set(anchor.seq, anchor);
    }

    const failures: AuditVerificationFailure[] = [];
    let expectedPrevHash = AUDIT_GENESIS_HASH;
    let previousSeq = 0;

    for (const ev of events) {
      if (previousSeq > 0 && ev.seq !== previousSeq + 1) {
        failures.push({
          seq: ev.seq,
          eventId: ev.eventId,
          reason: 'SEQ_GAP',
          details: `Expected seq ${previousSeq + 1}, got ${ev.seq}`,
        });
      }
      previousSeq = ev.seq;

      const recomputedPayloadHash = computeAuditPayloadChecksum(ev);
      if (recomputedPayloadHash !== ev.checksumSha256) {
        failures.push({
          seq: ev.seq,
          eventId: ev.eventId,
          reason: 'PAYLOAD_CHECKSUM_MISMATCH',
          details: `Stored checksum ${ev.checksumSha256} != computed ${recomputedPayloadHash}`,
        });
      }

      const anchor = anchorBySeq.get(ev.seq);
      if (!anchor) {
        failures.push({
          seq: ev.seq,
          eventId: ev.eventId,
          reason: 'MISSING_ANCHOR',
          details: `No audit_hash_anchor row for seq ${ev.seq}`,
        });
        continue;
      }

      if (anchor.prevHash !== expectedPrevHash) {
        failures.push({
          seq: ev.seq,
          eventId: ev.eventId,
          reason: 'PREV_HASH_DISCONTINUITY',
          details: `Anchor prev_hash ${anchor.prevHash} != expected ${expectedPrevHash}`,
        });
      }

      const recomputedChainHash = computeChainedAuditHash({
        prevHash: anchor.prevHash,
        seq: ev.seq,
        eventId: ev.eventId,
        entryHash: ev.checksumSha256,
        recordedAt: ev.recordedAt,
      });

      if (anchor.entryHash !== ev.checksumSha256 || anchor.chainHash !== recomputedChainHash) {
        failures.push({
          seq: ev.seq,
          eventId: ev.eventId,
          reason: 'CHAIN_HASH_MISMATCH',
          details: `Anchor chain_hash ${anchor.chainHash} != computed ${recomputedChainHash}`,
        });
      }

      expectedPrevHash = anchor.chainHash;
    }

    return {
      valid: failures.length === 0,
      totalEvents: events.length,
      anchoredEvents: anchors.length,
      latestChainHash: expectedPrevHash,
      firstBrokenSeq: failures.length > 0 ? failures[0].seq : null,
      failures,
      verifiedAt: new Date().toISOString(),
    };
  }
}
