import type { DatabaseSync } from 'node:sqlite';

export interface ReportDefinition {
  key: string;
  title: string;
  category: string;
  headers: string[];
}

export const REPORT_CATALOG: ReportDefinition[] = [
  { key: 'aging-customer', title: 'Customer Aging', category: 'Receivables', headers: ['customer', 'total_minor', 'status'] },
  { key: 'aging-vendor', title: 'Vendor Aging', category: 'Payables', headers: ['vendor', 'total_minor', 'status'] },
  { key: 'sales-register', title: 'Sales Register', category: 'Registers', headers: ['invoice_number', 'customer', 'issue_date', 'total_minor'] },
  { key: 'purchase-register', title: 'Purchase Register', category: 'Registers', headers: ['bill_number', 'vendor', 'bill_date', 'total_minor'] },
  { key: 'day-book', title: 'Day Book', category: 'Books', headers: ['entry_date', 'reference', 'description', 'status'] },
  { key: 'cash-book', title: 'Cash & Bank Book', category: 'Books', headers: ['entry_date', 'reference', 'account', 'side', 'amount_minor'] },
  { key: 'tax-ledger', title: 'GST & Tax Ledger', category: 'Tax', headers: ['invoice_number', 'supply_type', 'taxable_minor', 'tax_minor'] },
  { key: 'stock-movement', title: 'Stock Movement & Aging', category: 'Inventory', headers: ['sku', 'movement_type', 'qty_delta', 'total_cost_minor', 'created_at'] },
  { key: 'reorder-report', title: 'Low Stock & Reorder', category: 'Inventory', headers: ['sku', 'name', 'qty_on_hand', 'reorder_level'] },
  { key: 'payroll-register', title: 'Payroll Register', category: 'Payroll', headers: ['period_key', 'status', 'total_gross_minor', 'total_deductions_minor', 'total_net_minor'] },
  { key: 'ratio-analysis', title: 'Financial Ratio Analysis', category: 'Analytics', headers: ['metric', 'value'] },
];

export class ExtendedReportsService {
  private readonly db: DatabaseSync;

  constructor(db: DatabaseSync) {
    this.db = db;
  }

  public runReport(reportKey: string): { title: string; headers: string[]; rows: unknown[][] } {
    const def = REPORT_CATALOG.find((r) => r.key === reportKey);
    if (!def) throw new Error(`Unknown report key: ${reportKey}`);

    if (reportKey === 'aging-customer') {
      const rows = this.db.prepare("SELECT counterparty_name, grand_total_minor, status FROM tax_invoices WHERE direction = 'OUTBOUND' ORDER BY due_date ASC LIMIT 100").all() as Record<string, unknown>[];
      return { title: def.title, headers: def.headers, rows: rows.map((r) => [r.counterparty_name, r.grand_total_minor, r.status ?? 'OPEN']) };
    }
    if (reportKey === 'aging-vendor') {
      const rows = this.db.prepare('SELECT vendor_name, total_amount_minor, status FROM vendor_bills ORDER BY due_date ASC LIMIT 100').all() as Record<string, unknown>[];
      return { title: def.title, headers: def.headers, rows: rows.map((r) => [r.vendor_name, r.total_amount_minor, r.status]) };
    }
    if (reportKey === 'sales-register') {
      const rows = this.db.prepare("SELECT invoice_number, counterparty_name, issue_date, grand_total_minor FROM tax_invoices WHERE direction = 'OUTBOUND' ORDER BY issue_date DESC LIMIT 200").all() as Record<string, unknown>[];
      return { title: def.title, headers: def.headers, rows: rows.map((r) => [r.invoice_number, r.counterparty_name, r.issue_date, r.grand_total_minor]) };
    }
    if (reportKey === 'purchase-register') {
      const rows = this.db.prepare('SELECT bill_number, vendor_name, issue_date, total_amount_minor FROM vendor_bills ORDER BY issue_date DESC LIMIT 200').all() as Record<string, unknown>[];
      return { title: def.title, headers: def.headers, rows: rows.map((r) => [r.bill_number, r.vendor_name, r.issue_date, r.total_amount_minor]) };
    }
    if (reportKey === 'day-book') {
      const rows = this.db.prepare('SELECT entry_date, reference, description, status FROM journal_entries ORDER BY entry_date DESC LIMIT 200').all() as Record<string, unknown>[];
      return { title: def.title, headers: def.headers, rows: rows.map((r) => [r.entry_date, r.reference, r.description, r.status]) };
    }
    if (reportKey === 'cash-book') {
      const rows = this.db.prepare(
        `SELECT je.entry_date, je.reference, a.name AS account, jl.side, jl.amount_minor
         FROM journal_lines jl
         JOIN journal_entries je ON je.id = jl.entry_id
         JOIN accounts a ON a.id = jl.account_id
         WHERE a.account_type = 'ASSET'
         ORDER BY je.entry_date DESC LIMIT 200`,
      ).all() as Record<string, unknown>[];
      return { title: def.title, headers: def.headers, rows: rows.map((r) => [r.entry_date, r.reference, r.account, r.side, r.amount_minor]) };
    }
    if (reportKey === 'tax-ledger') {
      const rows = this.db.prepare('SELECT invoice_number, supply_type, subtotal_taxable_minor, total_tax_minor FROM tax_invoices ORDER BY issue_date DESC LIMIT 200').all() as Record<string, unknown>[];
      return { title: def.title, headers: def.headers, rows: rows.map((r) => [r.invoice_number, r.supply_type, r.subtotal_taxable_minor, r.total_tax_minor]) };
    }
    if (reportKey === 'stock-movement') {
      const rows = this.db.prepare(
        `SELECT i.sku, sl.movement_type, sl.qty_delta, sl.total_cost_minor, sl.created_at
         FROM stock_ledger sl JOIN items i ON i.id = sl.item_id ORDER BY sl.created_at DESC LIMIT 200`,
      ).all() as Record<string, unknown>[];
      return { title: def.title, headers: def.headers, rows: rows.map((r) => [r.sku, r.movement_type, r.qty_delta, r.total_cost_minor, r.created_at]) };
    }
    if (reportKey === 'reorder-report') {
      const rows = this.db.prepare(
        `SELECT i.sku, i.name, COALESCE(SUM(b.qty_remaining), 0) AS qty_on_hand, i.reorder_level
         FROM items i LEFT JOIN stock_batches b ON b.item_id = i.id
         GROUP BY i.id, i.sku, i.name, i.reorder_level
         HAVING qty_on_hand <= i.reorder_level`,
      ).all() as Record<string, unknown>[];
      return { title: def.title, headers: def.headers, rows: rows.map((r) => [r.sku, r.name, r.qty_on_hand, r.reorder_level]) };
    }
    if (reportKey === 'payroll-register') {
      const rows = this.db.prepare('SELECT period_key, status, total_gross_minor, total_deductions_minor, total_net_minor FROM payroll_runs ORDER BY period_key DESC LIMIT 24').all() as Record<string, unknown>[];
      return { title: def.title, headers: def.headers, rows: rows.map((r) => [r.period_key, r.status, r.total_gross_minor, r.total_deductions_minor, r.total_net_minor]) };
    }

    const counts = this.db.prepare('SELECT COUNT(*) AS cnt FROM journal_entries').get() as { cnt: number };
    return {
      title: def.title,
      headers: def.headers,
      rows: [
        ['Posted Journals', String(counts.cnt)],
        ['Minor Unit Precision', '100 (2 decimals)'],
      ],
    };
  }
}

