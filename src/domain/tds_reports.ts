import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { buildCsvDocument } from './csv_writer.ts';
import { MinimalPdfWriter } from './pdf_writer.ts';

export class TdsService {
  private readonly db: DatabaseSync;

  constructor(db: DatabaseSync) {
    this.db = db;
  }

  public computeAndRecordDeduction(params: {
    vendorId: string;
    vendorPan: string;
    billId: string;
    sectionCode: string;
    grossAmountMinor: number;
    lowerRateBps?: number;
    deductedAt: string;
  }): { id: string; tdsAmountMinor: number; rateBps: number } {
    const sec = this.db
      .prepare('SELECT rate_bps, single_threshold_minor, annual_threshold_minor FROM tds_sections WHERE section_code = ?')
      .get(params.sectionCode) as
      | { rate_bps: number; single_threshold_minor: number; annual_threshold_minor: number }
      | undefined;

    if (!sec) {
      throw new Error(`Unknown TDS section ${params.sectionCode}`);
    }

    const annualRow = this.db
      .prepare('SELECT COALESCE(SUM(gross_amount_minor), 0) AS total FROM tds_deductions WHERE vendor_id = ? AND section_code = ?')
      .get(params.vendorId, params.sectionCode) as { total: number };
    const cumulativeGross = Number(annualRow.total) + params.grossAmountMinor;

    const thresholdHit =
      params.grossAmountMinor >= Number(sec.single_threshold_minor) ||
      cumulativeGross >= Number(sec.annual_threshold_minor);

    // Section 206AA: 20% when vendor PAN is missing
    const effectiveRateBps = !params.vendorPan.trim()
      ? 2000
      : params.lowerRateBps ?? Number(sec.rate_bps);

    const tdsAmountMinor = thresholdHit ? Math.round((params.grossAmountMinor * effectiveRateBps) / 10000) : 0;
    const id = randomUUID();

    this.db
      .prepare(
        `INSERT INTO tds_deductions (id, vendor_id, vendor_pan, bill_id, section_code, gross_amount_minor, tds_amount_minor, deducted_at, challan_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL)`,
      )
      .run(id, params.vendorId, params.vendorPan, params.billId, params.sectionCode, params.grossAmountMinor, tdsAmountMinor, params.deductedAt);

    return { id, tdsAmountMinor, rateBps: effectiveRateBps };
  }

  public createChallan(params: {
    bsrCode: string;
    challanSerial: string;
    depositDate: string;
    sectionCode: string;
    amountMinor: number;
  }): string {
    const id = randomUUID();
    this.db
      .prepare(
        `INSERT INTO tds_challans (id, bsr_code, challan_serial, deposit_date, section_code, amount_minor, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(id, params.bsrCode, params.challanSerial, params.depositDate, params.sectionCode, params.amountMinor, new Date().toISOString());
    return id;
  }

  public exportForm26QCsv(): string {
    const rows = this.db
      .prepare('SELECT vendor_id, vendor_pan, bill_id, section_code, gross_amount_minor, tds_amount_minor, deducted_at FROM tds_deductions ORDER BY deducted_at ASC')
      .all() as Record<string, unknown>[];
    return buildCsvDocument(
      ['vendor_id', 'vendor_pan', 'bill_id', 'section_code', 'gross_amount_minor', 'tds_amount_minor', 'deducted_at'],
      rows.map((r) => [r.vendor_id, r.vendor_pan, r.bill_id, r.section_code, r.gross_amount_minor, r.tds_amount_minor, r.deducted_at]),
      { includeBom: true },
    );
  }

  public renderForm16APdf(vendorId: string): Buffer {
    const rows = this.db
      .prepare('SELECT section_code, gross_amount_minor, tds_amount_minor, deducted_at FROM tds_deductions WHERE vendor_id = ?')
      .all(vendorId) as Record<string, unknown>[];
    const pdf = new MinimalPdfWriter('A4');
    pdf.addHeading(`Form 16A TDS Certificate - ${vendorId}`, 13);
    pdf.addTable(
      ['Section', 'Date', 'Gross (Rs.)', 'TDS (Rs.)'],
      rows.map((r) => [
        String(r.section_code),
        String(r.deducted_at),
        (Number(r.gross_amount_minor) / 100).toFixed(2),
        (Number(r.tds_amount_minor) / 100).toFixed(2),
      ]),
    );
    return pdf.build();
  }
}

