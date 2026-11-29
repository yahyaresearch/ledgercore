import { randomUUID } from 'node:crypto';
import type { LedgerService } from '../ledger.ts';
import type { ExtendedAccountingPort, LedgerRepositoryPort } from '../ports/ledger_port.ts';
import { roundHalfEven } from '../tax.ts';
import type {
  AccrualMethod,
  AccrualPeriodRecord,
  AccrualScheduleRecord,
  AccrualScheduleType,
} from '../types.ts';

interface MonthSlice {
  periodKey: string;
  periodStart: string;
  periodEnd: string;
  activeDays: number;
}

function parseIsoUtc(isoDate: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
    throw new Error(`Invalid ISO date "${isoDate}"; expected YYYY-MM-DD`);
  }
  const d = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) {
    throw new Error(`Invalid calendar date "${isoDate}"`);
  }
  return d;
}

function formatIsoUtc(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function enumerateMonthSlices(startDate: string, endDate: string): MonthSlice[] {
  const start = parseIsoUtc(startDate);
  const end = parseIsoUtc(endDate);
  if (end < start) {
    throw new Error(`End date ${endDate} cannot precede start date ${startDate}`);
  }

  const slices: MonthSlice[] = [];
  let cursor = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), 1));

  while (cursor <= end) {
    const year = cursor.getUTCFullYear();
    const month = cursor.getUTCMonth();
    const monthStart = new Date(Date.UTC(year, month, 1));
    const monthEnd = new Date(Date.UTC(year, month + 1, 0));

    const sliceStart = start > monthStart ? start : monthStart;
    const sliceEnd = end < monthEnd ? end : monthEnd;
    const activeDays = Math.round((sliceEnd.getTime() - sliceStart.getTime()) / 86_400_000) + 1;

    slices.push({
      periodKey: `${year}-${String(month + 1).padStart(2, '0')}`,
      periodStart: formatIsoUtc(sliceStart),
      periodEnd: formatIsoUtc(sliceEnd),
      activeDays,
    });

    cursor = new Date(Date.UTC(year, month + 1, 1));
  }

  return slices;
}

/**
 * Generates deterministic integer minor-unit accrual tranches whose sum
 * exactly equals `totalAmountMinor` under both straight-line and daily pro-rata methods.
 */
export function buildAccrualAllocations(
  totalAmountMinor: number,
  startDate: string,
  endDate: string,
  method: AccrualMethod,
): Array<MonthSlice & { amountMinor: number }> {
  if (!Number.isSafeInteger(totalAmountMinor) || totalAmountMinor <= 0) {
    throw new Error(`Accrual totalAmountMinor must be positive integer; got ${totalAmountMinor}`);
  }

  const slices = enumerateMonthSlices(startDate, endDate);
  const totalDays = slices.reduce((sum, s) => sum + s.activeDays, 0);
  const allocations: number[] = [];
  let allocated = 0;

  for (let i = 0; i < slices.length; i += 1) {
    if (i === slices.length - 1) {
      allocations.push(totalAmountMinor - allocated);
      break;
    }

    const sliceAmount =
      method === 'STRAIGHT_LINE'
        ? Math.floor(totalAmountMinor / slices.length)
        : roundHalfEven((totalAmountMinor * slices[i].activeDays) / totalDays);

    const bounded = Math.min(sliceAmount, totalAmountMinor - allocated);
    allocations.push(bounded);
    allocated += bounded;
  }

  return slices.map((slice, idx) => ({
    ...slice,
    amountMinor: allocations[idx],
  }));
}

/**
 * Domain service managing Prepaid Expense & Deferred Revenue amortization schedules
 * and idempotent period-end journal postings.
 */
export class AccrualEngine {
  private readonly repo: LedgerRepositoryPort & ExtendedAccountingPort;
  private readonly ledger: LedgerService;

  constructor(repo: LedgerRepositoryPort & ExtendedAccountingPort, ledger: LedgerService) {
    this.repo = repo;
    this.ledger = ledger;
  }

  public createSchedule(params: {
    scheduleType: AccrualScheduleType;
    reference: string;
    description: string;
    totalAmountMinor: number;
    currency: string;
    startDate: string;
    endDate: string;
    sourceAccountId: string;
    targetAccountId: string;
    method: AccrualMethod;
    actorId: string;
  }): AccrualScheduleRecord {
    const sourceAcc = this.repo.getAccountById(params.sourceAccountId);
    const targetAcc = this.repo.getAccountById(params.targetAccountId);
    if (!sourceAcc || !targetAcc) {
      throw new Error('Source and target accounts must exist');
    }

    const currency = params.currency.trim().toUpperCase();
    if (sourceAcc.currency !== currency || targetAcc.currency !== currency) {
      throw new Error(`Account currency mismatch; expected ${currency}`);
    }

    const scheduleId = randomUUID();
    const slices = buildAccrualAllocations(
      params.totalAmountMinor,
      params.startDate,
      params.endDate,
      params.method,
    );

    const periods: AccrualPeriodRecord[] = slices.map((s) => ({
      id: randomUUID(),
      scheduleId,
      periodKey: s.periodKey,
      periodStart: s.periodStart,
      periodEnd: s.periodEnd,
      amountMinor: s.amountMinor,
      status: 'PENDING',
      journalEntryId: null,
      postedAt: null,
    }));

    const schedule: AccrualScheduleRecord = {
      id: scheduleId,
      scheduleType: params.scheduleType,
      reference: params.reference.trim(),
      description: params.description.trim(),
      totalAmountMinor: params.totalAmountMinor,
      currency,
      startDate: params.startDate,
      endDate: params.endDate,
      sourceAccountId: params.sourceAccountId,
      targetAccountId: params.targetAccountId,
      method: params.method,
      status: 'ACTIVE',
      createdBy: params.actorId,
      createdAt: new Date().toISOString(),
      periods,
    };

    this.repo.saveAccrualSchedule(schedule, params.actorId);
    return schedule;
  }

  /**
   * Posts all PENDING accrual periods matching `periodKey`.
   * Skips locked fiscal periods safely without throwing across other open schedules.
   */
  public runPeriodAccruals(periodKey: string, actorId: string): {
    periodKey: string;
    postedCount: number;
    skippedCount: number;
    postedEntryIds: string[];
  } {
    const pending = this.repo.listPendingAccrualPeriods(periodKey);
    const periodLocked = this.repo.getPeriodStatus(periodKey) === 'LOCKED';
    let postedCount = 0;
    let skippedCount = 0;
    const postedEntryIds: string[] = [];

    for (const item of pending) {
      if (periodLocked || item.amountMinor === 0) {
        this.repo.markAccrualPeriodStatus(item.id, 'SKIPPED', null, null, actorId);
        skippedCount += 1;
        continue;
      }

      const schedule = item.schedule;
      // PREPAID_EXPENSE: Debit Expense (target), Credit Prepaid Asset (source)
      // DEFERRED_REVENUE: Debit Deferred Liability (source), Credit Revenue (target)
      const lines =
        schedule.scheduleType === 'PREPAID_EXPENSE'
          ? [
              { accountId: schedule.targetAccountId, side: 'DEBIT' as const, amountMinor: item.amountMinor, memo: `Amortization ${schedule.reference}` },
              { accountId: schedule.sourceAccountId, side: 'CREDIT' as const, amountMinor: item.amountMinor, memo: `Prepaid release ${periodKey}` },
            ]
          : [
              { accountId: schedule.sourceAccountId, side: 'DEBIT' as const, amountMinor: item.amountMinor, memo: `Deferred recognition ${periodKey}` },
              { accountId: schedule.targetAccountId, side: 'CREDIT' as const, amountMinor: item.amountMinor, memo: `Revenue earned ${schedule.reference}` },
            ];

      const entry = this.ledger.postEntry({
        entryDate: item.periodEnd,
        reference: `ACCR-${schedule.reference}-${periodKey}`,
        description: `${schedule.scheduleType} recognition for ${schedule.description} (${periodKey})`,
        currency: schedule.currency,
        createdBy: actorId,
        idempotencyKey: `accrual:${schedule.id}:${periodKey}`,
        lines,
      });

      const postedAt = new Date().toISOString();
      this.repo.markAccrualPeriodStatus(item.id, 'POSTED', entry.id, postedAt, actorId);
      postedCount += 1;
      postedEntryIds.push(entry.id);

      const refreshed = this.repo.getAccrualSchedule(schedule.id);
      if (refreshed && refreshed.periods.every((p) => p.status !== 'PENDING')) {
        this.repo.updateAccrualScheduleStatus(schedule.id, 'COMPLETED', actorId);
      }
    }

    return { periodKey, postedCount, skippedCount, postedEntryIds };
  }
}
