import { escapeHtml } from '../utils.js';

export function mountAuditPackView(container, data) {
  const sections = Array.isArray(data?.sections) ? data.sections : [];
  const rows = sections.map((s) => `
    <tr>
      <td><strong>${escapeHtml(s.title)}</strong></td>
      <td><span class="pill pill-${escapeHtml(s.status)}">${escapeHtml(String(s.status).toUpperCase())}</span></td>
      <td class="num">${escapeHtml(String(s.rowCount ?? 0))}</td>
      <td>${escapeHtml(s.summary ?? '')}</td>
    </tr>
  `).join('');

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h2>Audit Pack Review</h2>
          <p class="muted">Pre-audit verification across trial balance, drafts, tax completeness, vendor bills, and backups.</p>
        </div>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr><th>Check</th><th>Status</th><th class="num">Rows</th><th>Summary</th></tr>
          </thead>
          <tbody>
            ${rows || '<tr><td colspan="4" class="empty">Run audit pack generation to inspect findings.</td></tr>'}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

