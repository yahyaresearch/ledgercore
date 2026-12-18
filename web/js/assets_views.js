import { escapeHtml, formatMoney } from './utils.js';

export async function renderAssetsPanel(container, { api, toast }) {
  const { assets } = await api('/api/assets');
  container.innerHTML = `
    <div class="card">
      <div class="panel-head">
        <h3>Fixed Assets Register</h3>
        <a href="/api/assets/export" class="btn btn-secondary">Export CSV</a>
      </div>
      <form id="createAssetForm" class="inline-form">
        <input name="assetCode" placeholder="Code (FA-001)" required />
        <input name="name" placeholder="Asset Name" required />
        <input name="category" placeholder="Category" required />
        <input name="department" placeholder="Department" required />
        <input type="date" name="purchaseDate" required />
        <input type="number" name="costMinor" placeholder="Cost (minor)" required />
        <input type="number" name="usefulLifeMonths" value="36" required />
        <select name="method">
          <option value="STRAIGHT_LINE">Straight-Line</option>
          <option value="WRITTEN_DOWN_VALUE">WDV</option>
        </select>
        <button type="submit" class="btn btn-primary">Register Asset</button>
      </form>
      <table class="data-table" style="margin-top:12px;">
        <thead><tr><th>Code</th><th>Name</th><th>Method</th><th>Cost</th><th>NBV</th><th>Status</th></tr></thead>
        <tbody>
          ${(assets || [])
            .map(
              (a) => `<tr>
                <td>${escapeHtml(a.assetCode)}</td>
                <td>${escapeHtml(a.name)}</td>
                <td>${escapeHtml(a.method)}</td>
                <td class="tabular-nums">${escapeHtml(formatMoney(a.costMinor))}</td>
                <td class="tabular-nums">${escapeHtml(formatMoney(a.netBookValueMinor))}</td>
                <td>${escapeHtml(a.status)}</td>
              </tr>`,
            )
            .join('') || '<tr><td colspan="6">No fixed assets registered.</td></tr>'}
        </tbody>
      </table>
    </div>`;

  container.querySelector('#createAssetForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    await api('/api/assets', {
      method: 'POST',
      body: JSON.stringify({
        assetCode: String(fd.get('assetCode') || ''),
        name: String(fd.get('name') || ''),
        category: String(fd.get('category') || ''),
        department: String(fd.get('department') || ''),
        purchaseDate: String(fd.get('purchaseDate') || ''),
        costMinor: Number(fd.get('costMinor') || 0),
        usefulLifeMonths: Number(fd.get('usefulLifeMonths') || 36),
        method: String(fd.get('method') || 'STRAIGHT_LINE'),
      }),
    });
    toast?.('Asset registered');
    await renderAssetsPanel(container, { api, toast });
  });
}

