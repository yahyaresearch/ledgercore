export type CloseTaskStatus = 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'BLOCKED';

export interface CloseChecklistTask {
  id: string;
  phase: 'SUBLEDGERS' | 'RECONCILIATIONS' | 'TAX' | 'REPORTING' | 'LOCK';
  title: string;
  ownerRole: 'ADMIN' | 'ACCOUNTANT';
  dependsOn: string[];
  status: CloseTaskStatus;
  completedBy?: string;
  completedAt?: string;
  note?: string;
}

export interface CloseProgressSummary {
  periodLabel: string;
  totalTasks: number;
  completedTasks: number;
  blockedTasks: number;
  completionPct: number;
  readyToLock: boolean;
  nextActionableTasks: CloseChecklistTask[];
}

export function buildStandardMonthEndChecklist(): CloseChecklistTask[] {
  return [
    { id: 'post_sales', phase: 'SUBLEDGERS', title: 'Finalize & post all sales invoices and credit notes', ownerRole: 'ACCOUNTANT', dependsOn: [], status: 'PENDING' },
    { id: 'post_purchases', phase: 'SUBLEDGERS', title: 'Record & match vendor bills against GRNs', ownerRole: 'ACCOUNTANT', dependsOn: [], status: 'PENDING' },
    { id: 'post_payroll', phase: 'SUBLEDGERS', title: 'Lock and post monthly payroll run', ownerRole: 'ACCOUNTANT', dependsOn: [], status: 'PENDING' },
    { id: 'post_depreciation', phase: 'SUBLEDGERS', title: 'Run monthly fixed asset depreciation', ownerRole: 'ACCOUNTANT', dependsOn: ['post_purchases'], status: 'PENDING' },
    { id: 'post_accruals', phase: 'SUBLEDGERS', title: 'Post recurring accruals and deferred revenue schedules', ownerRole: 'ACCOUNTANT', dependsOn: [], status: 'PENDING' },
    { id: 'reconcile_bank', phase: 'RECONCILIATIONS', title: 'Reconcile all bank and gateway clearing accounts', ownerRole: 'ACCOUNTANT', dependsOn: ['post_sales', 'post_purchases'], status: 'PENDING' },
    { id: 'reconcile_inventory', phase: 'RECONCILIATIONS', title: 'Confirm inventory valuation equals control account', ownerRole: 'ACCOUNTANT', dependsOn: ['post_sales', 'post_purchases'], status: 'PENDING' },
    { id: 'fx_reval', phase: 'RECONCILIATIONS', title: 'Run unrealized FX revaluation on open foreign balances', ownerRole: 'ACCOUNTANT', dependsOn: ['post_sales', 'post_purchases'], status: 'PENDING' },
    { id: 'gst_2b_recon', phase: 'TAX', title: 'Reconcile GSTR-2B input tax credits', ownerRole: 'ACCOUNTANT', dependsOn: ['post_purchases'], status: 'PENDING' },
    { id: 'tds_challan', phase: 'TAX', title: 'Verify TDS deductions and monthly challan deposits', ownerRole: 'ACCOUNTANT', dependsOn: ['post_purchases', 'post_payroll'], status: 'PENDING' },
    { id: 'gstr_pack', phase: 'TAX', title: 'Export GSTR-1 / GSTR-3B compliance pack', ownerRole: 'ACCOUNTANT', dependsOn: ['post_sales', 'gst_2b_recon'], status: 'PENDING' },
    { id: 'data_quality', phase: 'REPORTING', title: 'Run Data Quality Scanner with zero critical blockers', ownerRole: 'ACCOUNTANT', dependsOn: ['reconcile_bank', 'reconcile_inventory'], status: 'PENDING' },
    { id: 'trial_balance', phase: 'REPORTING', title: 'Verify Trial Balance, P&L, and Balance Sheet', ownerRole: 'ADMIN', dependsOn: ['post_depreciation', 'post_accruals', 'fx_reval', 'data_quality'], status: 'PENDING' },
    { id: 'backup_archive', phase: 'LOCK', title: 'Create encrypted monthly SQLite backup', ownerRole: 'ADMIN', dependsOn: ['trial_balance'], status: 'PENDING' },
    { id: 'lock_period', phase: 'LOCK', title: 'Lock accounting period against further edits', ownerRole: 'ADMIN', dependsOn: ['backup_archive', 'gstr_pack', 'tds_challan'], status: 'PENDING' },
  ];
}

export function evaluateCloseProgress(periodLabel: string, tasks: CloseChecklistTask[]): CloseProgressSummary {
  const statusMap = new Map(tasks.map((t) => [t.id, t.status]));
  const totalTasks = tasks.length;
  const completedTasks = tasks.filter((t) => t.status === 'COMPLETED').length;
  const blockedTasks = tasks.filter((t) => t.status === 'BLOCKED').length;
  const completionPct = totalTasks > 0 ? Math.round((completedTasks * 10000) / totalTasks) / 100 : 100;

  const nextActionableTasks = tasks.filter((t) => {
    if (t.status === 'COMPLETED' || t.status === 'BLOCKED') return false;
    return t.dependsOn.every((depId) => statusMap.get(depId) === 'COMPLETED');
  });

  return {
    periodLabel,
    totalTasks,
    completedTasks,
    blockedTasks,
    completionPct,
    readyToLock: totalTasks > 0 && completedTasks === totalTasks && blockedTasks === 0,
    nextActionableTasks,
  };
}

