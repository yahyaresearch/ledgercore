import { randomUUID } from 'node:crypto';
import type { LedgerStorage } from './storage.ts';
import type {
  AccountBalance,
  AccountRecord,
  AccountType,
  JournalEntryRecord,
  JournalLineRecord,
  PostJournalInput,
} from './types.ts';

export class LedgerValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LedgerValidationError';
  }
}

export class ClosedFiscalPeriodError extends Error {
  constructor(periodKey: string) {
    super(`Fiscal period ${periodKey} is locked and cannot accept new or reversed entries`);
    this.name = 'ClosedFiscalPeriodError';
  }
}

/**
 * Derives YYYY-MM fiscal period key from an ISO calendar date (YYYY-MM-DD).
 */
export function extractPeriodKey(isoDate: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
    throw new LedgerValidationError(`Invalid ISO date format "${isoDate}"; expected YYYY-MM-DD`);
  }
  return isoDate.slice(0, 7);
}

/**
 * Core double-entry accounting service. Enforces chart-of-accounts integrity,
 * debit == credit balance invariants, fiscal period locks, and idempotent posting.
 */
export class LedgerService {
  private readonly storage: LedgerStorage;

  constructor(storage: LedgerStorage) {
    this.storage = storage;
  }

  public createAccount(params: {
    code: string;
    name: string;
    accountType: AccountType;
    currency?: string;
    actorId: string;
  }): AccountRecord {
    const normalizedCode = params.code.trim().toUpperCase();
    if (!normalizedCode) {
      throw new LedgerValidationError('Account code cannot be empty');
    }

    const account: AccountRecord = {
      id: randomUUID(),
      code: normalizedCode,
      name: params.name.trim(),
      accountType: params.accountType,
      currency: (params.currency ?? 'INR').toUpperCase(),
      isActive: true,
      createdAt: new Date().toISOString(),
    };

    this.storage.insertAccount(account, params.actorId);
    return account;
  }

  public postEntry(input: PostJournalInput): JournalEntryRecord {
    if (input.idempotencyKey) {
      const existing = this.storage.findJournalByIdempotencyKey(input.idempotencyKey);
      if (existing) {
        return existing;
      }
    }

    const periodKey = extractPeriodKey(input.entryDate);
    if (this.storage.getPeriodStatus(periodKey) === 'LOCKED') {
      throw new ClosedFiscalPeriodError(periodKey);
    }

    if (input.lines.length < 2) {
      throw new LedgerValidationError('A double-entry journal requires at least two lines');
    }

    let totalDebit = 0;
    let totalCredit = 0;
    const entryCurrency = input.currency.toUpperCase();

    for (const line of input.lines) {
      if (!Number.isSafeInteger(line.amountMinor) || line.amountMinor <= 0) {
        throw new LedgerValidationError(`Line amount must be a positive integer in minor units; got ${line.amountMinor}`);
      }

      const account = this.storage.getAccountById(line.accountId);
      if (!account) {
        throw new LedgerValidationError(`Unknown accountId: ${line.accountId}`);
      }
      if (!account.isActive) {
        throw new LedgerValidationError(`Cannot post to inactive account ${account.code}`);
      }
      if (account.currency !== entryCurrency) {
        throw new LedgerValidationError(
          `Currency mismatch on account ${account.code}: expected ${entryCurrency}, account is ${account.currency}`,
        );
      }

      if (line.side === 'DEBIT') {
        totalDebit += line.amountMinor;
      } else {
        totalCredit += line.amountMinor;
      }
    }

    // Core invariant: every posted entry must sum to zero net skew.
    if (totalDebit !== totalCredit) {
      throw new LedgerValidationError(
        `Unbalanced journal entry: debits (${totalDebit}) != credits (${totalCredit})`,
      );
    }

    const entryId = randomUUID();
    const lines: JournalLineRecord[] = input.lines.map((line) => ({
      id: randomUUID(),
      entryId,
      accountId: line.accountId,
      side: line.side,
      amountMinor: line.amountMinor,
      taxCode: line.taxCode,
      memo: line.memo,
    }));

    const record: JournalEntryRecord = {
      id: entryId,
      entryDate: input.entryDate,
      periodKey,
      reference: input.reference.trim(),
      description: input.description.trim(),
      currency: entryCurrency,
      status: 'POSTED',
      reversedById: null,
      idempotencyKey: input.idempotencyKey ?? null,
      createdBy: input.createdBy,
      createdAt: new Date().toISOString(),
      lines,
    };

    this.storage.transaction(() => {
      this.storage.saveJournalEntry(record, input.createdBy);
    });

    return record;
  }

  /**
   * Reverses an existing posted entry by generating a mirrored counter-entry rather
   * than deleting historical rows, preserving auditability across financial closes.
   */
  public reverseEntry(entryId: string, reversalDate: string, actorId: string, reason: string): JournalEntryRecord {
    const original = this.storage.getJournalEntry(entryId);
    if (!original) {
      throw new LedgerValidationError(`Journal entry ${entryId} not found`);
    }
    if (original.status === 'REVERSED') {
      throw new LedgerValidationError(`Journal entry ${entryId} is already reversed`);
    }

    const reversalPeriod = extractPeriodKey(reversalDate);
    if (this.storage.getPeriodStatus(reversalPeriod) === 'LOCKED') {
      throw new ClosedFiscalPeriodError(reversalPeriod);
    }

    const reversalId = randomUUID();
    const mirroredLines: JournalLineRecord[] = original.lines.map((line) => ({
      id: randomUUID(),
      entryId: reversalId,
      accountId: line.accountId,
      side: line.side === 'DEBIT' ? 'CREDIT' : 'DEBIT',
      amountMinor: line.amountMinor,
      taxCode: line.taxCode,
      memo: `Reversal of ${original.reference}: ${reason}`,
    }));

    const reversalEntry: JournalEntryRecord = {
      id: reversalId,
      entryDate: reversalDate,
      periodKey: reversalPeriod,
      reference: `REV-${original.reference}`,
      description: `Reversal (${reason}) of entry ${original.id}`,
      currency: original.currency,
      status: 'POSTED',
      reversedById: null,
      idempotencyKey: `rev:${original.id}`,
      createdBy: actorId,
      createdAt: new Date().toISOString(),
      lines: mirroredLines,
    };

    this.storage.transaction(() => {
      this.storage.saveJournalEntry(reversalEntry, actorId);
      this.storage.markJournalReversed(original.id, reversalId, actorId);
    });

    return reversalEntry;
  }

  public getAccountBalance(accountId: string): AccountBalance {
    const account = this.storage.getAccountById(accountId);
    if (!account) {
      throw new LedgerValidationError(`Unknown accountId: ${accountId}`);
    }

    const { debitTotalMinor, creditTotalMinor } = this.storage.getAccountLineTotals(accountId);
    // Normal balance convention: Assets & Expenses increase on Debit;
    // Liabilities, Equity & Revenue increase on Credit.
    const isDebitNormal = account.accountType === 'ASSET' || account.accountType === 'EXPENSE';
    const netBalanceMinor = isDebitNormal
      ? debitTotalMinor - creditTotalMinor
      : creditTotalMinor - debitTotalMinor;

    return {
      accountId: account.id,
      code: account.code,
      accountType: account.accountType,
      debitTotalMinor,
      creditTotalMinor,
      netBalanceMinor,
    };
  }

  /**
   * Computes a full trial balance across active accounts and verifies that total
   * debits equal total credits across the entire book.
   */
  public computeTrialBalance(): {
    accounts: AccountBalance[];
    totalDebitsMinor: number;
    totalCreditsMinor: number;
    isBalanced: boolean;
  } {
    const accounts = this.storage.listAccounts();
    const balances: AccountBalance[] = [];
    let totalDebitsMinor = 0;
    let totalCreditsMinor = 0;

    for (const acc of accounts) {
      const bal = this.getAccountBalance(acc.id);
      totalDebitsMinor += bal.debitTotalMinor;
      totalCreditsMinor += bal.creditTotalMinor;
      balances.push(bal);
    }

    return {
      accounts: balances,
      totalDebitsMinor,
      totalCreditsMinor,
      isBalanced: totalDebitsMinor === totalCreditsMinor,
    };
  }
}

