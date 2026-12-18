import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { startLedgerServer } from '../src/main.ts';

const CHROME_CANDIDATES = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
];

function findBrowserExecutable() {
  for (const p of CHROME_CANDIDATES) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error('No Chromium/Edge executable found for headless smoke test');
}

async function run() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-smoke-'));
  const app = await startLedgerServer({ port: 0, dbPath: path.join(tmpDir, 'smoke.sqlite') });
  const baseUrl = `http://127.0.0.1:${app.port}`;
  const browser = await chromium.launch({ executablePath: findBrowserExecutable(), headless: true });

  const consoleErrors = [];
  const failedRequests = [];

  try {
    const context = await browser.newContext();
    const page = await context.newPage();
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => consoleErrors.push(err.message));
    page.on('response', (res) => {
      if (res.status() >= 400) failedRequests.push(`${res.status()} ${res.url()}`);
    });

    await page.goto(baseUrl, { waitUntil: 'networkidle' });
    await page.waitForSelector('#setupForm');

    await page.fill('input[name="businessName"]', 'Smoke Ledger Co');
    await page.fill('input[name="ownerName"]', 'Admin User');
    await page.click('#wizardNextBtn');

    await page.fill('input[name="email"]', 'admin@smoke.test');
    await page.fill('input[name="password"]', 'SmokePass123!');
    await page.fill('input[name="confirmPassword"]', 'SmokePass123!');
    await page.click('#wizardNextBtn');

    await page.click('#wizardNextBtn');
    await page.click('#wizardNextBtn');

    await page.waitForSelector('.nav-tab[data-section="overview"]');

    const navSections = await page.$$eval('.nav-tab[data-section]', (els) =>
      els.filter((el) => !el.hidden).map((el) => el.getAttribute('data-section')),
    );
    assert.ok(navSections.length >= 10, `Expected >=10 nav sections, got ${navSections.length}`);

    for (const sec of navSections) {
      await page.click(`.nav-tab[data-section="${sec}"]`);
      await page.waitForTimeout(150);
      const html = await page.innerHTML('#workspaceMain');
      assert.ok(html.trim().length > 0, `Section ${sec} rendered empty`);
    }

    await page.goBack();
    await page.waitForTimeout(150);
    await page.goForward();
    await page.waitForTimeout(150);

    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForSelector('#workspaceMain');

    await page.click('#logoutBtn');
    await page.waitForSelector('#loginForm');

    await page.fill('input[name="email"]', 'admin@smoke.test');
    await page.fill('input[name="password"]', 'SmokePass123!');
    await page.click('#loginForm button[type="submit"]');
    await page.waitForSelector('.nav-tab[data-section="overview"]');

    assert.equal(consoleErrors.length, 0, `Console errors: ${consoleErrors.join('; ')}`);
    assert.equal(failedRequests.length, 0, `Failed requests: ${failedRequests.join('; ')}`);
    console.log(`SMOKE_PASS: clicked ${navSections.length} sections, back/forward, refresh, logout/login with 0 errors`);
  } finally {
    await browser.close();
    await app.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

run().catch((err) => {
  console.error('SMOKE_FAIL:', err);
  process.exit(1);
});

