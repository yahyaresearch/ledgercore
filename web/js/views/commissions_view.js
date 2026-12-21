import { escapeHtml, formatMoney } from '../utils.js';

export function mountCommissionsView(container, statement = null) {
  const lines = Array.isArray(statement?.lines) ? statement.lines : [];
  const rows = lines
    .map((l) => `
      <tr>
        <td>${escapeHtml(l.invoiceId)}</td>
        <td class="num tabular-nums">${escapeHtml(formatMoney(l.creditedSalesMinor ?? 0))}</td>
        <td class="num tabular-nums">${escapeHtml(formatMoney(l.creditedMarginMinor ?? 0))}</td>
        <td class="num tabular-nums">${escapeHtml(formatMoney(l.commissionMinor ?? 0))}</td>
        <td class="num tabular-nums">${escapeHtml(formatMoney(l.clawbackMinor ?? 0))}</td>
        <td>${escapeHtml(l.reason ?? '')}</td>
      </tr>
    `)
    .join('');

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h2>Sales Commissions & Clawbacks</h2>
          <p class="muted">Flat, tiered progressive, cliff accelerator, and margin-share payout statements.</p>
        </div>
      </div>
      <div class="stats-grid" style="margin-bottom:14px;">
        <div class="stat-card">
          <div class="stat-label">Credited Sales</div>
          <div class="stat-value tabular-nums">${escapeHtml(formatMoney(statement?.totalCreditedSalesMinor ?? 0))}</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">Gross Commission</div>
          <div class="stat-value tabular-nums">${escapeHtml(formatMoney(statement?.totalGrossCommissionMinor ?? 0))}</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">Clawbacks</div>
          <div class="stat-value tabular-nums">${escapeHtml(formatMoney(statement?.totalClawbackMinor ?? 0))}</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">Net Payable</div>
          <div class="stat-value tabular-nums">${escapeHtml(formatMoney(statement?.netPayableMinor ?? 0))}</div>
        </div>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr><th>Invoice</th><th class="num">Credited Sales</th><th class="num">Margin</th><th class="num">Commission</th><th class="num">Clawback</th><th>Basis</th></tr>
          </thead>
          <tbody>
            ${rows || '<tr><td colspan="6" class="empty">Generate a commission statement to inspect invoice-level payouts.</td></tr>'}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

