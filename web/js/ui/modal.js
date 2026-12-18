import { escapeHtml } from '../utils.js';

export function openModal({ title, bodyHtml, width = 560, onMount }) {
  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  backdrop.innerHTML = `
    <div class="modal-card" role="dialog" aria-modal="true" style="max-width:${width}px;">
      <div class="panel-header">
        <strong>${escapeHtml(title)}</strong>
        <button type="button" class="btn btn-ghost" data-modal-close>Close</button>
      </div>
      <div class="modal-body">${bodyHtml}</div>
    </div>`;
  document.body.appendChild(backdrop);

  const close = () => backdrop.remove();
  backdrop.querySelector('[data-modal-close]')?.addEventListener('click', close);
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) close();
  });
  onMount?.(backdrop, close);
  return { element: backdrop, close };
}

export function openDrawer({ title, bodyHtml, onMount }) {
  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  backdrop.style.justifyContent = 'flex-end';
  backdrop.style.padding = '0';
  backdrop.innerHTML = `
    <div class="modal-card" role="dialog" aria-modal="true" style="max-width:480px; height:100vh; max-height:100vh; border-radius:0;">
      <div class="panel-header">
        <strong>${escapeHtml(title)}</strong>
        <button type="button" class="btn btn-ghost" data-drawer-close>Close</button>
      </div>
      <div class="drawer-body">${bodyHtml}</div>
    </div>`;
  document.body.appendChild(backdrop);
  const close = () => backdrop.remove();
  backdrop.querySelector('[data-drawer-close]')?.addEventListener('click', close);
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) close();
  });
  onMount?.(backdrop, close);
  return { element: backdrop, close };
}

export function openConfirm({ title, message, confirmLabel = 'Confirm', danger = false }) {
  return new Promise((resolve) => {
    const { element, close } = openModal({
      title,
      width: 420,
      bodyHtml: `
        <p>${escapeHtml(message)}</p>
        <div class="actions-row" style="justify-content:flex-end; margin-top:16px;">
          <button type="button" class="btn btn-secondary" data-confirm-no>Cancel</button>
          <button type="button" class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-confirm-yes>${escapeHtml(confirmLabel)}</button>
        </div>`,
    });
    element.querySelector('[data-confirm-no]')?.addEventListener('click', () => { close(); resolve(false); });
    element.querySelector('[data-confirm-yes]')?.addEventListener('click', () => { close(); resolve(true); });
  });
}

