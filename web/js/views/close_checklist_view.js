import { escapeHtml } from '../utils.js';

export function mountCloseChecklistView(container, progress = null, tasks = [], onToggle) {
  const list = Array.isArray(tasks) ? tasks : [];
  const rows = list
    .map((t) => `
      <tr>
        <td>${escapeHtml(t.phase)}</td>
        <td><strong>${escapeHtml(t.title)}</strong></td>
        <td>${escapeHtml(t.ownerRole)}</td>
        <td><span class="pill pill-${t.status === 'COMPLETED' ? 'ok' : t.status === 'BLOCKED' ? 'error' : t.status === 'IN_PROGRESS' ? 'info' : 'warning'}">${escapeHtml(t.status)}</span></td>
        <td><button class="btn btn-sm" data-action="toggle-close-task" data-id="${escapeHtml(t.id)}">${t.status === 'COMPLETED' ? 'Reopen' : 'Mark Done'}</button></td>
      </tr>
    `)
    .join('');

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h2>Month-End & Year-End Close Checklist</h2>
          <p class="muted">Dependency-aware closing workflow before locking accounting periods.</p>
        </div>
        ${progress ? `<span class="pill pill-${progress.readyToLock ? 'ok' : 'warning'}">${escapeHtml(String(progress.completionPct))}% Complete</span>` : ''}
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr><th>Phase</th><th>Task</th><th>Owner</th><th>Status</th><th></th></tr>
          </thead>
          <tbody>
            ${rows || '<tr><td colspan="5" class="empty">No close checklist tasks loaded.</td></tr>'}
          </tbody>
        </table>
      </div>
    </div>
  `;

  container.addEventListener('click', (ev) => {
    const btn = ev.target.closest('[data-action="toggle-close-task"]');
    if (!btn || typeof onToggle !== 'function') return;
    onToggle(btn.getAttribute('data-id'));
  });
}

