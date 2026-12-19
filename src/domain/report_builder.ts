import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import { buildCsvDocument } from './csv_writer.ts';

export type FilterOperator = 'eq' | 'neq' | 'contains' | 'gte' | 'lte';

export interface ReportSourceSpec {
  table: string;
  label: string;
  columns: string[];
  numericColumns: string[];
  dateColumn?: string;
}

export interface ReportFilterRule {
  column: string;
  op: FilterOperator;
  value: string | number;
}

export interface CustomReportQuery {
  sourceKey: string;
  columns: string[];
  filters?: ReportFilterRule[];
  groupBy?: string;
  sumColumns?: string[];
  sortBy?: string;
  sortDir?: 'ASC' | 'DESC';
  limit?: number;
}

export interface PrebuiltReportSpec {
  key: string;
  title: string;
  category:
    | 'Receivables'
    | 'Payables'
    | 'Registers'
    | 'Books'
    | 'Tax'
    | 'Inventory'
    | 'Payroll'
    | 'Budgets & Assets'
    | 'Analytics';
  sourceKey: string;
  columns: string[];
  filters?: ReportFilterRule[];
  groupBy?: string;
  sumColumns?: string[];
  sortBy?: string;
  sortDir?: 'ASC' | 'DESC';
  sqlKind?: 'PREBUILT_SQL' | 'CUSTOM_SOURCE';
}

export interface ReportExecutionResult {
  title: string;
  columns: string[];
  rows: Record<string, unknown>[];
  subtotals: Record<string, number>;
  groupTotals: Array<{ groupValue: string; count: number; sums: Record<string, number> }>;
  rowCount: number;
}

export const REPORT_SOURCE_WHITELIST: Record<string, ReportSourceSpec> = {
  accounts: {
    table: 'accounts',
    label: 'Chart of Accounts',
    columns: ['id', 'code', 'name', 'account_type', 'currency', 'created_at'],
    numericColumns: [],
    dateColumn: 'created_at',
  },
  journals: {
    table: 'journal_entries',
    label: 'Journal Entries',
    columns: ['id', 'entry_date', 'reference', 'description', 'currency', 'status', 'created_by', 'created_at'],
    numericColumns: [],
    dateColumn: 'entry_date',
  },
  journal_lines: {
    table: 'journal_lines',
    label: 'Journal Lines',
    columns: ['id', 'entry_id', 'account_id', 'side', 'amount_minor', 'line_memo'],
    numericColumns: ['amount_minor'],
  },
  items: {
    table: 'items',
    label: 'Inventory Items',
    columns: ['id', 'sku', 'name', 'hsn_code', 'unit', 'valuation_method', 'reorder_level', 'is_active'],
    numericColumns: ['reorder_level'],
  },
  stock_ledger: {
    table: 'stock_ledger',
    label: 'Stock Ledger',
    columns: ['id', 'warehouse_id', 'item_id', 'movement_type', 'qty_delta', 'unit_cost_minor', 'total_cost_minor', 'reference_id', 'created_at'],
    numericColumns: ['qty_delta', 'unit_cost_minor', 'total_cost_minor'],
    dateColumn: 'created_at',
  },
  contacts: {
    table: 'contacts',
    label: 'Customers & Vendors',
    columns: ['id', 'kind', 'name', 'email', 'phone', 'tax_id', 'currency', 'is_active', 'created_at'],
    numericColumns: [],
    dateColumn: 'created_at',
  },
  tax_invoices: {
    table: 'tax_invoices',
    label: 'Tax Invoices',
    columns: [
      'id',
      'invoice_number',
      'direction',
      'counterparty_name',
      'counterparty_gstin',
      'supply_type',
      'currency',
      'issue_date',
      'due_date',
      'subtotal_taxable_minor',
      'total_tax_minor',
      'grand_total_minor',
      'status',
    ],
    numericColumns: ['subtotal_taxable_minor', 'total_tax_minor', 'grand_total_minor'],
    dateColumn: 'issue_date',
  },
  vendor_bills: {
    table: 'vendor_bills',
    label: 'Vendor Bills',
    columns: ['id', 'bill_number', 'vendor_name', 'issue_date', 'due_date', 'subtotal_minor', 'tax_minor', 'total_amount_minor', 'status'],
    numericColumns: ['subtotal_minor', 'tax_minor', 'total_amount_minor'],
    dateColumn: 'issue_date',
  },
  payroll_runs: {
    table: 'payroll_runs',
    label: 'Payroll Runs',
    columns: ['id', 'period_key', 'status', 'total_gross_minor', 'total_deductions_minor', 'total_net_minor', 'created_at'],
    numericColumns: ['total_gross_minor', 'total_deductions_minor', 'total_net_minor'],
    dateColumn: 'created_at',
  },
  fixed_assets: {
    table: 'fixed_assets',
    label: 'Fixed Assets',
    columns: ['id', 'asset_code', 'name', 'category', 'department', 'acquisition_date', 'acquisition_cost_minor', 'accumulated_dep_minor', 'net_book_value_minor', 'status'],
    numericColumns: ['acquisition_cost_minor', 'accumulated_dep_minor', 'net_book_value_minor'],
    dateColumn: 'acquisition_date',
  },
  purchase_orders: {
    table: 'purchase_orders',
    label: 'Purchase Orders',
    columns: ['id', 'po_number', 'vendor_id', 'warehouse_id', 'status', 'total_minor', 'created_at'],
    numericColumns: ['total_minor'],
    dateColumn: 'created_at',
  },
  bank_transactions: {
    table: 'bank_transactions',
    label: 'Bank Transactions',
    columns: ['id', 'bank_account_id', 'txn_date', 'amount_minor', 'direction', 'raw_reference', 'counterparty', 'reconciled'],
    numericColumns: ['amount_minor'],
    dateColumn: 'txn_date',
  },
  anomaly_flags: {
    table: 'anomaly_flags',
    label: 'Audit Anomaly Flags',
    columns: ['id', 'rule_id', 'severity', 'reason', 'record_ref', 'status', 'created_at'],
    numericColumns: [],
    dateColumn: 'created_at',
  },
};

export const PREBUILT_REPORTS_40: PrebuiltReportSpec[] = [
  { key: 'aging-customer-all', title: 'Customer Aging All Invoices', category: 'Receivables', sourceKey: 'tax_invoices', columns: ['invoice_number', 'counterparty_name', 'due_date', 'grand_total_minor', 'status'], filters: [{ column: 'direction', op: 'eq', value: 'OUTBOUND' }], sumColumns: ['grand_total_minor'], sortBy: 'due_date', sortDir: 'ASC' },
  { key: 'aging-customer-overdue', title: 'Customer Overdue Receivables', category: 'Receivables', sourceKey: 'tax_invoices', columns: ['invoice_number', 'counterparty_name', 'due_date', 'grand_total_minor'], filters: [{ column: 'direction', op: 'eq', value: 'OUTBOUND' }, { column: 'status', op: 'eq', value: 'OVERDUE' }], sumColumns: ['grand_total_minor'] },
  { key: 'aging-customer-by-party', title: 'Receivables Grouped by Customer', category: 'Receivables', sourceKey: 'tax_invoices', columns: ['counterparty_name', 'grand_total_minor'], filters: [{ column: 'direction', op: 'eq', value: 'OUTBOUND' }], groupBy: 'counterparty_name', sumColumns: ['grand_total_minor'] },
  { key: 'customer-directory', title: 'Customer Master Directory', category: 'Receivables', sourceKey: 'contacts', columns: ['name', 'email', 'phone', 'tax_id', 'currency'], filters: [{ column: 'kind', op: 'eq', value: 'CUSTOMER' }], sortBy: 'name', sortDir: 'ASC' },
  { key: 'aging-vendor-all', title: 'Vendor Aging Payables', category: 'Payables', sourceKey: 'vendor_bills', columns: ['bill_number', 'vendor_name', 'due_date', 'total_amount_minor', 'status'], sumColumns: ['total_amount_minor'], sortBy: 'due_date', sortDir: 'ASC' },
  { key: 'aging-vendor-overdue', title: 'Overdue Vendor Bills', category: 'Payables', sourceKey: 'vendor_bills', columns: ['bill_number', 'vendor_name', 'due_date', 'total_amount_minor'], filters: [{ column: 'status', op: 'eq', value: 'OVERDUE' }], sumColumns: ['total_amount_minor'] },
  { key: 'vendor-by-party', title: 'Payables Grouped by Vendor', category: 'Payables', sourceKey: 'vendor_bills', columns: ['vendor_name', 'total_amount_minor'], groupBy: 'vendor_name', sumColumns: ['total_amount_minor'] },
  { key: 'vendor-directory', title: 'Vendor Master Directory', category: 'Payables', sourceKey: 'contacts', columns: ['name', 'email', 'phone', 'tax_id', 'currency'], filters: [{ column: 'kind', op: 'eq', value: 'VENDOR' }], sortBy: 'name', sortDir: 'ASC' },
  { key: 'sales-register', title: 'Sales Invoice Register', category: 'Registers', sourceKey: 'tax_invoices', columns: ['invoice_number', 'issue_date', 'counterparty_name', 'subtotal_taxable_minor', 'total_tax_minor', 'grand_total_minor'], filters: [{ column: 'direction', op: 'eq', value: 'OUTBOUND' }], sumColumns: ['subtotal_taxable_minor', 'total_tax_minor', 'grand_total_minor'], sortBy: 'issue_date', sortDir: 'DESC' },
  { key: 'purchase-register', title: 'Purchase Bill Register', category: 'Registers', sourceKey: 'vendor_bills', columns: ['bill_number', 'issue_date', 'vendor_name', 'subtotal_minor', 'tax_minor', 'total_amount_minor'], sumColumns: ['subtotal_minor', 'tax_minor', 'total_amount_minor'], sortBy: 'issue_date', sortDir: 'DESC' },
  { key: 'po-register', title: 'Purchase Order Register', category: 'Registers', sourceKey: 'purchase_orders', columns: ['po_number', 'vendor_id', 'status', 'total_minor', 'created_at'], groupBy: 'status', sumColumns: ['total_minor'] },
  { key: 'journal-register', title: 'Journal Entry Register', category: 'Registers', sourceKey: 'journals', columns: ['entry_date', 'reference', 'description', 'currency', 'status'], sortBy: 'entry_date', sortDir: 'DESC' },
  { key: 'day-book', title: 'Accounting Day Book', category: 'Books', sourceKey: 'journals', columns: ['entry_date', 'reference', 'description', 'status'], filters: [{ column: 'status', op: 'eq', value: 'POSTED' }], sortBy: 'entry_date', sortDir: 'DESC' },
  { key: 'draft-journals', title: 'Unposted Draft Journals', category: 'Books', sourceKey: 'journals', columns: ['entry_date', 'reference', 'description', 'created_by'], filters: [{ column: 'status', op: 'eq', value: 'DRAFT' }] },
  { key: 'journal-lines-side', title: 'Journal Lines by Debit/Credit', category: 'Books', sourceKey: 'journal_lines', columns: ['side', 'amount_minor', 'line_memo'], groupBy: 'side', sumColumns: ['amount_minor'] },
  { key: 'bank-book-inflows', title: 'Bank Inflows Register', category: 'Books', sourceKey: 'bank_transactions', columns: ['txn_date', 'raw_reference', 'counterparty', 'amount_minor', 'reconciled'], filters: [{ column: 'direction', op: 'eq', value: 'INFLOW' }], sumColumns: ['amount_minor'] },
  { key: 'bank-book-outflows', title: 'Bank Outflows Register', category: 'Books', sourceKey: 'bank_transactions', columns: ['txn_date', 'raw_reference', 'counterparty', 'amount_minor', 'reconciled'], filters: [{ column: 'direction', op: 'eq', value: 'OUTFLOW' }], sumColumns: ['amount_minor'] },
  { key: 'bank-unreconciled', title: 'Unreconciled Bank Lines', category: 'Books', sourceKey: 'bank_transactions', columns: ['txn_date', 'direction', 'raw_reference', 'counterparty', 'amount_minor'], filters: [{ column: 'reconciled', op: 'eq', value: 0 }], sumColumns: ['amount_minor'] },
  { key: 'coa-by-type', title: 'Chart of Accounts by Type', category: 'Books', sourceKey: 'accounts', columns: ['code', 'name', 'account_type', 'currency'], groupBy: 'account_type', sortBy: 'code', sortDir: 'ASC' },
  { key: 'tax-ledger-all', title: 'GST & Tax Ledger', category: 'Tax', sourceKey: 'tax_invoices', columns: ['invoice_number', 'direction', 'supply_type', 'subtotal_taxable_minor', 'total_tax_minor'], groupBy: 'supply_type', sumColumns: ['subtotal_taxable_minor', 'total_tax_minor'] },
  { key: 'gst-intra-state', title: 'GST Intra-State Summary', category: 'Tax', sourceKey: 'tax_invoices', columns: ['invoice_number', 'counterparty_gstin', 'subtotal_taxable_minor', 'total_tax_minor'], filters: [{ column: 'supply_type', op: 'eq', value: 'INTRA_STATE' }], sumColumns: ['subtotal_taxable_minor', 'total_tax_minor'] },
  { key: 'gst-inter-state', title: 'GST Inter-State Summary', category: 'Tax', sourceKey: 'tax_invoices', columns: ['invoice_number', 'counterparty_gstin', 'subtotal_taxable_minor', 'total_tax_minor'], filters: [{ column: 'supply_type', op: 'eq', value: 'INTER_STATE' }], sumColumns: ['subtotal_taxable_minor', 'total_tax_minor'] },
  { key: 'gst-b2b-invoices', title: 'GST B2B Invoices with GSTIN', category: 'Tax', sourceKey: 'tax_invoices', columns: ['invoice_number', 'counterparty_name', 'counterparty_gstin', 'grand_total_minor'], filters: [{ column: 'counterparty_gstin', op: 'neq', value: '' }], sumColumns: ['grand_total_minor'] },
  { key: 'gst-inbound-itc', title: 'Inbound Purchase Tax Summary', category: 'Tax', sourceKey: 'tax_invoices', columns: ['invoice_number', 'counterparty_name', 'subtotal_taxable_minor', 'total_tax_minor'], filters: [{ column: 'direction', op: 'eq', value: 'INBOUND' }], sumColumns: ['subtotal_taxable_minor', 'total_tax_minor'] },
  { key: 'stock-movement-all', title: 'Stock Movement Ledger', category: 'Inventory', sourceKey: 'stock_ledger', columns: ['created_at', 'movement_type', 'qty_delta', 'unit_cost_minor', 'total_cost_minor', 'reference_id'], sumColumns: ['qty_delta', 'total_cost_minor'], sortBy: 'created_at', sortDir: 'DESC' },
  { key: 'stock-inward', title: 'Stock Inward Receipts', category: 'Inventory', sourceKey: 'stock_ledger', columns: ['created_at', 'item_id', 'qty_delta', 'total_cost_minor', 'reference_id'], filters: [{ column: 'movement_type', op: 'eq', value: 'IN' }], sumColumns: ['qty_delta', 'total_cost_minor'] },
  { key: 'stock-outward-cogs', title: 'Stock Outward & COGS', category: 'Inventory', sourceKey: 'stock_ledger', columns: ['created_at', 'item_id', 'qty_delta', 'total_cost_minor', 'reference_id'], filters: [{ column: 'movement_type', op: 'eq', value: 'OUT' }], sumColumns: ['qty_delta', 'total_cost_minor'] },
  { key: 'items-by-valuation', title: 'Items by Valuation Method', category: 'Inventory', sourceKey: 'items', columns: ['sku', 'name', 'hsn_code', 'unit', 'valuation_method', 'reorder_level'], groupBy: 'valuation_method' },
  { key: 'items-fifo', title: 'FIFO Inventory Items', category: 'Inventory', sourceKey: 'items', columns: ['sku', 'name', 'unit', 'reorder_level'], filters: [{ column: 'valuation_method', op: 'eq', value: 'FIFO' }] },
  { key: 'items-weighted-avg', title: 'Weighted Avg Inventory Items', category: 'Inventory', sourceKey: 'items', columns: ['sku', 'name', 'unit', 'reorder_level'], filters: [{ column: 'valuation_method', op: 'eq', value: 'WEIGHTED_AVG' }] },
  { key: 'payroll-register', title: 'Monthly Payroll Register', category: 'Payroll', sourceKey: 'payroll_runs', columns: ['period_key', 'status', 'total_gross_minor', 'total_deductions_minor', 'total_net_minor'], sumColumns: ['total_gross_minor', 'total_deductions_minor', 'total_net_minor'], sortBy: 'period_key', sortDir: 'DESC' },
  { key: 'payroll-locked', title: 'Locked Payroll Runs', category: 'Payroll', sourceKey: 'payroll_runs', columns: ['period_key', 'total_gross_minor', 'total_deductions_minor', 'total_net_minor'], filters: [{ column: 'status', op: 'eq', value: 'LOCKED' }], sumColumns: ['total_gross_minor', 'total_net_minor'] },
  { key: 'fixed-asset-register', title: 'Fixed Asset Register', category: 'Budgets & Assets', sourceKey: 'fixed_assets', columns: ['asset_code', 'name', 'category', 'department', 'acquisition_cost_minor', 'accumulated_dep_minor', 'net_book_value_minor', 'status'], groupBy: 'category', sumColumns: ['acquisition_cost_minor', 'accumulated_dep_minor', 'net_book_value_minor'] },
  { key: 'fixed-asset-active', title: 'Active Fixed Assets', category: 'Budgets & Assets', sourceKey: 'fixed_assets', columns: ['asset_code', 'name', 'department', 'net_book_value_minor'], filters: [{ column: 'status', op: 'eq', value: 'ACTIVE' }], sumColumns: ['net_book_value_minor'] },
  { key: 'fixed-asset-by-dept', title: 'Assets by Department', category: 'Budgets & Assets', sourceKey: 'fixed_assets', columns: ['department', 'acquisition_cost_minor', 'net_book_value_minor'], groupBy: 'department', sumColumns: ['acquisition_cost_minor', 'net_book_value_minor'] },
  { key: 'anomalies-open', title: 'Open Audit Anomaly Flags', category: 'Analytics', sourceKey: 'anomaly_flags', columns: ['rule_id', 'severity', 'reason', 'record_ref', 'created_at'], filters: [{ column: 'status', op: 'eq', value: 'OPEN' }] },
  { key: 'anomalies-by-severity', title: 'Anomalies by Severity', category: 'Analytics', sourceKey: 'anomaly_flags', columns: ['severity', 'rule_id', 'status'], groupBy: 'severity' },
  { key: 'ratio-analysis', title: 'Liquidity & Solvency Ratios', category: 'Analytics', sourceKey: 'accounts', columns: ['account_type', 'currency'], groupBy: 'account_type', sqlKind: 'PREBUILT_SQL' },
  { key: 'dso-dpo-summary', title: 'DSO & DPO Working Capital', category: 'Analytics', sourceKey: 'tax_invoices', columns: ['direction', 'grand_total_minor'], groupBy: 'direction', sumColumns: ['grand_total_minor'], sqlKind: 'PREBUILT_SQL' },
  { key: 'gross-margin-summary', title: 'Sales vs COGS Gross Margin', category: 'Analytics', sourceKey: 'stock_ledger', columns: ['movement_type', 'total_cost_minor'], groupBy: 'movement_type', sumColumns: ['total_cost_minor'], sqlKind: 'PREBUILT_SQL' },
];

export class ReportBuilderService {
  private readonly db: DatabaseSync;

  constructor(db: DatabaseSync) {
    this.db = db;
  }

  public validateColumns(sourceKey: string, requestedCols: string[]): { spec: ReportSourceSpec; cols: string[] } {
    const spec = REPORT_SOURCE_WHITELIST[sourceKey];
    if (!spec) throw new Error(`Unsupported report source: ${sourceKey}`);
    const cols = requestedCols.filter((c) => spec.columns.includes(c));
    return { spec, cols: cols.length > 0 ? cols : spec.columns.slice(0, 6) };
  }

  public runCustomQuery(sourceKey: string, requestedCols: string[]): { columns: string[]; rows: Record<string, unknown>[] } {
    const { spec, cols } = this.validateColumns(sourceKey, requestedCols);
    const rows = this.db.prepare(`SELECT ${cols.join(', ')} FROM ${spec.table} LIMIT 500`).all() as Record<string, unknown>[];
    return { columns: cols, rows };
  }

  public executeQuery(query: CustomReportQuery, title: string = 'Custom Report'): ReportExecutionResult {
    const { spec, cols } = this.validateColumns(query.sourceKey, query.columns);
    const selectCols = new Set(cols);
    if (query.groupBy && spec.columns.includes(query.groupBy)) selectCols.add(query.groupBy);
    for (const sc of query.sumColumns ?? []) {
      if (spec.columns.includes(sc)) selectCols.add(sc);
    }

    const whereClauses: string[] = [];
    const params: Array<string | number> = [];

    for (const f of query.filters ?? []) {
      if (!spec.columns.includes(f.column)) continue;
      if (f.op === 'eq') {
        whereClauses.push(`${f.column} = ?`);
        params.push(f.value);
      } else if (f.op === 'neq') {
        whereClauses.push(`${f.column} != ?`);
        params.push(f.value);
      } else if (f.op === 'contains') {
        whereClauses.push(`lower(CAST(${f.column} AS TEXT)) LIKE ?`);
        params.push(`%${String(f.value).toLowerCase()}%`);
      } else if (f.op === 'gte') {
        whereClauses.push(`${f.column} >= ?`);
        params.push(f.value);
      } else if (f.op === 'lte') {
        whereClauses.push(`${f.column} <= ?`);
        params.push(f.value);
      }
    }

    const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';
    let orderSql = '';
    if (query.sortBy && spec.columns.includes(query.sortBy)) {
      const dir = query.sortDir === 'DESC' ? 'DESC' : 'ASC';
      orderSql = `ORDER BY ${query.sortBy} ${dir}`;
    }
    const safeLimit = Math.min(Math.max(1, query.limit ?? 500), 2000);
    const sql = `SELECT ${[...selectCols].join(', ')} FROM ${spec.table} ${whereSql} ${orderSql} LIMIT ${safeLimit}`;
    const rows = this.db.prepare(sql).all(...params) as Record<string, unknown>[];

    const subtotals: Record<string, number> = {};
    const sumCols = (query.sumColumns ?? []).filter((c) => spec.numericColumns.includes(c));
    for (const c of sumCols) {
      subtotals[c] = rows.reduce((acc, r) => acc + Number(r[c] ?? 0), 0);
    }

    const groupTotals: Array<{ groupValue: string; count: number; sums: Record<string, number> }> = [];
    if (query.groupBy && spec.columns.includes(query.groupBy)) {
      const grpMap = new Map<string, { count: number; sums: Record<string, number> }>();
      for (const r of rows) {
        const gVal = String(r[query.groupBy] ?? '(Blank)');
        const cur = grpMap.get(gVal) ?? { count: 0, sums: {} };
        cur.count += 1;
        for (const sc of sumCols) {
          cur.sums[sc] = (cur.sums[sc] ?? 0) + Number(r[sc] ?? 0);
        }
        grpMap.set(gVal, cur);
      }
      for (const [groupValue, info] of grpMap.entries()) {
        groupTotals.push({ groupValue, count: info.count, sums: info.sums });
      }
    }

    return {
      title,
      columns: cols,
      rows,
      subtotals,
      groupTotals,
      rowCount: rows.length,
    };
  }

  public runPrebuiltReport(reportKey: string): ReportExecutionResult {
    const spec = PREBUILT_REPORTS_40.find((r) => r.key === reportKey);
    if (!spec) throw new Error(`Unknown prebuilt report: ${reportKey}`);

    if (spec.key === 'ratio-analysis') {
      return this.computeFinancialRatios();
    }
    if (spec.key === 'dso-dpo-summary') {
      return this.computeWorkingCapitalMetrics();
    }
    if (spec.key === 'gross-margin-summary') {
      return this.computeGrossMarginSummary();
    }

    return this.executeQuery(
      {
        sourceKey: spec.sourceKey,
        columns: spec.columns,
        filters: spec.filters,
        groupBy: spec.groupBy,
        sumColumns: spec.sumColumns,
        sortBy: spec.sortBy,
        sortDir: spec.sortDir,
      },
      spec.title,
    );
  }

  public computeFinancialRatios(): ReportExecutionResult {
    const rows = this.db
      .prepare(
        `SELECT a.account_type,
                COALESCE(SUM(CASE WHEN jl.side = 'DEBIT' THEN jl.amount_minor ELSE -jl.amount_minor END), 0) AS net_dr
         FROM accounts a
         LEFT JOIN journal_lines jl ON jl.account_id = a.id
         LEFT JOIN journal_entries je ON je.id = jl.entry_id AND je.status = 'POSTED'
         GROUP BY a.account_type`,
      )
      .all() as Array<{ account_type: string; net_dr: number }>;

    const map = new Map<string, number>();
    for (const r of rows) map.set(r.account_type, Number(r.net_dr));

    const assets = Math.max(0, map.get('ASSET') ?? 0);
    const liabilities = Math.max(0, -(map.get('LIABILITY') ?? 0));
    const equity = Math.max(0, -(map.get('EQUITY') ?? 0));
    const revenue = Math.max(0, -(map.get('REVENUE') ?? 0));
    const expense = Math.max(0, map.get('EXPENSE') ?? 0);
    const netProfit = revenue - expense;

    const currentRatioPct = liabilities > 0 ? Math.round((assets * 100) / liabilities) : 0;
    const debtToEquityPct = equity > 0 ? Math.round((liabilities * 100) / equity) : 0;
    const netMarginPct = revenue > 0 ? Math.round((netProfit * 100) / revenue) : 0;

    return {
      title: 'Liquidity & Solvency Ratios',
      columns: ['metric', 'basis_points_or_minor'],
      rows: [
        { metric: 'Total Assets (minor)', basis_points_or_minor: assets },
        { metric: 'Total Liabilities (minor)', basis_points_or_minor: liabilities },
        { metric: 'Total Equity (minor)', basis_points_or_minor: equity },
        { metric: 'Current Ratio (%)', basis_points_or_minor: currentRatioPct },
        { metric: 'Debt to Equity (%)', basis_points_or_minor: debtToEquityPct },
        { metric: 'Net Profit Margin (%)', basis_points_or_minor: netMarginPct },
      ],
      subtotals: {},
      groupTotals: [],
      rowCount: 6,
    };
  }

  public computeWorkingCapitalMetrics(): ReportExecutionResult {
    const arRow = this.db
      .prepare("SELECT COALESCE(SUM(grand_total_minor), 0) AS total, COUNT(*) AS cnt FROM tax_invoices WHERE direction = 'OUTBOUND'")
      .get() as { total: number; cnt: number };
    const apRow = this.db
      .prepare('SELECT COALESCE(SUM(total_amount_minor), 0) AS total, COUNT(*) AS cnt FROM vendor_bills')
      .get() as { total: number; cnt: number };

    return {
      title: 'DSO & DPO Working Capital',
      columns: ['metric', 'amount_minor', 'document_count'],
      rows: [
        { metric: 'Total Outbound Receivables', amount_minor: Number(arRow.total), document_count: Number(arRow.cnt) },
        { metric: 'Total Vendor Payables', amount_minor: Number(apRow.total), document_count: Number(apRow.cnt) },
      ],
      subtotals: { amount_minor: Number(arRow.total) + Number(apRow.total) },
      groupTotals: [],
      rowCount: 2,
    };
  }

  public computeGrossMarginSummary(): ReportExecutionResult {
    const salesRow = this.db
      .prepare("SELECT COALESCE(SUM(subtotal_taxable_minor), 0) AS total FROM tax_invoices WHERE direction = 'OUTBOUND'")
      .get() as { total: number };
    const cogsRow = this.db
      .prepare("SELECT COALESCE(SUM(total_cost_minor), 0) AS total FROM stock_ledger WHERE movement_type = 'OUT'")
      .get() as { total: number };

    const sales = Number(salesRow.total);
    const cogs = Number(cogsRow.total);
    const grossMargin = sales - cogs;

    return {
      title: 'Sales vs COGS Gross Margin',
      columns: ['component', 'amount_minor'],
      rows: [
        { component: 'Net Sales (Excl. Tax)', amount_minor: sales },
        { component: 'COGS (Stock Outward)', amount_minor: cogs },
        { component: 'Gross Margin', amount_minor: grossMargin },
      ],
      subtotals: { amount_minor: grossMargin },
      groupTotals: [],
      rowCount: 3,
    };
  }

  public exportResultCsv(result: ReportExecutionResult): string {
    return buildCsvDocument(
      result.columns,
      result.rows.map((r) => result.columns.map((c) => r[c] ?? '')),
      { includeBom: true },
    );
  }

  public saveReport(
    name: string,
    sourceKey: string,
    columns: string[],
    actorId: string,
    filters: ReportFilterRule[] = [],
  ): { id: string } {
    if (!REPORT_SOURCE_WHITELIST[sourceKey]) throw new Error('Invalid sourceKey');
    if (!name.trim()) throw new Error('Report name is required');
    const id = randomUUID();
    this.db
      .prepare('INSERT INTO saved_reports (id, name, source_key, columns_json, filters_json, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(id, name.trim(), sourceKey, JSON.stringify(columns), JSON.stringify(filters), actorId, new Date().toISOString());
    return { id };
  }

  public deleteSavedReport(reportId: string): boolean {
    const res = this.db.prepare('DELETE FROM saved_reports WHERE id = ?').run(reportId);
    return Number(res.changes) > 0;
  }

  public listSavedReports(): Record<string, unknown>[] {
    return this.db.prepare('SELECT * FROM saved_reports ORDER BY created_at DESC LIMIT 100').all() as Record<string, unknown>[];
  }

  public runSavedReport(reportId: string): ReportExecutionResult {
    const row = this.db.prepare('SELECT * FROM saved_reports WHERE id = ?').get(reportId) as Record<string, unknown> | undefined;
    if (!row) throw new Error('Saved report not found');
    const cols = JSON.parse(String(row.columns_json || '[]')) as string[];
    const filters = JSON.parse(String(row.filters_json || '[]')) as ReportFilterRule[];
    return this.executeQuery(
      {
        sourceKey: String(row.source_key),
        columns: cols,
        filters: Array.isArray(filters) ? filters : [],
      },
      String(row.name),
    );
  }

  public saveSnapshot(reportKey: string, title: string, rows: unknown[][], actorId: string): { id: string } {
    const id = randomUUID();
    this.db
      .prepare('INSERT INTO report_snapshots (id, report_key, title, row_count, payload_json, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(id, reportKey, title, rows.length, JSON.stringify(rows), actorId, new Date().toISOString());
    return { id };
  }

  public listSnapshots(): Record<string, unknown>[] {
    return this.db
      .prepare('SELECT id, report_key, title, row_count, created_by, created_at FROM report_snapshots ORDER BY created_at DESC LIMIT 50')
      .all() as Record<string, unknown>[];
  }

  public getSnapshot(snapshotId: string): { id: string; title: string; rows: unknown[][] } | null {
    const row = this.db.prepare('SELECT id, title, payload_json FROM report_snapshots WHERE id = ?').get(snapshotId) as
      | { id: string; title: string; payload_json: string }
      | undefined;
    if (!row) return null;
    return { id: row.id, title: row.title, rows: JSON.parse(row.payload_json) as unknown[][] };
  }

  public updateSavedReport(
    reportId: string,
    patch: { name?: string; columns?: string[]; filters?: ReportFilterRule[] },
  ): Record<string, unknown> {
    const existing = this.db.prepare('SELECT * FROM saved_reports WHERE id = ?').get(reportId) as Record<string, unknown> | undefined;
    if (!existing) throw new Error('Saved report not found');

    const nextName = patch.name !== undefined ? patch.name.trim() : String(existing.name);
    if (!nextName) throw new Error('Report name cannot be empty');

    const sourceKey = String(existing.source_key);
    const cols = patch.columns ? this.validateColumns(sourceKey, patch.columns).cols : (JSON.parse(String(existing.columns_json)) as string[]);
    const filters = patch.filters ?? (JSON.parse(String(existing.filters_json || '[]')) as ReportFilterRule[]);

    this.db
      .prepare('UPDATE saved_reports SET name = ?, columns_json = ?, filters_json = ? WHERE id = ?')
      .run(nextName, JSON.stringify(cols), JSON.stringify(filters), reportId);
    return this.db.prepare('SELECT * FROM saved_reports WHERE id = ?').get(reportId) as Record<string, unknown>;
  }

  public cloneSavedReport(reportId: string, newName: string, actorId: string): { id: string } {
    const existing = this.db.prepare('SELECT * FROM saved_reports WHERE id = ?').get(reportId) as Record<string, unknown> | undefined;
    if (!existing) throw new Error('Saved report not found');
    const cols = JSON.parse(String(existing.columns_json || '[]')) as string[];
    const filters = JSON.parse(String(existing.filters_json || '[]')) as ReportFilterRule[];
    return this.saveReport(newName, String(existing.source_key), cols, actorId, filters);
  }

  private diffDays(fromIso: string, toIso: string): number {
    const a = Date.parse(`${fromIso.slice(0, 10)}T00:00:00Z`);
    const b = Date.parse(`${toIso.slice(0, 10)}T00:00:00Z`);
    if (Number.isNaN(a) || Number.isNaN(b)) return 0;
    return Math.floor((b - a) / 86_400_000);
  }

  public computeAgedReceivablesBuckets(asOfDate: string): {
    asOfDate: string;
    buckets: { current: number; d1_30: number; d31_60: number; d61_90: number; d90plus: number; totalMinor: number };
    byCustomer: Array<{ customer: string; current: number; d1_30: number; d31_60: number; d61_90: number; d90plus: number; totalMinor: number }>;
  } {
    const rows = this.db
      .prepare("SELECT counterparty_name, due_date, grand_total_minor FROM tax_invoices WHERE direction = 'OUTBOUND' AND status NOT IN ('PAID', 'VOID')")
      .all() as Array<{ counterparty_name: string; due_date: string; grand_total_minor: number }>;

    const buckets = { current: 0, d1_30: 0, d31_60: 0, d61_90: 0, d90plus: 0, totalMinor: 0 };
    const custMap = new Map<string, { current: number; d1_30: number; d31_60: number; d61_90: number; d90plus: number; totalMinor: number }>();

    for (const r of rows) {
      const amt = Number(r.grand_total_minor);
      const daysOver = this.diffDays(r.due_date, asOfDate);
      const c = custMap.get(r.counterparty_name) ?? { current: 0, d1_30: 0, d31_60: 0, d61_90: 0, d90plus: 0, totalMinor: 0 };

      if (daysOver <= 0) {
        buckets.current += amt;
        c.current += amt;
      } else if (daysOver <= 30) {
        buckets.d1_30 += amt;
        c.d1_30 += amt;
      } else if (daysOver <= 60) {
        buckets.d31_60 += amt;
        c.d31_60 += amt;
      } else if (daysOver <= 90) {
        buckets.d61_90 += amt;
        c.d61_90 += amt;
      } else {
        buckets.d90plus += amt;
        c.d90plus += amt;
      }
      buckets.totalMinor += amt;
      c.totalMinor += amt;
      custMap.set(r.counterparty_name, c);
    }

    const byCustomer = [...custMap.entries()]
      .map(([customer, stats]) => ({ customer, ...stats }))
      .sort((a, b) => b.totalMinor - a.totalMinor);

    return { asOfDate, buckets, byCustomer };
  }

  public computeAgedPayablesBuckets(asOfDate: string): {
    asOfDate: string;
    buckets: { current: number; d1_30: number; d31_60: number; d61_90: number; d90plus: number; totalMinor: number };
    byVendor: Array<{ vendor: string; current: number; d1_30: number; d31_60: number; d61_90: number; d90plus: number; totalMinor: number }>;
  } {
    const rows = this.db
      .prepare("SELECT vendor_name, due_date, total_amount_minor FROM vendor_bills WHERE status NOT IN ('PAID', 'CANCELLED')")
      .all() as Array<{ vendor_name: string; due_date: string; total_amount_minor: number }>;

    const buckets = { current: 0, d1_30: 0, d31_60: 0, d61_90: 0, d90plus: 0, totalMinor: 0 };
    const vendMap = new Map<string, { current: number; d1_30: number; d31_60: number; d61_90: number; d90plus: number; totalMinor: number }>();

    for (const r of rows) {
      const amt = Number(r.total_amount_minor);
      const daysOver = this.diffDays(r.due_date, asOfDate);
      const v = vendMap.get(r.vendor_name) ?? { current: 0, d1_30: 0, d31_60: 0, d61_90: 0, d90plus: 0, totalMinor: 0 };

      if (daysOver <= 0) {
        buckets.current += amt;
        v.current += amt;
      } else if (daysOver <= 30) {
        buckets.d1_30 += amt;
        v.d1_30 += amt;
      } else if (daysOver <= 60) {
        buckets.d31_60 += amt;
        v.d31_60 += amt;
      } else if (daysOver <= 90) {
        buckets.d61_90 += amt;
        v.d61_90 += amt;
      } else {
        buckets.d90plus += amt;
        v.d90plus += amt;
      }
      buckets.totalMinor += amt;
      v.totalMinor += amt;
      vendMap.set(r.vendor_name, v);
    }

    const byVendor = [...vendMap.entries()]
      .map(([vendor, stats]) => ({ vendor, ...stats }))
      .sort((a, b) => b.totalMinor - a.totalMinor);

    return { asOfDate, buckets, byVendor };
  }

  public computeStockAgingBuckets(asOfDate: string): Array<{
    sku: string;
    name: string;
    age0_30Minor: number;
    age31_60Minor: number;
    age61_90Minor: number;
    age90plusMinor: number;
    totalValueMinor: number;
  }> {
    const rows = this.db
      .prepare(
        `SELECT i.sku, i.name, b.received_at, b.qty_remaining, b.unit_cost_minor
         FROM stock_batches b
         JOIN items i ON i.id = b.item_id
         WHERE b.qty_remaining > 0
         ORDER BY i.sku ASC`,
      )
      .all() as Array<{ sku: string; name: string; received_at: string; qty_remaining: number; unit_cost_minor: number }>;

    const map = new Map<
      string,
      { sku: string; name: string; age0_30Minor: number; age31_60Minor: number; age61_90Minor: number; age90plusMinor: number; totalValueMinor: number }
    >();

    for (const r of rows) {
      const val = Number(r.qty_remaining) * Number(r.unit_cost_minor);
      const age = this.diffDays(r.received_at, asOfDate);
      const cur = map.get(r.sku) ?? {
        sku: r.sku,
        name: r.name,
        age0_30Minor: 0,
        age31_60Minor: 0,
        age61_90Minor: 0,
        age90plusMinor: 0,
        totalValueMinor: 0,
      };
      if (age <= 30) cur.age0_30Minor += val;
      else if (age <= 60) cur.age31_60Minor += val;
      else if (age <= 90) cur.age61_90Minor += val;
      else cur.age90plusMinor += val;
      cur.totalValueMinor += val;
      map.set(r.sku, cur);
    }

    return [...map.values()];
  }

  public computeAccountGroupRollups(): Array<{ accountType: string; accountCount: number; netDebitMinor: number }> {
    const rows = this.db
      .prepare(
        `SELECT a.account_type,
                COUNT(DISTINCT a.id) AS account_count,
                COALESCE(SUM(CASE WHEN jl.side = 'DEBIT' THEN jl.amount_minor WHEN jl.side = 'CREDIT' THEN -jl.amount_minor ELSE 0 END), 0) AS net_dr
         FROM accounts a
         LEFT JOIN journal_lines jl ON jl.account_id = a.id
         LEFT JOIN journal_entries je ON je.id = jl.entry_id AND je.status = 'POSTED'
         GROUP BY a.account_type
         ORDER BY a.account_type ASC`,
      )
      .all() as Array<{ account_type: string; account_count: number; net_dr: number }>;

    return rows.map((r) => ({
      accountType: r.account_type,
      accountCount: Number(r.account_count),
      netDebitMinor: Number(r.net_dr),
    }));
  }

  public computeCollectionEfficiency(): {
    totalInvoicedMinor: number;
    collectedPaidMinor: number;
    collectionRateBps: number;
    openInvoiceCount: number;
    paidInvoiceCount: number;
  } {
    const rows = this.db
      .prepare("SELECT status, grand_total_minor FROM tax_invoices WHERE direction = 'OUTBOUND' AND status != 'VOID'")
      .all() as Array<{ status: string; grand_total_minor: number }>;

    let totalInvoicedMinor = 0;
    let collectedPaidMinor = 0;
    let openInvoiceCount = 0;
    let paidInvoiceCount = 0;

    for (const r of rows) {
      const amt = Number(r.grand_total_minor);
      totalInvoicedMinor += amt;
      if (r.status === 'PAID') {
        collectedPaidMinor += amt;
        paidInvoiceCount += 1;
      } else {
        openInvoiceCount += 1;
      }
    }

    const collectionRateBps = totalInvoicedMinor > 0 ? Math.round((collectedPaidMinor * 10000) / totalInvoicedMinor) : 0;
    return { totalInvoicedMinor, collectedPaidMinor, collectionRateBps, openInvoiceCount, paidInvoiceCount };
  }

  public computeExpenseByCategory(): Array<{ category: string; claimCount: number; totalAmountMinor: number }> {
    const rows = this.db
      .prepare('SELECT category, COUNT(*) AS cnt, COALESCE(SUM(total_amount_minor), 0) AS total FROM expense_claims GROUP BY category ORDER BY total DESC')
      .all() as Array<{ category: string; cnt: number; total: number }>;
    return rows.map((r) => ({
      category: r.category,
      claimCount: Number(r.cnt),
      totalAmountMinor: Number(r.total),
    }));
  }

  public computeGstPeriodSummary(periodPrefix: string): {
    periodPrefix: string;
    outboundTaxableMinor: number;
    outboundTaxMinor: number;
    inboundItcTaxableMinor: number;
    inboundItcTaxMinor: number;
    netGstPayableMinor: number;
  } {
    const likePattern = `${periodPrefix}%`;
    const outRow = this.db
      .prepare("SELECT COALESCE(SUM(subtotal_taxable_minor), 0) AS taxable, COALESCE(SUM(total_tax_minor), 0) AS tax FROM tax_invoices WHERE direction = 'OUTBOUND' AND issue_date LIKE ?")
      .get(likePattern) as { taxable: number; tax: number };
    const inRow = this.db
      .prepare("SELECT COALESCE(SUM(subtotal_taxable_minor), 0) AS taxable, COALESCE(SUM(total_tax_minor), 0) AS tax FROM tax_invoices WHERE direction = 'INBOUND' AND issue_date LIKE ?")
      .get(likePattern) as { taxable: number; tax: number };

    const outTax = Number(outRow.tax);
    const inTax = Number(inRow.tax);
    return {
      periodPrefix,
      outboundTaxableMinor: Number(outRow.taxable),
      outboundTaxMinor: outTax,
      inboundItcTaxableMinor: Number(inRow.taxable),
      inboundItcTaxMinor: inTax,
      netGstPayableMinor: outTax - inTax,
    };
  }

  public computeTdsPayableSummary(): Array<{ sectionCode: string; invoiceCount: number; totalTaxableMinor: number }> {
    const rows = this.db
      .prepare("SELECT COALESCE(tds_section, 'NONE') AS sec, COUNT(*) AS cnt, COALESCE(SUM(subtotal_taxable_minor), 0) AS taxable FROM tax_invoices WHERE tds_section IS NOT NULL AND tds_section != 'NONE' GROUP BY tds_section ORDER BY taxable DESC")
      .all() as Array<{ sec: string; cnt: number; taxable: number }>;
    return rows.map((r) => ({
      sectionCode: r.sec,
      invoiceCount: Number(r.cnt),
      totalTaxableMinor: Number(r.taxable),
    }));
  }

  public computeComparativeProfitAndLoss(periodA: string, periodB: string): {
    periodA: string;
    periodB: string;
    periodARevenueMinor: number;
    periodBRevenueMinor: number;
    revenueVarianceMinor: number;
    periodAExpenseMinor: number;
    periodBExpenseMinor: number;
    expenseVarianceMinor: number;
  } {
    const fetchPeriodSums = (prefix: string) => {
      const rows = this.db
        .prepare(
          `SELECT a.account_type,
                  COALESCE(SUM(CASE WHEN jl.side = 'DEBIT' THEN jl.amount_minor ELSE -jl.amount_minor END), 0) AS net_dr
           FROM journal_lines jl
           JOIN journal_entries je ON je.id = jl.entry_id
           JOIN accounts a ON a.id = jl.account_id
           WHERE je.status = 'POSTED' AND je.entry_date LIKE ?
           GROUP BY a.account_type`,
        )
        .all(`${prefix}%`) as Array<{ account_type: string; net_dr: number }>;
      let rev = 0;
      let exp = 0;
      for (const r of rows) {
        if (r.account_type === 'REVENUE') rev += -Number(r.net_dr);
        if (r.account_type === 'EXPENSE') exp += Number(r.net_dr);
      }
      return { rev, exp };
    };
    const a = fetchPeriodSums(periodA);
    const b = fetchPeriodSums(periodB);
    return {
      periodA,
      periodB,
      periodARevenueMinor: a.rev,
      periodBRevenueMinor: b.rev,
      revenueVarianceMinor: a.rev - b.rev,
      periodAExpenseMinor: a.exp,
      periodBExpenseMinor: b.exp,
      expenseVarianceMinor: a.exp - b.exp,
    };
  }
}

export async function registerReportBuilderRoutes(
  req: IncomingMessage,
  res: ServerResponse,
  method: string,
  pathname: string,
  parsedUrl: URL,
  readJsonBody: <T>(r: IncomingMessage) => Promise<T>,
  sendJson: (r: ServerResponse, status: number, payload: unknown) => void,
  db: DatabaseSync,
  actorId: string,
): Promise<boolean> {
  if (!pathname.startsWith('/api/report-builder/')) return false;
  const svc = new ReportBuilderService(db);

  if (method === 'GET' && pathname === '/api/report-builder/prebuilt') {
    sendJson(res, 200, { reports: PREBUILT_REPORTS_40, sources: REPORT_SOURCE_WHITELIST });
    return true;
  }
  if (method === 'GET' && pathname.startsWith('/api/report-builder/prebuilt/')) {
    const key = decodeURIComponent(pathname.slice('/api/report-builder/prebuilt/'.length));
    const result = svc.runPrebuiltReport(key);
    const fmt = (parsedUrl.searchParams.get('format') ?? 'json').toLowerCase();
    if (fmt === 'csv') {
      const csv = svc.exportResultCsv(result);
      const buf = Buffer.from(csv, 'utf8');
      res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Length': buf.length });
      res.end(buf);
      return true;
    }
    sendJson(res, 200, result);
    return true;
  }
  if (method === 'POST' && pathname === '/api/report-builder/query') {
    const body = await readJsonBody<CustomReportQuery & { title?: string }>(req);
    sendJson(res, 200, svc.executeQuery(body, body.title));
    return true;
  }
  if (method === 'GET' && pathname === '/api/report-builder/saved') {
    sendJson(res, 200, { reports: svc.listSavedReports() });
    return true;
  }
  if (method === 'POST' && pathname === '/api/report-builder/saved') {
    const body = await readJsonBody<{ name: string; sourceKey: string; columns: string[]; filters?: ReportFilterRule[] }>(req);
    sendJson(res, 201, svc.saveReport(body.name, body.sourceKey, body.columns, actorId, body.filters));
    return true;
  }
  if (method === 'DELETE' && pathname.startsWith('/api/report-builder/saved/')) {
    const id = decodeURIComponent(pathname.slice('/api/report-builder/saved/'.length));
    sendJson(res, 200, { deleted: svc.deleteSavedReport(id) });
    return true;
  }
  if (method === 'GET' && pathname === '/api/report-builder/aging/receivables') {
    const asOf = parsedUrl.searchParams.get('asOf') ?? new Date().toISOString().slice(0, 10);
    sendJson(res, 200, svc.computeAgedReceivablesBuckets(asOf));
    return true;
  }
  if (method === 'GET' && pathname === '/api/report-builder/aging/payables') {
    const asOf = parsedUrl.searchParams.get('asOf') ?? new Date().toISOString().slice(0, 10);
    sendJson(res, 200, svc.computeAgedPayablesBuckets(asOf));
    return true;
  }
  if (method === 'GET' && pathname === '/api/report-builder/aging/stock') {
    const asOf = parsedUrl.searchParams.get('asOf') ?? new Date().toISOString().slice(0, 10);
    sendJson(res, 200, { items: svc.computeStockAgingBuckets(asOf) });
    return true;
  }
  if (method === 'GET' && pathname === '/api/report-builder/gst-summary') {
    const period = parsedUrl.searchParams.get('period') ?? new Date().toISOString().slice(0, 7);
    sendJson(res, 200, svc.computeGstPeriodSummary(period));
    return true;
  }
  if (method === 'GET' && pathname === '/api/report-builder/collection-efficiency') {
    sendJson(res, 200, svc.computeCollectionEfficiency());
    return true;
  }
  if (method === 'GET' && pathname === '/api/report-builder/comparative-pnl') {
    const a = parsedUrl.searchParams.get('a') ?? new Date().toISOString().slice(0, 7);
    const b = parsedUrl.searchParams.get('b') ?? new Date().toISOString().slice(0, 7);
    sendJson(res, 200, svc.computeComparativeProfitAndLoss(a, b));
    return true;
  }
  if (method === 'POST' && pathname === '/api/report-builder/saved/clone') {
    const body = await readJsonBody<{ reportId: string; newName: string }>(req);
    sendJson(res, 201, svc.cloneSavedReport(body.reportId, body.newName, actorId));
    return true;
  }
  if (method === 'GET' && pathname === '/api/report-builder/snapshots') {
    sendJson(res, 200, { snapshots: svc.listSnapshots() });
    return true;
  }
  return false;
}
