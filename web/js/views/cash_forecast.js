import { escapeHtml, formatMoney } from '../utils.js';

export function mountCashForecastView(container, rows) {
  const list = Array.isArray(rows) ? rows : [];
  const body = list.map((r) => `
    <tr class="${r.belowSafetyBuffer ? 'row-warn' : ''}">
      <td>${escapeHtml(r.month)}</td>
      <td class="num tabular-nums">${escapeHtml(formatMoney(r.openingCashMinor ?? 0))}</td>
      <td class="num tabular-nums">${escapeHtml(formatMoney(r.inflowsMinor ?? 0))}</td>
      <td class="num tabular-nums">${escapeHtml(formatMoney(r.outflowsMinor ?? 0))}</td>
      <td class="num tabular-nums">${escapeHtml(formatMoney(r.netChangeMinor ?? 0))}</td>
      <td class="num tabular-nums"><strong>${escapeHtml(formatMoney(r.closingCashMinor ?? 0))}</strong></td>
    </tr>
  `).join('');

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h2>Cash Flow Forecast</h2>
          <p class="muted">Rolling projection with safety-buffer breach highlights.</p>
        </div>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Month</th>
              <th class="num">Opening</th>
              <th class="num">Inflows</th>
              <th class="num">Outflows</th>
              <th class="num">Net</th>
              <th class="num">Closing</th>
            </tr>
          </thead>
          <tbody>
            ${body || '<tr><td colspan="6" class="empty">No forecast rows generated yet.</td></tr>'}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

