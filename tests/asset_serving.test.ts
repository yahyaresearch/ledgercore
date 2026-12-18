import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startLedgerServer } from '../src/main.ts';

function extractAssetPaths(html: string): string[] {
  const paths = new Set<string>();
  const re = /(?:href|src)=["'](\/[^"']+)["']/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null) {
    paths.add(m[1]);
  }
  return [...paths];
}

function expectedContentType(p: string): string {
  if (p.endsWith('.css')) return 'text/css';
  if (p.endsWith('.js')) return 'application/javascript';
  if (p.endsWith('.svg')) return 'image/svg+xml';
  if (p.endsWith('.html')) return 'text/html';
  return '';
}

test('asset serving: all HTML-referenced assets load 200 without auth', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-assets-'));
  const app = await startLedgerServer({ port: 0, dbPath: path.join(dir, 'test.sqlite') });
  const base = `http://127.0.0.1:${app.port}`;
  try {
    const htmlFiles = ['index.html', 'portal.html'];
    for (const file of htmlFiles) {
      const html = fs.readFileSync(path.join(process.cwd(), 'web', file), 'utf8');
      const assets = extractAssetPaths(html);
      for (const asset of assets) {
        const res = await fetch(`${base}${asset}`);
        assert.equal(res.status, 200, `Expected 200 for ${asset} referenced in ${file}`);
        const ct = res.headers.get('content-type') ?? '';
        const expected = expectedContentType(asset);
        if (expected) {
          assert.ok(ct.includes(expected), `Expected ${expected} for ${asset}, got ${ct}`);
        }
      }
    }
  } finally {
    await app.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

