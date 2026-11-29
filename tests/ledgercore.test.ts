import assert from 'node:assert/strict';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { ClosedFiscalPeriodError, LedgerService, LedgerValidationError } from '../src/ledger.ts';
import { BankReconciliationEngine, parseBankStatementCsv } from '../src/reconcile.ts';
import { LedgerStorage } from '../src/storage.ts';
import { calculateInvoiceTaxes, roundHalfEven } from '../src/tax.ts';

const MIGRATION_PATH = join(import.meta.dirname, '..', 'migrations', '001_init.sql');

describe('ledgercore double-entry, tax & reconciliation engine', () => {
  let storage: LedgerStorage;
  let ledger: LedgerService;

  beforeEach(() => {
    storage = new LedgerStorage(':memory:');
    storage.runMigration(MIGRATION_PATH);
    ledger = new LedgerService(storage);
  });

  afterEach(() => {
    storage.close();
  });

  it('posts balanced journal entries, persists audit records, and honors idempotency', () => {
    const bank = ledger.createAccount({ code: '1010', name: 'HDFC Operating', accountType: 'ASSET', actorId: 'cfo-1' });
    const revenue = ledger.createAccount({ code: '4010', name: 'SaaS Revenue', accountType: 'REVENUE', actorId: 'cfo-1' });
    const taxLiability = ledger.createAccount({
      code: '2110',
      name: 'Output GST Payable',
      accountType: 'LIABILITY',
      actorId: 'cfo-1',
    });

    const firstPost = ledger.postEntry({
      entryDate: '2026-10-14',
      reference: 'INV-2026-001',
      description: 'Annual enterprise subscription payment',
      currency: 'INR',
      createdBy: 'billing-worker',
      idempotencyKey: 'idem-inv-001',
      lines: [
        { accountId: bank.id, side: 'DEBIT', amountMinor: 118000 },
        { accountId: revenue.id, side: 'CREDIT', amountMinor: 100000 },
        { accountId: taxLiability.id, side: 'CREDIT', amountMinor: 18000, taxCode: 'GST18' },
      ],
    });

    // Replaying the same idempotency key must return the original record without duplicating balances.
    const replayPost = ledger.postEntry({
      entryDate: '2026-10-14',
      reference: 'INV-2026-001',
      description: 'Annual enterprise subscription payment',
      currency: 'INR',
      createdBy: 'billing-worker',
      idempotencyKey: 'idem-inv-001',
      lines: [
        { accountId: bank.id, side: 'DEBIT', amountMinor: 118000 },
        { accountId: revenue.id, side: 'CREDIT', amountMinor: 100000 },
        { accountId: taxLiability.id, side: 'CREDIT', amountMinor: 18000 },
      ],
    });

    assert.equal(replayPost.id, firstPost.id);
    assert.equal(ledger.getAccountBalance(bank.id).netBalanceMinor, 118000);
    assert.equal(ledger.getAccountBalance(revenue.id).netBalanceMinor, 100000);
    assert.equal(ledger.getAccountBalance(taxLiability.id).netBalanceMinor, 18000);

    const trial = ledger.computeTrialBalance();
    assert.equal(trial.isBalanced, true);
    assert.equal(trial.totalDebitsMinor, 118000);
    assert.equal(trial.totalCreditsMinor, 118000);

    const auditLogs = storage.getAuditTrail('JOURNAL_ENTRY', firstPost.id);
    assert.equal(auditLogs.length, 1);
    assert.equal(auditLogs[0].action, 'POST');
    assert.match(auditLogs[0].checksumSha256, /^[a-f0-9]{64}$/);
  });

  it('rejects unbalanced journals and posts zero partial rows on rollback', () => {
    const cash = ledger.createAccount({ code: '1001', name: 'Petty Cash', accountType: 'ASSET', actorId: 'admin' });
    const expense = ledger.createAccount({ code: '5010', name: 'Office Supplies', accountType: 'EXPENSE', actorId: 'admin' });

    assert.throws(
      () =>
        ledger.postEntry({
          entryDate: '2026-10-15',
          reference: 'EXP-100',
          description: 'Mismatched receipt',
          currency: 'INR',
          createdBy: 'clerk-1',
          lines: [
            { accountId: expense.id, side: 'DEBIT', amountMinor: 5000 },
            { accountId: cash.id, side: 'CREDIT', amountMinor: 4999 },
          ],
        }),
      LedgerValidationError,
    );

    assert.equal(ledger.getAccountBalance(cash.id).netBalanceMinor, 0);
    assert.equal(ledger.getAccountBalance(expense.id).netBalanceMinor, 0);
  });

  it('reverses entries via counter-posting and enforces fiscal period locks', () => {
    const ar = ledger.createAccount({ code: '1200', name: 'Accounts Receivable', accountType: 'ASSET', actorId: 'admin' });
    const rev = ledger.createAccount({ code: '4000', name: 'Consulting', accountType: 'REVENUE', actorId: 'admin' });

    const original = ledger.postEntry({
      entryDate: '2026-09-20',
      reference: 'INV-900',
      description: 'Consulting retainer',
      currency: 'INR',
      createdBy: 'acct-1',
      lines: [
        { accountId: ar.id, side: 'DEBIT', amountMinor: 50000 },
        { accountId: rev.id, side: 'CREDIT', amountMinor: 50000 },
      ],
    });

    const reversal = ledger.reverseEntry(original.id, '2026-09-22', 'controller-1', 'Duplicate billing');
    assert.equal(reversal.lines.length, 2);
    assert.equal(ledger.getAccountBalance(ar.id).netBalanceMinor, 0);
    assert.equal(ledger.getAccountBalance(rev.id).netBalanceMinor, 0);

    const updatedOriginal = storage.getJournalEntry(original.id);
    assert.equal(updatedOriginal?.status, 'REVERSED');
    assert.equal(updatedOriginal?.reversedById, reversal.id);

    storage.lockFiscalPeriod('2026-09', 'cfo-1', '2026-10-05T10:00:00Z');
    assert.throws(
      () =>
        ledger.postEntry({
          entryDate: '2026-09-28',
          reference: 'INV-LATE',
          description: 'Backdated entry attempt',
          currency: 'INR',
          createdBy: 'acct-1',
          lines: [
            { accountId: ar.id, side: 'DEBIT', amountMinor: 1000 },
            { accountId: rev.id, side: 'CREDIT', amountMinor: 1000 },
          ],
        }),
      ClosedFiscalPeriodError,
    );
  });

  it('computes intra-state CGST/SGST, tax-inclusive extraction, and reverse charge totals', () => {
    assert.equal(roundHalfEven(2.5), 2);
    assert.equal(roundHalfEven(3.5), 4);

    // Intra-state tax-exclusive with 10% discount and odd 1-paisa tax split
    const exclusive = calculateInvoiceTaxes({
      currency: 'INR',
      supplyType: 'INTRA_STATE',
      taxInclusive: false,
      reverseCharge: false,
      items: [
        {
          sku: 'SVC-AUDIT',
          description: 'Compliance Audit',
          quantity: 1,
          unitPriceMinor: 1001,
          discountPercent: 0,
          taxRateBps: 500, // 5% of 1001 = 50.05 -> 50 -> CGST 25 + SGST 25
          hsnCode: '998231',
        },
        {
          sku: 'SVC-RET',
          description: 'Advisory',
          quantity: 1,
          unitPriceMinor: 1000,
          discountPercent: 10, // net 900; 18% of 900 = 162 -> 81 + 81
          taxRateBps: 1800,
          hsnCode: '998311',
        },
      ],
    });

    assert.equal(exclusive.subtotalTaxableMinor, 1901);
    assert.equal(exclusive.totalCgstMinor, 106);
    assert.equal(exclusive.totalSgstMinor, 106);
    assert.equal(exclusive.totalIgstMinor, 0);
    assert.equal(exclusive.grandTotalMinor, 2113);

    // Tax-inclusive MRP calculation: 11800 at 18% GST -> 10000 taxable + 1800 IGST
    const inclusiveReverse = calculateInvoiceTaxes({
      currency: 'INR',
      supplyType: 'INTER_STATE',
      taxInclusive: true,
      reverseCharge: true,
      items: [
        {
          sku: 'LEGAL-FEE',
          description: 'Legal Counsel',
          quantity: 1,
          unitPriceMinor: 11800,
          taxRateBps: 1800,
          hsnCode: '998211',
        },
      ],
    });

    assert.equal(inclusiveReverse.subtotalTaxableMinor, 10000);
    assert.equal(inclusiveReverse.totalIgstMinor, 1800);
    assert.equal(inclusiveReverse.grandTotalMinor, 11800);
    // Recipient settles only the base taxable amount directly; tax is remitted under RCM.
    assert.equal(inclusiveReverse.payableByRecipientMinor, 10000);
  });

  it('parses bank CSV statements and reconciles matching ledger entries with confidence scores', () => {
    const bank = ledger.createAccount({ code: '1020', name: 'ICICI Current', accountType: 'ASSET', actorId: 'cfo' });
    const ar = ledger.createAccount({ code: '1201', name: 'Enterprise AR', accountType: 'ASSET', actorId: 'cfo' });
    const vendor = ledger.createAccount({ code: '2010', name: 'AWS Cloud AP', accountType: 'LIABILITY', actorId: 'cfo' });

    const receiptEntry = ledger.postEntry({
      entryDate: '2026-11-02',
      reference: 'UTR-994812-ACME',
      description: 'Settlement from Acme Corp invoice 44',
      currency: 'INR',
      createdBy: 'treasury',
      lines: [
        { accountId: bank.id, side: 'DEBIT', amountMinor: 250000 },
        { accountId: ar.id, side: 'CREDIT', amountMinor: 250000 },
      ],
    });

    const payoutEntry = ledger.postEntry({
      entryDate: '2026-11-04',
      reference: 'NEFT-AWS-NOV',
      description: 'Cloud infrastructure payout AWS',
      currency: 'INR',
      createdBy: 'treasury',
      lines: [
        { accountId: vendor.id, side: 'DEBIT', amountMinor: 84500 },
        { accountId: bank.id, side: 'CREDIT', amountMinor: 84500 },
      ],
    });

    const csv = [
      'txn_date,amount_minor,direction,raw_reference,counterparty',
      '2026-11-03,250000,INFLOW,UTR 994812 ACME,ACME CORP PVT LTD',
      '2026-11-05,84500,OUTFLOW,NEFT AWS NOV,AMAZON WEB SERVICES',
      '2026-11-06,12000,OUTFLOW,UNTRACKED FEE,BANK CHARGES',
    ].join('\n');

    const rows = parseBankStatementCsv(csv, bank.id);
    assert.equal(rows.length, 3);
    for (const row of rows) {
      storage.insertBankTransaction(row, '2026-11-07T08:00:00Z', 'bank-sync');
    }

    const reconciler = new BankReconciliationEngine(storage);
    const matches = reconciler.reconcileBankAccount({
      bankAccountId: bank.id,
      actorId: 'treasury-bot',
    });

    assert.equal(matches.length, 2);
    assert.equal(matches[0].journalEntryId, receiptEntry.id);
    assert.equal(matches[1].journalEntryId, payoutEntry.id);
    assert.ok(matches[0].confidence >= 0.8);

    const remainingUnmatched = storage.listUnreconciledBankTransactions(bank.id);
    assert.equal(remainingUnmatched.length, 1);
    assert.equal(remainingUnmatched[0].rawReference, 'UNTRACKED FEE');
  });
});

