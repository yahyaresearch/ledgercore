import { escapeHtml, formatMoney } from './utils.js';

export async function renderInventoryPanel(container, { api }) {
  const { valuation } = await api('/api/inventory/valuation');
  container.innerHTML = `
    <div class="card">
      <h3>Inventory &amp; COGS Valuation</h3>
      <table class="data-table">
        <thead><tr><th>SKU</th><th>Item</th><th>Qty On Hand</th><th>Total Value</th></tr></thead>
        <tbody>
          ${(valuation || [])
            .map(
              (v) => `<tr>
                <td>${escapeHtml(v.sku)}</td>
                <td>${escapeHtml(v.name)}</td>
                <td class="tabular-nums">${v.qtyOnHand}</td>
                <td class="tabular-nums">${escapeHtml(formatMoney(v.valueMinor))}</td>
              </tr>`,
            )
            .join('') || '<tr><td colspan="4">No inventory items yet.</td></tr>'}
        </tbody>
      </table>
    </div>`;
}

