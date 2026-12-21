export interface ComplianceDeadline {
  id: string;
  title: string;
  authority: 'GST' | 'TDS' | 'PF' | 'ESI' | 'ROC';
  dueDate: string; // YYYY-MM-DD
  frequency: 'monthly' | 'quarterly' | 'annual';
  daysRemaining: number;
  urgency: 'overdue' | 'due_soon' | 'upcoming';
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function daysUntil(targetIso: string, todayIso: string): number {
  const a = Date.parse(`${todayIso.slice(0, 10)}T00:00:00Z`);
  const b = Date.parse(`${targetIso.slice(0, 10)}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.ceil((b - a) / 86400000);
}

function classifyUrgency(days: number): 'overdue' | 'due_soon' | 'upcoming' {
  if (days < 0) return 'overdue';
  if (days <= 7) return 'due_soon';
  return 'upcoming';
}

export function buildMonthlyComplianceCalendar(year: number, month: number, todayIso: string): ComplianceDeadline[] {
  const nextMonth = month === 12 ? 1 : month + 1;
  const nextYear = month === 12 ? year + 1 : year;
  const ym = `${nextYear}-${pad2(nextMonth)}`;
  const raw = [
    { id: `tds-${year}-${pad2(month)}`, title: 'TDS Deposit (Monthly)', authority: 'TDS' as const, dueDate: `${ym}-07`, frequency: 'monthly' as const },
    { id: `gstr1-${year}-${pad2(month)}`, title: 'GSTR-1 Return Filing', authority: 'GST' as const, dueDate: `${ym}-11`, frequency: 'monthly' as const },
    { id: `pf-${year}-${pad2(month)}`, title: 'PF & ESI Contribution Deposit', authority: 'PF' as const, dueDate: `${ym}-15`, frequency: 'monthly' as const },
    { id: `gstr3b-${year}-${pad2(month)}`, title: 'GSTR-3B Return & Tax Payment', authority: 'GST' as const, dueDate: `${ym}-20`, frequency: 'monthly' as const },
  ];
  return raw.map((item) => {
    const daysRemaining = daysUntil(item.dueDate, todayIso);
    return {
      ...item,
      daysRemaining,
      urgency: classifyUrgency(daysRemaining),
    };
  });
}

