import { escapeHtml, formatMoney } from '../utils.js';

export function mountConsolidationView(container, result = null) {
  const rows = (Array.isArray(result?.rows) ? result.rows : [])
    .map((r) => `
      <tr>
        <td><strong>${escapeHtml(r.accountCode)}</strong></td>
        <td>${escapeHtml(r.accountName)}</td>
        <td>${escapeHtml(r.accountType)}</td>
        <td class="num tabular-nums">${escapeHtml(formatMoney(r.standaloneDebitMinor))}</td>
        <td class="num tabular-nums">${escapeHtml(formatMoney(r.standaloneCreditMinor))}</td>
        <td class="num tabular-nums">${escapeHtml(formatMoney(r.eliminationDebitMinor - r.eliminationCreditMinor))}</td>
        <td class="num tabular-nums">${escapeHtml(formatMoney(r.consolidatedDebitMinor))}</td>
        <td class="num tabular-nums">${escapeHtml(formatMoney(r.consolidatedCreditMinor))}</td>
      </tr>
    `)
    .join('');

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h2>Multi-Entity Consolidated Trial Balance</h2>
          <p class="muted">FX translation, intercompany eliminations, and minority interest attribution.</p>
        </div>
        ${result ? `<span class="pill pill-${result.balanced ? 'ok' : 'error'}">${result.balanced ? 'BALANCED' : 'OUT OF BALANCE'}</span>` : ''}
      </div>
      ${result ? `
        <div class="stats-grid" style="margin-bottom:14px;">
          <div class="stat-card"><div class="stat-label">Entities</div><div class="stat-value tabular-nums">${escapeHtml(String(result.entityCount))}</div></div>
          <div class="stat-card"><div class="stat-label">Currency</div><div class="stat-value">${escapeHtml(result.reportingCurrency)}</div></div>
          <div class="stat-card"><div class="stat-label">Minority Interest</div><div class="stat-value tabular-nums">${escapeHtml(formatMoney(result.minorityInterestMinor))}</div></div>
          <div class="stat-card"><div class="stat-label">Translation Adj</div><div class="stat-value tabular-nums">${escapeHtml(formatMoney(result.translationAdjustmentMinor))}</div></div>
        </div>
      ` : ''}
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr><th>Code</th><th>Account</th><th>Type</th><th class="num">Standalone Dr</th><th class="num">Standalone Cr</th><th class="num">Elim Net</th><th class="num">Consol Dr</th><th class="num">Consol Cr</th></tr>
          </thead>
          <tbody>
            ${rows || '<tr><td colspan="8" class="empty">Run consolidation to inspect eliminated entity balances.</td></tr>'}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

