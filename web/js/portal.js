import { escapeHtml } from './utils.js';

async function loadPortal() {
  const root = document.getElementById('portalRoot');
  const token = new URLSearchParams(window.location.search).get('token') || '';
  if (!token) {
    root.innerHTML = '<div class="card"><h3>Portal Access</h3><p>Missing portal token.</p></div>';
    return;
  }
  try {
    const res = await fetch(`/api/portal/view?token=${encodeURIComponent(token)}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'Invalid portal link');
    root.innerHTML = `
      <div class="card">
        <h2>${escapeHtml(data.partyType)} Portal</h2>
        <p>Party ID: <strong>${escapeHtml(data.partyId)}</strong></p>
        <p>Invoices: ${(data.invoices || []).length} | Payments: ${(data.payments || []).length}</p>
      </div>`;
  } catch (err) {
    root.innerHTML = `<div class="card"><h3>Access Denied</h3><p>${escapeHtml(err.message)}</p></div>`;
  }
}

void loadPortal();

