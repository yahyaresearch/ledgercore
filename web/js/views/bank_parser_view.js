import { escapeHtml, formatMoney } from '../utils.js';

export function mountBankParserView(container, summary = null, onParse) {
  const lines = Array.isArray(summary?.lines) ? summary.lines : [];
  const rows = lines
    .slice(0, 200)
    .map((l) => `
      <tr>
        <td>${escapeHtml(l.date)}</td>
        <td><span class="pill pill-info">${escapeHtml(l.detectedChannel)}</span></td>
        <td>${escapeHtml(l.reference || '-')}</td>
        <td>${escapeHtml(l.narration)}</td>
        <td class="num tabular-nums">${escapeHtml(formatMoney(l.amountMinor ?? 0))}</td>
        <td class="num tabular-nums">${l.balanceMinor === null || l.balanceMinor === undefined ? '-' : escapeHtml(formatMoney(l.balanceMinor))}</td>
      </tr>
    `)
    .join('');

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h2>Bank Statement Parser</h2>
          <p class="muted">Auto-detect HDFC, ICICI, SBI, Axis, Kotak, or Yes Bank CSV/TSV statements with UTR/UPI reference extraction.</p>
        </div>
        <div class="row-actions" style="display:flex;gap:8px;">
          <select id="bank-preset-select">
            <option value="AUTO">Auto-Detect Bank</option>
            <option value="HDFC">HDFC Bank</option>
            <option value="ICICI">ICICI Bank</option>
            <option value="SBI">State Bank of India</option>
            <option value="AXIS">Axis Bank</option>
            <option value="KOTAK">Kotak Mahindra Bank</option>
            <option value="YES">Yes Bank</option>
          </select>
          <button class="btn btn-primary btn-sm" id="bank-parse-btn">Parse Statement</button>
        </div>
      </div>
      <textarea id="bank-raw-input" rows="6" style="width:100%;font-family:monospace;font-size:12px;margin-bottom:12px;" placeholder="Paste CSV, TSV, or pipe-delimited bank statement rows here..."></textarea>
      ${summary ? `
        <div class="stats-grid" style="margin-bottom:12px;">
          <div class="stat-card"><div class="stat-label">Parsed Lines</div><div class="stat-value tabular-nums">${escapeHtml(String(summary.parsedCount))}</div><div class="stat-meta">Preset: ${escapeHtml(summary.presetUsed)} &middot; Dupes: ${escapeHtml(String(summary.duplicateCount))}</div></div>
          <div class="stat-card"><div class="stat-label">Total Credits</div><div class="stat-value tabular-nums">${escapeHtml(formatMoney(summary.totalCreditsMinor))}</div></div>
          <div class="stat-card"><div class="stat-label">Total Debits</div><div class="stat-value tabular-nums">${escapeHtml(formatMoney(summary.totalDebitsMinor))}</div></div>
          <div class="stat-card"><div class="stat-label">Net Movement</div><div class="stat-value tabular-nums">${escapeHtml(formatMoney(summary.netMovementMinor))}</div></div>
        </div>
      ` : ''}
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr><th>Date</th><th>Channel</th><th>Ref / UTR</th><th>Narration</th><th class="num">Amount</th><th class="num">Balance</th></tr>
          </thead>
          <tbody>
            ${rows || '<tr><td colspan="6" class="empty">Paste a bank statement and click Parse Statement to preview.</td></tr>'}
          </tbody>
        </table>
      </div>
    </div>
  `;

  const btn = container.querySelector('#bank-parse-btn');
  btn?.addEventListener('click', () => {
    if (typeof onParse !== 'function') return;
    const text = container.querySelector('#bank-raw-input')?.value ?? '';
    const presetId = container.querySelector('#bank-preset-select')?.value ?? 'AUTO';
    onParse({ text, presetId });
  });
}

