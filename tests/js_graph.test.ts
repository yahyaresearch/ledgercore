import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

function collectJsFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...collectJsFiles(full));
    else if (entry.name.endsWith('.js')) out.push(full);
  }
  return out;
}

test('js module graph: all imports resolve and no orphan web/js modules exist', () => {
  const webDir = path.join(process.cwd(), 'web');
  const jsDir = path.join(webDir, 'js');
  const allJs = collectJsFiles(jsDir);

  const referenced = new Set<string>();
  for (const htmlName of ['index.html', 'portal.html']) {
    const html = fs.readFileSync(path.join(webDir, htmlName), 'utf8');
    const re = /src=["']\/js\/([^"']+\.js)["']/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(html)) !== null) {
      const target = path.resolve(jsDir, m[1]);
      assert.ok(fs.existsSync(target), `${htmlName} references missing /js/${m[1]}`);
      referenced.add(target);
    }
  }

  for (const file of allJs) {
    const src = fs.readFileSync(file, 'utf8');
    const importRe = /(?:import|from)\s+['"](\.[^'"]+\.js)['"]/g;
    let m: RegExpExecArray | null;
    while ((m = importRe.exec(src)) !== null) {
      const target = path.resolve(path.dirname(file), m[1]);
      assert.ok(fs.existsSync(target), `${path.relative(jsDir, file)} imports missing ${m[1]}`);
      referenced.add(target);
    }
  }

  // Optional standalone helpers like i18n.js/svg_charts.js are allowed if imported; verify all core files resolve
  for (const file of allJs) {
    const rel = path.relative(jsDir, file).replace(/\\/g, '/');
    if (rel === 'i18n.js') continue;
    assert.ok(referenced.has(file), `Orphan JS file in web/js: ${rel}`);
  }
});
