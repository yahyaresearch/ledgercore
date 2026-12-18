import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApplicationContext } from '../src/main.ts';
import { ImportEngine } from '../src/domain/import_engine.ts';

test('ImportEngine: previews validation errors and commits valid accounts in one transaction', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-imp-'));
  const ctx = createApplicationContext(path.join(dir, 'imp.sqlite'), false);
  try {
    const eng = new ImportEngine(ctx.storage.getDatabase());
    const csv = 'code,name,accountType\n1050,Petty Cash,ASSET\n,Missing Code,ASSET';
    const preview = eng.previewImport('ACCOUNTS', csv, { code: 'code', name: 'name', accountType: 'accountType' });
    assert.equal(preview.totalRows, 2);
    assert.equal(preview.validCount, 1);
    assert.equal(preview.errorCount, 1);

    const committed = eng.commitImport('ACCOUNTS', 'accounts.csv', csv, { code: 'code', name: 'name', accountType: 'accountType' }, 'u1');
    assert.equal(committed.importedCount, 1);
    assert.equal(committed.errorCount, 1);
  } finally {
    ctx.storage.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

