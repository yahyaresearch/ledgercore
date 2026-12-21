import { escapeHtml, formatMoney } from '../utils.js';

export function mountTreasuryView(container, summary = null, sweeps = [], deposits = []) {
  const sweepRows = (Array.isArray(sweeps) ? sweeps : [])
    .map((s) => `
      <tr>
        <td>${escapeHtml(s.fromAccountId)}</td>
        <td>&rarr; ${escapeHtml(s.toAccountId)}</td>
        <td class="num tabular-nums">${escapeHtml(formatMoney(s.amountMinor ?? 0))}</td>
        <td>${escapeHtml(s.reason ?? '')}</td>
      </tr>
    `)
    .join('');

  const fdRows = (Array.isArray(deposits) ? deposits : [])
    .map((f) => `
      <tr>
        <td><strong>${escapeHtml(f.fdId)}</strong></td>
        <td class="num tabular-nums">${escapeHtml(String(f.daysElapsed))} / ${escapeHtml(String(f.totalDays))}d</td>
        <td class="num tabular-nums">${escapeHtml(formatMoney(f.accruedInterestMinor ?? 0))}</td>
        <td class="num tabular-nums">${escapeHtml(formatMoney(f.estimatedTdsMinor ?? 0))}</td>
        <td class="num tabular-nums"><strong>${escapeHtml(formatMoney(f.netMaturityValueMinor ?? 0))}</strong></td>
        <td><span class="pill pill-${f.isMatured ? 'warning' : 'ok'}">${f.isMatured ? 'MATURED' : 'ACTIVE'}</span></td>
      </tr>
    `)
    .join('');

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h2>Treasury, Cash Pooling & Fixed Deposits</h2>
          <p class="muted">Monitor available liquidity, zero-balance sweep instructions, FD interest accruals, and BG/LC exposure.</p>
        </div>
      </div>
      ${summary ? `
        <div class="stats-grid" style="margin-bottom:14px;">
          <div class="stat-card"><div class="stat-label">Total Cash</div><div class="stat-value tabular-nums">${escapeHtml(formatMoney(summary.totalCashMinor))}</div></div>
          <div class="stat-card"><div class="stat-label">OD Limit</div><div class="stat-value tabular-nums">${escapeHtml(formatMoney(summary.totalOdLimitMinor))}</div></div>
          <div class="stat-card"><div class="stat-label">Available Liquidity</div><div class="stat-value tabular-nums">${escapeHtml(formatMoney(summary.availableLiquidityMinor))}</div></div>
          <div class="stat-card"><div class="stat-label">BG / LC Exposure</div><div class="stat-value tabular-nums">${escapeHtml(formatMoney(summary.activeGuaranteeExposureMinor))}</div></div>
        </div>
      ` : ''}
      <h3>Planned Sweep Instructions</h3>
      <div class="table-wrap" style="margin-top:8px;">
        <table class="data-table">
          <thead><tr><th>From</th><th>To</th><th class="num">Amount</th><th>Reason</th></tr></thead>
          <tbody>${sweepRows || '<tr><td colspan="4" class="empty">All operating accounts are within target balance bands.</td></tr>'}</tbody>
        </table>
      </div>
    </div>

    <div class="card" style="margin-top:16px;">
      <h3>Fixed Deposit Accruals & Maturities</h3>
      <div class="table-wrap" style="margin-top:8px;">
        <table class="data-table">
          <thead><tr><th>FD #</th><th class="num">Elapsed</th><th class="num">Accrued Int</th><th class="num">Est. TDS</th><th class="num">Net Maturity</th><th>Status</th></tr></thead>
          <tbody>${fdRows || '<tr><td colspan="6" class="empty">No fixed deposits tracked yet.</td></tr>'}</tbody>
        </table>
      </div>
    </div>
  `;
}

