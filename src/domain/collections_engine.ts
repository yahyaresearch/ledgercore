export interface ReceivableItem {
  id: string;
  customerId: string;
  customerName: string;
  invoiceNumber: string;
  dueDate: string; // YYYY-MM-DD
  amountDueMinor: number;
}

export type AgingBucket = 'current' | '1_30' | '31_60' | '61_90' | '90_plus';

export interface CollectionTask {
  invoiceId: string;
  invoiceNumber: string;
  customerId: string;
  customerName: string;
  daysOverdue: number;
  bucket: AgingBucket;
  amountDueMinor: number;
  priority: 'low' | 'medium' | 'high' | 'critical';
  suggestedAction: string;
}

export interface AgingSummary {
  currentMinor: number;
  d1_30Minor: number;
  d31_60Minor: number;
  d61_90Minor: number;
  d90PlusMinor: number;
  totalMinor: number;
}

function daysBetween(fromIso: string, toIso: string): number {
  const a = Date.parse(`${fromIso.slice(0, 10)}T00:00:00Z`);
  const b = Date.parse(`${toIso.slice(0, 10)}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.floor((b - a) / 86400000);
}

export function classifyBucket(daysOverdue: number): AgingBucket {
  if (daysOverdue <= 0) return 'current';
  if (daysOverdue <= 30) return '1_30';
  if (daysOverdue <= 60) return '31_60';
  if (daysOverdue <= 90) return '61_90';
  return '90_plus';
}

export function buildCollectionsQueue(items: ReceivableItem[], asOfDate: string): CollectionTask[] {
  const tasks: CollectionTask[] = [];
  for (const item of items) {
    if (item.amountDueMinor <= 0) continue;
    const daysOverdue = daysBetween(item.dueDate, asOfDate);
    const bucket = classifyBucket(daysOverdue);
    let priority: 'low' | 'medium' | 'high' | 'critical' = 'low';
    let suggestedAction = 'Send polite pre-due reminder';
    if (bucket === '1_30') {
      priority = 'medium';
      suggestedAction = 'Send first overdue notice';
    } else if (bucket === '31_60') {
      priority = 'high';
      suggestedAction = 'Follow up by phone and confirm payment date';
    } else if (bucket === '61_90') {
      priority = 'high';
      suggestedAction = 'Escalate to account manager and hold new credit';
    } else if (bucket === '90_plus') {
      priority = 'critical';
      suggestedAction = 'Issue formal demand notice or refer to legal';
    }
    tasks.push({
      invoiceId: item.id,
      invoiceNumber: item.invoiceNumber,
      customerId: item.customerId,
      customerName: item.customerName,
      daysOverdue: Math.max(0, daysOverdue),
      bucket,
      amountDueMinor: Math.trunc(item.amountDueMinor),
      priority,
      suggestedAction,
    });
  }
  return tasks.sort((a, b) => b.daysOverdue - a.daysOverdue || b.amountDueMinor - a.amountDueMinor);
}

export function computeAgingSummary(items: ReceivableItem[], asOfDate: string): AgingSummary {
  const summary: AgingSummary = {
    currentMinor: 0,
    d1_30Minor: 0,
    d31_60Minor: 0,
    d61_90Minor: 0,
    d90PlusMinor: 0,
    totalMinor: 0,
  };
  for (const item of items) {
    const amt = Math.trunc(item.amountDueMinor);
    if (amt <= 0) continue;
    const bucket = classifyBucket(daysBetween(item.dueDate, asOfDate));
    if (bucket === 'current') summary.currentMinor += amt;
    else if (bucket === '1_30') summary.d1_30Minor += amt;
    else if (bucket === '31_60') summary.d31_60Minor += amt;
    else if (bucket === '61_90') summary.d61_90Minor += amt;
    else summary.d90PlusMinor += amt;
    summary.totalMinor += amt;
  }
  return summary;
}

