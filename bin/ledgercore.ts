import { DatabaseSync } from 'node:sqlite';
import { existsSync, mkdirSync, copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { COA_TEMPLATES, getCoaTemplateById } from '../src/reference/coa_templates.ts';
import { runDataQualityScan } from '../src/domain/data_quality.ts';
import { buildAuditPack, renderAuditPackMarkdown } from '../src/domain/audit_pack.ts';

interface CliArgs {
  command: string;
  flags: Record<string, string>;
}

function parseArgs(argv: string[]): CliArgs {
  const command = argv[0] ?? 'help';
  const flags: Record<string, string> = {};
  for (let i = 1; i < argv.length; i += 1) {
    const token = argv[i];
    if (token.startsWith('--')) {
      const eq = token.indexOf('=');
      if (eq > 0) {
        flags[token.slice(2, eq)] = token.slice(eq + 1);
      } else {
        const next = argv[i + 1];
        if (next && !next.startsWith('--')) {
          flags[token.slice(2)] = next;
          i += 1;
        } else {
          flags[token.slice(2)] = 'true';
        }
      }
    }
  }
  return { command, flags };
}

function printHelp(): void {
  const lines = [
    'LedgerCore CLI',
    '',
    'Usage: node bin/ledgercore.ts <command> [options]',
    '',
    'Commands:',
    '  health                        Check database integrity and table count',
    '  list-users                    List registered user accounts and roles',
    '  backup --out=<path>           Create a consistent backup copy of the SQLite DB',
    '  verify-chain                  Verify SQLite integrity and posted journal balance',
    '  apply-coa-template --id=<id>  Apply an industry Chart of Accounts template',
    '  data-quality                  Run missing-field, draft, and negative-stock scans',
    '  audit-pack --from --to        Print an audit pack markdown report',
    '  list-coa-templates            List available industry COA templates',
    '  help                          Show this help message',
    '',
    'Options:',
    '  --db=<path>                   Path to SQLite database (default: ./data/ledgercore.sqlite)',
  ];
  process.stdout.write(`${lines.join('\n')}\n`);
}

function openDb(dbPath: string): DatabaseSync {
  const resolved = resolve(dbPath);
  if (!existsSync(resolved)) {
    throw new Error(`Database file not found: ${resolved}`);
  }
  return new DatabaseSync(resolved);
}

function main(): void {
  const { command, flags } = parseArgs(process.argv.slice(2));
  const dbPath = flags.db ?? process.env.LEDGERCORE_DB_PATH ?? join(process.cwd(), 'data', 'ledgercore.sqlite');

  if (command === 'help' || command === '--help' || command === '-h') {
    printHelp();
    return;
  }

  if (command === 'list-coa-templates') {
    for (const t of COA_TEMPLATES) {
      process.stdout.write(`${t.id.padEnd(15)} ${t.industry} (${t.accounts.length} accounts)\n`);
    }
    return;
  }

  if (command === 'backup') {
    const src = resolve(dbPath);
    if (!existsSync(src)) throw new Error(`Database file not found: ${src}`);
    const outDir = resolve(flags.out ?? join(process.cwd(), 'backups'));
    mkdirSync(outDir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const dest = join(outDir, `ledgercore-${stamp}.sqlite`);
    copyFileSync(src, dest);
    process.stdout.write(`Backup written to ${dest}\n`);
    return;
  }

  const db = openDb(dbPath);
  try {
    if (command === 'health') {
      const check = db.prepare('PRAGMA integrity_check').get() as { integrity_check?: string } | undefined;
      const tables = db.prepare(`SELECT COUNT(*) AS c FROM sqlite_master WHERE type = 'table'`).get() as { c?: number };
      process.stdout.write(JSON.stringify({ ok: check?.integrity_check === 'ok', integrity: check?.integrity_check, tables: tables?.c ?? 0 }, null, 2) + '\n');
      return;
    }

    if (command === 'list-users') {
      const rows = db.prepare(`SELECT id, email, role, is_active, created_at FROM users ORDER BY created_at ASC`).all();
      process.stdout.write(JSON.stringify(rows, null, 2) + '\n');
      return;
    }

    if (command === 'verify-chain') {
      const check = db.prepare('PRAGMA integrity_check').get() as { integrity_check?: string } | undefined;
      const totals = db.prepare(
        `SELECT COALESCE(SUM(jl.debit_minor), 0) AS dr, COALESCE(SUM(jl.credit_minor), 0) AS cr
         FROM journal_lines jl
         JOIN journal_entries je ON je.id = jl.journal_id
         WHERE je.status = 'POSTED'`,
      ).get() as { dr: number; cr: number };
      const balanced = Number(totals.dr) === Number(totals.cr);
      process.stdout.write(JSON.stringify({ integrity: check?.integrity_check, debitMinor: totals.dr, creditMinor: totals.cr, balanced }, null, 2) + '\n');
      if (!balanced || check?.integrity_check !== 'ok') process.exitCode = 1;
      return;
    }

    if (command === 'apply-coa-template') {
      const templateId = flags.id ?? '';
      const tpl = getCoaTemplateById(templateId);
      if (!tpl) throw new Error(`Unknown COA template: ${templateId}. Run list-coa-templates to see options.`);
      let inserted = 0;
      db.exec('BEGIN IMMEDIATE');
      try {
        const stmt = db.prepare(`INSERT OR IGNORE INTO accounts (code, name, type, parent_code, is_active) VALUES (?, ?, ?, ?, 1)`);
        for (const a of tpl.accounts) {
          const r = stmt.run(a.code, a.name, a.type, a.parentCode);
          if (Number(r.changes ?? 0) > 0) inserted += 1;
        }
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
      process.stdout.write(`Applied template "${tpl.industry}": ${inserted} new accounts added (${tpl.accounts.length} total in template).\n`);
      return;
    }

    if (command === 'data-quality') {
      const report = runDataQualityScan(db);
      process.stdout.write(JSON.stringify(report, null, 2) + '\n');
      return;
    }

    if (command === 'audit-pack') {
      const from = flags.from ?? `${new Date().getUTCFullYear()}-04-01`;
      const to = flags.to ?? new Date().toISOString().slice(0, 10);
      const pack = buildAuditPack(db, from, to, flags.entity ?? 'Primary Entity');
      const md = renderAuditPackMarkdown(pack);
      if (flags.out) {
        writeFileSync(resolve(flags.out), md, 'utf8');
        process.stdout.write(`Audit pack written to ${resolve(flags.out)}\n`);
      } else {
        process.stdout.write(md + '\n');
      }
      return;
    }

    if (command === 'import-csv-preview') {
      const file = flags.file ?? '';
      if (!file || !existsSync(resolve(file))) throw new Error('Specify a valid --file=<path>.');
      const lines = readFileSync(resolve(file), 'utf8').split(/\r?\n/).filter((l) => l.trim().length > 0);
      process.stdout.write(JSON.stringify({ file: resolve(file), rowCount: Math.max(0, lines.length - 1), header: lines[0] ?? '' }, null, 2) + '\n');
      return;
    }

    printHelp();
    process.exitCode = 1;
  } finally {
    db.close();
  }
}

main();
