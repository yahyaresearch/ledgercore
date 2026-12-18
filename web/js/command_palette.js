import { APP_ROUTES } from './routes.js';

export function initCommandPalette({ onNavigate }) {
  const overlay = document.createElement('div');
  overlay.id = 'cmdPaletteOverlay';
  overlay.hidden = true;
  overlay.className = 'modal-backdrop';
  overlay.innerHTML = `
    <div class="modal-card" role="dialog" aria-modal="true" aria-label="Quick navigation">
      <div class="panel-header">
        <strong>Quick Jump</strong>
        <button type="button" class="btn btn-ghost" id="cmdCloseBtn">Esc</button>
      </div>
      <input id="cmdSearchInput" placeholder="Jump to screen (e.g. inventory, payroll, gst, settings)..." />
      <div id="cmdResults" style="margin-top:10px; display:flex; flex-direction:column; gap:6px; max-height:300px; overflow-y:auto;"></div>
    </div>`;
  document.body.appendChild(overlay);

  const helpOverlay = document.createElement('div');
  helpOverlay.id = 'shortcutsHelpOverlay';
  helpOverlay.hidden = true;
  helpOverlay.className = 'modal-backdrop';
  helpOverlay.innerHTML = `
    <div class="modal-card" role="dialog" aria-modal="true" aria-label="Keyboard shortcuts">
      <div class="panel-header">
        <strong>Keyboard Shortcuts</strong>
        <button type="button" class="btn btn-ghost" id="helpCloseBtn">Esc</button>
      </div>
      <div class="stack-form">
        <div><strong>Ctrl+K / Cmd+K</strong> — Open Quick Jump palette</div>
        <div><strong>?</strong> — Open this keyboard shortcuts dialog</div>
        <div><strong>Esc</strong> — Close active dialog or drawer</div>
      </div>
    </div>`;
  document.body.appendChild(helpOverlay);

  const renderList = (q = '') => {
    const resEl = overlay.querySelector('#cmdResults');
    const filtered = APP_ROUTES.filter((c) => c.title.toLowerCase().includes(q.toLowerCase()) || c.path.includes(q.toLowerCase())).slice(0, 12);
    resEl.innerHTML = filtered
      .map((c) => `<button type="button" class="btn btn-secondary" data-cmd-sec="${c.path}" style="justify-content:space-between;"><span>${c.title}</span><span class="muted">${c.group}</span></button>`)
      .join('');
    resEl.querySelectorAll('[data-cmd-sec]').forEach((b) => {
      b.addEventListener('click', () => {
        overlay.hidden = true;
        onNavigate(b.getAttribute('data-cmd-sec'));
      });
    });
  };

  const openPalette = () => {
    overlay.hidden = false;
    renderList('');
    overlay.querySelector('#cmdSearchInput')?.focus();
  };

  document.getElementById('openCmdPaletteBtn')?.addEventListener('click', openPalette);
  overlay.querySelector('#cmdCloseBtn')?.addEventListener('click', () => { overlay.hidden = true; });
  helpOverlay.querySelector('#helpCloseBtn')?.addEventListener('click', () => { helpOverlay.hidden = true; });
  overlay.querySelector('#cmdSearchInput')?.addEventListener('input', (e) => renderList(e.target.value));

  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      if (overlay.hidden) openPalette();
      else overlay.hidden = true;
    } else if (e.key === '?' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName || '')) {
      e.preventDefault();
      helpOverlay.hidden = !helpOverlay.hidden;
    } else if (e.key === 'Escape') {
      overlay.hidden = true;
      helpOverlay.hidden = true;
      document.querySelectorAll('.modal-backdrop').forEach((m) => { m.hidden = true; });
    }
  });
}
