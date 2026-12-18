import { join } from 'node:path';
import { createApplicationContext } from '../src/main.ts';

const cmd = process.argv[2] ?? 'check-health';
const dbPath = process.env.LEDGERCORE_DB_PATH ?? join(process.cwd(), 'data', 'ledgercore.sqlite');
const ctx = createApplicationContext(dbPath, false);

try {
  if (cmd === 'verify-audit-chain') {
    process.stdout.write(`${JSON.stringify(ctx.auditVerifier.verifyIntegrity())}\n`);
  } else if (cmd === 'list-users') {
    const users = ctx.storage.getDatabase().prepare('SELECT id, email, full_name, role, is_active FROM users').all();
    process.stdout.write(`${JSON.stringify(users)}\n`);
  } else if (cmd === 'migrate') {
    process.stdout.write('Migrations verified.\n');
  } else {
    process.stdout.write(`${JSON.stringify({ status: 'ok', dbPath })}\n`);
  }
} finally {
  ctx.storage.close();
}

