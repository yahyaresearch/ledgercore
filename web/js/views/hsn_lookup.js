import { escapeHtml } from '../utils.js';

export function mountHsnLookupView(container, items = [], onSearch) {
  const list = Array.isArray(items) ? items : [];
  const rows = list.map((item) => `
    <tr>
      <td><strong>${escapeHtml(item.code)}</strong></td>
      <td>${escapeHtml(item.kind)}</td>
      <td>${escapeHtml(item.description)}</td>
      <td class="num tabular-nums">${escapeHtml(String((item.defaultGstRateBps ?? 0) / 100))}%</td>
      <td>${escapeHtml(item.unit)}</td>
    </tr>
  `).join('');

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h2>HSN & SAC Lookup</h2>
          <p class="muted">Search GST codes, descriptions, default rates, and units.</p>
        </div>
        <div class="row-actions">
          <input type="search" id="hsn-search-input" placeholder="Search code or keyword..." />
        </div>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr><th>Code</th><th>Type</th><th>Description</th><th class="num">GST %</th><th>Unit</th></tr>
          </thead>
          <tbody>
            ${rows || '<tr><td colspan="5" class="empty">No matching HSN/SAC entries.</td></tr>'}
          </tbody>
        </table>
      </div>
    </div>
  `;

  const input = container.querySelector('#hsn-search-input');
  if (input && typeof onSearch === 'function') {
    input.addEventListener('input', () => onSearch(input.value));
  }
}

