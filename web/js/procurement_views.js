import { escapeHtml, formatMoney } from './utils.js';

export async function renderProcurementPanel(container, { api }) {
  const [poRes, whRes, itemRes] = await Promise.all([
    api('/api/procurement/pos'),
    api('/api/inventory/warehouses'),
    api('/api/inventory/items'),
  ]);
  const pos = poRes.purchaseOrders || [];
  const warehouses = whRes.warehouses || [];
  const items = itemRes.items || [];

  container.innerHTML = `
    <div class="card">
      <div class="panel-header">
        <div>
          <h3>Procurement (Purchase Orders &amp; GRN)</h3>
          <p class="muted">Create purchase orders, approve, receive goods, and run three-way match.</p>
        </div>
      </div>

      <form id="poCreateForm" class="form-grid">
        <label>PO Number <input name="poNumber" required placeholder="PO-2026-01" /></label>
        <label>Vendor ID <input name="vendorId" required placeholder="vendor-1" /></label>
        <label>Warehouse
          <select name="warehouseId" required>
            ${warehouses.map((w) => `<option value="${escapeHtml(w.id)}">${escapeHtml(w.code)}</option>`).join('')}
          </select>
        </label>
        <label>Item
          <select name="itemId" required>
            ${items.map((i) => `<option value="${escapeHtml(i.id)}">${escapeHtml(i.sku)} - ${escapeHtml(i.name)}</option>`).join('')}
          </select>
        </label>
        <label>Qty <input type="number" name="qtyOrdered" min="1" value="5" required /></label>
        <label>Unit Cost (minor) <input type="number" name="unitCostMinor" min="0" value="10000" required /></label>
        <button type="submit" class="btn btn-primary">Create Draft PO</button>
      </form>

      <div class="table-wrap">
        <table>
          <thead><tr><th>PO #</th><th>Vendor</th><th>Status</th><th class="num">Total</th><th>Actions</th></tr></thead>
          <tbody>
            ${pos.map((p) => `
              <tr>
                <td>${escapeHtml(p.po_number)}</td>
                <td>${escapeHtml(p.vendor_id)}</td>
                <td><span class="badge">${escapeHtml(p.status)}</span></td>
                <td class="num">${formatMoney(p.total_minor)}</td>
                <td>${p.status === 'DRAFT' ? `<button type="button" class="btn btn-secondary" data-approve-po="${escapeHtml(p.id)}">Approve</button>` : '<span class="muted">-</span>'}</td>
              </tr>`).join('') || '<tr><td colspan="5" class="muted">No purchase orders yet.</td></tr>'}
          </tbody>
        </table>
      </div>
    </div>`;

  container.querySelector('#poCreateForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    await api('/api/procurement/pos', {
      method: 'POST',
      body: JSON.stringify({
        poNumber: fd.get('poNumber'),
        vendorId: fd.get('vendorId'),
        warehouseId: fd.get('warehouseId'),
        lines: [{ itemId: fd.get('itemId'), qtyOrdered: Number(fd.get('qtyOrdered')), unitCostMinor: Number(fd.get('unitCostMinor')) }],
      }),
    });
    await renderProcurementPanel(container, { api });
  });

  container.querySelectorAll('[data-approve-po]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      await api(`/api/procurement/pos/${encodeURIComponent(btn.getAttribute('data-approve-po'))}/approve`, { method: 'POST', body: '{}' });
      await renderProcurementPanel(container, { api });
    });
  });
}
