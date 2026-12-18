import { escapeHtml, formatMoney } from './utils.js';

export async function renderPayrollPanel(container, { api }) {
  const { runs } = await api('/api/payroll/runs');
  container.innerHTML = `
    <div class="card">
      <h3>Monthly Payroll Runs</h3>
      <table class="data-table">
        <thead><tr><th>Period</th><th>Gross</th><th>Deductions</th><th>Net Pay</th><th>Status</th></tr></thead>
        <tbody>
          ${(runs || [])
            .map(
              (r) => `<tr>
                <td>${escapeHtml(r.period_key)}</td>
                <td class="tabular-nums">${escapeHtml(formatMoney(r.total_gross_minor))}</td>
                <td class="tabular-nums">${escapeHtml(formatMoney(r.total_deductions_minor))}</td>
                <td class="tabular-nums">${escapeHtml(formatMoney(r.total_net_minor))}</td>
                <td>${escapeHtml(r.status)}</td>
              </tr>`,
            )
            .join('') || '<tr><td colspan="5">No payroll runs yet.</td></tr>'}
        </tbody>
      </table>
    </div>`;
}

