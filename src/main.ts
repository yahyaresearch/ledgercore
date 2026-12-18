import { mkdirSync, readdirSync } from 'node:fs';
import type { Server } from 'node:http';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createLedgerHttpServer, wireCqrsHandlers, type LedgerCoreContext } from './adapters/http_server.ts';
import { StructuredLogger } from './adapters/logger.ts';
import { seedDemoDataset } from './adapters/seed_demo.ts';
import { SqliteExtendedRepo } from './adapters/sqlite_extended_repo.ts';
import { AccrualEngine } from './domain/accruals.ts';
import { AuditVerifier } from './domain/audit_verifier.ts';
import { AuthRbacService } from './domain/auth_rbac.ts';
import { DunningEngine } from './domain/dunning.ts';
import { FxEngine } from './domain/fx_engine.ts';
import { FinancialStatementsEngine } from './domain/statements.ts';
import { LedgerService } from './ledger.ts';
import { BankReconciliationEngine } from './reconcile.ts';
import { LedgerStorage } from './storage.ts';

export interface BootstrapOptions {
  dbPath?: string;
  port?: number;
  host?: string;
  seedDemo?: boolean;
}

export interface RunningLedgerApp {
  context: LedgerCoreContext;
  server: Server;
  port: number;
  host: string;
  close: () => Promise<void>;
}

function runOrderedMigrations(storage: LedgerStorage, migrationsDir: string): void {
  const db = storage.getDatabase();
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL
    );
  `);

  const appliedRows = db.prepare('SELECT version FROM schema_migrations').all() as { version: string }[];
  const applied = new Set(appliedRows.map((r) => r.version));

  const files = readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  for (const file of files) {
    if (applied.has(file)) {
      continue;
    }
    storage.runMigration(join(migrationsDir, file));
    db.prepare('INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)').run(
      file,
      new Date().toISOString(),
    );
  }
}

export function createApplicationContext(
  dbPath: string = ':memory:',
  seedDemo: boolean = process.env.DEMO === '1',
): LedgerCoreContext {
  if (dbPath !== ':memory:') {
    mkdirSync(dirname(dbPath), { recursive: true });
  }

  const rootDir = join(import.meta.dirname, '..');
  const storage = new LedgerStorage(dbPath);
  runOrderedMigrations(storage, join(rootDir, 'migrations'));

  const auth = new AuthRbacService(storage.getDatabase());
  auth.seedPermissionsTable();
  const logger = new StructuredLogger({
    filePath: dbPath === ':memory:' ? null : join(dirname(dbPath), 'ledgercore.log'),
  });

  const repo = new SqliteExtendedRepo(storage);
  const ledger = new LedgerService(storage);
  const reconciler = new BankReconciliationEngine(storage);
  const fxEngine = new FxEngine(repo, ledger);
  const accrualEngine = new AccrualEngine(repo, ledger);
  const dunningEngine = new DunningEngine(repo, ledger);
  const statements = new FinancialStatementsEngine(repo);
  const auditVerifier = new AuditVerifier(repo);

  if (seedDemo) {
    seedDemoDataset({ storage, repo, ledger, fxEngine, accrualEngine, dunningEngine });
  }

  const baseCtx = {
    storage,
    repo,
    ledger,
    reconciler,
    fxEngine,
    accrualEngine,
    dunningEngine,
    statements,
    auditVerifier,
    auth,
    logger,
    webRootDir: join(rootDir, 'web'),
  };

  return {
    ...baseCtx,
    cqrs: wireCqrsHandlers(baseCtx),
  };
}

export async function startLedgerServer(options: BootstrapOptions = {}): Promise<RunningLedgerApp> {
  const dbPath = options.dbPath ?? process.env.LEDGERCORE_DB_PATH ?? join(import.meta.dirname, '..', 'data', 'ledgercore.sqlite');
  const port = options.port ?? Number(process.env.PORT ?? '4173');
  const host = options.host ?? process.env.HOST ?? '127.0.0.1';
  const context = createApplicationContext(dbPath, options.seedDemo ?? process.env.DEMO === '1');
  const server = createLedgerHttpServer(context);

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => resolve());
  });

  const addr = server.address();
  const actualPort = typeof addr === 'object' && addr ? addr.port : port;

  return {
    context,
    server,
    port: actualPort,
    host,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((err) => {
          context.storage.close();
          if (err) {
            reject(err);
          } else {
            resolve();
          }
        });
      }),
  };
}

const isMainModule =
  process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1];

if (isMainModule) {
  const app = await startLedgerServer();
  app.context.logger?.info(`ledgercore ERP listening on http://${app.host}:${app.port}`);

  const shutdown = async () => {
    await app.close();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
