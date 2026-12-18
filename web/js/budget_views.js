import { escapeHtml, formatMoney } from './utils.js';

export async function renderBudgetsPanel(container, { api, toast }) {
  const { plans } = await api('/api/budgets');
  container.innerHTML = `
    <div class="card">
      <h3>Budgets &amp; Cashflow</h3>
      <form id="createBudgetForm" class="inline-form">
        <input name="name" placeholder="Budget Name" required />
        <input type="number" name="fiscalYear" value="2026" required />
        <input name="department" placeholder="Department" required />
        <button type="submit" class="btn btn-primary">Create Plan</button>
      </form>
      <table class="data-table" style="margin-top:12px;">
        <thead><tr><th>Name</th><th>Year</th><th>Department</th><th>Allocated</th><th>Status</th></tr></thead>
        <tbody>
          ${(plans || [])
            .map(
              (p) => `<tr>
                <td>${escapeHtml(p.name)}</td>
                <td>${p.fiscalYear}</td>
                <td>${escapeHtml(p.department)}</td>
                <td class="tabular-nums">${escapeHtml(formatMoney(p.totalAllocatedMinor, p.currency))}</td>
                <td>${escapeHtml(p.status)}</td>
              </tr>`,
            )
            .join('') || '<tr><td colspan="5">No budget plans yet.</td></tr>'}
        </tbody>
      </table>
    </div>`;

  container.querySelector('#createBudgetForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    await api('/api/budgets', {
      method: 'POST',
      body: JSON.stringify({
        name: String(fd.get('name') || ''),
        fiscalYear: Number(fd.get('fiscalYear') || 2026),
        department: String(fd.get('department') || ''),
      }),
    });
    toast?.('Budget plan created');
    await renderBudgetsPanel(container, { api, toast });
  });
}

