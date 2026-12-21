import { escapeHtml, formatMoney } from '../utils.js';

export function mountLeasesView(container, summary = null, maturity = null) {
  const rows = (Array.isArray(summary?.schedule) ? summary.schedule : [])
    .map((r) => `
      <tr>
        <td>${escapeHtml(r.periodMonth)}</td>
        <td class="num tabular-nums">${escapeHtml(formatMoney(r.openingLiabilityMinor))}</td>
        <td class="num tabular-nums">${escapeHtml(formatMoney(r.paymentMinor))}</td>
        <td class="num tabular-nums">${escapeHtml(formatMoney(r.interestMinor))}</td>
        <td class="num tabular-nums">${escapeHtml(formatMoney(r.principalMinor))}</td>
        <td class="num tabular-nums">${escapeHtml(formatMoney(r.closingLiabilityMinor))}</td>
        <td class="num tabular-nums">${escapeHtml(formatMoney(r.rouDepreciationMinor))}</td>
        <td class="num tabular-nums">${escapeHtml(formatMoney(r.rouClosingMinor))}</td>
      </tr>
    `)
    .join('');

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h2>Ind AS 116 / IFRS 16 Lease Accounting</h2>
          <p class="muted">Right-of-use asset, lease liability present value, interest accretion, and maturity buckets.</p>
        </div>
      </div>
      ${summary ? `
        <div class="stats-grid" style="margin-bottom:14px;">
          <div class="stat-card"><div class="stat-label">PV Lease Liability</div><div class="stat-value tabular-nums">${escapeHtml(formatMoney(summary.presentValueLiabilityMinor))}</div></div>
          <div class="stat-card"><div class="stat-label">Initial ROU Asset</div><div class="stat-value tabular-nums">${escapeHtml(formatMoney(summary.initialRouAssetMinor))}</div></div>
          <div class="stat-card"><div class="stat-label">Total Finance Cost</div><div class="stat-value tabular-nums">${escapeHtml(formatMoney(summary.totalFinanceCostMinor))}</div></div>
          <div class="stat-card"><div class="stat-label">Within 1 Year</div><div class="stat-value tabular-nums">${escapeHtml(formatMoney(maturity?.within1YearMinor ?? 0))}</div></div>
        </div>
      ` : ''}
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr><th>Month</th><th class="num">Open Liab</th><th class="num">Payment</th><th class="num">Interest</th><th class="num">Principal</th><th class="num">Close Liab</th><th class="num">ROU Dep</th><th class="num">ROU Close</th></tr>
          </thead>
          <tbody>
            ${rows || '<tr><td colspan="8" class="empty">Build a lease schedule to inspect monthly amortization.</td></tr>'}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

