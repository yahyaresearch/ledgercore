import { escapeHtml, formatMoney } from '../utils.js';

export function mountInventoryAnalyticsView(container, abcItems = [], landedRows = []) {
  const abcBody = (Array.isArray(abcItems) ? abcItems : [])
    .map((i) => `
      <tr>
        <td><strong>${escapeHtml(i.sku)}</strong></td>
        <td class="num tabular-nums">${escapeHtml(formatMoney(i.annualValueMinor ?? 0))}</td>
        <td class="num tabular-nums">${escapeHtml(String(i.cumulativeSharePct ?? 0))}%</td>
        <td><span class="pill pill-${i.abcClass === 'A' ? 'error' : i.abcClass === 'B' ? 'warning' : 'ok'}">${escapeHtml(i.matrixCell)}</span></td>
      </tr>
    `)
    .join('');

  const landedBody = (Array.isArray(landedRows) ? landedRows : [])
    .map((l) => `
      <tr>
        <td>${escapeHtml(l.sku)}</td>
        <td class="num tabular-nums">${escapeHtml(String(l.qty))}</td>
        <td class="num tabular-nums">${escapeHtml(formatMoney(l.baseValueMinor))}</td>
        <td class="num tabular-nums">${escapeHtml(formatMoney(l.allocatedChargeMinor))}</td>
        <td class="num tabular-nums">${escapeHtml(formatMoney(l.landedUnitCostMinor))}</td>
      </tr>
    `)
    .join('');

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h2>Inventory Optimization & ABC-XYZ Matrix</h2>
          <p class="muted">EOQ planning, safety stock reorder points, FEFO expiry allocation, and landed cost distribution.</p>
        </div>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr><th>SKU</th><th class="num">Annual Value</th><th class="num">Cum. Share</th><th>ABC-XYZ</th></tr>
          </thead>
          <tbody>
            ${abcBody || '<tr><td colspan="4" class="empty">Run ABC-XYZ classification to prioritize SKU stock control.</td></tr>'}
          </tbody>
        </table>
      </div>
    </div>

    <div class="card" style="margin-top:16px;">
      <div class="card-header">
        <div><h3>Landed Cost Allocation</h3><p class="muted">Distribute freight, insurance, and customs duty across PO receipts.</p></div>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr><th>SKU</th><th class="num">Qty</th><th class="num">Base Value</th><th class="num">Allocated Charge</th><th class="num">Landed Unit Cost</th></tr>
          </thead>
          <tbody>
            ${landedBody || '<tr><td colspan="5" class="empty">No landed cost allocation calculated yet.</td></tr>'}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

