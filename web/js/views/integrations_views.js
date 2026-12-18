import { escapeHtml } from '../utils.js';

export async function renderIntegrationsPanel(container, { api, toast }) {
  const [data, openapi] = await Promise.all([
    api('/api/integrations/overview'),
    api('/api/openapi.json'),
  ]);
  const diag = data.diagnostics || {};

  container.innerHTML = `
    <div class="card">
      <div class="panel-header">
        <div>
          <h3>Integrations, API Keys &amp; System Diagnostics</h3>
          <p class="muted">Node ${escapeHtml(diag.nodeVersion || '')} | Migrations: ${diag.migrationsApplied || 0} | Uptime: ${diag.uptimeSec || 0}s</p>
        </div>
      </div>

      <div class="wizard-grid">
        <div class="card" style="margin:0;">
          <h4>Create API Key</h4>
          <form id="apiKeyForm" class="stack-form">
            <input name="name" required placeholder="ERP Read Integration" />
            <select name="scope"><option value="READ">READ</option><option value="WRITE">WRITE</option></select>
            <button type="submit" class="btn btn-primary">Generate API Key</button>
          </form>
          <div id="newApiKeyOut" class="muted" style="margin-top:8px;"></div>
        </div>

        <div class="card" style="margin:0;">
          <h4>Register Outbound Webhook</h4>
          <form id="webhookForm" class="stack-form">
            <select name="eventType">
              <option value="invoice.posted">invoice.posted</option>
              <option value="payment.received">payment.received</option>
              <option value="bill.approved">bill.approved</option>
              <option value="stock.low">stock.low</option>
            </select>
            <input name="targetUrl" type="url" required placeholder="https://example.com/webhook" />
            <input name="secret" required placeholder="Signing secret" />
            <button type="submit" class="btn btn-secondary">Add Webhook</button>
          </form>
        </div>
      </div>
    </div>

    <div class="card">
      <h4>OpenAPI Endpoints (${Object.keys(openapi.paths || {}).length})</h4>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Path</th><th>Methods</th></tr></thead>
          <tbody>
            ${Object.entries(openapi.paths || {}).map(([p, m]) => `<tr><td><code>${escapeHtml(p)}</code></td><td>${escapeHtml(Object.keys(m).join(', ').toUpperCase())}</td></tr>`).join('')}
          </tbody>
        </table>
      </div>
    </div>`;

  container.querySelector('#apiKeyForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const out = await api('/api/integrations/api-keys', { method: 'POST', body: JSON.stringify({ name: fd.get('name'), scope: fd.get('scope') }) });
    container.querySelector('#newApiKeyOut').textContent = `Key (copy once): ${out.rawKey}`;
    toast?.('API key created');
  });

  container.querySelector('#webhookForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    await api('/api/integrations/webhooks', { method: 'POST', body: JSON.stringify({ eventType: fd.get('eventType'), targetUrl: fd.get('targetUrl'), secret: fd.get('secret') }) });
    toast?.('Webhook registered');
    await renderIntegrationsPanel(container, { api, toast });
  });
}

