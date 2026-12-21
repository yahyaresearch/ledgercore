export interface ServiceContract {
  id: string;
  contractNumber: string;
  customerId: string;
  customerName: string;
  title: string;
  type: 'AMC' | 'RETAINER' | 'WARRANTY' | 'SUPPORT_SLA' | 'SUBSCRIPTION';
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  totalValueMinor: number;
  billingFrequency: 'MONTHLY' | 'QUARTERLY' | 'HALF_YEARLY' | 'YEARLY' | 'MILESTONE';
  autoRenew: boolean;
  noticeDays: number;
  slaResponseHours: number;
  status: 'DRAFT' | 'ACTIVE' | 'EXPIRED' | 'CANCELLED' | 'RENEWED';
}

export interface DeferredRevenueEntry {
  periodMonth: string; // YYYY-MM
  daysInMonth: number;
  recognizedMinor: number;
  cumulativeRecognizedMinor: number;
  remainingDeferredMinor: number;
}

export interface ContractBillingScheduleItem {
  sequence: number;
  periodStart: string;
  periodEnd: string;
  dueDate: string;
  amountMinor: number;
}

export interface RenewalAlert {
  contractId: string;
  contractNumber: string;
  customerName: string;
  endDate: string;
  daysToExpiry: number;
  totalValueMinor: number;
  action: 'EXPIRED' | 'NOTICE_WINDOW' | 'UPCOMING' | 'OK';
  autoRenew: boolean;
}

export interface TerminationQuote {
  contractId: string;
  terminationDate: string;
  totalDays: number;
  elapsedDays: number;
  remainingDays: number;
  earnedValueMinor: number;
  alreadyBilledMinor: number;
  refundOrCreditMinor: number;
  balanceDueMinor: number;
}

function parseUtcDate(iso: string): Date {
  return new Date(`${iso.slice(0, 10)}T00:00:00Z`);
}

function formatUtcDate(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function inclusiveDays(startIso: string, endIso: string): number {
  const a = parseUtcDate(startIso).getTime();
  const b = parseUtcDate(endIso).getTime();
  if (!Number.isFinite(a) || !Number.isFinite(b) || b < a) return 0;
  return Math.floor((b - a) / 86400000) + 1;
}

function frequencyMonths(freq: ServiceContract['billingFrequency']): number {
  if (freq === 'MONTHLY') return 1;
  if (freq === 'QUARTERLY') return 3;
  if (freq === 'HALF_YEARLY') return 6;
  return 12;
}

export function buildDeferredRevenueSchedule(contract: ServiceContract): DeferredRevenueEntry[] {
  const totalDays = inclusiveDays(contract.startDate, contract.endDate);
  const totalValue = Math.max(0, Math.trunc(contract.totalValueMinor));
  if (totalDays <= 0 || totalValue <= 0) return [];

  const start = parseUtcDate(contract.startDate);
  const end = parseUtcDate(contract.endDate);
  const segments: Array<{ ym: string; days: number }> = [];

  let cursor = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), 1));
  while (cursor <= end) {
    const y = cursor.getUTCFullYear();
    const m = cursor.getUTCMonth();
    const monthStart = new Date(Date.UTC(y, m, 1));
    const monthEnd = new Date(Date.UTC(y, m + 1, 0));
    const effStart = start > monthStart ? start : monthStart;
    const effEnd = end < monthEnd ? end : monthEnd;
    const days = inclusiveDays(formatUtcDate(effStart), formatUtcDate(effEnd));
    if (days > 0) {
      segments.push({ ym: `${y}-${String(m + 1).padStart(2, '0')}`, days });
    }
    cursor = new Date(Date.UTC(y, m + 1, 1));
  }

  const entries: DeferredRevenueEntry[] = [];
  let cumulative = 0;
  for (let i = 0; i < segments.length; i += 1) {
    const seg = segments[i];
    const isLast = i === segments.length - 1;
    // Last period absorbs rounding remainder so schedule reconciles exactly.
    const recognized = isLast
      ? totalValue - cumulative
      : Math.round((totalValue * seg.days) / totalDays);
    cumulative += recognized;
    entries.push({
      periodMonth: seg.ym,
      daysInMonth: seg.days,
      recognizedMinor: recognized,
      cumulativeRecognizedMinor: cumulative,
      remainingDeferredMinor: totalValue - cumulative,
    });
  }
  return entries;
}

export function buildContractBillingSchedule(contract: ServiceContract): ContractBillingScheduleItem[] {
  const totalValue = Math.max(0, Math.trunc(contract.totalValueMinor));
  if (totalValue <= 0 || contract.billingFrequency === 'MILESTONE') return [];

  const stepMonths = frequencyMonths(contract.billingFrequency);
  const start = parseUtcDate(contract.startDate);
  const end = parseUtcDate(contract.endDate);
  const windows: Array<{ start: string; end: string }> = [];

  let cursor = new Date(start.getTime());
  let guard = 0;
  while (cursor <= end && guard < 120) {
    guard += 1;
    const next = new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() + stepMonths, cursor.getUTCDate()));
    const periodEndDate = new Date(next.getTime() - 86400000);
    const effEnd = periodEndDate < end ? periodEndDate : end;
    windows.push({ start: formatUtcDate(cursor), end: formatUtcDate(effEnd) });
    cursor = next;
  }

  if (windows.length === 0) return [];
  const baseAmt = Math.floor(totalValue / windows.length);
  const remainder = totalValue - baseAmt * windows.length;

  return windows.map((w, idx) => ({
    sequence: idx + 1,
    periodStart: w.start,
    periodEnd: w.end,
    dueDate: w.start,
    amountMinor: idx === windows.length - 1 ? baseAmt + remainder : baseAmt,
  }));
}

export function evaluateRenewalAlerts(
  contracts: ServiceContract[],
  asOfDate: string,
  upcomingWindowDays = 60,
): RenewalAlert[] {
  const alerts: RenewalAlert[] = [];
  const todayMs = parseUtcDate(asOfDate).getTime();

  for (const c of contracts) {
    if (c.status !== 'ACTIVE' && c.status !== 'EXPIRED') continue;
    const endMs = parseUtcDate(c.endDate).getTime();
    const daysToExpiry = Math.floor((endMs - todayMs) / 86400000);
    let action: RenewalAlert['action'] = 'OK';
    if (daysToExpiry < 0) action = 'EXPIRED';
    else if (daysToExpiry <= Math.max(0, c.noticeDays)) action = 'NOTICE_WINDOW';
    else if (daysToExpiry <= upcomingWindowDays) action = 'UPCOMING';

    alerts.push({
      contractId: c.id,
      contractNumber: c.contractNumber,
      customerName: c.customerName,
      endDate: c.endDate,
      daysToExpiry,
      totalValueMinor: Math.trunc(c.totalValueMinor),
      action,
      autoRenew: c.autoRenew,
    });
  }

  return alerts.sort((a, b) => a.daysToExpiry - b.daysToExpiry);
}

export function calculateTerminationQuote(
  contract: ServiceContract,
  terminationDate: string,
  alreadyBilledMinor: number,
): TerminationQuote {
  const totalDays = inclusiveDays(contract.startDate, contract.endDate);
  const totalValue = Math.max(0, Math.trunc(contract.totalValueMinor));
  const billed = Math.max(0, Math.trunc(alreadyBilledMinor));

  let elapsedDays = 0;
  if (terminationDate >= contract.endDate) {
    elapsedDays = totalDays;
  } else if (terminationDate >= contract.startDate) {
    elapsedDays = inclusiveDays(contract.startDate, terminationDate);
  }
  const remainingDays = Math.max(0, totalDays - elapsedDays);
  const earnedValueMinor = totalDays > 0 ? Math.round((totalValue * elapsedDays) / totalDays) : 0;
  const diff = earnedValueMinor - billed;

  return {
    contractId: contract.id,
    terminationDate,
    totalDays,
    elapsedDays,
    remainingDays,
    earnedValueMinor,
    alreadyBilledMinor: billed,
    refundOrCreditMinor: diff < 0 ? Math.abs(diff) : 0,
    balanceDueMinor: diff > 0 ? diff : 0,
  };
}

