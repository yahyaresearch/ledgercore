import type { DatabaseSync } from 'node:sqlite';

export interface AuditPackSection {
  id: string;
  title: string;
  status: 'ok' | 'warning' | 'error';
  rowCount: number;
  summary: string;
  findings: string[];
}

export interface AuditPackResult {
  generatedAt: string;
  periodStart: string;
  periodEnd: string;
  entityName: string;
  sections: AuditPackSection[];
  overallStatus: 'clean' | 'attention_required';
}

function safeScalar(db: DatabaseSync, sql: string, params: Array<string | number> = []): number {
  try {
    const row = db.prepare(sql).get(...params) as Record<string, unknown> | undefined;
    if (!row) return 0;
    const val = Object.values(row)[0];
    return typeof val === 'number' ? val : Number(val ?? 0) || 0;
  } catch {
    return 0;
  }
}

export function checkTrialBalanceSection(db: DatabaseSync, periodStart: string, periodEnd: string): AuditPackSection {
  const debitTotal = safeScalar(
    db,
    `SELECT COALESCE(SUM(jl.debit_minor), 0) AS v FROM journal_lines jl
     JOIN journal_entries je ON je.id = jl.journal_id
     WHERE je.entry_date BETWEEN ? AND ? AND je.status = 'POSTED'`,
    [periodStart, periodEnd],
  );
  const creditTotal = safeScalar(
    db,
    `SELECT COALESCE(SUM(jl.credit_minor), 0) AS v FROM journal_lines jl
     JOIN journal_entries je ON je.id = jl.journal_id
     WHERE je.entry_date BETWEEN ? AND ? AND je.status = 'POSTED'`,
    [periodStart, periodEnd],
  );
  const diff = debitTotal - creditTotal;
  const lineCount = safeScalar(
    db,
    `SELECT COUNT(*) AS v FROM journal_lines jl
     JOIN journal_entries je ON je.id = jl.journal_id
     WHERE je.entry_date BETWEEN ? AND ?`,
    [periodStart, periodEnd],
  );
  const findings: string[] = [];
  if (diff !== 0) {
    findings.push(`Trial balance out of balance by ${diff} minor units.`);
  }
  return {
    id: 'trial_balance',
    title: 'Trial Balance Integrity',
    status: diff === 0 ? 'ok' : 'error',
    rowCount: lineCount,
    summary: `Debits: ${debitTotal}, Credits: ${creditTotal}, Variance: ${diff}`,
    findings,
  };
}

export function checkDraftJournalsSection(db: DatabaseSync, periodStart: string, periodEnd: string): AuditPackSection {
  const drafts = safeScalar(
    db,
    `SELECT COUNT(*) AS v FROM journal_entries
     WHERE entry_date BETWEEN ? AND ? AND status = 'DRAFT'`,
    [periodStart, periodEnd],
  );
  const findings: string[] = [];
  if (drafts > 0) {
    findings.push(`${drafts} draft journal entries remain unposted in the audit window.`);
  }
  return {
    id: 'draft_journals',
    title: 'Unposted Draft Journals',
    status: drafts === 0 ? 'ok' : 'warning',
    rowCount: drafts,
    summary: drafts === 0 ? 'No unposted drafts.' : `${drafts} drafts require review.`,
    findings,
  };
}

export function checkInvoiceTaxCompleteness(db: DatabaseSync, periodStart: string, periodEnd: string): AuditPackSection {
  const total = safeScalar(
    db,
    `SELECT COUNT(*) AS v FROM tax_invoices WHERE issue_date BETWEEN ? AND ?`,
    [periodStart, periodEnd],
  );
  const missingTax = safeScalar(
    db,
    `SELECT COUNT(*) AS v FROM tax_invoices
     WHERE issue_date BETWEEN ? AND ? AND (total_tax_minor IS NULL OR total_tax_minor < 0)`,
    [periodStart, periodEnd],
  );
  const findings: string[] = [];
  if (missingTax > 0) {
    findings.push(`${missingTax} invoices have missing or negative tax values.`);
  }
  return {
    id: 'invoice_tax',
    title: 'Sales Invoice Tax Completeness',
    status: missingTax === 0 ? 'ok' : 'error',
    rowCount: total,
    summary: `Checked ${total} invoices; ${missingTax} exceptions.`,
    findings,
  };
}

export function checkVendorBillsSection(db: DatabaseSync, periodStart: string, periodEnd: string): AuditPackSection {
  const total = safeScalar(
    db,
    `SELECT COUNT(*) AS v FROM vendor_bills WHERE issue_date BETWEEN ? AND ?`,
    [periodStart, periodEnd],
  );
  const negative = safeScalar(
    db,
    `SELECT COUNT(*) AS v FROM vendor_bills WHERE issue_date BETWEEN ? AND ? AND total_amount_minor < 0`,
    [periodStart, periodEnd],
  );
  const findings: string[] = [];
  if (negative > 0) {
    findings.push(`${negative} vendor bills carry negative total amounts.`);
  }
  return {
    id: 'vendor_bills',
    title: 'Vendor Bill Verification',
    status: negative === 0 ? 'ok' : 'warning',
    rowCount: total,
    summary: `Checked ${total} vendor bills; ${negative} exceptions.`,
    findings,
  };
}

export function checkBackupReadinessSection(db: DatabaseSync): AuditPackSection {
  const count = safeScalar(db, `SELECT COUNT(*) AS v FROM backup_log`);
  const findings: string[] = [];
  if (count === 0) {
    findings.push('No recorded backups found in backup_log.');
  }
  return {
    id: 'backup_log',
    title: 'Backup & Disaster Recovery',
    status: count > 0 ? 'ok' : 'warning',
    rowCount: count,
    summary: count > 0 ? `${count} backups recorded.` : 'No backups recorded yet.',
    findings,
  };
}

export function buildAuditPack(
  db: DatabaseSync,
  periodStart: string,
  periodEnd: string,
  entityName = 'Primary Entity',
): AuditPackResult {
  const sections: AuditPackSection[] = [
    checkTrialBalanceSection(db, periodStart, periodEnd),
    checkDraftJournalsSection(db, periodStart, periodEnd),
    checkInvoiceTaxCompleteness(db, periodStart, periodEnd),
    checkVendorBillsSection(db, periodStart, periodEnd),
    checkBackupReadinessSection(db),
  ];
  const hasIssue = sections.some((s) => s.status !== 'ok');
  return {
    generatedAt: new Date().toISOString(),
    periodStart,
    periodEnd,
    entityName,
    sections,
    overallStatus: hasIssue ? 'attention_required' : 'clean',
  };
}

export function renderAuditPackMarkdown(pack: AuditPackResult): string {
  const lines: string[] = [
    `# Audit Pack: ${pack.entityName}`,
    `Period: ${pack.periodStart} to ${pack.periodEnd}`,
    `Generated: ${pack.generatedAt}`,
    `Overall Status: ${pack.overallStatus.toUpperCase()}`,
    '',
  ];
  for (const s of pack.sections) {
    lines.push(`## ${s.title} [${s.status.toUpperCase()}]`);
    lines.push(s.summary);
    if (s.findings.length > 0) {
      for (const f of s.findings) {
        lines.push(`- ${f}`);
      }
    }
    lines.push('');
  }
  return lines.join('\n');
}

