import { escapeHtml, formatMoney } from '../utils.js';

export function mountRevenueRecView(container, data = null) {
  const allocated = Array.isArray(data?.allocated) ? data.allocated : [];
  const position = data?.position ?? null;
  const rows = allocated
    .map((a) => `
      <tr>
        <td>${escapeHtml(a.obligationId)}</td>
        <td>${escapeHtml(a.description)}</td>
        <td>${escapeHtml(a.pattern)}</td>
        <td class="num tabular-nums">${escapeHtml(formatMoney(a.sspMinor))}</td>
        <td class="num tabular-nums">${escapeHtml(String((a.allocationShareBps ?? 0) / 100))}%</td>
        <td class="num tabular-nums"><strong>${escapeHtml(formatMoney(a.allocatedPriceMinor))}</strong></td>
      </tr>
    `)
    .join('');

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h2>Revenue Recognition (Ind AS 115 / ASC 606)</h2>
          <p class="muted">Standalone selling price (SSP) allocation, contract assets (unbilled), and deferred liabilities.</p>
        </div>
      </div>
      ${position ? `
        <div class="stats-grid" style="margin-bottom:14px;">
          <div class="stat-card"><div class="stat-label">Effective Price</div><div class="stat-value tabular-nums">${escapeHtml(formatMoney(position.effectiveTransactionPriceMinor))}</div></div>
          <div class="stat-card"><div class="stat-label">Recognized to Date</div><div class="stat-value tabular-nums">${escapeHtml(formatMoney(position.totalRecognizedToDateMinor))}</div></div>
          <div class="stat-card"><div class="stat-label">Contract Asset (Unbilled)</div><div class="stat-value tabular-nums">${escapeHtml(formatMoney(position.contractAssetUnbilledMinor))}</div></div>
          <div class="stat-card"><div class="stat-label">Contract Liability (Deferred)</div><div class="stat-value tabular-nums">${escapeHtml(formatMoney(position.contractLiabilityDeferredMinor))}</div></div>
        </div>
      ` : ''}
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr><th>ID</th><th>Performance Obligation</th><th>Pattern</th><th class="num">SSP</th><th class="num">Share</th><th class="num">Allocated</th></tr>
          </thead>
          <tbody>
            ${rows || '<tr><td colspan="6" class="empty">Load a multi-element contract to preview SSP allocation.</td></tr>'}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

