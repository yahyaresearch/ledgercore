import { escapeHtml, formatMoney } from './utils.js';

export async function renderPayrollPanel(container, { api }) {
  const [runsRes, empRes, rateRes] = await Promise.all([
    api('/api/payroll/runs'),
    api('/api/payroll/employees'),
    api('/api/payroll/rates'),
  ]);
  const runs = runsRes.runs || [];
  const employees = empRes.employees || [];
  const rates = rateRes.rates || [];

  container.innerHTML = `
    <div class="card">
      <div class="panel-header">
        <div>
          <h3>Payroll &amp; Statutory Compliance</h3>
          <p class="muted">Manage employees, editable PF/ESI/PT rates, and locked monthly payroll runs (ADMIN &amp; ACCOUNTANT only).</p>
        </div>
      </div>

      <form id="empCreateForm" class="form-grid">
        <label>Emp Code <input name="empCode" required placeholder="EMP-001" /></label>
        <label>Full Name <input name="fullName" required placeholder="Asha Rao" /></label>
        <label>Department <input name="department" required value="Operations" /></label>
        <label>State <input name="stateCode" value="KA" maxlength="4" /></label>
        <label>Basic (minor) <input type="number" name="basicMinor" min="0" value="3000000" required /></label>
        <label>HRA (minor) <input type="number" name="hraMinor" min="0" value="1000000" /></label>
        <button type="submit" class="btn btn-primary">Add Employee</button>
      </form>

      <div class="table-wrap">
        <table>
          <thead><tr><th>Code</th><th>Name</th><th>Department</th><th>State</th><th class="num">Basic</th><th class="num">HRA</th></tr></thead>
          <tbody>
            ${employees.map((e) => `<tr><td>${escapeHtml(e.emp_code)}</td><td>${escapeHtml(e.full_name)}</td><td>${escapeHtml(e.department)}</td><td>${escapeHtml(e.state_code)}</td><td class="num">${formatMoney(e.basic_minor)}</td><td class="num">${formatMoney(e.hra_minor)}</td></tr>`).join('') || '<tr><td colspan="6" class="muted">No employees configured.</td></tr>'}
          </tbody>
        </table>
      </div>
    </div>

    <div class="card">
      <div class="panel-header">
        <h4>Monthly Payroll Runs</h4>
        <form id="payrollRunForm" class="actions-row">
          <input name="periodKey" value="2026-12" required style="width:120px;" />
          <button type="submit" class="btn btn-primary">Run &amp; Lock Payroll</button>
        </form>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Period</th><th>Status</th><th class="num">Gross</th><th class="num">Deductions</th><th class="num">Net Pay</th></tr></thead>
          <tbody>
            ${runs.map((r) => `<tr><td>${escapeHtml(r.period_key)}</td><td><span class="badge">${escapeHtml(r.status)}</span></td><td class="num">${formatMoney(r.total_gross_minor)}</td><td class="num">${formatMoney(r.total_deductions_minor)}</td><td class="num">${formatMoney(r.total_net_minor)}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">No payroll runs yet.</td></tr>'}
          </tbody>
        </table>
      </div>
    </div>

    <div class="card">
      <h4>Statutory Rates (Editable)</h4>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Key</th><th>Label</th><th class="num">Rate (bps)</th><th class="num">Ceiling</th></tr></thead>
          <tbody>
            ${rates.map((r) => `<tr><td>${escapeHtml(r.rate_key)}</td><td>${escapeHtml(r.label)}</td><td class="num">${r.rate_bps}</td><td class="num">${formatMoney(r.ceiling_minor)}</td></tr>`).join('')}
          </tbody>
        </table>
      </div>
    </div>`;

  container.querySelector('#empCreateForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    await api('/api/payroll/employees', {
      method: 'POST',
      body: JSON.stringify({
        empCode: fd.get('empCode'),
        fullName: fd.get('fullName'),
        department: fd.get('department'),
        stateCode: fd.get('stateCode'),
        basicMinor: Number(fd.get('basicMinor')),
        hraMinor: Number(fd.get('hraMinor') || 0),
      }),
    });
    await renderPayrollPanel(container, { api });
  });

  container.querySelector('#payrollRunForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    await api('/api/payroll/run', { method: 'POST', body: JSON.stringify({ periodKey: fd.get('periodKey') }) });
    await renderPayrollPanel(container, { api });
  });
}
