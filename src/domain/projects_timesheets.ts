export interface ProjectRecord {
  id: string;
  code: string;
  name: string;
  customerId: string;
  billingModel: 'TIME_AND_MATERIALS' | 'FIXED_FEE' | 'NON_BILLABLE';
  status: 'PLANNED' | 'ACTIVE' | 'ON_HOLD' | 'CLOSED';
  startDate: string;
  endDate: string | null;
  budgetHours: number;
  budgetAmountMinor: number;
  defaultHourlyRateMinor: number;
  costCenterId?: string;
}

export interface ProjectTask {
  id: string;
  projectId: string;
  name: string;
  estimatedHours: number;
  billable: boolean;
  hourlyRateMinor: number | null;
  status: 'OPEN' | 'IN_PROGRESS' | 'DONE';
}

export interface TimesheetEntry {
  id: string;
  projectId: string;
  taskId: string | null;
  employeeId: string;
  workDate: string; // YYYY-MM-DD
  hours: number;
  billable: boolean;
  hourlyCostMinor: number;
  hourlyBillRateMinor: number;
  memo: string;
  status: 'DRAFT' | 'SUBMITTED' | 'APPROVED' | 'INVOICED' | 'REJECTED';
  invoiceId: string | null;
}

export interface ProjectExpense {
  id: string;
  projectId: string;
  date: string;
  category: string;
  description: string;
  amountMinor: number;
  billable: boolean;
  markupBps: number; // 1000 = 10%
  status: 'OPEN' | 'INVOICED';
}

export interface ProjectFinancialSummary {
  projectId: string;
  projectCode: string;
  projectName: string;
  budgetHours: number;
  actualHours: number;
  billableHours: number;
  nonBillableHours: number;
  hoursVariance: number;
  utilizationPct: number;
  budgetAmountMinor: number;
  laborCostMinor: number;
  expenseCostMinor: number;
  totalCostMinor: number;
  billableTimeValueMinor: number;
  billableExpenseValueMinor: number;
  invoicedAmountMinor: number;
  unbilledWipMinor: number;
  grossMarginMinor: number;
  grossMarginPct: number;
  overBudget: boolean;
}

export interface EmployeeUtilizationRow {
  employeeId: string;
  totalHours: number;
  billableHours: number;
  nonBillableHours: number;
  capacityHours: number;
  utilizationPct: number;
  billablePct: number;
  laborCostMinor: number;
  billableValueMinor: number;
}

export interface UnbilledInvoiceLine {
  sourceType: 'TIMESHEET' | 'EXPENSE';
  sourceId: string;
  workDate: string;
  description: string;
  quantity: number;
  unitRateMinor: number;
  amountMinor: number;
}

function safePct(num: number, den: number): number {
  if (!Number.isFinite(num) || !Number.isFinite(den) || den <= 0) return 0;
  return Math.round((num * 10000) / den) / 100;
}

function roundHours(h: number): number {
  if (!Number.isFinite(h)) return 0;
  return Math.round(h * 100) / 100;
}

export function validateTimesheetEntry(entry: TimesheetEntry, project: ProjectRecord | undefined): string[] {
  const errors: string[] = [];
  if (!project) {
    errors.push('Project does not exist.');
    return errors;
  }
  if (project.status === 'CLOSED') {
    errors.push(`Cannot log time against closed project ${project.code}.`);
  }
  if (!Number.isFinite(entry.hours) || entry.hours <= 0) {
    errors.push('Hours must be greater than zero.');
  }
  if (entry.hours > 24) {
    errors.push('A single timesheet entry cannot exceed 24 hours.');
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(entry.workDate)) {
    errors.push('Work date must be formatted as YYYY-MM-DD.');
  }
  if (project.startDate && entry.workDate < project.startDate) {
    errors.push(`Work date ${entry.workDate} is before project start date ${project.startDate}.`);
  }
  if (project.endDate && entry.workDate > project.endDate) {
    errors.push(`Work date ${entry.workDate} is after project end date ${project.endDate}.`);
  }
  if (entry.hourlyCostMinor < 0 || entry.hourlyBillRateMinor < 0) {
    errors.push('Hourly rates cannot be negative.');
  }
  return errors;
}

export function computeTimeLineAmountMinor(hours: number, hourlyRateMinor: number): number {
  if (!Number.isFinite(hours) || hours <= 0 || !Number.isFinite(hourlyRateMinor) || hourlyRateMinor <= 0) {
    return 0;
  }
  return Math.round(hours * hourlyRateMinor);
}

export function computeExpenseBillAmountMinor(amountMinor: number, markupBps: number): number {
  const base = Math.max(0, Math.trunc(amountMinor));
  const markup = Math.max(0, Math.trunc(markupBps));
  return Math.round((base * (10000 + markup)) / 10000);
}

export function summarizeProjectFinancials(
  project: ProjectRecord,
  timesheets: TimesheetEntry[],
  expenses: ProjectExpense[],
): ProjectFinancialSummary {
  const scopedTime = timesheets.filter((t) => t.projectId === project.id && t.status !== 'REJECTED');
  const scopedExp = expenses.filter((e) => e.projectId === project.id);

  let billableHours = 0;
  let nonBillableHours = 0;
  let laborCostMinor = 0;
  let billableTimeValueMinor = 0;
  let invoicedTimeMinor = 0;
  let unbilledTimeMinor = 0;

  for (const t of scopedTime) {
    const hrs = Math.max(0, t.hours);
    const cost = computeTimeLineAmountMinor(hrs, t.hourlyCostMinor);
    laborCostMinor += cost;
    if (t.billable && project.billingModel !== 'NON_BILLABLE') {
      billableHours += hrs;
      const billAmt = computeTimeLineAmountMinor(hrs, t.hourlyBillRateMinor || project.defaultHourlyRateMinor);
      billableTimeValueMinor += billAmt;
      if (t.status === 'INVOICED') {
        invoicedTimeMinor += billAmt;
      } else if (t.status === 'APPROVED') {
        unbilledTimeMinor += billAmt;
      }
    } else {
      nonBillableHours += hrs;
    }
  }

  let expenseCostMinor = 0;
  let billableExpenseValueMinor = 0;
  let invoicedExpMinor = 0;
  let unbilledExpMinor = 0;

  for (const e of scopedExp) {
    const amt = Math.max(0, Math.trunc(e.amountMinor));
    expenseCostMinor += amt;
    if (e.billable && project.billingModel !== 'NON_BILLABLE') {
      const billed = computeExpenseBillAmountMinor(amt, e.markupBps);
      billableExpenseValueMinor += billed;
      if (e.status === 'INVOICED') invoicedExpMinor += billed;
      else unbilledExpMinor += billed;
    }
  }

  const actualHours = roundHours(billableHours + nonBillableHours);
  const totalCostMinor = laborCostMinor + expenseCostMinor;
  const recognizedRevenueMinor =
    project.billingModel === 'FIXED_FEE'
      ? Math.max(invoicedTimeMinor + invoicedExpMinor, project.budgetAmountMinor)
      : billableTimeValueMinor + billableExpenseValueMinor;
  const grossMarginMinor = recognizedRevenueMinor - totalCostMinor;

  return {
    projectId: project.id,
    projectCode: project.code,
    projectName: project.name,
    budgetHours: roundHours(project.budgetHours),
    actualHours,
    billableHours: roundHours(billableHours),
    nonBillableHours: roundHours(nonBillableHours),
    hoursVariance: roundHours(project.budgetHours - actualHours),
    utilizationPct: safePct(billableHours, actualHours),
    budgetAmountMinor: Math.trunc(project.budgetAmountMinor),
    laborCostMinor,
    expenseCostMinor,
    totalCostMinor,
    billableTimeValueMinor,
    billableExpenseValueMinor,
    invoicedAmountMinor: invoicedTimeMinor + invoicedExpMinor,
    unbilledWipMinor: unbilledTimeMinor + unbilledExpMinor,
    grossMarginMinor,
    grossMarginPct: safePct(grossMarginMinor, recognizedRevenueMinor),
    overBudget:
      (project.budgetHours > 0 && actualHours > project.budgetHours) ||
      (project.budgetAmountMinor > 0 && totalCostMinor > project.budgetAmountMinor),
  };
}

export function buildUnbilledInvoiceLines(
  project: ProjectRecord,
  timesheets: TimesheetEntry[],
  expenses: ProjectExpense[],
): UnbilledInvoiceLine[] {
  if (project.billingModel === 'NON_BILLABLE') return [];
  const lines: UnbilledInvoiceLine[] = [];

  for (const t of timesheets) {
    if (t.projectId !== project.id) continue;
    if (t.status !== 'APPROVED' || !t.billable) continue;
    const rate = t.hourlyBillRateMinor || project.defaultHourlyRateMinor;
    const amt = computeTimeLineAmountMinor(t.hours, rate);
    if (amt <= 0) continue;
    lines.push({
      sourceType: 'TIMESHEET',
      sourceId: t.id,
      workDate: t.workDate,
      description: t.memo || `Consulting hours (${t.employeeId})`,
      quantity: roundHours(t.hours),
      unitRateMinor: rate,
      amountMinor: amt,
    });
  }

  for (const e of expenses) {
    if (e.projectId !== project.id) continue;
    if (e.status !== 'OPEN' || !e.billable) continue;
    const amt = computeExpenseBillAmountMinor(e.amountMinor, e.markupBps);
    if (amt <= 0) continue;
    lines.push({
      sourceType: 'EXPENSE',
      sourceId: e.id,
      workDate: e.date,
      description: e.description || e.category,
      quantity: 1,
      unitRateMinor: amt,
      amountMinor: amt,
    });
  }

  return lines.sort((a, b) => a.workDate.localeCompare(b.workDate));
}

export function computeEmployeeUtilization(
  timesheets: TimesheetEntry[],
  capacityHoursByEmployee: Record<string, number>,
  defaultCapacityHours = 160,
): EmployeeUtilizationRow[] {
  const map = new Map<string, EmployeeUtilizationRow>();
  for (const t of timesheets) {
    if (t.status === 'REJECTED') continue;
    let row = map.get(t.employeeId);
    if (!row) {
      const cap = capacityHoursByEmployee[t.employeeId] ?? defaultCapacityHours;
      row = {
        employeeId: t.employeeId,
        totalHours: 0,
        billableHours: 0,
        nonBillableHours: 0,
        capacityHours: cap,
        utilizationPct: 0,
        billablePct: 0,
        laborCostMinor: 0,
        billableValueMinor: 0,
      };
      map.set(t.employeeId, row);
    }
    const hrs = Math.max(0, t.hours);
    row.totalHours += hrs;
    row.laborCostMinor += computeTimeLineAmountMinor(hrs, t.hourlyCostMinor);
    if (t.billable) {
      row.billableHours += hrs;
      row.billableValueMinor += computeTimeLineAmountMinor(hrs, t.hourlyBillRateMinor);
    } else {
      row.nonBillableHours += hrs;
    }
  }

  const out: EmployeeUtilizationRow[] = [];
  for (const row of map.values()) {
    row.totalHours = roundHours(row.totalHours);
    row.billableHours = roundHours(row.billableHours);
    row.nonBillableHours = roundHours(row.nonBillableHours);
    row.utilizationPct = safePct(row.totalHours, row.capacityHours);
    row.billablePct = safePct(row.billableHours, row.totalHours);
    out.push(row);
  }
  return out.sort((a, b) => b.utilizationPct - a.utilizationPct);
}

export function buildTaskProgress(tasks: ProjectTask[], timesheets: TimesheetEntry[]): Array<{
  taskId: string;
  taskName: string;
  estimatedHours: number;
  loggedHours: number;
  remainingHours: number;
  completionPct: number;
  overrun: boolean;
}> {
  const loggedByTask = new Map<string, number>();
  for (const t of timesheets) {
    if (!t.taskId || t.status === 'REJECTED') continue;
    loggedByTask.set(t.taskId, (loggedByTask.get(t.taskId) ?? 0) + Math.max(0, t.hours));
  }
  return tasks.map((task) => {
    const logged = roundHours(loggedByTask.get(task.id) ?? 0);
    const est = roundHours(task.estimatedHours);
    const remaining = roundHours(Math.max(0, est - logged));
    return {
      taskId: task.id,
      taskName: task.name,
      estimatedHours: est,
      loggedHours: logged,
      remainingHours: remaining,
      completionPct: est > 0 ? safePct(logged, est) : 0,
      overrun: est > 0 && logged > est,
    };
  });
}

