import type { DatabaseSync } from 'node:sqlite';
import { buildCsvDocument } from './csv_writer.ts';
import { buildXlsxWorkbookBuffer } from './xlsx_writer.ts';
import { buildZipBuffer } from './zip_writer.ts';

export interface GstPeriodExportBundle {
  gstin: string;
  period: string;
  gstr1Json: Record<string, unknown>;
  gstr3bJson: Record<string, unknown>;
  salesRows: Array<Record<string, unknown>>;
  purchaseRows: Array<Record<string, unknown>>;
  validationIssues: Array<{ invoiceNumber: string; issue: string }>;
}

export function buildGstExportDataset(db: DatabaseSync, period: string, gstin = ''): GstPeriodExportBundle {
  const like = `${period}%`;
  const salesRows = db
    .prepare("SELECT * FROM tax_invoices WHERE direction = 'OUTBOUND' AND issue_date LIKE ? ORDER BY issue_date ASC")
    .all(like) as Array<Record<string, unknown>>;
  const purchaseRows = db
    .prepare("SELECT * FROM tax_invoices WHERE direction = 'INBOUND' AND issue_date LIKE ? ORDER BY issue_date ASC")
    .all(like) as Array<Record<string, unknown>>;

  const validationIssues: Array<{ invoiceNumber: string; issue: string }> = [];
  const b2b: Array<Record<string, unknown>> = [];
  const b2cs: Array<Record<string, unknown>> = [];

  for (const inv of salesRows) {
    const cg = String(inv.counterparty_gstin || '').trim();
    const num = String(inv.invoice_number || '');
    if (!cg) {
      b2cs.push({ num, taxable: Number(inv.subtotal_taxable_minor || 0) / 100, tax: Number(inv.total_tax_minor || 0) / 100 });
    } else {
      if (!/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(cg)) {
        validationIssues.push({ invoiceNumber: num, issue: `Invalid GSTIN format: ${cg}` });
      }
      b2b.push({ ctin: cg, num, dt: String(inv.issue_date || ''), val: Number(inv.grand_total_minor || 0) / 100 });
    }
  }

  const outTaxable = salesRows.reduce((s, r) => s + Number(r.subtotal_taxable_minor || 0), 0);
  const outTax = salesRows.reduce((s, r) => s + Number(r.total_tax_minor || 0), 0);
  const inTax = purchaseRows.reduce((s, r) => s + Number(r.total_tax_minor || 0), 0);

  return {
    gstin: gstin || 'UNREGISTERED',
    period,
    gstr1Json: { gstin: gstin || 'UNREGISTERED', fp: period, b2b, b2cs },
    gstr3bJson: {
      gstin: gstin || 'UNREGISTERED',
      ret_period: period,
      sup_details: { osup_det: { txval: outTaxable / 100, tax: outTax / 100 } },
      itc_elg: { itc_net: inTax / 100 },
      net_tax_payable: (outTax - inTax) / 100,
    },
    salesRows,
    purchaseRows,
    validationIssues,
  };
}

export function buildTallyVoucherXml(bundle: GstPeriodExportBundle): string {
  const vouchers = bundle.salesRows
    .map(
      (r) => `
    <VOUCHER VCHTYPE="Sales" ACTION="Create">
      <DATE>${String(r.issue_date || '').replace(/-/g, '')}</DATE>
      <VOUCHERNUMBER>${String(r.invoice_number || '')}</VOUCHERNUMBER>
      <PARTYLEDGERNAME>${String(r.counterparty_name || '').replace(/&/g, '&amp;')}</PARTYLEDGERNAME>
      <AMOUNT>${(Number(r.grand_total_minor || 0) / 100).toFixed(2)}</AMOUNT>
    </VOUCHER>`,
    )
    .join('');

  return `<?xml version="1.0" encoding="UTF-8"?>
<ENVELOPE>
  <HEADER><TALLYREQUEST>Import Data</TALLYREQUEST></HEADER>
  <BODY><IMPORTDATA><REQUESTDATA>${vouchers}</REQUESTDATA></IMPORTDATA></BODY>
</ENVELOPE>`;
}

export function buildGstWorkbookXlsx(bundle: GstPeriodExportBundle): Buffer {
  return buildXlsxWorkbookBuffer([
    {
      name: 'GSTR1_Sales',
      headers: ['Invoice No', 'Date', 'Customer', 'GSTIN', 'Taxable', 'Tax', 'Grand Total'],
      rows: bundle.salesRows.map((r) => [
        String(r.invoice_number || ''),
        String(r.issue_date || ''),
        String(r.counterparty_name || ''),
        String(r.counterparty_gstin || ''),
        Number(r.subtotal_taxable_minor || 0) / 100,
        Number(r.total_tax_minor || 0) / 100,
        Number(r.grand_total_minor || 0) / 100,
      ]),
    },
    {
      name: 'GSTR2_Purchases',
      headers: ['Invoice No', 'Date', 'Supplier', 'GSTIN', 'Taxable', 'Tax', 'Grand Total'],
      rows: bundle.purchaseRows.map((r) => [
        String(r.invoice_number || ''),
        String(r.issue_date || ''),
        String(r.counterparty_name || ''),
        String(r.counterparty_gstin || ''),
        Number(r.subtotal_taxable_minor || 0) / 100,
        Number(r.total_tax_minor || 0) / 100,
        Number(r.grand_total_minor || 0) / 100,
      ]),
    },
    {
      name: 'Validation_Issues',
      headers: ['Invoice No', 'Issue'],
      rows: bundle.validationIssues.map((v) => [v.invoiceNumber, v.issue]),
    },
  ]);
}

export function buildGstExportZip(bundle: GstPeriodExportBundle): Buffer {
  const salesCsv = buildCsvDocument(
    ['invoice_number', 'issue_date', 'counterparty_name', 'counterparty_gstin', 'grand_total_minor'],
    bundle.salesRows.map((r) => [r.invoice_number, r.issue_date, r.counterparty_name, r.counterparty_gstin, r.grand_total_minor]),
    { includeBom: true },
  );
  return buildZipBuffer([
    { name: `GSTR1_${bundle.period}.json`, data: Buffer.from(JSON.stringify(bundle.gstr1Json, null, 2), 'utf8') },
    { name: `GSTR3B_${bundle.period}.json`, data: Buffer.from(JSON.stringify(bundle.gstr3bJson, null, 2), 'utf8') },
    { name: `GST_Sales_${bundle.period}.csv`, data: Buffer.from(salesCsv, 'utf8') },
    { name: `GST_Workbook_${bundle.period}.xlsx`, data: buildGstWorkbookXlsx(bundle) },
    { name: `Tally_Vouchers_${bundle.period}.xml`, data: Buffer.from(buildTallyVoucherXml(bundle), 'utf8') },
  ]);
}

