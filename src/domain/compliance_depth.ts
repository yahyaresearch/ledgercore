import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';

export class ComplianceDepthService {
  private readonly db: DatabaseSync;

  constructor(db: DatabaseSync) {
    this.db = db;
  }

  public createEntity(code: string, name: string, gstin = '', currency = 'INR'): { id: string } {
    const id = randomUUID();
    this.db
      .prepare('INSERT INTO company_entities (id, code, name, gstin, currency, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(id, code.trim().toUpperCase(), name.trim(), gstin.trim().toUpperCase(), currency.trim().toUpperCase(), new Date().toISOString());
    return { id };
  }

  public buildOfflineEInvoicePayload(params: {
    sellerGstin: string;
    buyerGstin: string;
    docNo: string;
    docDate: string;
    taxableMinor: number;
    cgstMinor: number;
    sgstMinor: number;
    igstMinor: number;
  }): Record<string, unknown> {
    if (!/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(params.sellerGstin)) {
      throw new Error('Invalid seller GSTIN for e-invoice');
    }
    if (params.buyerGstin && !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(params.buyerGstin)) {
      throw new Error('Invalid buyer GSTIN for e-invoice');
    }
    return {
      Version: '1.1',
      TranDtls: { TaxSch: 'GST', SupTyp: params.buyerGstin ? 'B2B' : 'B2C' },
      DocDtls: { Typ: 'INV', No: params.docNo, Dt: params.docDate },
      SellerDtls: { Gstin: params.sellerGstin },
      BuyerDtls: { Gstin: params.buyerGstin || 'URP' },
      ValDtls: {
        AssVal: params.taxableMinor / 100,
        CgstVal: params.cgstMinor / 100,
        SgstVal: params.sgstMinor / 100,
        IgstVal: params.igstMinor / 100,
        TotInvVal: (params.taxableMinor + params.cgstMinor + params.sgstMinor + params.igstMinor) / 100,
      },
    };
  }

  public createApprovalRequest(entityType: string, entityId: string, amountMinor: number, actorId: string): { id: string; status: string } {
    const id = randomUUID();
    this.db
      .prepare("INSERT INTO approval_requests (id, entity_type, entity_id, amount_minor, status, requested_by, created_at) VALUES (?, ?, ?, ?, 'PENDING', ?, ?)")
      .run(id, entityType, entityId, amountMinor, actorId, new Date().toISOString());
    return { id, status: 'PENDING' };
  }

  public decideApprovalRequest(id: string, decision: 'APPROVED' | 'REJECTED', comment: string, actorId: string): void {
    const res = this.db
      .prepare("UPDATE approval_requests SET status = ?, decided_by = ?, comment = ? WHERE id = ? AND status = 'PENDING'")
      .run(decision, actorId, comment, id);
    if (res.changes === 0) throw new Error('Approval request not found or already decided');
  }

  public logTimesheet(params: { projectName: string; customerId: string; employeeName: string; hoursTenths: number; hourlyRateMinor: number; workDate: string }): { id: string; billableMinor: number } {
    const id = randomUUID();
    this.db
      .prepare('INSERT INTO project_timesheets (id, project_name, customer_id, employee_name, hours_tenths, hourly_rate_minor, billable, billed, work_date) VALUES (?, ?, ?, ?, ?, ?, 1, 0, ?)')
      .run(id, params.projectName.trim(), params.customerId, params.employeeName.trim(), params.hoursTenths, params.hourlyRateMinor, params.workDate);
    return { id, billableMinor: Math.round((params.hoursTenths * params.hourlyRateMinor) / 10) };
  }

  public listMsmeUpcomingDue(): Array<{ billNumber: string; vendorName: string; billDate: string; deadline45Days: string }> {
    const bills = this.db
      .prepare("SELECT bill_number, vendor_name, issue_date FROM vendor_bills WHERE status != 'PAID' ORDER BY issue_date ASC LIMIT 50")
      .all() as Array<{ bill_number: string; vendor_name: string; issue_date: string }>;
    return bills.map((b) => {
      const d = new Date(`${b.issue_date}T00:00:00Z`);
      d.setUTCDate(d.getUTCDate() + 45);
      return {
        billNumber: b.bill_number,
        vendorName: b.vendor_name,
        billDate: b.issue_date,
        deadline45Days: Number.isNaN(d.getTime()) ? b.issue_date : d.toISOString().slice(0, 10),
      };
    });
  }
}

