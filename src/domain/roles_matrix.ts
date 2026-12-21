export interface PermissionDef {
  key: string;
  module: string;
  label: string;
  description: string;
}

export interface RoleDefinition {
  id: string;
  name: string;
  isSystem: boolean;
  permissions: string[];
}

export const PERMISSION_CATALOG: PermissionDef[] = [
  { key: 'dashboard.view', module: 'core', label: 'View Dashboard', description: 'Read overview KPIs and charts.' },
  { key: 'journals.read', module: 'ledger', label: 'Read Journals', description: 'View journal entries and general ledger.' },
  { key: 'journals.create', module: 'ledger', label: 'Create Journals', description: 'Create draft journal entries.' },
  { key: 'journals.post', module: 'ledger', label: 'Post Journals', description: 'Post entries permanently to the ledger.' },
  { key: 'journals.reverse', module: 'ledger', label: 'Reverse Journals', description: 'Create counter-posting reversals.' },
  { key: 'accounts.read', module: 'ledger', label: 'Read Accounts', description: 'View chart of accounts.' },
  { key: 'accounts.manage', module: 'ledger', label: 'Manage Accounts', description: 'Create, rename, or deactivate accounts.' },
  { key: 'periods.lock', module: 'ledger', label: 'Lock Fiscal Periods', description: 'Close and reopen fiscal periods.' },
  { key: 'crm.read', module: 'crm', label: 'Read Customers & Leads', description: 'View customers, vendors, and leads.' },
  { key: 'crm.write', module: 'crm', label: 'Edit Customers & Leads', description: 'Create and update CRM records.' },
  { key: 'crm.delete', module: 'crm', label: 'Delete Customers & Leads', description: 'Archive or delete unlinked CRM records.' },
  { key: 'invoices.read', module: 'sales', label: 'Read Invoices', description: 'View quotes, invoices, and receipts.' },
  { key: 'invoices.write', module: 'sales', label: 'Create/Edit Invoices', description: 'Draft quotes and sales invoices.' },
  { key: 'invoices.approve', module: 'sales', label: 'Post Invoices', description: 'Finalize and post tax invoices.' },
  { key: 'expenses.read', module: 'purchase', label: 'Read Expenses & Bills', description: 'View vendor bills and expense claims.' },
  { key: 'expenses.write', module: 'purchase', label: 'Record Expenses & Bills', description: 'Create vendor bills and claims.' },
  { key: 'expenses.approve', module: 'purchase', label: 'Approve Bills', description: 'Approve bills and purchase orders.' },
  { key: 'inventory.read', module: 'inventory', label: 'Read Inventory', description: 'View items, warehouses, and stock ledger.' },
  { key: 'inventory.adjust', module: 'inventory', label: 'Adjust Stock', description: 'Post stock adjustments and transfers.' },
  { key: 'payroll.read', module: 'payroll', label: 'Read Payroll', description: 'View employees and payroll runs.' },
  { key: 'payroll.run', module: 'payroll', label: 'Run Payroll', description: 'Process, lock, and post monthly payroll.' },
  { key: 'assets.read', module: 'assets', label: 'Read Fixed Assets', description: 'View asset register and schedules.' },
  { key: 'assets.manage', module: 'assets', label: 'Manage Assets', description: 'Add, depreciate, or dispose assets.' },
  { key: 'budgets.read', module: 'budgets', label: 'Read Budgets', description: 'View budget plans and variance reports.' },
  { key: 'budgets.manage', module: 'budgets', label: 'Manage Budgets', description: 'Create and update budget plans.' },
  { key: 'tax.read', module: 'tax', label: 'Read Tax Reports', description: 'View GST and TDS summaries.' },
  { key: 'tax.export', module: 'tax', label: 'Export Tax Returns', description: 'Download GSTR, Tally XML, and Form 26Q.' },
  { key: 'reports.read', module: 'reports', label: 'Read Reports', description: 'View financial and analytical reports.' },
  { key: 'reports.export', module: 'reports', label: 'Export Reports', description: 'Download CSV, PDF, and XLSX exports.' },
  { key: 'settings.read', module: 'admin', label: 'Read Settings', description: 'View business profile and preferences.' },
  { key: 'settings.manage', module: 'admin', label: 'Manage Settings', description: 'Update business profile, tax, and sync.' },
  { key: 'users.manage', module: 'admin', label: 'Manage Users & Roles', description: 'Create, disable, and assign roles.' },
  { key: 'backup.manage', module: 'admin', label: 'Backup & Restore', description: 'Download encrypted backups and restore.' },
];

export const DEFAULT_ROLES: RoleDefinition[] = [
  {
    id: 'ADMIN',
    name: 'Administrator',
    isSystem: true,
    permissions: PERMISSION_CATALOG.map((p) => p.key),
  },
  {
    id: 'ACCOUNTANT',
    name: 'Accountant',
    isSystem: true,
    permissions: PERMISSION_CATALOG
      .map((p) => p.key)
      .filter((k) => k !== 'users.manage' && k !== 'backup.manage' && k !== 'settings.manage'),
  },
  {
    id: 'SALES',
    name: 'Sales Executive',
    isSystem: true,
    permissions: [
      'dashboard.view',
      'crm.read',
      'crm.write',
      'invoices.read',
      'invoices.write',
      'inventory.read',
      'reports.read',
    ],
  },
  {
    id: 'VIEWER',
    name: 'Read-Only Viewer',
    isSystem: true,
    permissions: [
      'dashboard.view',
      'journals.read',
      'accounts.read',
      'crm.read',
      'invoices.read',
      'expenses.read',
      'inventory.read',
      'assets.read',
      'budgets.read',
      'reports.read',
    ],
  },
];

export function hasPermission(role: RoleDefinition, permissionKey: string): boolean {
  return role.permissions.includes(permissionKey);
}

export function diffRolePermissions(
  before: string[],
  after: string[],
): { added: string[]; removed: string[] } {
  const b = new Set(before);
  const a = new Set(after);
  const added = [...a].filter((k) => !b.has(k));
  const removed = [...b].filter((k) => !a.has(k));
  return { added, removed };
}

export function cloneRole(source: RoleDefinition, newId: string, newName: string): RoleDefinition {
  return {
    id: newId,
    name: newName,
    isSystem: false,
    permissions: [...source.permissions],
  };
}

