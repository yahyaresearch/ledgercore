import { createHash } from 'node:crypto';

export interface ChainedAuditEvent {
  seq: number;
  eventId: string;
  eventType: string;
  actorId: string | null;
  entityType: string;
  entityId: string;
  payloadJson: string;
  createdAt: string;
  prevHash: string;
  eventHash: string;
}

export interface ChainVerificationResult {
  valid: boolean;
  checkedCount: number;
  brokenAtSeq: number | null;
  reason: string | null;
  headHash: string;
}

export interface SnapshotFieldDiff {
  field: string;
  before: unknown;
  after: unknown;
}

export const GENESIS_HASH = '0'.repeat(64);

export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((v) => canonicalJson(v)).join(',')}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`).join(',')}}`;
}

export function sha256Hex(input: string): string {
  return createHash('sha256').update(input, 'utf8').digest('hex');
}

export function computeEventHash(
  event: Omit<ChainedAuditEvent, 'eventHash'>,
): string {
  const preimage = [
    String(event.seq),
    event.eventId,
    event.eventType,
    event.actorId ?? '',
    event.entityType,
    event.entityId,
    event.payloadJson,
    event.createdAt,
    event.prevHash,
  ].join('|');
  return sha256Hex(preimage);
}

export function createChainedEvent(
  prevEvent: ChainedAuditEvent | null,
  params: {
    eventId: string;
    eventType: string;
    actorId: string | null;
    entityType: string;
    entityId: string;
    payload: unknown;
    createdAt?: string;
  },
): ChainedAuditEvent {
  const seq = prevEvent ? prevEvent.seq + 1 : 1;
  const prevHash = prevEvent ? prevEvent.eventHash : GENESIS_HASH;
  const createdAt = params.createdAt ?? new Date().toISOString();
  const payloadJson = canonicalJson(params.payload);
  const partial: Omit<ChainedAuditEvent, 'eventHash'> = {
    seq,
    eventId: params.eventId,
    eventType: params.eventType,
    actorId: params.actorId,
    entityType: params.entityType,
    entityId: params.entityId,
    payloadJson,
    createdAt,
    prevHash,
  };
  return { ...partial, eventHash: computeEventHash(partial) };
}

export function verifyAuditChain(events: ChainedAuditEvent[]): ChainVerificationResult {
  if (events.length === 0) {
    return { valid: true, checkedCount: 0, brokenAtSeq: null, reason: null, headHash: GENESIS_HASH };
  }
  const ordered = [...events].sort((a, b) => a.seq - b.seq);
  let expectedPrev = GENESIS_HASH;

  for (let i = 0; i < ordered.length; i += 1) {
    const ev = ordered[i];
    if (ev.prevHash !== expectedPrev) {
      return {
        valid: false,
        checkedCount: i + 1,
        brokenAtSeq: ev.seq,
        reason: `Previous hash mismatch at seq ${ev.seq}.`,
        headHash: expectedPrev,
      };
    }
    const recomputed = computeEventHash({
      seq: ev.seq,
      eventId: ev.eventId,
      eventType: ev.eventType,
      actorId: ev.actorId,
      entityType: ev.entityType,
      entityId: ev.entityId,
      payloadJson: ev.payloadJson,
      createdAt: ev.createdAt,
      prevHash: ev.prevHash,
    });
    if (recomputed !== ev.eventHash) {
      return {
        valid: false,
        checkedCount: i + 1,
        brokenAtSeq: ev.seq,
        reason: `Tampered event hash detected at seq ${ev.seq}.`,
        headHash: expectedPrev,
      };
    }
    expectedPrev = ev.eventHash;
  }

  return {
    valid: true,
    checkedCount: ordered.length,
    brokenAtSeq: null,
    reason: null,
    headHash: expectedPrev,
  };
}

export function computeMerkleRoot(hashes: string[]): string {
  if (hashes.length === 0) return GENESIS_HASH;
  let layer = [...hashes];
  while (layer.length > 1) {
    const next: string[] = [];
    for (let i = 0; i < layer.length; i += 2) {
      const left = layer[i];
      const right = layer[i + 1] ?? left;
      next.push(sha256Hex(`${left}:${right}`));
    }
    layer = next;
  }
  return layer[0];
}

export function diffJsonSnapshots(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
): SnapshotFieldDiff[] {
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  const diffs: SnapshotFieldDiff[] = [];
  for (const key of [...keys].sort()) {
    const bVal = before[key];
    const aVal = after[key];
    if (canonicalJson(bVal) !== canonicalJson(aVal)) {
      diffs.push({ field: key, before: bVal, after: aVal });
    }
  }
  return diffs;
}

export function buildPeriodSealCertificate(
  periodLabel: string,
  events: ChainedAuditEvent[],
  sealedBy: string,
): {
  periodLabel: string;
  eventCount: number;
  chainValid: boolean;
  headHash: string;
  merkleRoot: string;
  sealedBy: string;
  sealedAt: string;
  certificateHash: string;
} {
  const verification = verifyAuditChain(events);
  const merkleRoot = computeMerkleRoot(events.map((e) => e.eventHash));
  const sealedAt = new Date().toISOString();
  const certificateHash = sha256Hex(`${periodLabel}|${events.length}|${verification.headHash}|${merkleRoot}|${sealedBy}|${sealedAt}`);
  return {
    periodLabel,
    eventCount: events.length,
    chainValid: verification.valid,
    headHash: verification.headHash,
    merkleRoot,
    sealedBy,
    sealedAt,
    certificateHash,
  };
}

