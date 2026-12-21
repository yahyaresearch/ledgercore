import { escapeHtml, formatMoney } from '../utils.js';

export function mountContractsView(container, data = {}, onAction) {
  const contracts = Array.isArray(data.contracts) ? data.contracts : [];
  const alerts = Array.isArray(data.renewalAlerts) ? data.renewalAlerts : [];
  const deferred = Array.isArray(data.deferredRevenue) ? data.deferredRevenue : [];

  const contractRows = contracts
    .map((c) => `
      <tr>
        <td><strong>${escapeHtml(c.contractNumber)}</strong></td>
        <td>${escapeHtml(c.customerName)}</td>
        <td>${escapeHtml(c.title)}</td>
        <td>${escapeHtml(c.type)}</td>
        <td>${escapeHtml(c.startDate)} &rarr; ${escapeHtml(c.endDate)}</td>
        <td class="num tabular-nums">${escapeHtml(formatMoney(c.totalValueMinor ?? 0))}</td>
        <td><span class="pill pill-${escapeHtml(c.status === 'ACTIVE' ? 'ok' : c.status === 'EXPIRED' ? 'error' : 'warning')}">${escapeHtml(c.status)}</span></td>
        <td><button class="btn btn-sm" data-action="view-deferred" data-id="${escapeHtml(c.id)}">Schedule</button></td>
      </tr>
    `)
    .join('');

  const alertRows = alerts
    .map((a) => `
      <tr>
        <td>${escapeHtml(a.contractNumber)}</td>
        <td>${escapeHtml(a.customerName)}</td>
        <td>${escapeHtml(a.endDate)}</td>
        <td class="num tabular-nums">${escapeHtml(String(a.daysToExpiry))}d</td>
        <td class="num tabular-nums">${escapeHtml(formatMoney(a.totalValueMinor))}</td>
        <td><span class="pill pill-${escapeHtml(a.action === 'EXPIRED' ? 'error' : a.action === 'NOTICE_WINDOW' ? 'warning' : 'ok')}">${escapeHtml(a.action)}</span></td>
      </tr>
    `)
    .join('');

  const defRows = deferred
    .map((d) => `
      <tr>
        <td>${escapeHtml(d.periodMonth)}</td>
        <td class="num tabular-nums">${escapeHtml(String(d.daysInMonth))}</td>
        <td class="num tabular-nums">${escapeHtml(formatMoney(d.recognizedMinor))}</td>
        <td class="num tabular-nums">${escapeHtml(formatMoney(d.cumulativeRecognizedMinor))}</td>
        <td class="num tabular-nums">${escapeHtml(formatMoney(d.remainingDeferredMinor))}</td>
      </tr>
    `)
    .join('');

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h2>AMC & Service Contracts</h2>
          <p class="muted">Manage recurring contracts, renewal notice windows, and straight-line deferred revenue schedules.</p>
        </div>
        <button class="btn btn-primary btn-sm" data-action="new-contract">New Contract</button>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr><th>Contract #</th><th>Customer</th><th>Title</th><th>Type</th><th>Term</th><th class="num">Value</th><th>Status</th><th></th></tr>
          </thead>
          <tbody>
            ${contractRows || '<tr><td colspan="8" class="empty">No active contracts recorded.</td></tr>'}
          </tbody>
        </table>
      </div>
    </div>

    <div class="card" style="margin-top:16px;">
      <div class="card-header">
        <div><h3>Renewal Alerts</h3><p class="muted">Contracts expiring soon or inside their cancellation notice window.</p></div>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr><th>Contract #</th><th>Customer</th><th>End Date</th><th class="num">Days Left</th><th class="num">Value</th><th>State</th></tr>
          </thead>
          <tbody>
            ${alertRows || '<tr><td colspan="6" class="empty">No upcoming renewals flagged.</td></tr>'}
          </tbody>
        </table>
      </div>
    </div>

    <div class="card" style="margin-top:16px;">
      <div class="card-header">
        <div><h3>Deferred Revenue Recognition Schedule</h3><p class="muted">Daily pro-rata monthly schedule ensuring exact final-month reconciliation.</p></div>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr><th>Month</th><th class="num">Days</th><th class="num">Recognized</th><th class="num">Cumulative</th><th class="num">Deferred Balance</th></tr>
          </thead>
          <tbody>
            ${defRows || '<tr><td colspan="5" class="empty">Select a contract schedule to preview monthly revenue recognition.</td></tr>'}
          </tbody>
        </table>
      </div>
    </div>
  `;

  container.addEventListener('click', (ev) => {
    const btn = ev.target.closest('[data-action]');
    if (!btn || typeof onAction !== 'function') return;
    onAction(btn.getAttribute('data-action'), btn.getAttribute('data-id'));
  });
}

