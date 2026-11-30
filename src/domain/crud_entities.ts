/**
 * Simple, clean CRUD service for Accounts, Journals, Vendors/Customers,
 * Workspace Profiles, and Invoice Templates.
 *
 * Uses Node 24 erasable TypeScript (no enums, no parameter properties).
 */

export type CrudAccountType = 'ASSET' | 'LIABILITY' | 'EQUITY' | 'REVENUE' | 'EXPENSE';
export type CrudContactKind = 'VENDOR' | 'CUSTOMER' | 'BOTH';
export type CrudJournalStatus = 'DRAFT' | 'POSTED' | 'VOID';

export interface CrudAccount {
    id: string;
    workspaceId: string;
    code: string;
    name: string;
    type: CrudAccountType;
    currency: string;
    description: string;
    isActive: boolean;
    createdAt: string;
    updatedAt: string;
}

export interface CrudJournal {
    id: string;
    workspaceId: string;
    entryDate: string;
    reference: string;
    description: string;
    amountCents: number;
    currency: string;
    status: CrudJournalStatus;
    createdAt: string;
    updatedAt: string;
}

export interface CrudContact {
    id: string;
    workspaceId: string;
    kind: CrudContactKind;
    name: string;
    email: string;
    phone: string;
    taxNumber: string;
    currency: string;
    paymentTermsDays: number;
    billingAddress: string;
    notes: string;
    isActive: boolean;
    createdAt: string;
    updatedAt: string;
}

export interface CrudProfile {
    id: string;
    workspaceId: string;
    displayName: string;
    legalName: string;
    taxId: string;
    baseCurrency: string;
    fiscalYearStartMonth: number;
    contactEmail: string;
    contactPhone: string;
    addressLine: string;
    isActive: boolean;
    createdAt: string;
    updatedAt: string;
}

export interface CrudTemplate {
    id: string;
    workspaceId: string;
    name: string;
    prefix: string;
    defaultCurrency: string;
    defaultDueDays: number;
    taxRateBps: number;
    footerNotes: string;
    isDefault: boolean;
    isActive: boolean;
    createdAt: string;
    updatedAt: string;
}

export type CreateAccountInput = Omit<CrudAccount, 'id' | 'createdAt' | 'updatedAt'> & { id?: string };
export type UpdateAccountInput = Partial<Omit<CrudAccount, 'id' | 'workspaceId' | 'createdAt' | 'updatedAt'>>;

export type CreateJournalInput = Omit<CrudJournal, 'id' | 'createdAt' | 'updatedAt'> & { id?: string };
export type UpdateJournalInput = Partial<Omit<CrudJournal, 'id' | 'workspaceId' | 'createdAt' | 'updatedAt'>>;

export type CreateContactInput = Omit<CrudContact, 'id' | 'createdAt' | 'updatedAt'> & { id?: string };
export type UpdateContactInput = Partial<Omit<CrudContact, 'id' | 'workspaceId' | 'createdAt' | 'updatedAt'>>;

export type CreateProfileInput = Omit<CrudProfile, 'id' | 'createdAt' | 'updatedAt'> & { id?: string };
export type UpdateProfileInput = Partial<Omit<CrudProfile, 'id' | 'workspaceId' | 'createdAt' | 'updatedAt'>>;

export type CreateTemplateInput = Omit<CrudTemplate, 'id' | 'createdAt' | 'updatedAt'> & { id?: string };
export type UpdateTemplateInput = Partial<Omit<CrudTemplate, 'id' | 'workspaceId' | 'createdAt' | 'updatedAt'>>;

interface BaseEntity {
    id: string;
    workspaceId: string;
    createdAt: string;
    updatedAt: string;
}

class EntityStore<T extends BaseEntity> {
    private readonly items: Map<string, T>;
    private readonly prefix: string;
    private seq: number;

    constructor(prefix: string) {
        this.items = new Map<string, T>();
        this.prefix = prefix;
        this.seq = 1;
    }

    list(workspaceId?: string): T[] {
        const all = Array.from(this.items.values());
        if (!workspaceId) {
            return all;
        }
        return all.filter((item) => item.workspaceId === workspaceId);
    }

    get(id: string): T | undefined {
        return this.items.get(id);
    }

    create(id: string | undefined, build: (resolvedId: string, now: string) => T): T {
        const resolvedId = id && id.trim().length > 0 ? id.trim() : `${this.prefix}_${this.seq++}`;
        if (this.items.has(resolvedId)) {
            throw new Error(`Duplicate ${this.prefix} id: ${resolvedId}`);
        }
        const now = new Date().toISOString();
        const record = build(resolvedId, now);
        this.items.set(resolvedId, record);
        return record;
    }

    update(id: string, patch: Partial<T>): T | undefined {
        const existing = this.items.get(id);
        if (!existing) {
            return undefined;
        }
        const updated: T = {
            ...existing,
            ...patch,
            id: existing.id,
            workspaceId: existing.workspaceId,
            createdAt: existing.createdAt,
            updatedAt: new Date().toISOString(),
        };
        this.items.set(id, updated);
        return updated;
    }

    remove(id: string): boolean {
        return this.items.delete(id);
    }
}

export class CrudEntitiesService {
    private readonly accounts: EntityStore<CrudAccount>;
    private readonly journals: EntityStore<CrudJournal>;
    private readonly contacts: EntityStore<CrudContact>;
    private readonly profiles: EntityStore<CrudProfile>;
    private readonly templates: EntityStore<CrudTemplate>;

    constructor() {
        this.accounts = new EntityStore<CrudAccount>('acc');
        this.journals = new EntityStore<CrudJournal>('jrn');
        this.contacts = new EntityStore<CrudContact>('cnt');
        this.profiles = new EntityStore<CrudProfile>('prf');
        this.templates = new EntityStore<CrudTemplate>('tpl');
        this.seedDefaults();
    }

    private seedDefaults(): void {
        this.createProfile({
            id: 'prf_default',
            workspaceId: 'ws_default',
            displayName: 'LedgerCore Demo Corp',
            legalName: 'LedgerCore Technologies Pvt Ltd',
            taxId: '29AABCU9603R1ZM',
            baseCurrency: 'INR',
            fiscalYearStartMonth: 4,
            contactEmail: 'finance@ledgercore.local',
            contactPhone: '+91-80-4000-1000',
            addressLine: '100 Residency Road, Bengaluru 560025',
            isActive: true,
        });

        this.createAccount({
            id: 'acc_1000',
            workspaceId: 'ws_default',
            code: '1000',
            name: 'Operating Cash',
            type: 'ASSET',
            currency: 'INR',
            description: 'Primary business checking account',
            isActive: true,
        });

        this.createAccount({
            id: 'acc_4000',
            workspaceId: 'ws_default',
            code: '4000',
            name: 'Consulting Revenue',
            type: 'REVENUE',
            currency: 'INR',
            description: 'Client advisory and software services',
            isActive: true,
        });

        this.createContact({
            id: 'cnt_acme',
            workspaceId: 'ws_default',
            kind: 'CUSTOMER',
            name: 'Acme Retail Pvt Ltd',
            email: 'ap@acmeretail.example',
            phone: '+91-22-4000-2200',
            taxNumber: '27AAACR5055K1Z7',
            currency: 'INR',
            paymentTermsDays: 30,
            billingAddress: '42 Nariman Point, Mumbai 400021',
            notes: 'Key enterprise customer',
            isActive: true,
        });

        this.createTemplate({
            id: 'tpl_std',
            workspaceId: 'ws_default',
            name: 'Standard GST Invoice',
            prefix: 'INV-',
            defaultCurrency: 'INR',
            defaultDueDays: 30,
            taxRateBps: 1800,
            footerNotes: 'Thank you for your business. Please remit within 30 days.',
            isDefault: true,
            isActive: true,
        });
    }

    // --- Accounts ---
    listAccounts(workspaceId?: string): CrudAccount[] {
        return this.accounts.list(workspaceId);
    }

    getAccount(id: string): CrudAccount | undefined {
        return this.accounts.get(id);
    }

    createAccount(input: CreateAccountInput): CrudAccount {
        if (!input.code?.trim() || !input.name?.trim()) {
            throw new Error('Account code and name are required');
        }
        return this.accounts.create(input.id, (id, now) => ({
            id,
            workspaceId: input.workspaceId || 'ws_default',
            code: input.code.trim(),
            name: input.name.trim(),
            type: input.type || 'ASSET',
            currency: (input.currency || 'INR').toUpperCase(),
            description: input.description ?? '',
            isActive: input.isActive ?? true,
            createdAt: now,
            updatedAt: now,
        }));
    }

    updateAccount(id: string, patch: UpdateAccountInput): CrudAccount | undefined {
        return this.accounts.update(id, patch);
    }

    deleteAccount(id: string): boolean {
        return this.accounts.remove(id);
    }

    // --- Journals ---
    listJournals(workspaceId?: string): CrudJournal[] {
        return this.journals.list(workspaceId);
    }

    getJournal(id: string): CrudJournal | undefined {
        return this.journals.get(id);
    }

    createJournal(input: CreateJournalInput): CrudJournal {
        if (!input.reference?.trim() || !input.description?.trim()) {
            throw new Error('Journal reference and description are required');
        }
        return this.journals.create(input.id, (id, now) => ({
            id,
            workspaceId: input.workspaceId || 'ws_default',
            entryDate: input.entryDate || now.slice(0, 10),
            reference: input.reference.trim(),
            description: input.description.trim(),
            amountCents: Number.isFinite(input.amountCents) ? Math.max(0, Math.round(input.amountCents)) : 0,
            currency: (input.currency || 'INR').toUpperCase(),
            status: input.status || 'DRAFT',
            createdAt: now,
            updatedAt: now,
        }));
    }

    updateJournal(id: string, patch: UpdateJournalInput): CrudJournal | undefined {
        return this.journals.update(id, patch);
    }

    deleteJournal(id: string): boolean {
        return this.journals.remove(id);
    }

    // --- Vendors / Customers ---
    listContacts(workspaceId?: string): CrudContact[] {
        return this.contacts.list(workspaceId);
    }

    getContact(id: string): CrudContact | undefined {
        return this.contacts.get(id);
    }

    createContact(input: CreateContactInput): CrudContact {
        if (!input.name?.trim()) {
            throw new Error('Contact name is required');
        }
        return this.contacts.create(input.id, (id, now) => ({
            id,
            workspaceId: input.workspaceId || 'ws_default',
            kind: input.kind || 'CUSTOMER',
            name: input.name.trim(),
            email: input.email ?? '',
            phone: input.phone ?? '',
            taxNumber: input.taxNumber ?? '',
            currency: (input.currency || 'INR').toUpperCase(),
            paymentTermsDays: Number.isFinite(input.paymentTermsDays) ? Math.max(0, Math.round(input.paymentTermsDays)) : 30,
            billingAddress: input.billingAddress ?? '',
            notes: input.notes ?? '',
            isActive: input.isActive ?? true,
            createdAt: now,
            updatedAt: now,
        }));
    }

    updateContact(id: string, patch: UpdateContactInput): CrudContact | undefined {
        return this.contacts.update(id, patch);
    }

    deleteContact(id: string): boolean {
        return this.contacts.remove(id);
    }

    // --- Workspace Profiles ---
    listProfiles(workspaceId?: string): CrudProfile[] {
        return this.profiles.list(workspaceId);
    }

    getProfile(id: string): CrudProfile | undefined {
        return this.profiles.get(id);
    }

    createProfile(input: CreateProfileInput): CrudProfile {
        if (!input.displayName?.trim()) {
            throw new Error('Profile displayName is required');
        }
        return this.profiles.create(input.id, (id, now) => ({
            id,
            workspaceId: input.workspaceId || 'ws_default',
            displayName: input.displayName.trim(),
            legalName: input.legalName ?? '',
            taxId: input.taxId ?? '',
            baseCurrency: (input.baseCurrency || 'INR').toUpperCase(),
            fiscalYearStartMonth: Number.isFinite(input.fiscalYearStartMonth)
                ? Math.min(12, Math.max(1, Math.round(input.fiscalYearStartMonth)))
                : 4,
            contactEmail: input.contactEmail ?? '',
            contactPhone: input.contactPhone ?? '',
            addressLine: input.addressLine ?? '',
            isActive: input.isActive ?? true,
            createdAt: now,
            updatedAt: now,
        }));
    }

    updateProfile(id: string, patch: UpdateProfileInput): CrudProfile | undefined {
        return this.profiles.update(id, patch);
    }

    deleteProfile(id: string): boolean {
        return this.profiles.remove(id);
    }

    // --- Invoice Templates ---
    listTemplates(workspaceId?: string): CrudTemplate[] {
        return this.templates.list(workspaceId);
    }

    getTemplate(id: string): CrudTemplate | undefined {
        return this.templates.get(id);
    }

    createTemplate(input: CreateTemplateInput): CrudTemplate {
        if (!input.name?.trim()) {
            throw new Error('Template name is required');
        }
        return this.templates.create(input.id, (id, now) => ({
            id,
            workspaceId: input.workspaceId || 'ws_default',
            name: input.name.trim(),
            prefix: input.prefix ?? 'INV-',
            defaultCurrency: (input.defaultCurrency || 'INR').toUpperCase(),
            defaultDueDays: Number.isFinite(input.defaultDueDays) ? Math.max(0, Math.round(input.defaultDueDays)) : 30,
            taxRateBps: Number.isFinite(input.taxRateBps) ? Math.max(0, Math.round(input.taxRateBps)) : 1800,
            footerNotes: input.footerNotes ?? '',
            isDefault: input.isDefault ?? false,
            isActive: input.isActive ?? true,
            createdAt: now,
            updatedAt: now,
        }));
    }

    updateTemplate(id: string, patch: UpdateTemplateInput): CrudTemplate | undefined {
        return this.templates.update(id, patch);
    }

    deleteTemplate(id: string): boolean {
        return this.templates.remove(id);
    }
}
