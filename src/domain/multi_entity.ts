import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import { roundBankersMinor } from './loans_emi.ts';

export type EntityAccessRole = 'ADMIN' | 'ACCOUNTANT' | 'SALES' | 'VIEWER';

export interface EntitySettings {
  entityId: string;
  invoicePrefix: string;
  nextInvoiceSeq: number;
  poPrefix: string;
  nextPoSeq: number;
  fiscalStartMonth: number;
  baseCurrency: string;
  minorityInterestBps: number;
  closingRateMicros: number;
  averageRateMicros: number;
}

export interface EntityRecord {
  id: string;
  code: string;
  name: string;
  gstin: string;
  currency: string;
  isActive: boolean;
  settings: EntitySettings;
  createdAt: string;
}

export interface InterCompanyTransferInput {
  fromEntityId: string;
  toEntityId: string;
  transferDate: string;
  reference: string;
  amountMinor: number;
  currency: string;
  transferPricingNote: string;
  kind: 'INVOICE' | 'FUND_TRANSFER' | 'MANAGEMENT_FEE';
  actorId: string;
}

export interface EntityTrialLine {
  entityId: string;
  entityCode: string;
  accountCode: string;
  accountName: string;
  accountType: 'ASSET' | 'LIABILITY' | 'EQUITY' | 'REVENUE' | 'EXPENSE';
  debitMinor: number;
  creditMinor: number;
}

export interface EliminationRuleRecord {
  id: string;
  name: string;
  debitAccountCode: string;
  creditAccountCode: string;
  description: string;
  isActive: boolean;
}

export interface ConsolidatedTrialRow {
  accountCode: string;
  accountName: string;
  accountType: string;
  rawDebitMinor: number;
  rawCreditMinor: number;
  eliminationDebitMinor: number;
  eliminationCreditMinor: number;
  consolidatedDebitMinor: number;
  consolidatedCreditMinor: number;
}

export interface ConsolidatedFinancialReport {
  targetCurrency: string;
  entityCount: number;
  trialBalance: ConsolidatedTrialRow[];
  totalRevenueMinor: number;
  totalExpenseMinor: number;
  consolidatedNetProfitMinor: number;
  minorityInterestShareMinor: number;
  parentNetProfitMinor: number;
  totalAssetsMinor: number;
  totalLiabilitiesMinor: number;
  totalEquityMinor: number;
  ctaTranslationMinor: number;
}

export class MultiEntityService {
  private readonly db: DatabaseSync;

  constructor(db: DatabaseSync) {
    this.db = db;
    this.ensureSchema();
  }

  private ensureSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS entity_settings (
        entity_id TEXT PRIMARY KEY,
        config_json TEXT NOT NULL,
        is_active INTEGER NOT NULL DEFAULT 1,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS user_entity_access (
        user_id TEXT NOT NULL,
        entity_id TEXT NOT NULL,
        role TEXT NOT NULL,
        granted_at TEXT NOT NULL,
        PRIMARY KEY (user_id, entity_id)
      );
      CREATE TABLE IF NOT EXISTS session_active_entity (
        session_key TEXT PRIMARY KEY,
        entity_id TEXT NOT NULL,
        switched_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS intercompany_transfers (
        id TEXT PRIMARY KEY,
        from_entity_id TEXT NOT NULL,
        to_entity_id TEXT NOT NULL,
        transfer_date TEXT NOT NULL,
        reference TEXT NOT NULL,
        amount_minor INTEGER NOT NULL,
        currency TEXT NOT NULL,
        transfer_pricing_note TEXT NOT NULL,
        kind TEXT NOT NULL,
        mirrored_payload_json TEXT NOT NULL,
        created_by TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS consolidation_elimination_rules (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        debit_account_code TEXT NOT NULL,
        credit_account_code TEXT NOT NULL,
        description TEXT NOT NULL,
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS entity_ledger_balances (
        id TEXT PRIMARY KEY,
        entity_id TEXT NOT NULL,
        account_code TEXT NOT NULL,
        account_name TEXT NOT NULL,
        account_type TEXT NOT NULL,
        debit_minor INTEGER NOT NULL DEFAULT 0,
        credit_minor INTEGER NOT NULL DEFAULT 0,
        UNIQUE(entity_id, account_code)
      );
    `);
  }

  public createEntity(
    code: string,
    name: string,
    gstin = '',
    currency = 'INR',
    extraSettings?: Partial<EntitySettings>,
  ): { id: string } {
    const cleanCode = code.trim().toUpperCase();
    if (!cleanCode || !name.trim()) throw new Error('Entity code and name are required');
    if (gstin.trim() && !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(gstin.trim().toUpperCase())) {
      throw new Error(`Invalid GSTIN: ${gstin}`);
    }

    const id = randomUUID();
    const now = new Date().toISOString();
    const curr = currency.trim().toUpperCase() || 'INR';
    const settings: EntitySettings = {
      entityId: id,
      invoicePrefix: extraSettings?.invoicePrefix ?? `${cleanCode}-INV-`,
      nextInvoiceSeq: extraSettings?.nextInvoiceSeq ?? 1,
      poPrefix: extraSettings?.poPrefix ?? `${cleanCode}-PO-`,
      nextPoSeq: extraSettings?.nextPoSeq ?? 1,
      fiscalStartMonth: extraSettings?.fiscalStartMonth ?? 4,
      baseCurrency: curr,
      minorityInterestBps: extraSettings?.minorityInterestBps ?? 0,
      closingRateMicros: extraSettings?.closingRateMicros ?? 1_000_000,
      averageRateMicros: extraSettings?.averageRateMicros ?? 1_000_000,
    };

    this.db.exec('BEGIN IMMEDIATE;');
    try {
      this.db
        .prepare('INSERT INTO company_entities (id, code, name, gstin, currency, created_at) VALUES (?, ?, ?, ?, ?, ?)')
        .run(id, cleanCode, name.trim(), gstin.trim().toUpperCase(), curr, now);
      this.db
        .prepare('INSERT INTO entity_settings (entity_id, config_json, is_active, updated_at) VALUES (?, ?, 1, ?)')
        .run(id, JSON.stringify(settings), now);
      this.db.exec('COMMIT;');
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }
    return { id };
  }

  public getEntity(id: string): EntityRecord | null {
    const row = this.db.prepare('SELECT * FROM company_entities WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    if (!row) return null;
    const setRow = this.db.prepare('SELECT config_json, is_active FROM entity_settings WHERE entity_id = ?').get(id) as
      | { config_json: string; is_active: number }
      | undefined;

    const defaultSettings: EntitySettings = {
      entityId: id,
      invoicePrefix: `${String(row.code)}-INV-`,
      nextInvoiceSeq: 1,
      poPrefix: `${String(row.code)}-PO-`,
      nextPoSeq: 1,
      fiscalStartMonth: 4,
      baseCurrency: String(row.currency),
      minorityInterestBps: 0,
      closingRateMicros: 1_000_000,
      averageRateMicros: 1_000_000,
    };
    return {
      id,
      code: String(row.code),
      name: String(row.name),
      gstin: String(row.gstin || ''),
      currency: String(row.currency),
      isActive: setRow ? Number(setRow.is_active) === 1 : true,
      settings: setRow ? { ...defaultSettings, ...(JSON.parse(setRow.config_json) as Partial<EntitySettings>) } : defaultSettings,
      createdAt: String(row.created_at),
    };
  }

  public listEntities(): EntityRecord[] {
    const rows = this.db.prepare('SELECT id FROM company_entities ORDER BY code ASC').all() as Array<{ id: string }>;
    return rows.map((r) => this.getEntity(r.id)).filter((e): e is EntityRecord => e !== null);
  }

  public updateEntity(id: string, patch: { name?: string; gstin?: string; currency?: string; isActive?: boolean; settings?: Partial<EntitySettings> }): EntityRecord {
    const existing = this.getEntity(id);
    if (!existing) throw new Error('Entity not found');
    const nextName = patch.name !== undefined ? patch.name.trim() : existing.name;
    const nextGstin = patch.gstin !== undefined ? patch.gstin.trim().toUpperCase() : existing.gstin;
    const nextCurr = patch.currency !== undefined ? patch.currency.trim().toUpperCase() : existing.currency;
    const nextActive = patch.isActive !== undefined ? patch.isActive : existing.isActive;
    const nextSettings: EntitySettings = { ...existing.settings, ...(patch.settings ?? {}), baseCurrency: nextCurr };

    const now = new Date().toISOString();
    this.db.exec('BEGIN IMMEDIATE;');
    try {
      this.db.prepare('UPDATE company_entities SET name = ?, gstin = ?, currency = ? WHERE id = ?').run(nextName, nextGstin, nextCurr, id);
      this.db
        .prepare('INSERT INTO entity_settings (entity_id, config_json, is_active, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(entity_id) DO UPDATE SET config_json = excluded.config_json, is_active = excluded.is_active, updated_at = excluded.updated_at')
        .run(id, JSON.stringify(nextSettings), nextActive ? 1 : 0, now);
      this.db.exec('COMMIT;');
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }
    return this.getEntity(id)!;
  }

  public nextDocumentNumber(entityId: string, docType: 'INVOICE' | 'PO'): string {
    const ent = this.getEntity(entityId);
    if (!ent) throw new Error('Entity not found');
    const seq = docType === 'INVOICE' ? ent.settings.nextInvoiceSeq : ent.settings.nextPoSeq;
    const prefix = docType === 'INVOICE' ? ent.settings.invoicePrefix : ent.settings.poPrefix;
    const nextSettings: EntitySettings = {
      ...ent.settings,
      nextInvoiceSeq: docType === 'INVOICE' ? seq + 1 : ent.settings.nextInvoiceSeq,
      nextPoSeq: docType === 'PO' ? seq + 1 : ent.settings.nextPoSeq,
    };
    this.db
      .prepare('UPDATE entity_settings SET config_json = ?, updated_at = ? WHERE entity_id = ?')
      .run(JSON.stringify(nextSettings), new Date().toISOString(), entityId);
    return `${prefix}${String(seq).padStart(4, '0')}`;
  }

  public grantEntityAccess(userId: string, entityId: string, role: EntityAccessRole): void {
    const ent = this.getEntity(entityId);
    if (!ent) throw new Error('Entity not found');
    this.db
      .prepare('INSERT INTO user_entity_access (user_id, entity_id, role, granted_at) VALUES (?, ?, ?, ?) ON CONFLICT(user_id, entity_id) DO UPDATE SET role = excluded.role')
      .run(userId, entityId, role, new Date().toISOString());
  }

  public revokeEntityAccess(userId: string, entityId: string): void {
    this.db.prepare('DELETE FROM user_entity_access WHERE user_id = ? AND entity_id = ?').run(userId, entityId);
  }

  public listUserEntities(userId: string): Array<{ entity: EntityRecord; role: EntityAccessRole }> {
    const rows = this.db
      .prepare('SELECT entity_id, role FROM user_entity_access WHERE user_id = ?')
      .all(userId) as Array<{ entity_id: string; role: EntityAccessRole }>;
    return rows
      .map((r) => {
        const entity = this.getEntity(r.entity_id);
        return entity ? { entity, role: r.role } : null;
      })
      .filter((x): x is { entity: EntityRecord; role: EntityAccessRole } => x !== null);
  }

  public switchSessionEntity(sessionKey: string, userId: string, entityId: string): EntityRecord {
    const access = this.db
      .prepare('SELECT role FROM user_entity_access WHERE user_id = ? AND entity_id = ?')
      .get(userId, entityId) as { role: string } | undefined;
    if (!access) throw new Error('User does not have access to target entity');
    const ent = this.getEntity(entityId);
    if (!ent || !ent.isActive) throw new Error('Target entity is inactive or missing');

    this.db
      .prepare('INSERT INTO session_active_entity (session_key, entity_id, switched_at) VALUES (?, ?, ?) ON CONFLICT(session_key) DO UPDATE SET entity_id = excluded.entity_id, switched_at = excluded.switched_at')
      .run(sessionKey, entityId, new Date().toISOString());
    return ent;
  }

  public getSessionEntity(sessionKey: string): EntityRecord | null {
    const row = this.db.prepare('SELECT entity_id FROM session_active_entity WHERE session_key = ?').get(sessionKey) as
      | { entity_id: string }
      | undefined;
    return row ? this.getEntity(row.entity_id) : null;
  }

  public setEntityAccountBalance(params: {
    entityId: string;
    accountCode: string;
    accountName: string;
    accountType: 'ASSET' | 'LIABILITY' | 'EQUITY' | 'REVENUE' | 'EXPENSE';
    debitMinor: number;
    creditMinor: number;
  }): void {
    this.db
      .prepare(
        `INSERT INTO entity_ledger_balances (id, entity_id, account_code, account_name, account_type, debit_minor, credit_minor)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(entity_id, account_code) DO UPDATE SET account_name = excluded.account_name, account_type = excluded.account_type, debit_minor = excluded.debit_minor, credit_minor = excluded.credit_minor`,
      )
      .run(randomUUID(), params.entityId, params.accountCode, params.accountName, params.accountType, params.debitMinor, params.creditMinor);
  }

  private adjustEntityBalance(entityId: string, accountCode: string, accountName: string, accountType: string, debitDelta: number, creditDelta: number): void {
    const existing = this.db
      .prepare('SELECT id, debit_minor, credit_minor FROM entity_ledger_balances WHERE entity_id = ? AND account_code = ?')
      .get(entityId, accountCode) as { id: string; debit_minor: number; credit_minor: number } | undefined;
    if (existing) {
      this.db
        .prepare('UPDATE entity_ledger_balances SET debit_minor = ?, credit_minor = ? WHERE id = ?')
        .run(Number(existing.debit_minor) + debitDelta, Number(existing.credit_minor) + creditDelta, existing.id);
    } else {
      this.db
        .prepare('INSERT INTO entity_ledger_balances (id, entity_id, account_code, account_name, account_type, debit_minor, credit_minor) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(randomUUID(), entityId, accountCode, accountName, accountType, debitDelta, creditDelta);
    }
  }

  public postInterCompanyTransfer(input: InterCompanyTransferInput): {
    id: string;
    mirroredEntries: Array<{ entityId: string; debitCode: string; creditCode: string; amountMinor: number }>;
  } {
    if (input.fromEntityId === input.toEntityId) throw new Error('Inter-company entities must differ');
    if (input.amountMinor <= 0) throw new Error('Transfer amount must be positive');
    if (!input.transferPricingNote.trim()) throw new Error('Transfer pricing note is required for inter-company audit');

    const fromEnt = this.getEntity(input.fromEntityId);
    const toEnt = this.getEntity(input.toEntityId);
    if (!fromEnt || !toEnt) throw new Error('Source or destination entity not found');

    const id = randomUUID();
    const now = new Date().toISOString();

    // Seller/sender recognizes IC Receivable (1390) and IC Revenue/Recovery (4990)
    // Buyer/receiver recognizes IC Expense/Asset (5990) and IC Payable (2390)
    const mirroredEntries = [
      { entityId: fromEnt.id, debitCode: '1390', creditCode: '4990', amountMinor: input.amountMinor },
      { entityId: toEnt.id, debitCode: '5990', creditCode: '2390', amountMinor: input.amountMinor },
    ];

    this.db.exec('BEGIN IMMEDIATE;');
    try {
      this.adjustEntityBalance(fromEnt.id, '1390', 'Inter-Company Receivable', 'ASSET', input.amountMinor, 0);
      this.adjustEntityBalance(fromEnt.id, '4990', 'Inter-Company Revenue', 'REVENUE', 0, input.amountMinor);

      this.adjustEntityBalance(toEnt.id, '5990', 'Inter-Company Expense', 'EXPENSE', input.amountMinor, 0);
      this.adjustEntityBalance(toEnt.id, '2390', 'Inter-Company Payable', 'LIABILITY', 0, input.amountMinor);

      this.db
        .prepare(
          `INSERT INTO intercompany_transfers (
            id, from_entity_id, to_entity_id, transfer_date, reference, amount_minor,
            currency, transfer_pricing_note, kind, mirrored_payload_json, created_by, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          id,
          fromEnt.id,
          toEnt.id,
          input.transferDate,
          input.reference,
          input.amountMinor,
          input.currency,
          input.transferPricingNote.trim(),
          input.kind,
          JSON.stringify(mirroredEntries),
          input.actorId,
          now,
        );
      this.db.exec('COMMIT;');
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }

    return { id, mirroredEntries };
  }

  public addEliminationRule(params: { name: string; debitAccountCode: string; creditAccountCode: string; description: string }): { id: string } {
    const id = randomUUID();
    this.db
      .prepare('INSERT INTO consolidation_elimination_rules (id, name, debit_account_code, credit_account_code, description, is_active, created_at) VALUES (?, ?, ?, ?, ?, 1, ?)')
      .run(id, params.name.trim(), params.debitAccountCode.trim(), params.creditAccountCode.trim(), params.description.trim(), new Date().toISOString());
    return { id };
  }

  public listEliminationRules(): EliminationRuleRecord[] {
    const rows = this.db.prepare('SELECT * FROM consolidation_elimination_rules WHERE is_active = 1 ORDER BY created_at ASC').all() as Record<string, unknown>[];
    return rows.map((r) => ({
      id: String(r.id),
      name: String(r.name),
      debitAccountCode: String(r.debit_account_code),
      creditAccountCode: String(r.credit_account_code),
      description: String(r.description),
      isActive: Number(r.is_active) === 1,
    }));
  }

  public translateMinorAmount(amountMinor: number, rateMicros: number): number {
    if (amountMinor === 0) return 0;
    return roundBankersMinor((amountMinor * rateMicros) / 1_000_000);
  }

  public buildConsolidatedReport(targetCurrency: string = 'INR'): ConsolidatedFinancialReport {
    const entities = this.listEntities().filter((e) => e.isActive);
    const byCode = new Map<string, ConsolidatedTrialRow>();
    const entityTotalsNetProfit = new Map<string, number>();
    let totalMinorityProfit = 0;
    let ctaTranslationMinor = 0;

    for (const ent of entities) {
      const balRows = this.db
        .prepare('SELECT * FROM entity_ledger_balances WHERE entity_id = ?')
        .all(ent.id) as Record<string, unknown>[];
      let entRev = 0;
      let entExp = 0;

      for (const b of balRows) {
        const code = String(b.account_code);
        const type = String(b.account_type);
        const isPnl = type === 'REVENUE' || type === 'EXPENSE';
        const rateMicros = isPnl ? ent.settings.averageRateMicros : ent.settings.closingRateMicros;

        const dr = this.translateMinorAmount(Number(b.debit_minor), rateMicros);
        const cr = this.translateMinorAmount(Number(b.credit_minor), rateMicros);

        if (isPnl && ent.settings.closingRateMicros !== ent.settings.averageRateMicros) {
          const atClosing = this.translateMinorAmount(Number(b.credit_minor) - Number(b.debit_minor), ent.settings.closingRateMicros);
          ctaTranslationMinor += atClosing - (cr - dr);
        }

        if (type === 'REVENUE') entRev += cr - dr;
        if (type === 'EXPENSE') entExp += dr - cr;

        const existing = byCode.get(code) ?? {
          accountCode: code,
          accountName: String(b.account_name),
          accountType: type,
          rawDebitMinor: 0,
          rawCreditMinor: 0,
          eliminationDebitMinor: 0,
          eliminationCreditMinor: 0,
          consolidatedDebitMinor: 0,
          consolidatedCreditMinor: 0,
        };
        existing.rawDebitMinor += dr;
        existing.rawCreditMinor += cr;
        byCode.set(code, existing);
      }

      const entProfit = entRev - entExp;
      entityTotalsNetProfit.set(ent.id, entProfit);
      if (ent.settings.minorityInterestBps > 0) {
        totalMinorityProfit += roundBankersMinor((entProfit * ent.settings.minorityInterestBps) / 10000);
      }
    }

    const rules = this.listEliminationRules();
    for (const rule of rules) {
      const drAcc = byCode.get(rule.debitAccountCode);
      const crAcc = byCode.get(rule.creditAccountCode);
      if (!drAcc || !crAcc) continue;
      // Eliminate the matched overlapping inter-company balance between the pair
      const drNet = Math.max(0, drAcc.rawCreditMinor - drAcc.rawDebitMinor);
      const crNet = Math.max(0, crAcc.rawDebitMinor - crAcc.rawCreditMinor);
      const elimAmount = Math.min(drNet, crNet);
      if (elimAmount > 0) {
        drAcc.eliminationDebitMinor += elimAmount;
        crAcc.eliminationCreditMinor += elimAmount;
      }
    }

    let totalRevenueMinor = 0;
    let totalExpenseMinor = 0;
    let totalAssetsMinor = 0;
    let totalLiabilitiesMinor = 0;
    let totalEquityMinor = 0;

    const trialBalance: ConsolidatedTrialRow[] = [];
    for (const row of [...byCode.values()].sort((a, b) => a.accountCode.localeCompare(b.accountCode))) {
      row.consolidatedDebitMinor = row.rawDebitMinor + row.eliminationDebitMinor;
      row.consolidatedCreditMinor = row.rawCreditMinor + row.eliminationCreditMinor;
      trialBalance.push(row);

      if (row.accountType === 'REVENUE') totalRevenueMinor += row.consolidatedCreditMinor - row.consolidatedDebitMinor;
      else if (row.accountType === 'EXPENSE') totalExpenseMinor += row.consolidatedDebitMinor - row.consolidatedCreditMinor;
      else if (row.accountType === 'ASSET') totalAssetsMinor += row.consolidatedDebitMinor - row.consolidatedCreditMinor;
      else if (row.accountType === 'LIABILITY') totalLiabilitiesMinor += row.consolidatedCreditMinor - row.consolidatedDebitMinor;
      else if (row.accountType === 'EQUITY') totalEquityMinor += row.consolidatedCreditMinor - row.consolidatedDebitMinor;
    }

    const consolidatedNetProfitMinor = totalRevenueMinor - totalExpenseMinor;
    return {
      targetCurrency,
      entityCount: entities.length,
      trialBalance,
      totalRevenueMinor,
      totalExpenseMinor,
      consolidatedNetProfitMinor,
      minorityInterestShareMinor: totalMinorityProfit,
      parentNetProfitMinor: consolidatedNetProfitMinor - totalMinorityProfit,
      totalAssetsMinor,
      totalLiabilitiesMinor,
      totalEquityMinor,
      ctaTranslationMinor,
    };
  }

  public getConsolidatedSummary(): { entityCount: number; entities: EntityRecord[] } {
    const entities = this.listEntities();
    return { entityCount: entities.length, entities };
  }

  public assertEntityAccess(userId: string, entityId: string, requiredRoles: EntityAccessRole[] = ['ADMIN', 'ACCOUNTANT', 'SALES', 'VIEWER']): EntityAccessRole {
    const row = this.db
      .prepare('SELECT role FROM user_entity_access WHERE user_id = ? AND entity_id = ?')
      .get(userId, entityId) as { role: EntityAccessRole } | undefined;
    if (!row || !requiredRoles.includes(row.role)) {
      throw new Error(`Access denied for user ${userId} on entity ${entityId}`);
    }
    return row.role;
  }

  public listInterCompanyTransfers(entityId?: string): Record<string, unknown>[] {
    if (entityId) {
      return this.db
        .prepare('SELECT * FROM intercompany_transfers WHERE from_entity_id = ? OR to_entity_id = ? ORDER BY transfer_date DESC, created_at DESC LIMIT 100')
        .all(entityId, entityId) as Record<string, unknown>[];
    }
    return this.db
      .prepare('SELECT * FROM intercompany_transfers ORDER BY transfer_date DESC, created_at DESC LIMIT 100')
      .all() as Record<string, unknown>[];
  }

  public deactivateEliminationRule(ruleId: string): void {
    this.db.prepare('UPDATE consolidation_elimination_rules SET is_active = 0 WHERE id = ?').run(ruleId);
  }

  public computeInterCompanyReconciliation(): {
    matched: boolean;
    totalIcReceivableMinor: number;
    totalIcPayableMinor: number;
    differenceMinor: number;
    transferCount: number;
  } {
    const icRec = this.db
      .prepare("SELECT COALESCE(SUM(debit_minor - credit_minor), 0) AS net FROM entity_ledger_balances WHERE account_code = '1390'")
      .get() as { net: number };
    const icPay = this.db
      .prepare("SELECT COALESCE(SUM(credit_minor - debit_minor), 0) AS net FROM entity_ledger_balances WHERE account_code = '2390'")
      .get() as { net: number };
    const cnt = this.db.prepare('SELECT COUNT(*) AS c FROM intercompany_transfers').get() as { c: number };
    const rec = Number(icRec.net);
    const pay = Number(icPay.net);
    return {
      matched: rec === pay,
      totalIcReceivableMinor: rec,
      totalIcPayableMinor: pay,
      differenceMinor: rec - pay,
      transferCount: Number(cnt.c),
    };
  }

  public getConsolidatedProfitAndLoss(targetCurrency: string = 'INR'): {
    currency: string;
    revenueLines: ConsolidatedTrialRow[];
    expenseLines: ConsolidatedTrialRow[];
    totalRevenueMinor: number;
    totalExpenseMinor: number;
    netProfitMinor: number;
    minorityInterestShareMinor: number;
    parentNetProfitMinor: number;
  } {
    const report = this.buildConsolidatedReport(targetCurrency);
    return {
      currency: targetCurrency,
      revenueLines: report.trialBalance.filter((r) => r.accountType === 'REVENUE'),
      expenseLines: report.trialBalance.filter((r) => r.accountType === 'EXPENSE'),
      totalRevenueMinor: report.totalRevenueMinor,
      totalExpenseMinor: report.totalExpenseMinor,
      netProfitMinor: report.consolidatedNetProfitMinor,
      minorityInterestShareMinor: report.minorityInterestShareMinor,
      parentNetProfitMinor: report.parentNetProfitMinor,
    };
  }

  public getConsolidatedBalanceSheet(targetCurrency: string = 'INR'): {
    currency: string;
    assetLines: ConsolidatedTrialRow[];
    liabilityLines: ConsolidatedTrialRow[];
    equityLines: ConsolidatedTrialRow[];
    totalAssetsMinor: number;
    totalLiabilitiesMinor: number;
    totalEquityMinor: number;
    ctaTranslationMinor: number;
  } {
    const report = this.buildConsolidatedReport(targetCurrency);
    return {
      currency: targetCurrency,
      assetLines: report.trialBalance.filter((r) => r.accountType === 'ASSET'),
      liabilityLines: report.trialBalance.filter((r) => r.accountType === 'LIABILITY'),
      equityLines: report.trialBalance.filter((r) => r.accountType === 'EQUITY'),
      totalAssetsMinor: report.totalAssetsMinor,
      totalLiabilitiesMinor: report.totalLiabilitiesMinor,
      totalEquityMinor: report.totalEquityMinor,
      ctaTranslationMinor: report.ctaTranslationMinor,
    };
  }
}

export async function registerMultiEntityRoutes(
  req: IncomingMessage,
  res: ServerResponse,
  method: string,
  pathname: string,
  readJsonBody: <T>(r: IncomingMessage) => Promise<T>,
  sendJson: (r: ServerResponse, status: number, payload: unknown) => void,
  db: DatabaseSync,
  actorId: string = 'system',
): Promise<boolean> {
  if (!pathname.startsWith('/api/entities/')) return false;
  const svc = new MultiEntityService(db);

  if (method === 'GET' && pathname === '/api/entities/list') {
    sendJson(res, 200, svc.getConsolidatedSummary());
    return true;
  }
  if (method === 'POST' && pathname === '/api/entities/create') {
    const body = await readJsonBody<{ code: string; name: string; gstin?: string; currency?: string }>(req);
    sendJson(res, 201, svc.createEntity(body.code, body.name, body.gstin, body.currency));
    return true;
  }
  if (method === 'PUT' && pathname === '/api/entities/update') {
    const body = await readJsonBody<{ id: string; name?: string; gstin?: string; currency?: string; isActive?: boolean; settings?: Partial<EntitySettings> }>(req);
    sendJson(res, 200, { entity: svc.updateEntity(body.id, body) });
    return true;
  }
  if (method === 'POST' && pathname === '/api/entities/ic-transfer') {
    const body = await readJsonBody<Omit<InterCompanyTransferInput, 'actorId'>>(req);
    sendJson(res, 201, svc.postInterCompanyTransfer({ ...body, actorId }));
    return true;
  }
  if (method === 'POST' && pathname === '/api/entities/eliminations') {
    const body = await readJsonBody<{ name: string; debitAccountCode: string; creditAccountCode: string; description: string }>(req);
    sendJson(res, 201, svc.addEliminationRule(body));
    return true;
  }
  if (method === 'GET' && pathname === '/api/entities/consolidated') {
    sendJson(res, 200, svc.buildConsolidatedReport('INR'));
    return true;
  }
  if (method === 'GET' && pathname === '/api/entities/consolidated-tb') {
    sendJson(res, 200, { trialBalance: svc.buildConsolidatedReport('INR').trialBalance });
    return true;
  }
  if (method === 'GET' && pathname === '/api/entities/consolidated-pnl') {
    sendJson(res, 200, svc.getConsolidatedProfitAndLoss('INR'));
    return true;
  }
  if (method === 'GET' && pathname === '/api/entities/consolidated-bs') {
    sendJson(res, 200, svc.getConsolidatedBalanceSheet('INR'));
    return true;
  }
  if (method === 'GET' && pathname === '/api/entities/ic-reconcile') {
    sendJson(res, 200, svc.computeInterCompanyReconciliation());
    return true;
  }
  if (method === 'POST' && pathname === '/api/entities/access') {
    const body = await readJsonBody<{ userId: string; entityId: string; role: EntityAccessRole }>(req);
    svc.grantEntityAccess(body.userId, body.entityId, body.role);
    sendJson(res, 200, { ok: true });
    return true;
  }
  if (method === 'POST' && pathname === '/api/entities/switch') {
    const body = await readJsonBody<{ sessionKey: string; entityId: string }>(req);
    sendJson(res, 200, { activeEntity: svc.switchSessionEntity(body.sessionKey, actorId, body.entityId) });
    return true;
  }
  return false;
}
