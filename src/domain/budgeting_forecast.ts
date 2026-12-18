import { randomUUID } from 'node:crypto';
import { roundHalfEven } from '../tax.ts';

export type BudgetPeriodType = 'MONTHLY' | 'QUARTERLY' | 'ANNUAL';

export type BudgetStatus = 'DRAFT' | 'APPROVED' | 'LOCKED' | 'ARCHIVED';

export type AlertSeverity = 'INFO' | 'WARNING' | 'CRITICAL' | 'EXCEEDED';

export type AlertStatus = 'OPEN' | 'ACKNOWLEDGED' | 'RESOLVED';

export type CashflowScenario = 'BASE' | 'OPTIMISTIC' | 'PESSIMISTIC';

export type CashflowItemType = 'INFLOW' | 'OUTFLOW';

export type CashflowRecurrence = 'ONE_OFF' | 'MONTHLY' | 'QUARTERLY';

export interface MonthlyAllocation {
  monthIndex: number; // 1..12
  periodKey: string; // YYYY-MM
  allocatedMinor: number;
  encumberedMinor: number;
  actualMinor: number;
}

export interface BudgetLine {
  id: string;
  budgetId: string;
  department: string;
  costCenter: string;
  category: string;
  accountCode: string;
  description: string;
  annualAllocatedMinor: number;
  monthlyAllocations: MonthlyAllocation[];
  createdAt: string;
  updatedAt: string;
}

export interface BudgetPlan {
  id: string;
  name: string;
  fiscalYear: number;
  startMonth: string; // YYYY-MM
  currency: string;
  status: BudgetStatus;
  warningThresholdPct: number;
  criticalThresholdPct: number;
  lines: BudgetLine[];
  createdAt: string;
  updatedAt: string;
}

export interface BudgetTransfer {
  id: string;
  budgetId: string;
  fromLineId: string;
  toLineId: string;
  monthIndex: number;
  amountMinor: number;
  reason: string;
  approvedBy: string;
  createdAt: string;
}

export interface VarianceAlert {
  id: string;
  budgetId: string;
  lineId: string;
  department: string;
  category: string;
  periodKey: string;
  severity: AlertSeverity;
  status: AlertStatus;
  allocatedMinor: number;
  actualMinor: number;
  encumberedMinor: number;
  varianceMinor: number;
  utilizationPct: number;
  message: string;
  acknowledgedBy?: string;
  acknowledgedAt?: string;
  resolvedAt?: string;
  createdAt: string;
}

export interface DepartmentVarianceSummary {
  department: string;
  allocatedMinor: number;
  encumberedMinor: number;
  actualMinor: number;
  availableMinor: number;
  varianceMinor: number;
  utilizationPct: number;
  status: 'ON_TRACK' | 'WARNING' | 'CRITICAL' | 'EXCEEDED';
}

export interface BudgetVarianceReport {
  budgetId: string;
  budgetName: string;
  fiscalYear: number;
  asOfPeriodKey: string;
  totalAllocatedMinor: number;
  totalEncumberedMinor: number;
  totalActualMinor: number;
  totalAvailableMinor: number;
  totalVarianceMinor: number;
  overallUtilizationPct: number;
  byDepartment: DepartmentVarianceSummary[];
  alertsTriggered: number;
}

export interface CashflowDriver {
  id: string;
  name: string;
  type: CashflowItemType;
  category: string;
  recurrence: CashflowRecurrence;
  startMonthIndex: number; // 1..12
  endMonthIndex: number; // 1..12
  baseAmountMinor: number;
  optimisticMultiplier: number;
  pessimisticMultiplier: number;
  probabilityPct: number; // 0..100
  notes?: string;
}

export interface CashflowMonthProjection {
  monthIndex: number;
  periodKey: string;
  openingBalanceMinor: number;
  inflowsMinor: number;
  outflowsMinor: number;
  netCashflowMinor: number;
  closingBalanceMinor: number;
  burnRateMinor: number;
  isDeficit: boolean;
}

export interface CashflowProjectionReport {
  id: string;
  scenario: CashflowScenario;
  currency: string;
  startPeriodKey: string;
  openingCashMinor: number;
  minimumCashReserveMinor: number;
  totalInflowsMinor: number;
  totalOutflowsMinor: number;
  netChangeMinor: number;
  endingCashMinor: number;
  lowestCashMinor: number;
  lowestCashPeriodKey: string;
  monthsBelowReserve: string[];
  monthsInDeficit: string[];
  runwayMonths: number | null;
  months: CashflowMonthProjection[];
  generatedAt: string;
}

export interface CreateBudgetPlanInput {
  name: string;
  fiscalYear: number;
  startMonth?: string;
  currency?: string;
  warningThresholdPct?: number;
  criticalThresholdPct?: number;
}

export interface AddBudgetLineInput {
  budgetId: string;
  department: string;
  costCenter: string;
  category: string;
  accountCode: string;
  description: string;
  annualAllocatedMinor?: number;
  monthlyAmountsMinor?: number[];
}

export interface RecordActualInput {
  budgetId: string;
  lineId: string;
  periodKey: string;
  amountMinor: number;
  isEncumbrance?: boolean;
}

export interface TransferBudgetInput {
  budgetId: string;
  fromLineId: string;
  toLineId: string;
  monthIndex: number;
  amountMinor: number;
  reason: string;
  approvedBy: string;
}

export interface AddCashflowDriverInput {
  name: string;
  type: CashflowItemType;
  category: string;
  recurrence: CashflowRecurrence;
  startMonthIndex?: number;
  endMonthIndex?: number;
  baseAmountMinor: number;
  optimisticMultiplier?: number;
  pessimisticMultiplier?: number;
  probabilityPct?: number;
  notes?: string;
}

function assertPositiveInt(value: number, label: string): void {
  if (!Number.isInteger(value) || value < 0) {
    throw new Error(`${label} must be a non-negative integer in minor units`);
  }
}

function assertStrictPositiveInt(value: number, label: string): void {
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`${label} must be a positive integer in minor units`);
  }
}

function parsePeriodKey(periodKey: string): { year: number; month: number } {
  if (!/^\d{4}-\d{2}$/.test(periodKey)) {
    throw new Error(`Invalid periodKey "${periodKey}"; expected YYYY-MM`);
  }
  const [yStr, mStr] = periodKey.split('-');
  const year = Number(yStr);
  const month = Number(mStr);
  if (month < 1 || month > 12) {
    throw new Error(`Invalid month in periodKey "${periodKey}"`);
  }
  return { year, month };
}

function addMonthsToPeriodKey(startPeriodKey: string, offset: number): string {
  const { year, month } = parsePeriodKey(startPeriodKey);
  const totalMonths = year * 12 + (month - 1) + offset;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth = (totalMonths % 12) + 1;
  return `${String(targetYear).padStart(4, '0')}-${String(targetMonth).padStart(2, '0')}`;
}

function distributeEvenly(totalMinor: number, count: number): number[] {
  assertPositiveInt(totalMinor, 'totalMinor');
  if (count <= 0) {
    throw new Error('count must be positive');
  }
  const base = Math.floor(totalMinor / count);
  const remainder = totalMinor - base * count;
  const result: number[] = [];
  for (let i = 0; i < count; i += 1) {
    result.push(i < remainder ? base + 1 : base);
  }
  return result;
}

export class BudgetingForecastEngine {
  private readonly budgets: Map<string, BudgetPlan> = new Map();
  private readonly transfers: BudgetTransfer[] = [];
  private readonly alerts: Map<string, VarianceAlert> = new Map();
  private readonly cashflowDrivers: Map<string, CashflowDriver> = new Map();
  private readonly nowFn: () => Date;

  constructor(nowFn: () => Date = () => new Date()) {
    this.nowFn = nowFn;
  }

  private nowIso(): string {
    return this.nowFn().toISOString();
  }

  createBudgetPlan(input: CreateBudgetPlanInput): BudgetPlan {
    if (!input.name.trim()) {
      throw new Error('Budget plan name is required');
    }
    if (!Number.isInteger(input.fiscalYear) || input.fiscalYear < 2000 || input.fiscalYear > 2100) {
      throw new Error(`Invalid fiscalYear: ${input.fiscalYear}`);
    }
    const startMonth = input.startMonth ?? `${input.fiscalYear}-01`;
    parsePeriodKey(startMonth);

    const warningThresholdPct = input.warningThresholdPct ?? 80;
    const criticalThresholdPct = input.criticalThresholdPct ?? 95;
    if (warningThresholdPct <= 0 || warningThresholdPct >= criticalThresholdPct || criticalThresholdPct > 100) {
      throw new Error('Thresholds must satisfy 0 < warningThresholdPct < criticalThresholdPct <= 100');
    }

    const now = this.nowIso();
    const plan: BudgetPlan = {
      id: randomUUID(),
      name: input.name.trim(),
      fiscalYear: input.fiscalYear,
      startMonth,
      currency: (input.currency ?? 'INR').toUpperCase(),
      status: 'DRAFT',
      warningThresholdPct,
      criticalThresholdPct,
      lines: [],
      createdAt: now,
      updatedAt: now,
    };

    this.budgets.set(plan.id, plan);
    return plan;
  }

  getBudgetPlan(budgetId: string): BudgetPlan {
    const plan = this.budgets.get(budgetId);
    if (!plan) {
      throw new Error(`Budget plan ${budgetId} not found`);
    }
    return plan;
  }

  listBudgetPlans(): BudgetPlan[] {
    return Array.from(this.budgets.values());
  }

  approveBudgetPlan(budgetId: string): BudgetPlan {
    const plan = this.getBudgetPlan(budgetId);
    if (plan.status !== 'DRAFT') {
      throw new Error(`Only DRAFT budgets can be approved; current status is ${plan.status}`);
    }
    if (plan.lines.length === 0) {
      throw new Error('Cannot approve a budget plan with zero lines');
    }
    plan.status = 'APPROVED';
    plan.updatedAt = this.nowIso();
    return plan;
  }

  lockBudgetPlan(budgetId: string): BudgetPlan {
    const plan = this.getBudgetPlan(budgetId);
    if (plan.status !== 'APPROVED') {
      throw new Error(`Only APPROVED budgets can be locked; current status is ${plan.status}`);
    }
    plan.status = 'LOCKED';
    plan.updatedAt = this.nowIso();
    return plan;
  }

  addBudgetLine(input: AddBudgetLineInput): BudgetLine {
    const plan = this.getBudgetPlan(input.budgetId);
    if (plan.status === 'LOCKED' || plan.status === 'ARCHIVED') {
      throw new Error(`Cannot add lines to ${plan.status} budget`);
    }
    if (!input.department.trim() || !input.category.trim() || !input.accountCode.trim()) {
      throw new Error('department, category, and accountCode are required');
    }

    let monthlyAmounts: number[];
    if (input.monthlyAmountsMinor) {
      if (input.monthlyAmountsMinor.length !== 12) {
        throw new Error('monthlyAmountsMinor must contain exactly 12 monthly values');
      }
      for (const amt of input.monthlyAmountsMinor) {
        assertPositiveInt(amt, 'monthlyAmountMinor');
      }
      monthlyAmounts = [...input.monthlyAmountsMinor];
    } else if (input.annualAllocatedMinor !== undefined) {
      assertPositiveInt(input.annualAllocatedMinor, 'annualAllocatedMinor');
      monthlyAmounts = distributeEvenly(input.annualAllocatedMinor, 12);
    } else {
      throw new Error('Either annualAllocatedMinor or monthlyAmountsMinor must be provided');
    }

    const annualTotal = monthlyAmounts.reduce((acc, v) => acc + v, 0);
    const monthlyAllocations: MonthlyAllocation[] = monthlyAmounts.map((allocatedMinor, idx) => ({
      monthIndex: idx + 1,
      periodKey: addMonthsToPeriodKey(plan.startMonth, idx),
      allocatedMinor,
      encumberedMinor: 0,
      actualMinor: 0,
    }));

    const now = this.nowIso();
    const line: BudgetLine = {
      id: randomUUID(),
      budgetId: plan.id,
      department: input.department.trim(),
      costCenter: input.costCenter.trim() || 'GENERAL',
      category: input.category.trim(),
      accountCode: input.accountCode.trim(),
      description: input.description.trim(),
      annualAllocatedMinor: annualTotal,
      monthlyAllocations,
      createdAt: now,
      updatedAt: now,
    };

    plan.lines.push(line);
    plan.updatedAt = now;
    return line;
  }

  transferBudget(input: TransferBudgetInput): BudgetTransfer {
    const plan = this.getBudgetPlan(input.budgetId);
    if (plan.status === 'LOCKED' || plan.status === 'ARCHIVED') {
      throw new Error(`Cannot transfer budget in ${plan.status} status`);
    }
    if (input.fromLineId === input.toLineId) {
      throw new Error('Source and destination budget lines must be different');
    }
    if (!Number.isInteger(input.monthIndex) || input.monthIndex < 1 || input.monthIndex > 12) {
      throw new Error('monthIndex must be between 1 and 12');
    }
    assertStrictPositiveInt(input.amountMinor, 'amountMinor');

    const fromLine = plan.lines.find((l) => l.id === input.fromLineId);
    const toLine = plan.lines.find((l) => l.id === input.toLineId);
    if (!fromLine || !toLine) {
      throw new Error('Both fromLineId and toLineId must belong to the target budget');
    }

    const fromMonth = fromLine.monthlyAllocations[input.monthIndex - 1];
    const toMonth = toLine.monthlyAllocations[input.monthIndex - 1];
    const available = fromMonth.allocatedMinor - fromMonth.actualMinor - fromMonth.encumberedMinor;
    if (available < input.amountMinor) {
      throw new Error(
        `Insufficient available budget in source line (${available} minor available, ${input.amountMinor} requested)`,
      );
    }

    fromMonth.allocatedMinor -= input.amountMinor;
    toMonth.allocatedMinor += input.amountMinor;
    fromLine.annualAllocatedMinor -= input.amountMinor;
    toLine.annualAllocatedMinor += input.amountMinor;

    const now = this.nowIso();
    fromLine.updatedAt = now;
    toLine.updatedAt = now;
    plan.updatedAt = now;

    const transfer: BudgetTransfer = {
      id: randomUUID(),
      budgetId: plan.id,
      fromLineId: fromLine.id,
      toLineId: toLine.id,
      monthIndex: input.monthIndex,
      amountMinor: input.amountMinor,
      reason: input.reason.trim(),
      approvedBy: input.approvedBy.trim(),
      createdAt: now,
    };
    this.transfers.push(transfer);
    return transfer;
  }

  recordActualOrEncumbrance(input: RecordActualInput): {
    line: BudgetLine;
    allocation: MonthlyAllocation;
    alert: VarianceAlert | null;
  } {
    const plan = this.getBudgetPlan(input.budgetId);
    if (plan.status === 'ARCHIVED') {
      throw new Error('Cannot record actuals against an ARCHIVED budget');
    }
    assertPositiveInt(input.amountMinor, 'amountMinor');
    parsePeriodKey(input.periodKey);

    const line = plan.lines.find((l) => l.id === input.lineId);
    if (!line) {
      throw new Error(`Budget line ${input.lineId} not found in budget ${plan.id}`);
    }

    const allocation = line.monthlyAllocations.find((m) => m.periodKey === input.periodKey);
    if (!allocation) {
      throw new Error(`Period ${input.periodKey} not found in budget ${plan.id}`);
    }

    if (input.isEncumbrance) {
      allocation.encumberedMinor += input.amountMinor;
    } else {
      allocation.actualMinor += input.amountMinor;
    }

    const now = this.nowIso();
    line.updatedAt = now;
    plan.updatedAt = now;

    const alert = this.evaluateLinePeriodAlert(plan, line, allocation);
    return { line, allocation, alert };
  }

  private evaluateLinePeriodAlert(
    plan: BudgetPlan,
    line: BudgetLine,
    allocation: MonthlyAllocation,
  ): VarianceAlert | null {
    const consumed = allocation.actualMinor + allocation.encumberedMinor;
    const allocated = allocation.allocatedMinor;
    const utilizationPct = allocated === 0 ? (consumed > 0 ? 100 : 0) : roundHalfEven((consumed / allocated) * 100, 2);

    let severity: AlertSeverity | null = null;
    if (consumed > allocated) {
      severity = 'EXCEEDED';
    } else if (utilizationPct >= plan.criticalThresholdPct) {
      severity = 'CRITICAL';
    } else if (utilizationPct >= plan.warningThresholdPct) {
      severity = 'WARNING';
    }

    if (!severity) {
      return null;
    }

    const varianceMinor = allocated - consumed;
    const alert: VarianceAlert = {
      id: randomUUID(),
      budgetId: plan.id,
      lineId: line.id,
      department: line.department,
      category: line.category,
      periodKey: allocation.periodKey,
      severity,
      status: 'OPEN',
      allocatedMinor: allocated,
      actualMinor: allocation.actualMinor,
      encumberedMinor: allocation.encumberedMinor,
      varianceMinor,
      utilizationPct,
      message: `${line.department}/${line.category} (${allocation.periodKey}) reached ${utilizationPct}% utilization (${severity})`,
      createdAt: this.nowIso(),
    };

    this.alerts.set(alert.id, alert);
    return alert;
  }

  listAlerts(filter?: { budgetId?: string; status?: AlertStatus; severity?: AlertSeverity }): VarianceAlert[] {
    let items = Array.from(this.alerts.values());
    if (filter?.budgetId) {
      items = items.filter((a) => a.budgetId === filter.budgetId);
    }
    if (filter?.status) {
      items = items.filter((a) => a.status === filter.status);
    }
    if (filter?.severity) {
      items = items.filter((a) => a.severity === filter.severity);
    }
    return items;
  }

  acknowledgeAlert(alertId: string, acknowledgedBy: string): VarianceAlert {
    const alert = this.alerts.get(alertId);
    if (!alert) {
      throw new Error(`Alert ${alertId} not found`);
    }
    if (alert.status === 'RESOLVED') {
      throw new Error('Cannot acknowledge an already RESOLVED alert');
    }
    alert.status = 'ACKNOWLEDGED';
    alert.acknowledgedBy = acknowledgedBy.trim();
    alert.acknowledgedAt = this.nowIso();
    return alert;
  }

  resolveAlert(alertId: string): VarianceAlert {
    const alert = this.alerts.get(alertId);
    if (!alert) {
      throw new Error(`Alert ${alertId} not found`);
    }
    alert.status = 'RESOLVED';
    alert.resolvedAt = this.nowIso();
    return alert;
  }

  computeVarianceReport(budgetId: string, asOfPeriodKey?: string): BudgetVarianceReport {
    const plan = this.getBudgetPlan(budgetId);
    const cutoff = asOfPeriodKey ?? addMonthsToPeriodKey(plan.startMonth, 11);
    parsePeriodKey(cutoff);

    const deptMap = new Map<
      string,
      { allocatedMinor: number; encumberedMinor: number; actualMinor: number }
    >();

    let totalAllocatedMinor = 0;
    let totalEncumberedMinor = 0;
    let totalActualMinor = 0;

    for (const line of plan.lines) {
      const deptEntry = deptMap.get(line.department) ?? {
        allocatedMinor: 0,
        encumberedMinor: 0,
        actualMinor: 0,
      };

      for (const month of line.monthlyAllocations) {
        if (month.periodKey <= cutoff) {
          deptEntry.allocatedMinor += month.allocatedMinor;
          deptEntry.encumberedMinor += month.encumberedMinor;
          deptEntry.actualMinor += month.actualMinor;

          totalAllocatedMinor += month.allocatedMinor;
          totalEncumberedMinor += month.encumberedMinor;
          totalActualMinor += month.actualMinor;
        }
      }

      deptMap.set(line.department, deptEntry);
    }

    const byDepartment: DepartmentVarianceSummary[] = [];
    for (const [department, totals] of deptMap.entries()) {
      const consumed = totals.actualMinor + totals.encumberedMinor;
      const availableMinor = totals.allocatedMinor - consumed;
      const varianceMinor = totals.allocatedMinor - totals.actualMinor;
      const utilizationPct =
        totals.allocatedMinor === 0
          ? consumed > 0
            ? 100
            : 0
          : roundHalfEven((consumed / totals.allocatedMinor) * 100, 2);

      let status: DepartmentVarianceSummary['status'] = 'ON_TRACK';
      if (consumed > totals.allocatedMinor) {
        status = 'EXCEEDED';
      } else if (utilizationPct >= plan.criticalThresholdPct) {
        status = 'CRITICAL';
      } else if (utilizationPct >= plan.warningThresholdPct) {
        status = 'WARNING';
      }

      byDepartment.push({
        department,
        allocatedMinor: totals.allocatedMinor,
        encumberedMinor: totals.encumberedMinor,
        actualMinor: totals.actualMinor,
        availableMinor,
        varianceMinor,
        utilizationPct,
        status,
      });
    }

    const totalConsumed = totalActualMinor + totalEncumberedMinor;
    const totalAvailableMinor = totalAllocatedMinor - totalConsumed;
    const totalVarianceMinor = totalAllocatedMinor - totalActualMinor;
    const overallUtilizationPct =
      totalAllocatedMinor === 0
        ? totalConsumed > 0
          ? 100
          : 0
        : roundHalfEven((totalConsumed / totalAllocatedMinor) * 100, 2);

    const alertsTriggered = this.listAlerts({ budgetId: plan.id }).length;

    return {
      budgetId: plan.id,
      budgetName: plan.name,
      fiscalYear: plan.fiscalYear,
      asOfPeriodKey: cutoff,
      totalAllocatedMinor,
      totalEncumberedMinor,
      totalActualMinor,
      totalAvailableMinor,
      totalVarianceMinor,
      overallUtilizationPct,
      byDepartment,
      alertsTriggered,
    };
  }

  addCashflowDriver(input: AddCashflowDriverInput): CashflowDriver {
    if (!input.name.trim()) {
      throw new Error('Cashflow driver name is required');
    }
    assertPositiveInt(input.baseAmountMinor, 'baseAmountMinor');
    const startMonthIndex = input.startMonthIndex ?? 1;
    const endMonthIndex = input.endMonthIndex ?? 12;
    if (
      !Number.isInteger(startMonthIndex) ||
      !Number.isInteger(endMonthIndex) ||
      startMonthIndex < 1 ||
      endMonthIndex > 12 ||
      startMonthIndex > endMonthIndex
    ) {
      throw new Error('Invalid startMonthIndex/endMonthIndex; expected 1 <= start <= end <= 12');
    }

    const probabilityPct = input.probabilityPct ?? 100;
    if (probabilityPct < 0 || probabilityPct > 100) {
      throw new Error('probabilityPct must be between 0 and 100');
    }

    const driver: CashflowDriver = {
      id: randomUUID(),
      name: input.name.trim(),
      type: input.type,
      category: input.category.trim() || 'OPERATING',
      recurrence: input.recurrence,
      startMonthIndex,
      endMonthIndex,
      baseAmountMinor: input.baseAmountMinor,
      optimisticMultiplier: input.optimisticMultiplier ?? (input.type === 'INFLOW' ? 1.15 : 0.9),
      pessimisticMultiplier: input.pessimisticMultiplier ?? (input.type === 'INFLOW' ? 0.8 : 1.15),
      probabilityPct,
      notes: input.notes?.trim(),
    };

    this.cashflowDrivers.set(driver.id, driver);
    return driver;
  }

  listCashflowDrivers(): CashflowDriver[] {
    return Array.from(this.cashflowDrivers.values());
  }

  removeCashflowDriver(driverId: string): boolean {
    return this.cashflowDrivers.delete(driverId);
  }

  private driverAppliesToMonth(driver: CashflowDriver, monthIndex: number): boolean {
    if (monthIndex < driver.startMonthIndex || monthIndex > driver.endMonthIndex) {
      return false;
    }
    if (driver.recurrence === 'ONE_OFF') {
      return monthIndex === driver.startMonthIndex;
    }
    if (driver.recurrence === 'QUARTERLY') {
      return (monthIndex - driver.startMonthIndex) % 3 === 0;
    }
    return true;
  }

  project12MonthCashflow(params: {
    startPeriodKey: string;
    openingCashMinor: number;
    minimumCashReserveMinor?: number;
    scenario?: CashflowScenario;
    currency?: string;
  }): CashflowProjectionReport {
    parsePeriodKey(params.startPeriodKey);
    const scenario = params.scenario ?? 'BASE';
    const minimumCashReserveMinor = params.minimumCashReserveMinor ?? 0;
    const currency = (params.currency ?? 'INR').toUpperCase();

    const months: CashflowMonthProjection[] = [];
    let runningCash = params.openingCashMinor;
    let totalInflowsMinor = 0;
    let totalOutflowsMinor = 0;
    let lowestCashMinor = runningCash;
    let lowestCashPeriodKey = params.startPeriodKey;
    const monthsBelowReserve: string[] = [];
    const monthsInDeficit: string[] = [];

    for (let idx = 0; idx < 12; idx += 1) {
      const monthIndex = idx + 1;
      const periodKey = addMonthsToPeriodKey(params.startPeriodKey, idx);
      const openingBalanceMinor = runningCash;

      let inflowsMinor = 0;
      let outflowsMinor = 0;

      for (const driver of this.cashflowDrivers.values()) {
        if (!this.driverAppliesToMonth(driver, monthIndex)) {
          continue;
        }
        const multiplier =
          scenario === 'OPTIMISTIC'
            ? driver.optimisticMultiplier
            : scenario === 'PESSIMISTIC'
              ? driver.pessimisticMultiplier
              : 1;
        const weighted = Math.round(
          driver.baseAmountMinor * multiplier * (driver.probabilityPct / 100),
        );
        if (driver.type === 'INFLOW') {
          inflowsMinor += weighted;
        } else {
          outflowsMinor += weighted;
        }
      }

      const netCashflowMinor = inflowsMinor - outflowsMinor;
      const closingBalanceMinor = openingBalanceMinor + netCashflowMinor;
      const burnRateMinor = outflowsMinor > inflowsMinor ? outflowsMinor - inflowsMinor : 0;
      const isDeficit = closingBalanceMinor < 0;

      if (closingBalanceMinor < lowestCashMinor) {
        lowestCashMinor = closingBalanceMinor;
        lowestCashPeriodKey = periodKey;
      }
      if (closingBalanceMinor < minimumCashReserveMinor) {
        monthsBelowReserve.push(periodKey);
      }
      if (isDeficit) {
        monthsInDeficit.push(periodKey);
      }

      totalInflowsMinor += inflowsMinor;
      totalOutflowsMinor += outflowsMinor;
      runningCash = closingBalanceMinor;

      months.push({
        monthIndex,
        periodKey,
        openingBalanceMinor,
        inflowsMinor,
        outflowsMinor,
        netCashflowMinor,
        closingBalanceMinor,
        burnRateMinor,
        isDeficit,
      });
    }

    const totalBurn = months.reduce((acc, m) => acc + m.burnRateMinor, 0);
    const avgMonthlyBurn = totalBurn / 12;
    const runwayMonths =
      avgMonthlyBurn > 0 && params.openingCashMinor > 0
        ? roundHalfEven(params.openingCashMinor / avgMonthlyBurn, 1)
        : null;

    return {
      id: randomUUID(),
      scenario,
      currency,
      startPeriodKey: params.startPeriodKey,
      openingCashMinor: params.openingCashMinor,
      minimumCashReserveMinor,
      totalInflowsMinor,
      totalOutflowsMinor,
      netChangeMinor: totalInflowsMinor - totalOutflowsMinor,
      endingCashMinor: runningCash,
      lowestCashMinor,
      lowestCashPeriodKey,
      monthsBelowReserve,
      monthsInDeficit,
      runwayMonths,
      months,
      generatedAt: this.nowIso(),
    };
  }

  exportVarianceCsv(budgetId: string, asOfPeriodKey?: string): string {
    const report = this.computeVarianceReport(budgetId, asOfPeriodKey);
    const headers = [
      'department',
      'allocated_minor',
      'encumbered_minor',
      'actual_minor',
      'available_minor',
      'variance_minor',
      'utilization_pct',
      'status',
    ];
    const rows = report.byDepartment.map((d) =>
      [
        d.department,
        d.allocatedMinor,
        d.encumberedMinor,
        d.actualMinor,
        d.availableMinor,
        d.varianceMinor,
        d.utilizationPct,
        d.status,
      ].join(','),
    );
    return [headers.join(','), ...rows].join('\n');
  }

  exportCashflowCsv(report: CashflowProjectionReport): string {
    const headers = [
      'month_index',
      'period_key',
      'opening_balance_minor',
      'inflows_minor',
      'outflows_minor',
      'net_cashflow_minor',
      'closing_balance_minor',
      'burn_rate_minor',
      'is_deficit',
    ];
    const rows = report.months.map((m) =>
      [
        m.monthIndex,
        m.periodKey,
        m.openingBalanceMinor,
        m.inflowsMinor,
        m.outflowsMinor,
        m.netCashflowMinor,
        m.closingBalanceMinor,
        m.burnRateMinor,
        m.isDeficit,
      ].join(','),
    );
    return [headers.join(','), ...rows].join('\n');
  }
}
