import { escapeHtml, formatMoney } from './utils.js';

export async function renderInventoryPanel(container, { api }) {
  const [valRes, whRes, itemRes, ledRes] = await Promise.all([
    api('/api/inventory/valuation'),
    api('/api/inventory/warehouses'),
    api('/api/inventory/items'),
    api('/api/inventory/ledger'),
  ]);
  const rows = valRes.valuation || [];
  const warehouses = whRes.warehouses || [];
  const items = itemRes.items || [];
  const ledger = ledRes.ledger || [];

  container.innerHTML = `
    <div class="card">
      <div class="panel-header">
        <div>
          <h3>Inventory &amp; COGS Valuation</h3>
          <p class="muted">Multi-warehouse stock, FIFO &amp; Weighted Average valuation, and movements.</p>
        </div>
      </div>

      <form id="invWarehouseForm" class="form-grid">
        <label>Warehouse Code <input name="code" required placeholder="WH-MAIN" /></label>
        <label>Warehouse Name <input name="name" required placeholder="Main Warehouse" /></label>
        <button type="submit" class="btn btn-secondary">Add Warehouse</button>
      </form>

      <form id="invItemForm" class="form-grid">
        <label>SKU <input name="sku" required placeholder="SKU-101" /></label>
        <label>Item Name <input name="name" required placeholder="Widget A" /></label>
        <label>Valuation
          <select name="valuationMethod">
            <option value="FIFO">FIFO</option>
            <option value="WEIGHTED_AVG">Weighted Average</option>
          </select>
        </label>
        <button type="submit" class="btn btn-primary">Add Item</button>
      </form>

      <form id="invReceiveForm" class="form-grid">
        <label>Warehouse
          <select name="warehouseId" required>
            ${warehouses.map((w) => `<option value="${escapeHtml(w.id)}">${escapeHtml(w.code)} - ${escapeHtml(w.name)}</option>`).join('')}
          </select>
        </label>
        <label>Item
          <select name="itemId" required>
            ${items.map((i) => `<option value="${escapeHtml(i.id)}">${escapeHtml(i.sku)} - ${escapeHtml(i.name)}</option>`).join('')}
          </select>
        </label>
        <label>Qty <input type="number" name="qty" min="1" value="10" required /></label>
        <label>Unit Cost (minor) <input type="number" name="unitCostMinor" min="0" value="10000" required /></label>
        <label>Reference <input name="referenceId" value="OPENING" required /></label>
        <button type="submit" class="btn btn-primary">Receive Stock</button>
      </form>

      <div class="table-wrap">
        <table>
          <thead><tr><th>SKU</th><th>Item</th><th class="num">Qty On Hand</th><th class="num">Stock Value</th></tr></thead>
          <tbody>
            ${rows.map((r) => `<tr><td>${escapeHtml(r.sku)}</td><td>${escapeHtml(r.name)}</td><td class="num">${r.qtyOnHand}</td><td class="num">${formatMoney(r.valueMinor)}</td></tr>`).join('') || '<tr><td colspan="4" class="muted">No inventory items yet.</td></tr>'}
          </tbody>
        </table>
      </div>
    </div>

    <div class="card">
      <h4>Recent Stock Ledger</h4>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Type</th><th class="num">Qty Delta</th><th class="num">Total Cost</th><th>Reference</th><th>Date</th></tr></thead>
          <tbody>
            ${ledger.map((l) => `<tr><td><span class="badge">${escapeHtml(l.movement_type)}</span></td><td class="num">${l.qty_delta}</td><td class="num">${formatMoney(l.total_cost_minor)}</td><td>${escapeHtml(l.reference_id)}</td><td>${escapeHtml(String(l.created_at).slice(0, 10))}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">No stock movements recorded.</td></tr>'}
          </tbody>
        </table>
      </div>
    </div>`;

  container.querySelector('#invWarehouseForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    await api('/api/inventory/warehouses', { method: 'POST', body: JSON.stringify({ code: fd.get('code'), name: fd.get('name') }) });
    await renderInventoryPanel(container, { api });
  });

  container.querySelector('#invItemForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    await api('/api/inventory/items', { method: 'POST', body: JSON.stringify({ sku: fd.get('sku'), name: fd.get('name'), valuationMethod: fd.get('valuationMethod') }) });
    await renderInventoryPanel(container, { api });
  });

  container.querySelector('#invReceiveForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    await api('/api/inventory/receive', {
      method: 'POST',
      body: JSON.stringify({
        warehouseId: fd.get('warehouseId'),
        itemId: fd.get('itemId'),
        qty: Number(fd.get('qty')),
        unitCostMinor: Number(fd.get('unitCostMinor')),
        referenceId: fd.get('referenceId'),
      }),
    });
    await renderInventoryPanel(container, { api });
  });
}
