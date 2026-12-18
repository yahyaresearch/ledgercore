import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { buildCsvDocument } from './csv_writer.ts';
import { MinimalPdfWriter } from './pdf_writer.ts';

export class PayrollService {
  private readonly db: DatabaseSync;

  constructor(db: DatabaseSync) {
    this.db = db;
  }

  public createEmployee(params: {
    empCode: string;
    fullName: string;
    department: string;
    stateCode?: string;
    basicMinor: number;
    hraMinor?: number;
    specialAllowanceMinor?: number;
    tdsMonthlyMinor?: number;
  }): { id: string; empCode: string } {
    const id = randomUUID();
    const now = new Date().toISOString();
    this.db.exec('BEGIN IMMEDIATE;');
    try {
      this.db
        .prepare('INSERT INTO employees (id, emp_code, full_name, department, state_code, is_active, created_at) VALUES (?, ?, ?, ?, ?, 1, ?)')
        .run(id, params.empCode.trim().toUpperCase(), params.fullName.trim(), params.department.trim(), params.stateCode ?? 'KA', now);
      this.db
        .prepare('INSERT INTO salary_structures (id, employee_id, basic_minor, hra_minor, special_allowance_minor, tds_monthly_minor, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(randomUUID(), id, params.basicMinor, params.hraMinor ?? 0, params.specialAllowanceMinor ?? 0, params.tdsMonthlyMinor ?? 0, now);
      this.db.exec('COMMIT;');
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }
    return { id, empCode: params.empCode.trim().toUpperCase() };
  }

  public updateStatutoryRate(rateKey: string, rateBps: number, ceilingMinor: number): void {
    this.db
      .prepare('UPDATE statutory_rates SET rate_bps = ?, ceiling_minor = ?, updated_at = ? WHERE rate_key = ?')
      .run(rateBps, ceilingMinor, new Date().toISOString(), rateKey);
  }

  public runMonthlyPayroll(params: {
    periodKey: string;
    daysInMonth?: number;
    attendanceByEmpId?: Record<string, number>;
    actorId: string;
  }): { runId: string; totalGrossMinor: number; totalNetMinor: number } {
    const existing = this.db.prepare('SELECT id, status FROM payroll_runs WHERE period_key = ?').get(params.periodKey) as { id: string; status: string } | undefined;
    if (existing && existing.status === 'LOCKED') {
      throw new Error(`Payroll for ${params.periodKey} is locked`);
    }

    const rates = new Map<string, { rateBps: number; ceilingMinor: number }>();
    for (const r of this.db.prepare('SELECT * FROM statutory_rates').all() as Record<string, unknown>[]) {
      rates.set(String(r.rate_key), { rateBps: Number(r.rate_bps), ceilingMinor: Number(r.ceiling_minor) });
    }
    const pfEmp = rates.get('PF_EMP') ?? { rateBps: 1200, ceilingMinor: 1500000 };
    const esiEmp = rates.get('ESI_EMP') ?? { rateBps: 75, ceilingMinor: 2100000 };

    const emps = this.db
      .prepare(
        `SELECT e.id, e.state_code, s.basic_minor, s.hra_minor, s.special_allowance_minor, s.tds_monthly_minor
         FROM employees e JOIN salary_structures s ON s.employee_id = e.id WHERE e.is_active = 1`,
      )
      .all() as Record<string, unknown>[];

    const daysInMonth = params.daysInMonth ?? 30;
    const runId = existing?.id ?? randomUUID();
    const now = new Date().toISOString();
    let totalGross = 0;
    let totalDed = 0;
    let totalNet = 0;

    this.db.exec('BEGIN IMMEDIATE;');
    try {
      if (existing) {
        this.db.prepare('DELETE FROM payroll_run_lines WHERE run_id = ?').run(runId);
      } else {
        this.db
          .prepare("INSERT INTO payroll_runs (id, period_key, status, created_at) VALUES (?, ?, 'DRAFT', ?)")
          .run(runId, params.periodKey, now);
      }

      const lineStmt = this.db.prepare(
        `INSERT INTO payroll_run_lines (id, run_id, employee_id, days_present, lop_days, gross_minor, pf_emp_minor, esi_emp_minor, pt_minor, tds_minor, net_pay_minor)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );

      for (const e of emps) {
        const empId = String(e.id);
        const daysPresent = params.attendanceByEmpId?.[empId] ?? daysInMonth;
        const lopDays = Math.max(0, daysInMonth - daysPresent);
        const ratio = daysPresent / daysInMonth;

        const basic = Math.round(Number(e.basic_minor) * ratio);
        const hra = Math.round(Number(e.hra_minor) * ratio);
        const spec = Math.round(Number(e.special_allowance_minor) * ratio);
        const gross = basic + hra + spec;

        const pfBase = pfEmp.ceilingMinor > 0 ? Math.min(basic, pfEmp.ceilingMinor) : basic;
        const pf = Math.round((pfBase * pfEmp.rateBps) / 10000);
        const esi = esiEmp.ceilingMinor > 0 && gross <= esiEmp.ceilingMinor ? Math.round((gross * esiEmp.rateBps) / 10000) : 0;
        const pt = rates.get(`PT_${String(e.state_code)}`)?.ceilingMinor ?? 0;
        const tds = Number(e.tds_monthly_minor);

        const ded = pf + esi + pt + tds;
        const net = Math.max(0, gross - ded);

        totalGross += gross;
        totalDed += ded;
        totalNet += net;

        lineStmt.run(randomUUID(), runId, empId, daysPresent, lopDays, gross, pf, esi, pt, tds, net);
      }

      this.db
        .prepare("UPDATE payroll_runs SET status = 'LOCKED', total_gross_minor = ?, total_deductions_minor = ?, total_net_minor = ?, locked_by = ?, locked_at = ? WHERE id = ?")
        .run(totalGross, totalDed, totalNet, params.actorId, now, runId);

      this.db.exec('COMMIT;');
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }

    return { runId, totalGrossMinor: totalGross, totalNetMinor: totalNet };
  }

  public renderPayslipPdf(runId: string, employeeId: string): Buffer {
    const line = this.db
      .prepare(
        `SELECT e.emp_code, e.full_name, r.period_key, l.*
         FROM payroll_run_lines l
         JOIN employees e ON e.id = l.employee_id
         JOIN payroll_runs r ON r.id = l.run_id
         WHERE l.run_id = ? AND l.employee_id = ?`,
      )
      .get(runId, employeeId) as Record<string, unknown> | undefined;
    if (!line) throw new Error('Payslip not found');

    const pdf = new MinimalPdfWriter('A4');
    pdf.addHeading(`Payslip - ${String(line.period_key)}`, 14);
    pdf.addText(`Employee: ${String(line.full_name)} (${String(line.emp_code)})`, 10);
    pdf.addTable(
      ['Component', 'Amount (Rs.)'],
      [
        ['Gross Earnings', (Number(line.gross_minor) / 100).toFixed(2)],
        ['Employee PF', (Number(line.pf_emp_minor) / 100).toFixed(2)],
        ['Employee ESI', (Number(line.esi_emp_minor) / 100).toFixed(2)],
        ['Professional Tax', (Number(line.pt_minor) / 100).toFixed(2)],
        ['TDS', (Number(line.tds_minor) / 100).toFixed(2)],
        ['Net Pay', (Number(line.net_pay_minor) / 100).toFixed(2)],
      ],
    );
    return pdf.build();
  }

  public exportRegisterCsv(runId: string): string {
    const rows = this.db
      .prepare(
        `SELECT e.emp_code, e.full_name, l.gross_minor, l.pf_emp_minor, l.esi_emp_minor, l.pt_minor, l.tds_minor, l.net_pay_minor
         FROM payroll_run_lines l JOIN employees e ON e.id = l.employee_id WHERE l.run_id = ?`,
      )
      .all(runId) as Record<string, unknown>[];
    return buildCsvDocument(
      ['emp_code', 'full_name', 'gross_minor', 'pf_emp_minor', 'esi_emp_minor', 'pt_minor', 'tds_minor', 'net_pay_minor'],
      rows.map((r) => [r.emp_code, r.full_name, r.gross_minor, r.pf_emp_minor, r.esi_emp_minor, r.pt_minor, r.tds_minor, r.net_pay_minor]),
      { includeBom: true },
    );
  }
}

