import { escapeHtml, formatMoney } from './utils.js';

export async function renderCostCentersPanel(container, { api, toast }) {
  const { pnl } = await api('/api/cost-centers/pnl');
  container.innerHTML = `
    <div class="card">
      <h3>Cost Centers &amp; Branch P&amp;L</h3>
      <form id="createCcForm" class="inline-form">
        <input name="code" placeholder="Code (BLR-01)" required />
        <input name="name" placeholder="Name" required />
        <select name="levelType">
          <option value="BRANCH">BRANCH</option>
          <option value="DEPARTMENT">DEPARTMENT</option>
          <option value="PROJECT">PROJECT</option>
        </select>
        <button type="submit" class="btn btn-primary">Add Cost Center</button>
      </form>
      <table class="data-table" style="margin-top:12px;">
        <thead><tr><th>Code</th><th>Name</th><th>Revenue</th><th>Expense</th><th>Net</th></tr></thead>
        <tbody>
          ${(pnl || [])
            .map(
              (c) => `<tr>
                <td>${escapeHtml(c.code)}</td>
                <td>${escapeHtml(c.name)}</td>
                <td class="tabular-nums">${escapeHtml(formatMoney(c.revenueMinor))}</td>
                <td class="tabular-nums">${escapeHtml(formatMoney(c.expenseMinor))}</td>
                <td class="tabular-nums">${escapeHtml(formatMoney(c.netMinor))}</td>
              </tr>`,
            )
            .join('') || '<tr><td colspan="5">No cost centers configured.</td></tr>'}
        </tbody>
      </table>
    </div>`;

  container.querySelector('#createCcForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    await api('/api/cost-centers', {
      method: 'POST',
      body: JSON.stringify({
        code: String(fd.get('code') || ''),
        name: String(fd.get('name') || ''),
        levelType: String(fd.get('levelType') || 'BRANCH'),
      }),
    });
    toast?.('Cost center created');
    await renderCostCentersPanel(container, { api, toast });
  });
}

