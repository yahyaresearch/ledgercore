import { escapeHtml, formatMoney } from '../utils.js';

export function mountAssetTaxView(container, blocks = [], deferredTax = null) {
  const rows = (Array.isArray(blocks) ? blocks : [])
    .map((b) => `
      <tr>
        <td><strong>${escapeHtml(b.blockCode)}</strong></td>
        <td>${escapeHtml(b.label)}</td>
        <td class="num tabular-nums">${escapeHtml(String(b.ratePct ?? b.rateBps / 100))}%</td>
        <td class="num tabular-nums">${escapeHtml(formatMoney(b.openingWdvMinor ?? 0))}</td>
        <td class="num tabular-nums">${escapeHtml(formatMoney(b.totalAdditionsMinor ?? 0))}</td>
        <td class="num tabular-nums">${escapeHtml(formatMoney(b.totalDepreciationMinor ?? 0))}</td>
        <td class="num tabular-nums">${escapeHtml(formatMoney(b.closingWdvMinor ?? 0))}</td>
      </tr>
    `)
    .join('');

  const dtHtml = deferredTax
    ? `
      <div class="stats-grid" style="margin-top:14px;">
        <div class="stat-card"><div class="stat-label">Book Depreciation (SLM)</div><div class="stat-value tabular-nums">${escapeHtml(formatMoney(deferredTax.bookDepreciationMinor))}</div></div>
        <div class="stat-card"><div class="stat-label">Tax Depreciation (WDV)</div><div class="stat-value tabular-nums">${escapeHtml(formatMoney(deferredTax.taxDepreciationMinor))}</div></div>
        <div class="stat-card"><div class="stat-label">Timing Difference</div><div class="stat-value tabular-nums">${escapeHtml(formatMoney(deferredTax.timingDifferenceMinor))}</div></div>
        <div class="stat-card"><div class="stat-label">${escapeHtml(deferredTax.classification)}</div><div class="stat-value tabular-nums">${escapeHtml(formatMoney(deferredTax.deferredTaxImpactMinor))}</div></div>
      </div>
    `
    : '';

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h2>IT Act WDV Block Depreciation & Deferred Tax</h2>
          <p class="muted">Block-of-assets tax depreciation with 180-day half-year rule, additional manufacturing depreciation, and DTL/DTA comparison.</p>
        </div>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr><th>Block</th><th>Description</th><th class="num">Rate</th><th class="num">Opening WDV</th><th class="num">Additions</th><th class="num">Tax Dep</th><th class="num">Closing WDV</th></tr>
          </thead>
          <tbody>
            ${rows || '<tr><td colspan="7" class="empty">No tax depreciation blocks computed yet.</td></tr>'}
          </tbody>
        </table>
      </div>
      ${dtHtml}
    </div>
  `;
}

