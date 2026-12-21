import { escapeHtml } from '../utils.js';

export function mountDataQualityView(container, report = null, onRescan) {
  let severityFilter = 'all';

  function render() {
    const issues = Array.isArray(report?.issues) ? report.issues : [];
    const filtered = severityFilter === 'all' ? issues : issues.filter((i) => i.severity === severityFilter);

    const rows = filtered
      .map((i) => `
        <tr>
          <td><span class="pill pill-${escapeHtml(i.severity === 'critical' ? 'error' : i.severity === 'warning' ? 'warning' : 'ok')}">${escapeHtml(String(i.severity).toUpperCase())}</span></td>
          <td>${escapeHtml(i.category)}</td>
          <td>${escapeHtml(i.entity)}</td>
          <td>${escapeHtml(i.message)}</td>
          <td>${escapeHtml(i.suggestedFix)}</td>
        </tr>
      `)
      .join('');

    container.innerHTML = `
      <div class="card">
        <div class="card-header">
          <div>
            <h2>Data Quality Scanner</h2>
            <p class="muted">Find missing GSTIN/HSN codes, unposted drafts, and negative stock before filing or auditing.</p>
          </div>
          <div class="row-actions" style="display:flex;gap:8px;">
            <select id="dq-severity-filter">
              <option value="all" ${severityFilter === 'all' ? 'selected' : ''}>All (${issues.length})</option>
              <option value="critical" ${severityFilter === 'critical' ? 'selected' : ''}>Critical (${report?.criticalCount ?? 0})</option>
              <option value="warning" ${severityFilter === 'warning' ? 'selected' : ''}>Warning (${report?.warningCount ?? 0})</option>
              <option value="info" ${severityFilter === 'info' ? 'selected' : ''}>Info (${report?.infoCount ?? 0})</option>
            </select>
            <button class="btn btn-primary btn-sm" id="dq-rescan-btn">Run Scan</button>
          </div>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr><th>Severity</th><th>Category</th><th>Entity</th><th>Finding</th><th>Suggested Fix</th></tr>
            </thead>
            <tbody>
              ${rows || '<tr><td colspan="5" class="empty">No data quality issues detected for the current filter.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>
    `;

    const sel = container.querySelector('#dq-severity-filter');
    if (sel) {
      sel.addEventListener('change', () => {
        severityFilter = sel.value;
        render();
      });
    }

    const rescan = container.querySelector('#dq-rescan-btn');
    if (rescan && typeof onRescan === 'function') {
      rescan.addEventListener('click', () => onRescan());
    }
  }

  render();
}

