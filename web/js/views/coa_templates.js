import { escapeHtml } from '../utils.js';

export function mountCoaTemplatesView(container, templates = [], onApply) {
  const list = Array.isArray(templates) ? templates : [];
  const cards = list.map((t) => `
    <div class="stat-card">
      <div class="stat-label">${escapeHtml(t.industry)}</div>
      <div class="stat-value tabular-nums">${escapeHtml(String(t.accountCount ?? 0))} accts</div>
      <div class="stat-meta">${escapeHtml(t.description ?? '')}</div>
      <button class="btn btn-primary btn-sm" data-action="apply-coa" data-id="${escapeHtml(t.id)}">Apply Template</button>
    </div>
  `).join('');

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h2>Chart of Accounts Templates</h2>
          <p class="muted">Apply an industry-ready chart of accounts in a single transaction.</p>
        </div>
      </div>
      <div class="stats-grid">
        ${cards || '<div class="empty">No templates loaded.</div>'}
      </div>
    </div>
  `;

  container.addEventListener('click', (ev) => {
    const btn = ev.target.closest('[data-action="apply-coa"]');
    if (!btn || typeof onApply !== 'function') return;
    onApply(btn.getAttribute('data-id'));
  });
}

