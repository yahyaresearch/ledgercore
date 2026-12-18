import { randomUUID } from 'node:crypto';

export type ExpenseCategory =
  | 'TRAVEL'
  | 'MEALS'
  | 'SOFTWARE'
  | 'OFFICE_SUPPLIES'
  | 'UTILITIES'
  | 'MARKETING'
  | 'OTHER';

export type ExpenseClaimStatus = 'DRAFT' | 'SUBMITTED' | 'APPROVED' | 'REJECTED' | 'REIMBURSED';

export type VendorBillStatus =
  | 'DRAFT'
  | 'RECEIVED'
  | 'APPROVED'
  | 'PARTIALLY_PAID'
  | 'PAID'
  | 'OVERDUE'
  | 'CANCELLED';

export interface ExpenseClaim {
  id: string;
  claimNumber: string;
  employeeName: string;
  employeeEmail: string;
  department: string;
  category: ExpenseCategory;
  status: ExpenseClaimStatus;
  currency: string;
  amountMinor: number;
  taxAmountMinor: number;
  totalAmountMinor: number;
  expenseDate: string;
  merchantName: string;
  receiptRef: string;
  description: string;
  approvedBy: string | null;
  approvedAt: string | null;
  reimbursedAt: string | null;
  journalEntryId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateExpenseClaimInput {
  employeeName: string;
  employeeEmail?: string;
  department?: string;
  category: ExpenseCategory;
  currency?: string;
  amountMinor: number;
  taxAmountMinor?: number;
  expenseDate: string;
  merchantName?: string;
  receiptRef?: string;
  description?: string;
}

export interface VendorBill {
  id: string;
  billNumber: string;
  vendorName: string;
  vendorGstin: string;
  status: VendorBillStatus;
  currency: string;
  subtotalMinor: number;
  taxAmountMinor: number;
  tdsAmountMinor: number;
  totalPayableMinor: number;
  paidAmountMinor: number;
  issueDate: string;
  dueDate: string;
  paymentTermsDays: number;
  category: string;
  notes: string;
  journalEntryId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateVendorBillInput {
  vendorName: string;
  vendorGstin?: string;
  currency?: string;
  subtotalMinor: number;
  taxAmountMinor?: number;
  tdsAmountMinor?: number;
  issueDate: string;
  paymentTermsDays?: number;
  category?: string;
  notes?: string;
}

export interface ApAgingSummary {
  asOfDate: string;
  totalOutstandingMinor: number;
  bucket0To30Minor: number;
  bucket31To60Minor: number;
  bucket61To90Minor: number;
  bucketOver90Minor: number;
  overdueCount: number;
}

export interface ExpenseSpendSummary {
  totalClaims: number;
  totalApprovedMinor: number;
  totalReimbursedMinor: number;
  pendingApprovalCount: number;
  byCategory: Record<string, number>;
  byDepartment: Record<string, number>;
}

export class ExpensesBillsValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ExpensesBillsValidationError';
  }
}

function addDaysIso(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) {
    throw new ExpensesBillsValidationError(`Invalid ISO date: ${isoDate}`);
  }
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function diffDaysIso(fromIso: string, toIso: string): number {
  const from = new Date(`${fromIso}T00:00:00Z`).getTime();
  const to = new Date(`${toIso}T00:00:00Z`).getTime();
  return Math.floor((to - from) / (1000 * 60 * 60 * 24));
}

function escapeCsv(value: string | number | null): string {
  const s = value === null ? '' : String(value);
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replaceAll('"', '""')}"`;
  }
  return s;
}

/**
 * Domain engine for employee expense claims and vendor bills (Accounts Payable).
 */
export class ExpensesBillsEngine {
  private readonly claims = new Map<string, ExpenseClaim>();
  private readonly bills = new Map<string, VendorBill>();
  private claimSeq = 2000;
  private billSeq = 3000;

  createExpenseClaim(input: CreateExpenseClaimInput): ExpenseClaim {
    if (!input.employeeName?.trim()) {
      throw new ExpensesBillsValidationError('employeeName is required');
    }
    if (!Number.isInteger(input.amountMinor) || input.amountMinor <= 0) {
      throw new ExpensesBillsValidationError('amountMinor must be a positive integer');
    }
    const taxAmountMinor = input.taxAmountMinor ?? 0;
    if (!Number.isInteger(taxAmountMinor) || taxAmountMinor < 0) {
      throw new ExpensesBillsValidationError('taxAmountMinor must be a non-negative integer');
    }

    const now = new Date().toISOString();
    this.claimSeq += 1;
    const id = randomUUID();
    const claim: ExpenseClaim = {
      id,
      claimNumber: `EXP-${this.claimSeq}`,
      employeeName: input.employeeName.trim(),
      employeeEmail: (input.employeeEmail ?? '').trim(),
      department: (input.department ?? 'General').trim(),
      category: input.category,
      status: 'SUBMITTED',
      currency: (input.currency ?? 'INR').toUpperCase(),
      amountMinor: input.amountMinor,
      taxAmountMinor,
      totalAmountMinor: input.amountMinor + taxAmountMinor,
      expenseDate: input.expenseDate,
      merchantName: (input.merchantName ?? '').trim(),
      receiptRef: (input.receiptRef ?? '').trim(),
      description: (input.description ?? '').trim(),
      approvedBy: null,
      approvedAt: null,
      reimbursedAt: null,
      journalEntryId: null,
      createdAt: now,
      updatedAt: now,
    };
    this.claims.set(id, claim);
    return { ...claim };
  }

  listExpenseClaims(filter?: { status?: ExpenseClaimStatus; department?: string }): ExpenseClaim[] {
    let items = Array.from(this.claims.values());
    if (filter?.status) {
      items = items.filter((c) => c.status === filter.status);
    }
    if (filter?.department) {
      const dept = filter.department.toLowerCase();
      items = items.filter((c) => c.department.toLowerCase() === dept);
    }
    return items.map((c) => ({ ...c }));
  }

  getExpenseClaim(id: string): ExpenseClaim | null {
    const found = this.claims.get(id);
    return found ? { ...found } : null;
  }

  approveExpenseClaim(id: string, approver: string): ExpenseClaim {
    const existing = this.claims.get(id);
    if (!existing) {
      throw new ExpensesBillsValidationError(`Expense claim not found: ${id}`);
    }
    if (existing.status !== 'SUBMITTED' && existing.status !== 'DRAFT') {
      throw new ExpensesBillsValidationError(`Cannot approve claim in status ${existing.status}`);
    }
    const now = new Date().toISOString();
    const updated: ExpenseClaim = {
      ...existing,
      status: 'APPROVED',
      approvedBy: approver.trim() || 'finance-approver',
      approvedAt: now,
      updatedAt: now,
    };
    this.claims.set(id, updated);
    return { ...updated };
  }

  rejectExpenseClaim(id: string, approver: string): ExpenseClaim {
    const existing = this.claims.get(id);
    if (!existing) {
      throw new ExpensesBillsValidationError(`Expense claim not found: ${id}`);
    }
    if (existing.status === 'REIMBURSED') {
      throw new ExpensesBillsValidationError('Cannot reject an already reimbursed claim');
    }
    const now = new Date().toISOString();
    const updated: ExpenseClaim = {
      ...existing,
      status: 'REJECTED',
      approvedBy: approver.trim() || 'finance-approver',
      approvedAt: now,
      updatedAt: now,
    };
    this.claims.set(id, updated);
    return { ...updated };
  }

  reimburseExpenseClaim(id: string, journalEntryId?: string): ExpenseClaim {
    const existing = this.claims.get(id);
    if (!existing) {
      throw new ExpensesBillsValidationError(`Expense claim not found: ${id}`);
    }
    if (existing.status !== 'APPROVED') {
      throw new ExpensesBillsValidationError('Expense claim must be APPROVED before reimbursement');
    }
    const now = new Date().toISOString();
    const updated: ExpenseClaim = {
      ...existing,
      status: 'REIMBURSED',
      reimbursedAt: now,
      journalEntryId: journalEntryId ?? existing.journalEntryId,
      updatedAt: now,
    };
    this.claims.set(id, updated);
    return { ...updated };
  }

  summarizeExpenses(): ExpenseSpendSummary {
    const byCategory: Record<string, number> = {};
    const byDepartment: Record<string, number> = {};
    let totalApprovedMinor = 0;
    let totalReimbursedMinor = 0;
    let pendingApprovalCount = 0;

    for (const c of this.claims.values()) {
      if (c.status === 'SUBMITTED' || c.status === 'DRAFT') {
        pendingApprovalCount += 1;
      }
      if (c.status === 'APPROVED' || c.status === 'REIMBURSED') {
        totalApprovedMinor += c.totalAmountMinor;
        byCategory[c.category] = (byCategory[c.category] ?? 0) + c.totalAmountMinor;
        byDepartment[c.department] = (byDepartment[c.department] ?? 0) + c.totalAmountMinor;
      }
      if (c.status === 'REIMBURSED') {
        totalReimbursedMinor += c.totalAmountMinor;
      }
    }

    return {
      totalClaims: this.claims.size,
      totalApprovedMinor,
      totalReimbursedMinor,
      pendingApprovalCount,
      byCategory,
      byDepartment,
    };
  }

  exportExpensesCsv(): string {
    const headers = [
      'claimNumber',
      'employeeName',
      'department',
      'category',
      'status',
      'currency',
      'totalAmountMinor',
      'expenseDate',
    ];
    const rows = Array.from(this.claims.values()).map((c) =>
      [c.claimNumber, c.employeeName, c.department, c.category, c.status, c.currency, c.totalAmountMinor, c.expenseDate]
        .map(escapeCsv)
        .join(','),
    );
    return [headers.join(','), ...rows].join('\n');
  }

  createVendorBill(input: CreateVendorBillInput): VendorBill {
    if (!input.vendorName?.trim()) {
      throw new ExpensesBillsValidationError('vendorName is required');
    }
    if (!Number.isInteger(input.subtotalMinor) || input.subtotalMinor < 0) {
      throw new ExpensesBillsValidationError('subtotalMinor must be a non-negative integer');
    }
    const taxAmountMinor = input.taxAmountMinor ?? 0;
    const tdsAmountMinor = input.tdsAmountMinor ?? 0;
    const paymentTermsDays = input.paymentTermsDays ?? 30;
    const totalPayableMinor = Math.max(0, input.subtotalMinor + taxAmountMinor - tdsAmountMinor);
    const dueDate = addDaysIso(input.issueDate, paymentTermsDays);

    const now = new Date().toISOString();
    this.billSeq += 1;
    const id = randomUUID();
    const bill: VendorBill = {
      id,
      billNumber: `BILL-${this.billSeq}`,
      vendorName: input.vendorName.trim(),
      vendorGstin: (input.vendorGstin ?? '').trim().toUpperCase(),
      status: 'RECEIVED',
      currency: (input.currency ?? 'INR').toUpperCase(),
      subtotalMinor: input.subtotalMinor,
      taxAmountMinor,
      tdsAmountMinor,
      totalPayableMinor,
      paidAmountMinor: 0,
      issueDate: input.issueDate,
      dueDate,
      paymentTermsDays,
      category: (input.category ?? 'OPERATIONS').trim(),
      notes: (input.notes ?? '').trim(),
      journalEntryId: null,
      createdAt: now,
      updatedAt: now,
    };
    this.bills.set(id, bill);
    return { ...bill };
  }

  listVendorBills(filter?: { status?: VendorBillStatus; vendorName?: string }): VendorBill[] {
    let items = Array.from(this.bills.values());
    if (filter?.status) {
      items = items.filter((b) => b.status === filter.status);
    }
    if (filter?.vendorName) {
      const q = filter.vendorName.toLowerCase();
      items = items.filter((b) => b.vendorName.toLowerCase().includes(q));
    }
    return items.map((b) => ({ ...b }));
  }

  getVendorBill(id: string): VendorBill | null {
    const found = this.bills.get(id);
    return found ? { ...found } : null;
  }

  approveVendorBill(id: string): VendorBill {
    const existing = this.bills.get(id);
    if (!existing) {
      throw new ExpensesBillsValidationError(`Vendor bill not found: ${id}`);
    }
    if (existing.status === 'PAID' || existing.status === 'CANCELLED') {
      throw new ExpensesBillsValidationError(`Cannot approve bill in status ${existing.status}`);
    }
    const updated: VendorBill = {
      ...existing,
      status: 'APPROVED',
      updatedAt: new Date().toISOString(),
    };
    this.bills.set(id, updated);
    return { ...updated };
  }

  recordBillPayment(id: string, paymentMinor: number, journalEntryId?: string): VendorBill {
    const existing = this.bills.get(id);
    if (!existing) {
      throw new ExpensesBillsValidationError(`Vendor bill not found: ${id}`);
    }
    if (!Number.isInteger(paymentMinor) || paymentMinor <= 0) {
      throw new ExpensesBillsValidationError('paymentMinor must be a positive integer');
    }
    if (existing.status === 'CANCELLED' || existing.status === 'PAID') {
      throw new ExpensesBillsValidationError(`Cannot pay bill in status ${existing.status}`);
    }
    const nextPaid = Math.min(existing.totalPayableMinor, existing.paidAmountMinor + paymentMinor);
    const nextStatus: VendorBillStatus = nextPaid >= existing.totalPayableMinor ? 'PAID' : 'PARTIALLY_PAID';
    const updated: VendorBill = {
      ...existing,
      paidAmountMinor: nextPaid,
      status: nextStatus,
      journalEntryId: journalEntryId ?? existing.journalEntryId,
      updatedAt: new Date().toISOString(),
    };
    this.bills.set(id, updated);
    return { ...updated };
  }

  computeApAging(asOfDate = new Date().toISOString().slice(0, 10)): ApAgingSummary {
    let totalOutstandingMinor = 0;
    let bucket0To30Minor = 0;
    let bucket31To60Minor = 0;
    let bucket61To90Minor = 0;
    let bucketOver90Minor = 0;
    let overdueCount = 0;

    for (const bill of this.bills.values()) {
      if (bill.status === 'PAID' || bill.status === 'CANCELLED') continue;
      const outstanding = Math.max(0, bill.totalPayableMinor - bill.paidAmountMinor);
      if (outstanding === 0) continue;

      totalOutstandingMinor += outstanding;
      const daysPastDue = diffDaysIso(bill.dueDate, asOfDate);
      if (daysPastDue > 0) {
        overdueCount += 1;
      }
      if (daysPastDue <= 30) {
        bucket0To30Minor += outstanding;
      } else if (daysPastDue <= 60) {
        bucket31To60Minor += outstanding;
      } else if (daysPastDue <= 90) {
        bucket61To90Minor += outstanding;
      } else {
        bucketOver90Minor += outstanding;
      }
    }

    return {
      asOfDate,
      totalOutstandingMinor,
      bucket0To30Minor,
      bucket31To60Minor,
      bucket61To90Minor,
      bucketOver90Minor,
      overdueCount,
    };
  }

  exportVendorBillsCsv(): string {
    const headers = [
      'billNumber',
      'vendorName',
      'status',
      'currency',
      'totalPayableMinor',
      'paidAmountMinor',
      'issueDate',
      'dueDate',
    ];
    const rows = Array.from(this.bills.values()).map((b) =>
      [b.billNumber, b.vendorName, b.status, b.currency, b.totalPayableMinor, b.paidAmountMinor, b.issueDate, b.dueDate]
        .map(escapeCsv)
        .join(','),
    );
    return [headers.join(','), ...rows].join('\n');
  }

  evaluateExpensePolicy(claim: ExpenseClaim): {
    compliant: boolean;
    warnings: string[];
  } {
    const warnings: string[] = [];
    const categoryLimitsMinor: Record<ExpenseCategory, number> = {
      TRAVEL: 250000,
      MEALS: 25000,
      SOFTWARE: 150000,
      OFFICE_SUPPLIES: 50000,
      UTILITIES: 100000,
      MARKETING: 300000,
      OTHER: 50000,
    };
    const limit = categoryLimitsMinor[claim.category] ?? 50000;
    if (claim.totalAmountMinor > limit) {
      warnings.push(`Exceeds ${claim.category} policy limit of ${limit} minor units`);
    }
    if (claim.totalAmountMinor >= 10000 && !claim.receiptRef) {
      warnings.push('Receipt reference is required for claims >= 10000 minor units');
    }
    return {
      compliant: warnings.length === 0,
      warnings,
    };
  }

  forecastCashOutflow(asOfDate: string, horizonDays = 30): {
    asOfDate: string;
    horizonDays: number;
    dueVendorBillsMinor: number;
    approvedUnreimbursedClaimsMinor: number;
    totalProjectedOutflowMinor: number;
  } {
    const end = new Date(`${asOfDate}T00:00:00Z`);
    end.setUTCDate(end.getUTCDate() + horizonDays);
    const endIso = end.toISOString().slice(0, 10);

    let dueVendorBillsMinor = 0;
    for (const bill of this.bills.values()) {
      if (bill.status === 'PAID' || bill.status === 'CANCELLED') continue;
      if (bill.dueDate <= endIso) {
        dueVendorBillsMinor += Math.max(0, bill.totalPayableMinor - bill.paidAmountMinor);
      }
    }

    let approvedUnreimbursedClaimsMinor = 0;
    for (const claim of this.claims.values()) {
      if (claim.status === 'APPROVED') {
        approvedUnreimbursedClaimsMinor += claim.totalAmountMinor;
      }
    }

    return {
      asOfDate,
      horizonDays,
      dueVendorBillsMinor,
      approvedUnreimbursedClaimsMinor,
      totalProjectedOutflowMinor: dueVendorBillsMinor + approvedUnreimbursedClaimsMinor,
    };
  }
}
