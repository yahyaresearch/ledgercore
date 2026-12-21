import { escapeHtml, formatMoney } from '../utils.js';

export function mountCreditControlView(container, rows = [], onOverride) {
  const list = Array.isArray(rows) ? rows : [];
  const totalExposure = list.reduce((s, r) => s + (r.totalExposureMinor ?? 0), 0);
  const holdCount = list.filter((r) => r.status === 'HOLD').length;
  const warnCount = list.filter((r) => r.status === 'WARNING').length;

  const body = list
    .map((r) => `
      <tr>
        <td><strong>${escapeHtml(r.customerName || r.customerId)}</strong></td>
        <td class="num tabular-nums">${escapeHtml(formatMoney(r.creditLimitMinor ?? 0))}</td>
        <td class="num tabular-nums">${escapeHtml(formatMoney(r.totalExposureMinor ?? 0))}</td>
        <td class="num tabular-nums">${escapeHtml(String(r.utilizationPct ?? 0))}%</td>
        <td><span class="pill pill-${escapeHtml(r.tier === 'A' ? 'ok' : r.tier === 'B' ? 'info' : r.tier === 'C' ? 'warning' : 'error')}">Tier ${escapeHtml(r.tier || 'D')} (${escapeHtml(String(r.score ?? 0))})</span></td>
        <td><span class="pill pill-${escapeHtml(r.status === 'APPROVED' ? 'ok' : r.status === 'WARNING' ? 'warning' : 'error')}">${escapeHtml(r.status)}</span></td>
        <td>${r.status === 'HOLD' ? `<button class="btn btn-sm" data-action="credit-override" data-id="${escapeHtml(r.customerId)}">Override</button>` : ''}</td>
      </tr>
    `)
    .join('');

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h2>Customer Credit Control</h2>
          <p class="muted">Live credit limits, exposure utilization, risk tiers, and hold overrides.</p>
        </div>
      </div>
      <div class="stats-grid" style="margin-bottom:14px;">
        <div class="stat-card">
          <div class="stat-label">Total Exposure</div>
          <div class="stat-value tabular-nums">${escapeHtml(formatMoney(totalExposure))}</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">Accounts on Hold</div>
          <div class="stat-value tabular-nums">${escapeHtml(String(holdCount))}</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">Warning Band</div>
          <div class="stat-value tabular-nums">${escapeHtml(String(warnCount))}</div>
        </div>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr><th>Customer</th><th class="num">Credit Limit</th><th class="num">Exposure</th><th class="num">Util %</th><th>Risk Tier</th><th>Status</th><th></th></tr>
          </thead>
          <tbody>
            ${body || '<tr><td colspan="7" class="empty">No customer credit profiles configured yet.</td></tr>'}
          </tbody>
        </table>
      </div>
    </div>
  `;

  container.addEventListener('click', (ev) => {
    const btn = ev.target.closest('[data-action="credit-override"]');
    if (!btn || typeof onOverride !== 'function') return;
    onOverride(btn.getAttribute('data-id'));
  });
}

