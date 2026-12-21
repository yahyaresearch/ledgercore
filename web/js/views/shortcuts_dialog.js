import { escapeHtml } from '../utils.js';

const SHORTCUTS = [
  { keys: 'Ctrl + K', action: 'Open Command Palette' },
  { keys: '?', action: 'Toggle Keyboard Shortcuts Help' },
  { keys: 'Esc', action: 'Close Active Dialog or Modal' },
  { keys: 'G then O', action: 'Go to Overview Dashboard' },
  { keys: 'G then I', action: 'Go to Quotes & Invoices' },
  { keys: 'G then R', action: 'Go to Reports & Audit' },
  { keys: 'G then S', action: 'Go to Settings' },
  { keys: 'Ctrl + S', action: 'Save Active Form (when supported)' },
];

export function openShortcutsDialog() {
  const existing = document.getElementById('lc-shortcuts-dialog');
  if (existing) {
    existing.remove();
    return;
  }

  const backdrop = document.createElement('div');
  backdrop.id = 'lc-shortcuts-dialog';
  backdrop.style.cssText = 'position:fixed;inset:0;background:rgba(15,23,42,0.45);display:flex;align-items:center;justify-content:center;z-index:9999;padding:16px;';

  const rows = SHORTCUTS.map((s) => `
    <tr>
      <td style="width:160px;"><kbd style="padding:2px 6px;border:1px solid #cbd5e1;border-radius:4px;background:#f8fafc;font-family:monospace;">${escapeHtml(s.keys)}</kbd></td>
      <td>${escapeHtml(s.action)}</td>
    </tr>
  `).join('');

  backdrop.innerHTML = `
    <div class="card" style="max-width:480px;width:100%;background:#fff;">
      <div class="card-header">
        <h3>Keyboard Shortcuts</h3>
        <button class="btn btn-sm" id="lc-shortcuts-close">Close</button>
      </div>
      <table class="data-table">
        <tbody>${rows}</tbody>
      </table>
    </div>
  `;

  function close() {
    backdrop.remove();
    document.removeEventListener('keydown', onKey);
  }

  function onKey(ev) {
    if (ev.key === 'Escape') close();
  }

  backdrop.addEventListener('click', (ev) => {
    if (ev.target === backdrop) close();
  });
  backdrop.querySelector('#lc-shortcuts-close')?.addEventListener('click', close);
  document.addEventListener('keydown', onKey);
  document.body.appendChild(backdrop);
}

