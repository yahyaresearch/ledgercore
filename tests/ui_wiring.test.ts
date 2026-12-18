import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

test('UI wiring: every route in routes.js is handled in app.js and i18n locales match en.json', () => {
  const routesSrc = fs.readFileSync(path.join(process.cwd(), 'web', 'js', 'routes.js'), 'utf8');
  const appSrc = fs.readFileSync(path.join(process.cwd(), 'web', 'js', 'app.js'), 'utf8');

  const pathRe = /path:\s*'([^']+)'/g;
  let m: RegExpExecArray | null;
  const routes: string[] = [];
  while ((m = pathRe.exec(routesSrc)) !== null) {
    routes.push(m[1]);
  }
  assert.ok(routes.length >= 25, 'Expected >=25 routes in routes.js');

  for (const r of routes) {
    assert.ok(appSrc.includes(`'${r}'`), `Route '${r}' in routes.js is not handled in app.js`);
  }

  const en = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'web', 'i18n', 'en.json'), 'utf8')) as Record<string, string>;
  const hi = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'web', 'i18n', 'hi.json'), 'utf8')) as Record<string, string>;
  const mr = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'web', 'i18n', 'mr.json'), 'utf8')) as Record<string, string>;
  for (const k of Object.keys(en)) {
    assert.ok(k in hi, `Missing ${k} in hi.json`);
    assert.ok(k in mr, `Missing ${k} in mr.json`);
  }
});

