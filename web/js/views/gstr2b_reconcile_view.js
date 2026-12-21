import { escapeHtml, formatMoney } from '../utils.js';

export function mountGstr2bReconcileView(container, report = null) {
  const entries = Array.isArray(report?.entries) ? report.entries : [];
  const rows = entries
    .map((e) => `
      <tr>
        <td><span class="pill pill-${escapeHtml(e.status === 'EXACT_MATCH' || e.status === 'FUZZY_MATCH' ? 'ok' : e.status === 'AMOUNT_MISMATCH' ? 'warning' : 'error')}">${escapeHtml(e.status)}</span></td>
        <td>${escapeHtml(e.supplierGstin)}</td>
        <td>${escapeHtml(e.invoiceNumber)}</td>
        <td class="num tabular-nums">${escapeHtml(formatMoney(e.bookTaxMinor ?? 0))}</td>
        <td class="num tabular-nums">${escapeHtml(formatMoney(e.portalTaxMinor ?? 0))}</td>
        <td class="num tabular-nums">${escapeHtml(formatMoney(e.eligibleItcMinor ?? 0))}</td>
        <td>${escapeHtml(e.note ?? '')}</td>
      </tr>
    `)
    .join('');

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h2>GSTR-2B vs Purchase Register Reconciliation</h2>
          <p class="muted">Multi-pass fuzzy invoice matching, rounding tolerance, and blocked Section 17(5) credit detection.</p>
        </div>
      </div>
      ${report ? `
        <div class="stats-grid" style="margin-bottom:14px;">
          <div class="stat-card"><div class="stat-label">Eligible ITC</div><div class="stat-value tabular-nums">${escapeHtml(formatMoney(report.totalEligibleItcMinor))}</div></div>
          <div class="stat-card"><div class="stat-label">At-Risk ITC</div><div class="stat-value tabular-nums">${escapeHtml(formatMoney(report.totalAtRiskItcMinor))}</div></div>
          <div class="stat-card"><div class="stat-label">Exact / Fuzzy Matches</div><div class="stat-value tabular-nums">${escapeHtml(String(report.exactMatches + report.fuzzyMatches))}</div></div>
          <div class="stat-card"><div class="stat-label">Missing in 2B</div><div class="stat-value tabular-nums">${escapeHtml(String(report.missingIn2b))}</div></div>
        </div>
      ` : ''}
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr><th>Status</th><th>Supplier GSTIN</th><th>Invoice #</th><th class="num">Book Tax</th><th class="num">2B Tax</th><th class="num">Eligible ITC</th><th>Note</th></tr>
          </thead>
          <tbody>
            ${rows || '<tr><td colspan="7" class="empty">Upload or supply book purchases and GSTR-2B JSON to reconcile ITC.</td></tr>'}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

