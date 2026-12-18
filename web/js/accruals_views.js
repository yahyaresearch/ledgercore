import { escapeHtml, formatMoney } from './utils.js';

export async function renderAccrualsPanel(container, { api }) {
  const { schedules } = await api('/api/accruals');
  container.innerHTML = `
    <div class="card">
      <h3>Accrual &amp; Deferral Schedules</h3>
      <table class="data-table">
        <thead><tr><th>Type</th><th>Method</th><th>Total</th><th>Start</th><th>Periods</th></tr></thead>
        <tbody>
          ${(schedules || [])
            .map(
              (s) => `<tr>
                <td>${escapeHtml(s.scheduleType)}</td>
                <td>${escapeHtml(s.method)}</td>
                <td class="tabular-nums">${escapeHtml(formatMoney(s.totalAmountMinor, s.currency))}</td>
                <td>${escapeHtml(s.startDate)}</td>
                <td>${s.totalPeriods}</td>
              </tr>`,
            )
            .join('') || '<tr><td colspan="5">No accrual schedules.</td></tr>'}
        </tbody>
      </table>
    </div>`;
}

