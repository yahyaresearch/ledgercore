import { escapeHtml, formatMoney } from './utils.js';

export async function renderProcurementPanel(container, { api }) {
  const { purchaseOrders } = await api('/api/procurement/pos');
  container.innerHTML = `
    <div class="card">
      <h3>Purchase Orders &amp; GRN</h3>
      <table class="data-table">
        <thead><tr><th>PO Number</th><th>Vendor</th><th>Total</th><th>Status</th></tr></thead>
        <tbody>
          ${(purchaseOrders || [])
            .map(
              (p) => `<tr>
                <td>${escapeHtml(p.po_number)}</td>
                <td>${escapeHtml(p.vendor_id)}</td>
                <td class="tabular-nums">${escapeHtml(formatMoney(p.total_minor))}</td>
                <td>${escapeHtml(p.status)}</td>
              </tr>`,
            )
            .join('') || '<tr><td colspan="4">No purchase orders yet.</td></tr>'}
        </tbody>
      </table>
    </div>`;
}

