export function initCommandPalette({ onNavigate }) {
  const overlay = document.createElement('div');
  overlay.id = 'cmdPaletteOverlay';
  overlay.hidden = true;
  overlay.className = 'auth-overlay';
  overlay.style.position = 'fixed';
  overlay.style.inset = '0';
  overlay.style.zIndex = '9999';
  overlay.style.background = 'rgba(15, 23, 42, 0.45)';
  overlay.innerHTML = `
    <div class="auth-card">
      <input id="cmdSearchInput" placeholder="Jump to section (e.g. inventory, payroll, gst, settings)..." style="width:100%;" />
      <div id="cmdResults" style="margin-top:10px; display:flex; flex-direction:column; gap:6px;"></div>
    </div>`;
  document.body.appendChild(overlay);

  const commands = [
    { label: 'Overview', section: 'overview' },
    { label: 'Inventory & COGS', section: 'inventory' },
    { label: 'Procurement (PO & GRN)', section: 'procurement' },
    { label: 'Payroll', section: 'payroll' },
    { label: 'Automation & Scheduler', section: 'scheduler' },
    { label: 'Audit & Anomalies', section: 'anomalies' },
    { label: 'GST Returns', section: 'gst' },
    { label: 'Settings', section: 'settings' },
  ];

  const renderList = (q = '') => {
    const resEl = overlay.querySelector('#cmdResults');
    const filtered = commands.filter((c) => c.label.toLowerCase().includes(q.toLowerCase()));
    resEl.innerHTML = filtered
      .map((c) => `<button type="button" class="btn btn-secondary" data-cmd-sec="${c.section}">${c.label}</button>`)
      .join('');
    resEl.querySelectorAll('[data-cmd-sec]').forEach((b) => {
      b.addEventListener('click', () => {
        overlay.hidden = true;
        onNavigate(b.getAttribute('data-cmd-sec'));
      });
    });
  };

  overlay.querySelector('#cmdSearchInput')?.addEventListener('input', (e) => renderList(e.target.value));

  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      overlay.hidden = !overlay.hidden;
      if (!overlay.hidden) {
        renderList('');
        overlay.querySelector('#cmdSearchInput')?.focus();
      }
    } else if (e.key === 'Escape') {
      overlay.hidden = true;
    }
  });
}

