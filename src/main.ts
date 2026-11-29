import { mkdirSync } from 'node:fs';
import type { Server } from 'node:http';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createLedgerHttpServer, wireCqrsHandlers, type LedgerCoreContext } from './adapters/http_server.ts';
import { seedDemoDataset } from './adapters/seed_demo.ts';
import { SqliteExtendedRepo } from './adapters/sqlite_extended_repo.ts';
import { AccrualEngine } from './domain/accruals.ts';
import { AuditVerifier } from './domain/audit_verifier.ts';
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

export function createApplicationContext(dbPath: string = ':memory:', seedDemo: boolean = true): LedgerCoreContext {
  if (dbPath !== ':memory:') {
    mkdirSync(dirname(dbPath), { recursive: true });
  }

  const rootDir = join(import.meta.dirname, '..');
  const storage = new LedgerStorage(dbPath);
  storage.runMigration(join(rootDir, 'migrations', '001_init.sql'));
  storage.runMigration(join(rootDir, 'migrations', '002_fx_dunning.sql'));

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
  const context = createApplicationContext(dbPath, options.seedDemo ?? true);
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
  console.log(`ledgercore ERP listening on http://${app.host}:${app.port}`);

  const shutdown = async () => {
    await app.close();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
