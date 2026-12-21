import { escapeHtml } from '../utils.js';

export function mountTemplateGalleryView(container, presets = [], onClone) {
  const list = Array.isArray(presets) ? presets : [];
  const cards = list.map((p) => `
    <div class="stat-card">
      <div class="stat-label">${escapeHtml(p.docType)} &middot; ${escapeHtml(p.paperSize)}</div>
      <div class="stat-value" style="font-size:1.05rem;">${escapeHtml(p.name)}</div>
      <div class="stat-meta">Accent: ${escapeHtml(p.accentColor)} &middot; ${escapeHtml(String((p.sections || []).filter((s) => s.visible).length))} sections</div>
      <button class="btn btn-primary btn-sm" data-action="clone-preset" data-id="${escapeHtml(p.id)}">Clone & Customize</button>
    </div>
  `).join('');

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h2>Document Template Gallery</h2>
          <p class="muted">Choose from A4 and 80mm thermal presets to clone and customize offline.</p>
        </div>
      </div>
      <div class="stats-grid">
        ${cards || '<div class="empty">No presets available.</div>'}
      </div>
    </div>
  `;

  container.addEventListener('click', (ev) => {
    const btn = ev.target.closest('[data-action="clone-preset"]');
    if (!btn || typeof onClone !== 'function') return;
    onClone(btn.getAttribute('data-id'));
  });
}

