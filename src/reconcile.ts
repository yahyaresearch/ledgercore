import { randomUUID } from 'node:crypto';
import type { LedgerStorage } from './storage.ts';
import type { BankStatementRow, JournalEntryRecord, ReconciliationMatch } from './types.ts';

function daysBetweenIso(a: string, b: string): number {
  const msPerDay = 86_400_000;
  const t1 = Date.parse(`${a}T00:00:00Z`);
  const t2 = Date.parse(`${b}T00:00:00Z`);
  return Math.abs(Math.round((t1 - t2) / msPerDay));
}

function normalizeTokenSet(raw: string): Set<string> {
  const tokens = raw
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter((t) => t.length >= 3);
  return new Set(tokens);
}

function tokenOverlapRatio(a: string, b: string): number {
  const setA = normalizeTokenSet(a);
  const setB = normalizeTokenSet(b);
  if (setA.size === 0 || setB.size === 0) {
    return 0;
  }
  let matches = 0;
  for (const token of setA) {
    if (setB.has(token)) {
      matches += 1;
    }
  }
  return matches / Math.max(setA.size, setB.size);
}

/**
 * Parses a bank CSV feed into normalized statement rows. Expects header:
 * `txn_date,amount_minor,direction,raw_reference,counterparty`
 */
export function parseBankStatementCsv(csvText: string, bankAccountId: string): BankStatementRow[] {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length <= 1) {
    return [];
  }

  const rows: BankStatementRow[] = [];
  for (let i = 1; i < lines.length; i += 1) {
    const parts = lines[i].split(',').map((p) => p.trim());
    if (parts.length < 5) {
      throw new Error(`Malformed bank CSV row at line ${i + 1}`);
    }
    const [txnDate, amountStr, directionRaw, rawReference, counterparty] = parts;
    const amountMinor = Number(amountStr);
    if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
      throw new Error(`Invalid minor amount "${amountStr}" at line ${i + 1}`);
    }
    if (directionRaw !== 'INFLOW' && directionRaw !== 'OUTFLOW') {
      throw new Error(`Invalid direction "${directionRaw}" at line ${i + 1}`);
    }
    rows.push({
      id: randomUUID(),
      bankAccountId,
      txnDate,
      amountMinor,
      direction: directionRaw,
      rawReference,
      counterparty,
    });
  }

  return rows;
}

/**
 * Matches imported bank statement rows against unreconciled ledger entries touching
 * the same bank account using amount equality, settlement date window, and reference
 * token similarity.
 */
export class BankReconciliationEngine {
  private readonly storage: LedgerStorage;

  constructor(storage: LedgerStorage) {
    this.storage = storage;
  }

  public reconcileBankAccount(params: {
    bankAccountId: string;
    actorId: string;
    maxDateWindowDays?: number;
    minConfidence?: number;
  }): ReconciliationMatch[] {
    const maxWindow = params.maxDateWindowDays ?? 5;
    const minConfidence = params.minConfidence ?? 0.7;

    const pendingBankRows = this.storage.listUnreconciledBankTransactions(params.bankAccountId);
    const ledgerEntries = this.storage.listJournalEntriesByAccount(params.bankAccountId);
    const claimedEntryIds = new Set<string>();
    const matches: ReconciliationMatch[] = [];

    for (const txn of pendingBankRows) {
      let bestEntry: JournalEntryRecord | null = null;
      let bestScore = 0;
      let bestReason = '';

      for (const entry of ledgerEntries) {
        if (entry.status === 'REVERSED' || claimedEntryIds.has(entry.id)) {
          continue;
        }

        // Bank asset account increases on DEBIT (INFLOW) and decreases on CREDIT (OUTFLOW).
        const expectedSide = txn.direction === 'INFLOW' ? 'DEBIT' : 'CREDIT';
        const bankLine = entry.lines.find(
          (l) => l.accountId === params.bankAccountId && l.side === expectedSide,
        );
        if (!bankLine || bankLine.amountMinor !== txn.amountMinor) {
          continue;
        }

        const dayDelta = daysBetweenIso(txn.txnDate, entry.entryDate);
        if (dayDelta > maxWindow) {
          continue;
        }

        const dateScore = 1 - dayDelta / (maxWindow + 1);
        const refScore = Math.max(
          tokenOverlapRatio(txn.rawReference, entry.reference),
          tokenOverlapRatio(`${txn.rawReference} ${txn.counterparty}`, entry.description),
        );

        // Exact amount + matching direction provides baseline 0.55 confidence;
        // date proximity and reference similarity contribute the remaining 0.45.
        const confidence = Number((0.55 + dateScore * 0.25 + refScore * 0.2).toFixed(4));
        if (confidence > bestScore && confidence >= minConfidence) {
          bestScore = confidence;
          bestEntry = entry;
          bestReason = `amount=${txn.amountMinor}, dayDelta=${dayDelta}, refScore=${refScore.toFixed(2)}`;
        }
      }

      if (bestEntry) {
        claimedEntryIds.add(bestEntry.id);
        this.storage.markBankTransactionReconciled(txn.id, bestEntry.id, bestScore, params.actorId);
        matches.push({
          bankTxnId: txn.id,
          journalEntryId: bestEntry.id,
          confidence: bestScore,
          matchReason: bestReason,
        });
      }
    }

    return matches;
  }
}

