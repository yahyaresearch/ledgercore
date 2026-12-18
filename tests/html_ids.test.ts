import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

test('html ids: every getElementById / #id selector in web/js exists in HTML or is created in JS', () => {
  const webDir = path.join(process.cwd(), 'web');
  const jsDir = path.join(webDir, 'js');

  const html =
    fs.readFileSync(path.join(webDir, 'index.html'), 'utf8') +
    fs.readFileSync(path.join(webDir, 'portal.html'), 'utf8');

  const htmlIds = new Set<string>();
  const idAttrRe = /\bid=["']([^"']+)["']/g;
  let m: RegExpExecArray | null;
  while ((m = idAttrRe.exec(html)) !== null) {
    htmlIds.add(m[1]);
  }

  const allJsFiles = fs.readdirSync(jsDir).filter((f) => f.endsWith('.js'));
  const combinedJs = allJsFiles.map((f) => fs.readFileSync(path.join(jsDir, f), 'utf8')).join('\n');

  const createdInJs = new Set<string>();
  while ((m = idAttrRe.exec(combinedJs)) !== null) {
    createdInJs.add(m[1]);
  }
  const assignIdRe = /\.id\s*=\s*['"]([^'"]+)['"]/g;
  while ((m = assignIdRe.exec(combinedJs)) !== null) {
    createdInJs.add(m[1]);
  }

  const usedRe = /(?:getElementById\(\s*['"]([^'"]+)['"]\s*\)|querySelector\(\s*['"]#([A-Za-z0-9_-]+)['"]\s*\))/g;
  for (const file of allJsFiles) {
    const src = fs.readFileSync(path.join(jsDir, file), 'utf8');
    while ((m = usedRe.exec(src)) !== null) {
      const id = m[1] || m[2];
      assert.ok(
        htmlIds.has(id) || createdInJs.has(id),
        `ID #${id} queried in web/js/${file} does not exist in HTML or JS templates`,
      );
    }
  }
});

