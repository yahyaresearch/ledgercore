import { escapeHtml } from './utils.js';

export async function renderAnomalyPanel(container, { api, toast }) {
  const { flags } = await api('/api/anomalies');
  container.innerHTML = `
    <div class="card">
      <div class="panel-head">
        <h3>Audit Anomaly Detector</h3>
        <button id="btnScanAnomalies" type="button" class="btn btn-primary">Run Anomaly Scan</button>
      </div>
      <table class="data-table">
        <thead><tr><th>Rule</th><th>Severity</th><th>Reason</th><th>Status</th></tr></thead>
        <tbody>
          ${(flags || [])
            .map(
              (f) => `<tr>
                <td>${escapeHtml(f.ruleId)}</td>
                <td>${escapeHtml(f.severity)}</td>
                <td>${escapeHtml(f.reason)}</td>
                <td>${escapeHtml(f.status)}</td>
              </tr>`,
            )
            .join('') || '<tr><td colspan="4">No anomalies flagged.</td></tr>'}
        </tbody>
      </table>
    </div>`;

  container.querySelector('#btnScanAnomalies')?.addEventListener('click', async () => {
    const res = await api('/api/anomalies/scan', { method: 'POST', body: '{}' });
    toast?.(`Scan complete (${res.newFlags} new flags)`);
    await renderAnomalyPanel(container, { api, toast });
  });
}

