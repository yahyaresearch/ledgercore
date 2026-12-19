import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApplicationContext } from '../src/main.ts';
import {
  autoMatchHeaders,
  detectCsvDelimiter,
  detectCsvEncoding,
  ImportEngine,
  isValidEmail,
  isValidGstin,
  isValidIfsc,
  isValidIsoDate,
  isValidPan,
  isValidPhone,
  normalizeDateToIso,
  parseCsvRows,
  parseIndianAmountToMinor,
} from '../src/domain/import_engine.ts';

function withTempImport(fn: (eng: ImportEngine, db: ReturnType<ReturnType<typeof createApplicationContext>['storage']['getDatabase']>) => void) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-imp-'));
  const ctx = createApplicationContext(path.join(dir, 'imp.sqlite'), false);
  try {
    fn(new ImportEngine(ctx.storage.getDatabase()), ctx.storage.getDatabase());
  } finally {
    ctx.storage.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('01 isValidGstin accepts valid 15-char GSTIN and rejects bad format', () => {
  assert.equal(isValidGstin('29ABCDE1234F1Z5'), true);
  assert.equal(isValidGstin('INVALID'), false);
});

test('02 isValidPan accepts valid 10-char PAN', () => {
  assert.equal(isValidPan('ABCDE1234F'), true);
  assert.equal(isValidPan('12345ABCDE'), false);
});

test('03 isValidIfsc validates 11-char IFSC with 5th char 0', () => {
  assert.equal(isValidIfsc('HDFC0001234'), true);
  assert.equal(isValidIfsc('HDFC1001234'), false);
});

test('04 isValidPhone accepts formatted phone numbers', () => {
  assert.equal(isValidPhone('+91 98765-43210'), true);
  assert.equal(isValidPhone('12'), false);
});

test('05 isValidEmail validates standard email syntax', () => {
  assert.equal(isValidEmail('billing@acme.in'), true);
  assert.equal(isValidEmail('not-an-email'), false);
});

test('06 isValidIsoDate rejects Feb 30', () => {
  assert.equal(isValidIsoDate('2026-02-30'), false);
  assert.equal(isValidIsoDate('2026-12-18'), true);
});

test('07 normalizeDateToIso converts DD/MM/YYYY and DD-MM-YYYY', () => {
  assert.equal(normalizeDateToIso('18/12/2026'), '2026-12-18');
  assert.equal(normalizeDateToIso('05-04-2026'), '2026-04-05');
  assert.equal(normalizeDateToIso('31/02/2026'), null);
});

test('08 parseIndianAmountToMinor handles Indian grouping and decimals', () => {
  assert.equal(parseIndianAmountToMinor('1,23,456.78'), 12345678);
  assert.equal(parseIndianAmountToMinor('Rs. 50,000'), 5000000);
  assert.equal(parseIndianAmountToMinor('abc'), null);
});

test('09 detectCsvEncoding strips UTF-8 BOM cleanly', () => {
  const buf = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from('code,name\n1010,Cash')]);
  const res = detectCsvEncoding(buf);
  assert.equal(res.encoding, 'utf8-bom');
  assert.ok(res.text.startsWith('code,name'));
});

test('10 detectCsvDelimiter identifies semicolon, tab, and pipe delimiters', () => {
  assert.equal(detectCsvDelimiter('a;b;c\n1;2;3'), ';');
  assert.equal(detectCsvDelimiter('a\tb\tc\n1\t2\t3'), '\t');
  assert.equal(detectCsvDelimiter('a|b|c\n1|2|3'), '|');
});

test('11 parseCsvRows respects quoted commas and escaped double quotes', () => {
  const res = parseCsvRows('name,memo\n"Acme, Pvt ""Ltd""","Note 1"');
  assert.equal(res.rows[0][0], 'Acme, Pvt "Ltd"');
});

test('12 autoMatchHeaders maps common aliases for ACCOUNTS and CUSTOMERS', () => {
  const accMap = autoMatchHeaders('ACCOUNTS', ['gl_code', 'account_name', 'type']);
  assert.deepEqual(accMap, { code: 'gl_code', name: 'account_name', accountType: 'type' });
  const custMap = autoMatchHeaders('CUSTOMERS', ['Customer Name', 'GST No', 'Mail']);
  assert.equal(custMap.name, 'Customer Name');
  assert.equal(custMap.gstin, 'GST No');
});

test('13 previewImport validates accounts and emits structured error codes', () => {
  withTempImport((eng) => {
    const csv = 'code,name,accountType\n1050,Petty Cash,ASSET\n,Missing Code,BADTYPE';
    const pre = eng.previewImport('ACCOUNTS', csv);
    assert.equal(pre.validCount, 1);
    assert.equal(pre.errorCount, 1);
    assert.ok(pre.rows[1].errors.some((e) => e.code === 'REQ_MISSING'));
    assert.ok(pre.rows[1].errors.some((e) => e.code === 'BAD_ENUM'));
  });
});

test('14 previewImport validates CUSTOMERS GSTIN, PAN, IFSC, phone, email', () => {
  withTempImport((eng) => {
    const csv = 'name,email,phone,gstin,pan,ifsc\nBad Co,badmail,12,BADGST,BADPAN,BADIFSC';
    const pre = eng.previewImport('CUSTOMERS', csv, { name: 'name', email: 'email', phone: 'phone', gstin: 'gstin', pan: 'pan', ifsc: 'ifsc' });
    assert.equal(pre.rows[0].errors.length, 5);
  });
});

test('15 previewImport detects in-file duplicate keys', () => {
  withTempImport((eng) => {
    const csv = 'code,name,accountType\n1050,Cash 1,ASSET\n1050,Cash 2,ASSET';
    const pre = eng.previewImport('ACCOUNTS', csv);
    assert.equal(pre.duplicateCount, 1);
    assert.ok(pre.rows[1].errors.some((e) => e.code === 'DUPLICATE_IN_FILE'));
  });
});

test('16 previewImport detects in-DB duplicates when duplicatePolicy=FAIL', () => {
  withTempImport((eng) => {
    eng.commitImport('ACCOUNTS', 'a1.csv', 'code,name,accountType\n1050,Petty,ASSET', undefined, 'u1');
    const pre = eng.previewImport('ACCOUNTS', 'code,name,accountType\n1050,Petty,ASSET', undefined, { duplicatePolicy: 'FAIL' });
    assert.equal(pre.errorCount, 1);
    assert.ok(pre.rows[0].errors.some((e) => e.code === 'DUPLICATE_IN_DB'));
  });
});

test('17 commitImport duplicatePolicy=SKIP skips existing DB records', () => {
  withTempImport((eng) => {
    eng.commitImport('ACCOUNTS', 'a1.csv', 'code,name,accountType\n1050,Petty,ASSET', undefined, 'u1');
    const res = eng.commitImport('ACCOUNTS', 'a2.csv', 'code,name,accountType\n1050,Petty Updated,ASSET\n1060,Bank,ASSET', undefined, 'u1', { duplicatePolicy: 'SKIP' });
    assert.equal(res.importedCount, 1);
    assert.equal(res.skippedCount, 1);
  });
});

test('18 commitImport duplicatePolicy=UPDATE updates existing DB records', () => {
  withTempImport((eng, db) => {
    eng.commitImport('ACCOUNTS', 'a1.csv', 'code,name,accountType\n1050,Old Name,ASSET', undefined, 'u1');
    const res = eng.commitImport('ACCOUNTS', 'a2.csv', 'code,name,accountType\n1050,New Name,ASSET', undefined, 'u1', { duplicatePolicy: 'UPDATE' });
    assert.equal(res.updatedCount, 1);
    const row = db.prepare("SELECT name FROM accounts WHERE code = '1050'").get() as { name: string };
    assert.equal(row.name, 'New Name');
  });
});

test('19 commitImport imports ITEMS with valuationMethod and reorderLevel', () => {
  withTempImport((eng, db) => {
    const csv = 'sku,name,hsnCode,unit,valuationMethod,reorderLevel\nSKU1,Paper,4802,BOX,WEIGHTED_AVG,5';
    const res = eng.commitImport('ITEMS', 'items.csv', csv, undefined, 'u1');
    assert.equal(res.importedCount, 1);
    const row = db.prepare("SELECT valuation_method, reorder_level FROM items WHERE sku = 'SKU1'").get() as { valuation_method: string; reorder_level: number };
    assert.equal(row.valuation_method, 'WEIGHTED_AVG');
    assert.equal(row.reorder_level, 5);
  });
});

test('20 commitImport imports EMPLOYEES and creates salary structures', () => {
  withTempImport((eng, db) => {
    const csv = 'empCode,fullName,department,stateCode,basicMinor,hraMinor\nE101,Asha Rao,Finance,KA,3000000,1000000';
    const res = eng.commitImport('EMPLOYEES', 'emp.csv', csv, undefined, 'u1');
    assert.equal(res.importedCount, 1);
    const cnt = db.prepare('SELECT COUNT(*) AS c FROM salary_structures').get() as { c: number };
    assert.equal(cnt.c, 1);
  });
});

test('21 commitImport imports CUSTOMERS and VENDORS into contacts table', () => {
  withTempImport((eng, db) => {
    eng.commitImport('CUSTOMERS', 'c.csv', 'name,email,gstin\nAcme Cust,c@acme.in,29ABCDE1234F1Z5', undefined, 'u1');
    eng.commitImport('VENDORS', 'v.csv', 'name,email\nAcme Vend,v@acme.in', undefined, 'u1');
    const cCount = (db.prepare("SELECT COUNT(*) AS c FROM contacts WHERE kind = 'CUSTOMER'").get() as { c: number }).c;
    const vCount = (db.prepare("SELECT COUNT(*) AS c FROM contacts WHERE kind = 'VENDOR'").get() as { c: number }).c;
    assert.equal(cCount, 1);
    assert.equal(vCount, 1);
  });
});

test('22 commitImport imports BANK_STATEMENTS with DD/MM/YYYY normalization', () => {
  withTempImport((eng, db) => {
    const csv = 'txnDate,amountMinor,direction,rawReference,counterparty\n15/12/2026,50000,INFLOW,UTR123,Customer A';
    const res = eng.commitImport('BANK_STATEMENTS', 'bank.csv', csv, undefined, 'u1');
    assert.equal(res.importedCount, 1);
    const row = db.prepare("SELECT txn_date FROM bank_transactions WHERE raw_reference = 'UTR123'").get() as { txn_date: string };
    assert.equal(row.txn_date, '2026-12-15');
  });
});

test('23 previewImport rejects unbalanced JOURNALS group by reference', () => {
  withTempImport((eng) => {
    const csv = 'reference,entryDate,accountCode,side,amountMinor\nJ1,2026-12-01,1010,DEBIT,5000\nJ1,2026-12-01,4010,CREDIT,4000';
    const pre = eng.previewImport('JOURNALS', csv);
    assert.equal(pre.validCount, 0);
    assert.ok(pre.rows[0].errors.some((e) => e.code === 'UNBALANCED_JOURNAL'));
  });
});

test('24 commitImport commits balanced JOURNALS atomically', () => {
  withTempImport((eng, db) => {
    eng.commitImport('ACCOUNTS', 'a.csv', 'code,name,accountType\n1010,Cash,ASSET\n4010,Sales,REVENUE', undefined, 'u1');
    const csv = 'reference,entryDate,description,accountCode,side,amountMinor\nJ1,2026-12-01,Sale,1010,DEBIT,5000\nJ1,2026-12-01,Sale,4010,CREDIT,5000';
    const res = eng.commitImport('JOURNALS', 'j.csv', csv, undefined, 'u1');
    assert.equal(res.importedCount, 2);
    assert.equal((db.prepare('SELECT COUNT(*) AS c FROM journal_entries').get() as { c: number }).c, 1);
  });
});

test('25 commitImport imports OPENING_BALANCES for existing account', () => {
  withTempImport((eng) => {
    eng.commitImport('ACCOUNTS', 'a.csv', 'code,name,accountType\n1010,Cash,ASSET', undefined, 'u1');
    const res = eng.commitImport('OPENING_BALANCES', 'ob.csv', 'accountCode,side,amountMinor,entryDate\n1010,DEBIT,100000,2026-04-01', undefined, 'u1');
    assert.equal(res.importedCount, 1);
  });
});

test('26 errorCsv formats failing rows with error codes for download', () => {
  withTempImport((eng) => {
    const pre = eng.previewImport('CUSTOMERS', 'name,email\nBad,invalidemail', { name: 'name', email: 'email' });
    assert.ok(pre.errorCsv.includes('BAD_EMAIL'));
  });
});

test('27 listImportHistory returns committed import jobs', () => {
  withTempImport((eng) => {
    eng.commitImport('ACCOUNTS', 'acc.csv', 'code,name,accountType\n1010,Cash,ASSET', undefined, 'u1');
    const hist = eng.listImportHistory();
    assert.equal(hist.length, 1);
    assert.equal(hist[0].filename, 'acc.csv');
  });
});

test('28 undoImport deletes imported accounts cleanly and marks job UNDONE', () => {
  withTempImport((eng, db) => {
    const res = eng.commitImport('ACCOUNTS', 'acc.csv', 'code,name,accountType\n1010,Cash,ASSET\n1020,Bank,ASSET', undefined, 'u1');
    const undo = eng.undoImport(res.jobId);
    assert.equal(undo.deletedCount, 2);
    assert.equal((db.prepare('SELECT COUNT(*) AS c FROM accounts').get() as { c: number }).c, 0);
    assert.equal(eng.listImportHistory()[0].status, 'UNDONE');
  });
});

test('29 undoImport twice throws already undone error', () => {
  withTempImport((eng) => {
    const res = eng.commitImport('ACCOUNTS', 'acc.csv', 'code,name,accountType\n1010,Cash,ASSET', undefined, 'u1');
    eng.undoImport(res.jobId);
    assert.throws(() => eng.undoImport(res.jobId), /already undone/);
  });
});

test('30 undoImport on EMPLOYEES also removes child salary_structures', () => {
  withTempImport((eng, db) => {
    const res = eng.commitImport('EMPLOYEES', 'emp.csv', 'empCode,fullName,basicMinor\nE1,Dev,100000', undefined, 'u1');
    eng.undoImport(res.jobId);
    assert.equal((db.prepare('SELECT COUNT(*) AS c FROM salary_structures').get() as { c: number }).c, 0);
  });
});

test('31 undoImport on JOURNALS removes child journal_lines', () => {
  withTempImport((eng, db) => {
    eng.commitImport('ACCOUNTS', 'a.csv', 'code,name,accountType\n1010,Cash,ASSET\n4010,Sales,REVENUE', undefined, 'u1');
    const res = eng.commitImport('JOURNALS', 'j.csv', 'reference,entryDate,accountCode,side,amountMinor\nJ1,2026-12-01,1010,DEBIT,5000\nJ1,2026-12-01,4010,CREDIT,5000', undefined, 'u1');
    eng.undoImport(res.jobId);
    assert.equal((db.prepare('SELECT COUNT(*) AS c FROM journal_lines').get() as { c: number }).c, 0);
  });
});

test('32 semicolon-delimited CSV is parsed automatically without passing delimiter', () => {
  withTempImport((eng) => {
    const pre = eng.previewImport('ACCOUNTS', 'code;name;accountType\n1010;Cash;ASSET');
    assert.equal(pre.delimiter, ';');
    assert.equal(pre.validCount, 1);
  });
});

test('33 tab-delimited CSV is parsed automatically', () => {
  withTempImport((eng) => {
    const pre = eng.previewImport('ACCOUNTS', 'code\tname\taccountType\n1010\tCash\tASSET');
    assert.equal(pre.delimiter, '\t');
    assert.equal(pre.validCount, 1);
  });
});

test('34 Indian decimal formatting parses cleanly when amountAlreadyMinor=false', () => {
  withTempImport((eng) => {
    const pre = eng.previewImport('EMPLOYEES', 'empCode,fullName,basicMinor\nE1,Ram,"1,25,000.50"', undefined, { amountAlreadyMinor: false });
    assert.equal(pre.validCount, 1);
  });
});

test('35 ITEMS valuationMethod validation catches unknown method', () => {
  withTempImport((eng) => {
    const pre = eng.previewImport('ITEMS', 'sku,name,valuationMethod\nS1,Item,LIFO');
    assert.equal(pre.errorCount, 1);
  });
});

test('36 BANK_STATEMENTS direction validation catches invalid direction', () => {
  withTempImport((eng) => {
    const pre = eng.previewImport('BANK_STATEMENTS', 'txnDate,amountMinor,direction\n2026-12-01,1000,TRANSFER');
    assert.equal(pre.errorCount, 1);
  });
});

test('37 undoImport throws for unknown jobId', () => {
  withTempImport((eng) => {
    assert.throws(() => eng.undoImport('missing-job'), /not found/);
  });
});

test('38 empty CSV yields 0 rows cleanly', () => {
  withTempImport((eng) => {
    const pre = eng.previewImport('ACCOUNTS', '');
    assert.equal(pre.totalRows, 0);
    assert.equal(pre.validCount, 0);
  });
});

test('39 explicit mapping overrides autoMatchHeaders', () => {
  withTempImport((eng) => {
    const pre = eng.previewImport('ACCOUNTS', 'colA,colB\n1010,Cash', { code: 'colA', name: 'colB' });
    assert.equal(pre.validCount, 1);
  });
});

test('40 atomic rollback on mid-import error leaves 0 rows inserted', () => {
  withTempImport((eng, db) => {
    const csv = 'accountCode,side,amountMinor,entryDate\nNONEXISTENT,DEBIT,1000,2026-12-01';
    assert.throws(() => eng.commitImport('OPENING_BALANCES', 'bad.csv', csv, undefined, 'u1'));
    assert.equal((db.prepare('SELECT COUNT(*) AS c FROM import_jobs').get() as { c: number }).c, 0);
  });
});
