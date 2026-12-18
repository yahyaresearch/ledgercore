import { randomUUID } from 'node:crypto';

export type LeadStage = 'NEW' | 'CONTACTED' | 'QUALIFIED' | 'PROPOSAL' | 'WON' | 'LOST';
export type ActivityType = 'NOTE' | 'CALL' | 'EMAIL' | 'MEETING' | 'STAGE_CHANGE';

export interface CrmLead {
  id: string;
  companyName: string;
  contactName: string;
  email: string;
  phone: string;
  stage: LeadStage;
  estimatedValueCents: number;
  currency: string;
  source: string;
  ownerName: string;
  notes: string;
  convertedContactId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CrmActivity {
  id: string;
  leadId: string;
  activityType: ActivityType;
  summary: string;
  details: string;
  authorName: string;
  createdAt: string;
}

export interface CreateLeadInput {
  companyName: string;
  contactName: string;
  email: string;
  phone?: string;
  stage?: LeadStage;
  estimatedValueCents?: number;
  currency?: string;
  source?: string;
  ownerName?: string;
  notes?: string;
}

export interface UpdateLeadInput {
  companyName?: string;
  contactName?: string;
  email?: string;
  phone?: string;
  stage?: LeadStage;
  estimatedValueCents?: number;
  currency?: string;
  source?: string;
  ownerName?: string;
  notes?: string;
  convertedContactId?: string | null;
}

export interface PipelineSummary {
  totalLeads: number;
  openValueCents: number;
  wonValueCents: number;
  byStage: Record<LeadStage, { count: number; valueCents: number }>;
}

const VALID_STAGES: readonly LeadStage[] = [
  'NEW',
  'CONTACTED',
  'QUALIFIED',
  'PROPOSAL',
  'WON',
  'LOST',
];

const VALID_ACTIVITY_TYPES: readonly ActivityType[] = [
  'NOTE',
  'CALL',
  'EMAIL',
  'MEETING',
  'STAGE_CHANGE',
];

export function isValidLeadStage(stage: string): stage is LeadStage {
  return (VALID_STAGES as readonly string[]).includes(stage);
}

export function isValidActivityType(type: string): type is ActivityType {
  return (VALID_ACTIVITY_TYPES as readonly string[]).includes(type);
}

export function escapeCsvCell(value: string | number | null | undefined): string {
  const str = value === null || value === undefined ? '' : String(value);
  if (str.includes('"') || str.includes(',') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export class CrmPipelineEngine {
  private readonly leads = new Map<string, CrmLead>();
  private readonly activities = new Map<string, CrmActivity[]>();

  createLead(input: CreateLeadInput): CrmLead {
    const companyName = input.companyName?.trim();
    const contactName = input.contactName?.trim();
    const email = input.email?.trim();
    if (!companyName) {
      throw new Error('companyName is required');
    }
    if (!contactName) {
      throw new Error('contactName is required');
    }
    if (!email || !email.includes('@')) {
      throw new Error('Valid email is required');
    }
    const stage: LeadStage = input.stage ?? 'NEW';
    if (!isValidLeadStage(stage)) {
      throw new Error(`Invalid lead stage: ${stage}`);
    }
    const estimatedValueCents = Number.isFinite(input.estimatedValueCents)
      ? Math.max(0, Math.round(input.estimatedValueCents ?? 0))
      : 0;
    const now = new Date().toISOString();
    const lead: CrmLead = {
      id: randomUUID(),
      companyName,
      contactName,
      email,
      phone: input.phone?.trim() ?? '',
      stage,
      estimatedValueCents,
      currency: (input.currency?.trim() || 'USD').toUpperCase(),
      source: input.source?.trim() || 'MANUAL',
      ownerName: input.ownerName?.trim() || 'Unassigned',
      notes: input.notes?.trim() ?? '',
      convertedContactId: null,
      createdAt: now,
      updatedAt: now,
    };
    this.leads.set(lead.id, lead);
    this.activities.set(lead.id, []);
    this.addActivity(lead.id, {
      activityType: 'NOTE',
      summary: `Lead created in stage ${lead.stage}`,
      details: lead.notes || `Initial contact: ${lead.contactName} (${lead.email})`,
      authorName: lead.ownerName,
    });
    return lead;
  }

  listLeads(filter?: { stage?: LeadStage; search?: string }): CrmLead[] {
    let items = Array.from(this.leads.values());
    if (filter?.stage) {
      items = items.filter((lead) => lead.stage === filter.stage);
    }
    if (filter?.search) {
      const q = filter.search.trim().toLowerCase();
      if (q) {
        items = items.filter(
          (lead) =>
            lead.companyName.toLowerCase().includes(q) ||
            lead.contactName.toLowerCase().includes(q) ||
            lead.email.toLowerCase().includes(q) ||
            lead.ownerName.toLowerCase().includes(q),
        );
      }
    }
    return items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  getLead(id: string): CrmLead | null {
    return this.leads.get(id) ?? null;
  }

  updateLead(id: string, input: UpdateLeadInput, actor = 'System'): CrmLead {
    const existing = this.leads.get(id);
    if (!existing) {
      throw new Error(`Lead not found: ${id}`);
    }
    const nextStage = input.stage ?? existing.stage;
    if (!isValidLeadStage(nextStage)) {
      throw new Error(`Invalid lead stage: ${nextStage}`);
    }
    const updated: CrmLead = {
      ...existing,
      companyName: input.companyName !== undefined ? input.companyName.trim() : existing.companyName,
      contactName: input.contactName !== undefined ? input.contactName.trim() : existing.contactName,
      email: input.email !== undefined ? input.email.trim() : existing.email,
      phone: input.phone !== undefined ? input.phone.trim() : existing.phone,
      stage: nextStage,
      estimatedValueCents:
        input.estimatedValueCents !== undefined
          ? Math.max(0, Math.round(input.estimatedValueCents))
          : existing.estimatedValueCents,
      currency:
        input.currency !== undefined
          ? input.currency.trim().toUpperCase() || existing.currency
          : existing.currency,
      source: input.source !== undefined ? input.source.trim() : existing.source,
      ownerName: input.ownerName !== undefined ? input.ownerName.trim() : existing.ownerName,
      notes: input.notes !== undefined ? input.notes.trim() : existing.notes,
      convertedContactId:
        input.convertedContactId !== undefined
          ? input.convertedContactId
          : existing.convertedContactId,
      updatedAt: new Date().toISOString(),
    };
    this.leads.set(id, updated);

    if (existing.stage !== updated.stage) {
      this.addActivity(id, {
        activityType: 'STAGE_CHANGE',
        summary: `Stage moved from ${existing.stage} to ${updated.stage}`,
        details: '',
        authorName: actor,
      });
    }
    return updated;
  }

  deleteLead(id: string): boolean {
    this.activities.delete(id);
    return this.leads.delete(id);
  }

  addActivity(
    leadId: string,
    input: {
      activityType?: ActivityType;
      summary: string;
      details?: string;
      authorName?: string;
    },
  ): CrmActivity {
    if (!this.leads.has(leadId)) {
      throw new Error(`Lead not found: ${leadId}`);
    }
    const activityType: ActivityType = input.activityType ?? 'NOTE';
    if (!isValidActivityType(activityType)) {
      throw new Error(`Invalid activity type: ${activityType}`);
    }
    const summary = input.summary?.trim();
    if (!summary) {
      throw new Error('Activity summary is required');
    }
    const activity: CrmActivity = {
      id: randomUUID(),
      leadId,
      activityType,
      summary,
      details: input.details?.trim() ?? '',
      authorName: input.authorName?.trim() || 'System',
      createdAt: new Date().toISOString(),
    };
    const list = this.activities.get(leadId) ?? [];
    list.unshift(activity);
    this.activities.set(leadId, list);
    return activity;
  }

  listActivities(leadId: string): CrmActivity[] {
    return [...(this.activities.get(leadId) ?? [])];
  }

  getPipelineSummary(): PipelineSummary {
    const byStage: Record<LeadStage, { count: number; valueCents: number }> = {
      NEW: { count: 0, valueCents: 0 },
      CONTACTED: { count: 0, valueCents: 0 },
      QUALIFIED: { count: 0, valueCents: 0 },
      PROPOSAL: { count: 0, valueCents: 0 },
      WON: { count: 0, valueCents: 0 },
      LOST: { count: 0, valueCents: 0 },
    };
    let openValueCents = 0;
    let wonValueCents = 0;

    for (const lead of this.leads.values()) {
      byStage[lead.stage].count += 1;
      byStage[lead.stage].valueCents += lead.estimatedValueCents;
      if (lead.stage === 'WON') {
        wonValueCents += lead.estimatedValueCents;
      } else if (lead.stage !== 'LOST') {
        openValueCents += lead.estimatedValueCents;
      }
    }

    return {
      totalLeads: this.leads.size,
      openValueCents,
      wonValueCents,
      byStage,
    };
  }

  exportLeadsCsv(): string {
    const headers = [
      'id',
      'company_name',
      'contact_name',
      'email',
      'phone',
      'stage',
      'estimated_value_cents',
      'currency',
      'source',
      'owner_name',
      'created_at',
    ];
    const rows = this.listLeads().map((lead) =>
      [
        lead.id,
        lead.companyName,
        lead.contactName,
        lead.email,
        lead.phone,
        lead.stage,
        lead.estimatedValueCents,
        lead.currency,
        lead.source,
        lead.ownerName,
        lead.createdAt,
      ]
        .map(escapeCsvCell)
        .join(','),
    );
    return [headers.join(','), ...rows].join('\n');
  }
}
