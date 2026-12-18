export const ROUTE_GROUPS = [
  'CORE LEDGER',
  'SALES',
  'PURCHASES',
  'BANKING',
  'INVENTORY',
  'PEOPLE',
  'COMPLIANCE',
  'REPORTS',
  'AUTOMATION',
  'SETTINGS',
];

export const APP_ROUTES = [
  { path: 'overview', title: 'Dashboard', group: 'CORE LEDGER', perm: null },
  { path: 'crud', title: 'Chart of Accounts & Master', group: 'CORE LEDGER', perm: 'journals' },
  { path: 'journals', title: 'Journal Entries', group: 'CORE LEDGER', perm: 'journals' },
  { path: 'import', title: 'CSV Import Wizard', group: 'CORE LEDGER', perm: 'journals' },
  { path: 'notifications', title: 'Notifications', group: 'CORE LEDGER', perm: null },

  { path: 'customers', title: 'Customers & Leads', group: 'SALES', perm: 'crm' },
  { path: 'quotes', title: 'Quotes & Invoices', group: 'SALES', perm: 'crm' },
  { path: 'subscriptions', title: 'Subscriptions', group: 'SALES', perm: 'crm' },
  { path: 'tickets', title: 'Tickets & Tasks', group: 'SALES', perm: 'crm' },

  { path: 'expenses', title: 'Expenses & Vendor Bills', group: 'PURCHASES', perm: 'expenses' },
  { path: 'procurement', title: 'Purchase Orders & GRN', group: 'PURCHASES', perm: 'expenses' },

  { path: 'reconcile', title: 'Bank Reconciliation', group: 'BANKING', perm: 'journals' },
  { path: 'fx', title: 'FX Rates & Revaluation', group: 'BANKING', perm: 'journals' },
  { path: 'accruals', title: 'Accruals', group: 'BANKING', perm: 'journals' },
  { path: 'depth', title: 'Treasury, Loans & Entities', group: 'BANKING', perm: 'journals' },

  { path: 'inventory', title: 'Inventory & Valuation', group: 'INVENTORY', perm: 'journals' },

  { path: 'payroll', title: 'Payroll & Statutory', group: 'PEOPLE', perm: 'expenses' },

  { path: 'gst', title: 'GST Returns & ITC', group: 'COMPLIANCE', perm: 'reports' },
  { path: 'tds', title: 'TDS Deductions & 26Q', group: 'COMPLIANCE', perm: 'reports' },
  { path: 'costcenters', title: 'Cost Centers', group: 'COMPLIANCE', perm: 'journals' },
  { path: 'budgets', title: 'Budgets & Forecast', group: 'COMPLIANCE', perm: 'journals' },
  { path: 'assets', title: 'Fixed Assets', group: 'COMPLIANCE', perm: 'journals' },

  { path: 'reports', title: 'Report Center', group: 'REPORTS', perm: 'reports' },
  { path: 'report-center', title: 'Extended Reports & Charts', group: 'REPORTS', perm: 'reports' },

  { path: 'scheduler', title: 'Scheduler', group: 'AUTOMATION', perm: 'settings' },
  { path: 'sync', title: 'Sync & Conflicts', group: 'AUTOMATION', perm: 'settings' },
  { path: 'integrations', title: 'Integrations & Diagnostics', group: 'AUTOMATION', perm: 'settings' },
  { path: 'anomalies', title: 'Audit & Anomalies', group: 'AUTOMATION', perm: 'reports' },

  { path: 'settings', title: 'Business Profile', group: 'SETTINGS', perm: 'settings' },
  { path: 'templates', title: 'Print Templates', group: 'SETTINGS', perm: 'settings' },
  { path: 'users', title: 'Users & Roles', group: 'SETTINGS', perm: 'users' },
  { path: 'backup', title: 'Backup & Restore', group: 'SETTINGS', perm: 'backup' },
];

