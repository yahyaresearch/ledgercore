import type { DatabaseSync } from 'node:sqlite';

export interface DataQualityIssue {
  id: string;
  severity: 'info' | 'warning' | 'critical';
  category: 'tax' | 'ledger' | 'parties' | 'inventory' | 'drafts';
  entity: string;
  recordId: string;
  message: string;
  suggestedFix: string;
  autoFixable: boolean;
}

export interface DataQualityReport {
  scannedAt: string;
  totalIssues: number;
  criticalCount: number;
  warningCount: number;
  infoCount: number;
  issues: DataQualityIssue[];
}

function safeAll(db: DatabaseSync, sql: string): Array<Record<string, unknown>> {
  try {
    return db.prepare(sql).all() as Array<Record<string, unknown>>;
  } catch {
    return [];
  }
}

export function runDataQualityScan(db: DatabaseSync): DataQualityReport {
  const issues: DataQualityIssue[] = [];

  const missingGstin = safeAll(
    db,
    `SELECT id, name FROM contacts WHERE (gstin IS NULL OR TRIM(gstin) = '') AND is_active = 1 LIMIT 50`,
  );
  for (const row of missingGstin) {
    issues.push({
      id: `gstin_${String(row.id)}`,
      severity: 'info',
      category: 'tax',
      entity: 'contacts',
      recordId: String(row.id),
      message: `Party "${String(row.name ?? '')}" has no GSTIN recorded.`,
      suggestedFix: 'Add GSTIN if registered, or confirm B2C/unregistered status.',
      autoFixable: false,
    });
  }

  const staleDrafts = safeAll(
    db,
    `SELECT id, entry_date, memo FROM journal_entries WHERE status = 'DRAFT' ORDER BY entry_date ASC LIMIT 50`,
  );
  for (const row of staleDrafts) {
    issues.push({
      id: `draft_${String(row.id)}`,
      severity: 'warning',
      category: 'drafts',
      entity: 'journal_entries',
      recordId: String(row.id),
      message: `Draft journal dated ${String(row.entry_date ?? '')} is still unposted.`,
      suggestedFix: 'Review and post, or delete the unused draft.',
      autoFixable: false,
    });
  }

  const negativeStock = safeAll(
    db,
    `SELECT id, sku, name FROM items WHERE COALESCE(qty_on_hand, 0) < 0 LIMIT 50`,
  );
  for (const row of negativeStock) {
    issues.push({
      id: `neg_stock_${String(row.id)}`,
      severity: 'critical',
      category: 'inventory',
      entity: 'items',
      recordId: String(row.id),
      message: `Item "${String(row.sku ?? row.name ?? '')}" has negative stock on hand.`,
      suggestedFix: 'Record missing GRN/purchase or post a stock adjustment.',
      autoFixable: false,
    });
  }

  const missingHsn = safeAll(
    db,
    `SELECT id, sku, name FROM items WHERE hsn_code IS NULL OR TRIM(hsn_code) = '' LIMIT 50`,
  );
  for (const row of missingHsn) {
    issues.push({
      id: `hsn_${String(row.id)}`,
      severity: 'warning',
      category: 'tax',
      entity: 'items',
      recordId: String(row.id),
      message: `Item "${String(row.sku ?? row.name ?? '')}" is missing an HSN/SAC code.`,
      suggestedFix: 'Assign the appropriate HSN/SAC code from the reference catalog.',
      autoFixable: false,
    });
  }

  const criticalCount = issues.filter((i) => i.severity === 'critical').length;
  const warningCount = issues.filter((i) => i.severity === 'warning').length;
  const infoCount = issues.filter((i) => i.severity === 'info').length;

  return {
    scannedAt: new Date().toISOString(),
    totalIssues: issues.length,
    criticalCount,
    warningCount,
    infoCount,
    issues,
  };
}

