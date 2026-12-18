import { randomUUID } from 'node:crypto';

export type BillingCycle = 'MONTHLY' | 'QUARTERLY' | 'ANNUAL';
export type SubscriptionStatus = 'ACTIVE' | 'PAUSED' | 'CANCELLED' | 'PAST_DUE';
export type ReminderChannel = 'EMAIL' | 'SMS' | 'WHATSAPP' | 'IN_APP';
export type ReminderTriggerEvent =
  | 'INVOICE_DUE'
  | 'INVOICE_OVERDUE'
  | 'SUBSCRIPTION_RENEWAL'
  | 'TRIAL_ENDING'
  | 'BILL_DUE'
  | 'QUOTE_FOLLOWUP';

export interface RecurringSubscription {
  id: string;
  subscriptionNumber: string;
  customerName: string;
  customerEmail: string;
  planName: string;
  billingCycle: BillingCycle;
  status: SubscriptionStatus;
  currency: string;
  baseAmountMinor: number;
  discountBps: number;
  taxRateBps: number;
  netAmountMinor: number;
  startDate: string;
  nextBillingDate: string;
  lastBilledDate: string | null;
  trialEndDate: string | null;
  autoRenew: boolean;
  invoicesGenerated: number;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface CreateSubscriptionInput {
  customerName: string;
  customerEmail?: string;
  planName: string;
  billingCycle: BillingCycle;
  currency?: string;
  baseAmountMinor: number;
  discountBps?: number;
  taxRateBps?: number;
  startDate: string;
  trialEndDate?: string | null;
  autoRenew?: boolean;
  notes?: string;
}

export interface UpdateSubscriptionInput {
  planName?: string;
  billingCycle?: BillingCycle;
  baseAmountMinor?: number;
  discountBps?: number;
  taxRateBps?: number;
  autoRenew?: boolean;
  notes?: string;
}

export interface BillingRunInvoice {
  subscriptionId: string;
  subscriptionNumber: string;
  customerName: string;
  planName: string;
  billingDate: string;
  amountMinor: number;
  currency: string;
  nextBillingDate: string;
}

export interface BillingRunResult {
  asOfDate: string;
  processedCount: number;
  totalBilledMinor: number;
  generatedInvoices: BillingRunInvoice[];
}

export interface SubscriptionMetrics {
  totalSubscriptions: number;
  activeCount: number;
  pausedCount: number;
  cancelledCount: number;
  pastDueCount: number;
  mrrMinor: number;
  arrMinor: number;
  churnRatePct: number;
  upcomingRenewalsCount: number;
}

export interface ReminderTemplate {
  id: string;
  templateCode: string;
  name: string;
  channel: ReminderChannel;
  triggerEvent: ReminderTriggerEvent;
  daysOffset: number;
  subjectTemplate: string;
  bodyTemplate: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CreateReminderTemplateInput {
  templateCode: string;
  name: string;
  channel: ReminderChannel;
  triggerEvent: ReminderTriggerEvent;
  daysOffset?: number;
  subjectTemplate?: string;
  bodyTemplate: string;
  isActive?: boolean;
}

export interface UpdateReminderTemplateInput {
  name?: string;
  channel?: ReminderChannel;
  triggerEvent?: ReminderTriggerEvent;
  daysOffset?: number;
  subjectTemplate?: string;
  bodyTemplate?: string;
  isActive?: boolean;
}

export class SubscriptionValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SubscriptionValidationError';
  }
}

function addCycleToDate(isoDate: string, cycle: BillingCycle): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) {
    throw new SubscriptionValidationError(`Invalid ISO date: ${isoDate}`);
  }
  if (cycle === 'MONTHLY') {
    date.setUTCMonth(date.getUTCMonth() + 1);
  } else if (cycle === 'QUARTERLY') {
    date.setUTCMonth(date.getUTCMonth() + 3);
  } else {
    date.setUTCFullYear(date.getUTCFullYear() + 1);
  }
  return date.toISOString().slice(0, 10);
}

function computeNetMinor(baseMinor: number, discountBps: number, taxRateBps: number): number {
  const discounted = Math.round(baseMinor * (1 - discountBps / 10000));
  const tax = Math.round(discounted * (taxRateBps / 10000));
  return Math.max(0, discounted + tax);
}

function escapeCsvField(value: string | number | boolean | null): string {
  const str = value === null ? '' : String(value);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replaceAll('"', '""')}"`;
  }
  return str;
}

/**
 * Domain engine for recurring subscriptions, billing cycle runs, MRR/ARR metrics,
 * and automated reminder templates.
 */
export class SubscriptionsEngine {
  private readonly subscriptions = new Map<string, RecurringSubscription>();
  private readonly templates = new Map<string, ReminderTemplate>();
  private subSequence = 1000;

  constructor() {
    this.seedDefaultTemplates();
  }

  private seedDefaultTemplates(): void {
    const now = new Date().toISOString();
    const defaults: CreateReminderTemplateInput[] = [
      {
        templateCode: 'REM-INV-DUE',
        name: 'Invoice Due Soon',
        channel: 'EMAIL',
        triggerEvent: 'INVOICE_DUE',
        daysOffset: -3,
        subjectTemplate: 'Reminder: Invoice {{invoiceNumber}} due on {{dueDate}}',
        bodyTemplate: 'Dear {{customerName}}, your invoice {{invoiceNumber}} for {{amount}} is due on {{dueDate}}.',
        isActive: true,
      },
      {
        templateCode: 'REM-SUB-RENEW',
        name: 'Subscription Renewal Notice',
        channel: 'EMAIL',
        triggerEvent: 'SUBSCRIPTION_RENEWAL',
        daysOffset: -7,
        subjectTemplate: 'Upcoming renewal for {{planName}}',
        bodyTemplate: 'Hi {{customerName}}, your {{planName}} subscription will renew on {{nextBillingDate}} for {{amount}}.',
        isActive: true,
      },
    ];
    for (const item of defaults) {
      const id = randomUUID();
      this.templates.set(id, {
        id,
        templateCode: item.templateCode,
        name: item.name,
        channel: item.channel,
        triggerEvent: item.triggerEvent,
        daysOffset: item.daysOffset ?? 0,
        subjectTemplate: item.subjectTemplate ?? '',
        bodyTemplate: item.bodyTemplate,
        isActive: item.isActive ?? true,
        createdAt: now,
        updatedAt: now,
      });
    }
  }

  createSubscription(input: CreateSubscriptionInput): RecurringSubscription {
    if (!input.customerName?.trim()) {
      throw new SubscriptionValidationError('customerName is required');
    }
    if (!input.planName?.trim()) {
      throw new SubscriptionValidationError('planName is required');
    }
    if (!Number.isInteger(input.baseAmountMinor) || input.baseAmountMinor < 0) {
      throw new SubscriptionValidationError('baseAmountMinor must be a non-negative integer');
    }
    const discountBps = input.discountBps ?? 0;
    const taxRateBps = input.taxRateBps ?? 1800;
    if (discountBps < 0 || discountBps > 10000) {
      throw new SubscriptionValidationError('discountBps must be between 0 and 10000');
    }
    if (taxRateBps < 0 || taxRateBps > 10000) {
      throw new SubscriptionValidationError('taxRateBps must be between 0 and 10000');
    }

    const now = new Date().toISOString();
    this.subSequence += 1;
    const id = randomUUID();
    const netAmountMinor = computeNetMinor(input.baseAmountMinor, discountBps, taxRateBps);
    const subscription: RecurringSubscription = {
      id,
      subscriptionNumber: `SUB-${this.subSequence}`,
      customerName: input.customerName.trim(),
      customerEmail: (input.customerEmail ?? '').trim(),
      planName: input.planName.trim(),
      billingCycle: input.billingCycle,
      status: 'ACTIVE',
      currency: (input.currency ?? 'INR').toUpperCase(),
      baseAmountMinor: input.baseAmountMinor,
      discountBps,
      taxRateBps,
      netAmountMinor,
      startDate: input.startDate,
      nextBillingDate: input.startDate,
      lastBilledDate: null,
      trialEndDate: input.trialEndDate ?? null,
      autoRenew: input.autoRenew ?? true,
      invoicesGenerated: 0,
      notes: (input.notes ?? '').trim(),
      createdAt: now,
      updatedAt: now,
    };

    this.subscriptions.set(id, subscription);
    return { ...subscription };
  }

  getSubscription(id: string): RecurringSubscription | null {
    const found = this.subscriptions.get(id);
    return found ? { ...found } : null;
  }

  listSubscriptions(filter?: { status?: SubscriptionStatus; customerName?: string }): RecurringSubscription[] {
    let items = Array.from(this.subscriptions.values());
    if (filter?.status) {
      items = items.filter((s) => s.status === filter.status);
    }
    if (filter?.customerName) {
      const q = filter.customerName.toLowerCase();
      items = items.filter((s) => s.customerName.toLowerCase().includes(q));
    }
    return items.map((s) => ({ ...s }));
  }

  updateSubscription(id: string, patch: UpdateSubscriptionInput): RecurringSubscription {
    const existing = this.subscriptions.get(id);
    if (!existing) {
      throw new SubscriptionValidationError(`Subscription not found: ${id}`);
    }
    const baseAmountMinor = patch.baseAmountMinor ?? existing.baseAmountMinor;
    const discountBps = patch.discountBps ?? existing.discountBps;
    const taxRateBps = patch.taxRateBps ?? existing.taxRateBps;
    if (!Number.isInteger(baseAmountMinor) || baseAmountMinor < 0) {
      throw new SubscriptionValidationError('baseAmountMinor must be a non-negative integer');
    }
    const updated: RecurringSubscription = {
      ...existing,
      planName: patch.planName?.trim() || existing.planName,
      billingCycle: patch.billingCycle ?? existing.billingCycle,
      baseAmountMinor,
      discountBps,
      taxRateBps,
      netAmountMinor: computeNetMinor(baseAmountMinor, discountBps, taxRateBps),
      autoRenew: patch.autoRenew ?? existing.autoRenew,
      notes: patch.notes !== undefined ? patch.notes.trim() : existing.notes,
      updatedAt: new Date().toISOString(),
    };
    this.subscriptions.set(id, updated);
    return { ...updated };
  }

  transitionStatus(id: string, nextStatus: SubscriptionStatus): RecurringSubscription {
    const existing = this.subscriptions.get(id);
    if (!existing) {
      throw new SubscriptionValidationError(`Subscription not found: ${id}`);
    }
    if (existing.status === 'CANCELLED' && nextStatus !== 'CANCELLED') {
      throw new SubscriptionValidationError('Cancelled subscriptions cannot be reactivated directly');
    }
    const updated: RecurringSubscription = {
      ...existing,
      status: nextStatus,
      updatedAt: new Date().toISOString(),
    };
    this.subscriptions.set(id, updated);
    return { ...updated };
  }

  runBillingDue(asOfDate: string): BillingRunResult {
    const generatedInvoices: BillingRunInvoice[] = [];
    let totalBilledMinor = 0;

    for (const [id, sub] of this.subscriptions.entries()) {
      if (sub.status !== 'ACTIVE') continue;
      if (sub.nextBillingDate > asOfDate) continue;
      if (sub.trialEndDate && sub.trialEndDate > asOfDate) continue;

      const nextDate = addCycleToDate(sub.nextBillingDate, sub.billingCycle);
      const updated: RecurringSubscription = {
        ...sub,
        lastBilledDate: asOfDate,
        nextBillingDate: nextDate,
        invoicesGenerated: sub.invoicesGenerated + 1,
        updatedAt: new Date().toISOString(),
      };
      this.subscriptions.set(id, updated);

      totalBilledMinor += sub.netAmountMinor;
      generatedInvoices.push({
        subscriptionId: sub.id,
        subscriptionNumber: sub.subscriptionNumber,
        customerName: sub.customerName,
        planName: sub.planName,
        billingDate: asOfDate,
        amountMinor: sub.netAmountMinor,
        currency: sub.currency,
        nextBillingDate: nextDate,
      });
    }

    return {
      asOfDate,
      processedCount: generatedInvoices.length,
      totalBilledMinor,
      generatedInvoices,
    };
  }

  computeMetrics(asOfDate = new Date().toISOString().slice(0, 10)): SubscriptionMetrics {
    const all = Array.from(this.subscriptions.values());
    let activeCount = 0;
    let pausedCount = 0;
    let cancelledCount = 0;
    let pastDueCount = 0;
    let mrrMinor = 0;
    let upcomingRenewalsCount = 0;

    const horizonDate = new Date(`${asOfDate}T00:00:00Z`);
    horizonDate.setUTCDate(horizonDate.getUTCDate() + 14);
    const horizonIso = horizonDate.toISOString().slice(0, 10);

    for (const sub of all) {
      if (sub.status === 'ACTIVE') {
        activeCount += 1;
        if (sub.billingCycle === 'MONTHLY') {
          mrrMinor += sub.netAmountMinor;
        } else if (sub.billingCycle === 'QUARTERLY') {
          mrrMinor += Math.round(sub.netAmountMinor / 3);
        } else {
          mrrMinor += Math.round(sub.netAmountMinor / 12);
        }
        if (sub.nextBillingDate >= asOfDate && sub.nextBillingDate <= horizonIso) {
          upcomingRenewalsCount += 1;
        }
      } else if (sub.status === 'PAUSED') {
        pausedCount += 1;
      } else if (sub.status === 'CANCELLED') {
        cancelledCount += 1;
      } else if (sub.status === 'PAST_DUE') {
        pastDueCount += 1;
      }
    }

    const total = all.length;
    const churnRatePct = total > 0 ? Number(((cancelledCount / total) * 100).toFixed(2)) : 0;

    return {
      totalSubscriptions: total,
      activeCount,
      pausedCount,
      cancelledCount,
      pastDueCount,
      mrrMinor,
      arrMinor: mrrMinor * 12,
      churnRatePct,
      upcomingRenewalsCount,
    };
  }

  exportSubscriptionsCsv(): string {
    const headers = [
      'subscriptionNumber',
      'customerName',
      'planName',
      'billingCycle',
      'status',
      'currency',
      'netAmountMinor',
      'nextBillingDate',
      'invoicesGenerated',
    ];
    const rows = Array.from(this.subscriptions.values()).map((s) =>
      [
        s.subscriptionNumber,
        s.customerName,
        s.planName,
        s.billingCycle,
        s.status,
        s.currency,
        s.netAmountMinor,
        s.nextBillingDate,
        s.invoicesGenerated,
      ]
        .map(escapeCsvField)
        .join(','),
    );
    return [headers.join(','), ...rows].join('\n');
  }

  createReminderTemplate(input: CreateReminderTemplateInput): ReminderTemplate {
    if (!input.templateCode?.trim() || !input.name?.trim() || !input.bodyTemplate?.trim()) {
      throw new SubscriptionValidationError('templateCode, name, and bodyTemplate are required');
    }
    const duplicate = Array.from(this.templates.values()).find(
      (t) => t.templateCode.toLowerCase() === input.templateCode.trim().toLowerCase(),
    );
    if (duplicate) {
      throw new SubscriptionValidationError(`Duplicate templateCode: ${input.templateCode}`);
    }
    const now = new Date().toISOString();
    const id = randomUUID();
    const template: ReminderTemplate = {
      id,
      templateCode: input.templateCode.trim().toUpperCase(),
      name: input.name.trim(),
      channel: input.channel,
      triggerEvent: input.triggerEvent,
      daysOffset: input.daysOffset ?? 0,
      subjectTemplate: (input.subjectTemplate ?? '').trim(),
      bodyTemplate: input.bodyTemplate,
      isActive: input.isActive ?? true,
      createdAt: now,
      updatedAt: now,
    };
    this.templates.set(id, template);
    return { ...template };
  }

  listReminderTemplates(onlyActive = false): ReminderTemplate[] {
    let items = Array.from(this.templates.values());
    if (onlyActive) {
      items = items.filter((t) => t.isActive);
    }
    return items.map((t) => ({ ...t }));
  }

  updateReminderTemplate(id: string, patch: UpdateReminderTemplateInput): ReminderTemplate {
    const existing = this.templates.get(id);
    if (!existing) {
      throw new SubscriptionValidationError(`Reminder template not found: ${id}`);
    }
    const updated: ReminderTemplate = {
      ...existing,
      name: patch.name?.trim() || existing.name,
      channel: patch.channel ?? existing.channel,
      triggerEvent: patch.triggerEvent ?? existing.triggerEvent,
      daysOffset: patch.daysOffset ?? existing.daysOffset,
      subjectTemplate: patch.subjectTemplate !== undefined ? patch.subjectTemplate.trim() : existing.subjectTemplate,
      bodyTemplate: patch.bodyTemplate ?? existing.bodyTemplate,
      isActive: patch.isActive ?? existing.isActive,
      updatedAt: new Date().toISOString(),
    };
    this.templates.set(id, updated);
    return { ...updated };
  }

  renderReminder(templateId: string, variables: Record<string, string | number>): { subject: string; body: string } {
    const tpl = this.templates.get(templateId);
    if (!tpl) {
      throw new SubscriptionValidationError(`Reminder template not found: ${templateId}`);
    }
    const interpolate = (text: string): string =>
      text.replace(/\{\{(\w+)\}\}/g, (_, key: string) =>
        variables[key] !== undefined ? String(variables[key]) : `{{${key}}}`,
      );
    return {
      subject: interpolate(tpl.subjectTemplate),
      body: interpolate(tpl.bodyTemplate),
    };
  }

  calculateProration(
    currentPlanNetMinor: number,
    newPlanNetMinor: number,
    remainingDays: number,
    totalCycleDays: number,
  ): { creditMinor: number; chargeMinor: number; netAdjustmentMinor: number } {
    if (totalCycleDays <= 0 || remainingDays < 0 || remainingDays > totalCycleDays) {
      throw new SubscriptionValidationError('Invalid proration day counts');
    }
    const ratio = remainingDays / totalCycleDays;
    const creditMinor = Math.round(currentPlanNetMinor * ratio);
    const chargeMinor = Math.round(newPlanNetMinor * ratio);
    return {
      creditMinor,
      chargeMinor,
      netAdjustmentMinor: chargeMinor - creditMinor,
    };
  }

  previewUpcomingRenewals(
    asOfDate: string,
    horizonDays = 30,
  ): Array<{
    subscriptionId: string;
    subscriptionNumber: string;
    customerName: string;
    planName: string;
    nextBillingDate: string;
    netAmountMinor: number;
    currency: string;
  }> {
    const end = new Date(`${asOfDate}T00:00:00Z`);
    end.setUTCDate(end.getUTCDate() + horizonDays);
    const endIso = end.toISOString().slice(0, 10);

    return Array.from(this.subscriptions.values())
      .filter((s) => s.status === 'ACTIVE' && s.nextBillingDate >= asOfDate && s.nextBillingDate <= endIso)
      .sort((a, b) => a.nextBillingDate.localeCompare(b.nextBillingDate))
      .map((s) => ({
        subscriptionId: s.id,
        subscriptionNumber: s.subscriptionNumber,
        customerName: s.customerName,
        planName: s.planName,
        nextBillingDate: s.nextBillingDate,
        netAmountMinor: s.netAmountMinor,
        currency: s.currency,
      }));
  }
}
