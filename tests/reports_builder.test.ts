import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApplicationContext } from '../src/main.ts';
import { ReportBuilderService } from '../src/domain/report_builder.ts';
import { ExtendedReportsService, REPORT_CATALOG } from '../src/domain/reports/extended_reports.ts';

test('ExtendedReportsService & ReportBuilderService: catalog, custom whitelisted query, and snapshots', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-rep-'));
  const ctx = createApplicationContext(path.join(dir, 'rep.sqlite'), false);
  try {
    const db = ctx.storage.getDatabase();
    const ext = new ExtendedReportsService(db);
    for (const def of REPORT_CATALOG) {
      const out = ext.runReport(def.key);
      assert.ok(Array.isArray(out.headers));
      assert.ok(Array.isArray(out.rows));
    }

    const builder = new ReportBuilderService(db);
    const custom = builder.runCustomQuery('accounts', ['code', 'name', 'INVALID_COL']);
    assert.deepEqual(custom.columns, ['code', 'name']);
    assert.throws(() => builder.runCustomQuery('users', ['password_hash']), /Unsupported/);

    const saved = builder.saveReport('Account List', 'accounts', ['code', 'name'], 'u1');
    assert.ok(saved.id);
    const snap = builder.saveSnapshot('day-book', 'Day Book', [], 'u1');
    assert.ok(snap.id);
  } finally {
    ctx.storage.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

