import { escapeHtml } from '../utils.js';

export async function renderNotificationsPanel(container, { api, toast }) {
  const res = await api('/api/notifications');
  const items = res.notifications || [];

  container.innerHTML = `
    <div class="card">
      <div class="panel-header">
        <div>
          <h3>Notifications &amp; Alerts</h3>
          <p class="muted">Overdue invoices, compliance due dates, low stock, and anomaly alerts.</p>
        </div>
        <button type="button" class="btn btn-secondary" id="markAllReadBtn">Mark All Read</button>
      </div>
      <div class="stack-form">
        ${items.map((n) => `
          <div class="card" style="margin-bottom:0;">
            <div class="actions-row" style="justify-content:space-between;">
              <strong>${escapeHtml(n.title)}</strong>
              <span class="badge">${escapeHtml(n.category)}</span>
            </div>
            <p class="muted" style="margin-top:4px;">${escapeHtml(n.message)}</p>
          </div>`).join('') || '<div class="empty-state">All caught up. No pending notifications.</div>'}
      </div>
    </div>`;

  container.querySelector('#markAllReadBtn')?.addEventListener('click', async () => {
    await api('/api/notifications/read-all', { method: 'POST', body: '{}' });
    toast?.('Notifications marked read');
    await renderNotificationsPanel(container, { api, toast });
  });
}

