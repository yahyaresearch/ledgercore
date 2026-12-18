export function buildOpenApiSpec() {
  return {
    openapi: '3.0.3',
    info: {
      title: 'LedgerCore ERP API',
      version: '1.0.0',
      description: 'Double-entry accounting, India GST/TDS, inventory, procurement, payroll, and CRM API.',
    },
    paths: {
      '/api/health': { get: { summary: 'System health and audit chain check' } },
      '/api/accounts': { get: { summary: 'List accounts' }, post: { summary: 'Create account' } },
      '/api/journals': { get: { summary: 'List journal entries' }, post: { summary: 'Post balanced journal' } },
      '/api/statements/trial-balance': { get: { summary: 'Trial balance' } },
      '/api/statements/pnl': { get: { summary: 'Profit & Loss' } },
      '/api/statements/balance-sheet': { get: { summary: 'Balance Sheet' } },
      '/api/inventory/valuation': { get: { summary: 'Inventory valuation summary' } },
      '/api/procurement/pos': { get: { summary: 'List purchase orders' }, post: { summary: 'Create PO' } },
      '/api/payroll/runs': { get: { summary: 'List payroll runs' } },
      '/api/report-center/catalog': { get: { summary: 'Extended report catalog' } },
      '/api/backup/download': { get: { summary: 'Download SQLite or encrypted LCBK1 backup' } },
    },
  };
}

