import { renderBarChart } from '../charts/svg_charts.js';
import { escapeHtml } from '../utils.js';

export async function renderReportCenterPanel(container, { api, toast }) {
  const data = await api('/api/report-center/catalog');
  const catalog = data.catalog || [];
  const snapshots = data.snapshots || [];

  container.innerHTML = `
    <div class="card">
      <div class="panel-header">
        <div>
          <h3>Report Center &amp; Analytics</h3>
          <p class="muted">Export any statutory, register, inventory, or payroll report in CSV or PDF.</p>
        </div>
      </div>
      <div class="wizard-grid">
        ${catalog.map((r) => `
          <div class="card" style="margin:0;">
            <div class="actions-row" style="justify-content:space-between;">
              <strong>${escapeHtml(r.title)}</strong>
              <span class="badge">${escapeHtml(r.category)}</span>
            </div>
            <div class="actions-row" style="margin-top:10px;">
              <button type="button" class="btn btn-secondary" data-run-rep="${escapeHtml(r.key)}">Preview</button>
              <a class="btn btn-secondary" href="/api/report-center/run/${encodeURIComponent(r.key)}?format=csv">CSV</a>
              <a class="btn btn-secondary" href="/api/report-center/run/${encodeURIComponent(r.key)}?format=pdf">PDF</a>
              <button type="button" class="btn btn-ghost" data-snap-rep="${escapeHtml(r.key)}">Snapshot</button>
            </div>
          </div>`).join('')}
      </div>
    </div>
    <div class="card" id="reportPreviewCard" hidden></div>
    <div class="card">
      <h4>Saved Snapshots (${snapshots.length})</h4>
      <div class="muted">${snapshots.map((s) => `${escapeHtml(s.title)} (${s.row_count} rows)`).join(' | ') || 'No snapshots saved yet.'}</div>
    </div>`;

  container.querySelectorAll('[data-run-rep]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const key = btn.getAttribute('data-run-rep');
      const res = await api(`/api/report-center/run/${encodeURIComponent(key)}`);
      const card = container.querySelector('#reportPreviewCard');
      card.hidden = false;
      card.innerHTML = `
        <h4>${escapeHtml(res.title)}</h4>
        ${renderBarChart((res.rows || []).slice(0, 8).map((r, i) => ({ label: String(r[0] || i), value: Number(r[1] || r[3] || 1) })))}
        <div class="table-wrap" style="margin-top:12px;">
          <table>
            <thead><tr>${res.headers.map((h) => `<th>${escapeHtml(h)}</th>`).join('')}</tr></thead>
            <tbody>${(res.rows || []).slice(0, 50).map((r) => `<tr>${r.map((c) => `<td>${escapeHtml(String(c ?? ''))}</td>`).join('')}</tr>`).join('') || '<tr><td colspan="5" class="muted">No rows.</td></tr>'}</tbody>
          </table>
        </div>`;
    });
  });

  container.querySelectorAll('[data-snap-rep]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      await api('/api/report-center/snapshots', { method: 'POST', body: JSON.stringify({ reportKey: btn.getAttribute('data-snap-rep') }) });
      toast?.('Report snapshot saved');
      await renderReportCenterPanel(container, { api, toast });
    });
  });
}

