import { escapeHtml } from './utils.js';

export async function renderFxPanel(container, { api }) {
  const { rates } = await api('/api/fx/rates');
  container.innerHTML = `
    <div class="card">
      <h3>Multi-Currency FX Rates</h3>
      <table class="data-table">
        <thead><tr><th>Base</th><th>Quote</th><th>Rate (Micro)</th><th>Effective Date</th></tr></thead>
        <tbody>
          ${(rates || [])
            .map(
              (r) => `<tr>
                <td>${escapeHtml(r.baseCurrency)}</td>
                <td>${escapeHtml(r.quoteCurrency)}</td>
                <td class="tabular-nums">${r.rateMicro}</td>
                <td>${escapeHtml(r.effectiveDate)}</td>
              </tr>`,
            )
            .join('') || '<tr><td colspan="4">No FX rates configured.</td></tr>'}
        </tbody>
      </table>
    </div>`;
}

