import { escapeHtml } from '../utils.js';

export function mountRatiosView(container, metrics) {
  const list = Array.isArray(metrics) ? metrics : [];
  const cards = list.map((m) => `
    <div class="stat-card">
      <div class="stat-label">${escapeHtml(m.label)}</div>
      <div class="stat-value tabular-nums">${m.value === null || m.value === undefined ? 'N/A' : escapeHtml(`${m.value}${m.unit === '%' ? '%' : m.unit === 'days' ? 'd' : 'x'}`)}</div>
      <div class="stat-meta">Target: ${escapeHtml(m.benchmark ?? '')} &middot; ${escapeHtml(String(m.status ?? 'na').toUpperCase())}</div>
    </div>
  `).join('');

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h2>Financial Ratio Analysis</h2>
          <p class="muted">Liquidity, leverage, profitability, and working-capital efficiency indicators.</p>
        </div>
      </div>
      <div class="stats-grid">
        ${cards || '<div class="empty">No ratio data available yet.</div>'}
      </div>
    </div>
  `;
}

