import { escapeHtml, formatMoney } from './utils.js';

export async function renderReconcilePanel(container, { api }) {
  const { transactions } = await api('/api/reconcile/transactions');
  container.innerHTML = `
    <div class="card">
      <h3>Bank Reconciliation</h3>
      <table class="data-table">
        <thead><tr><th>Date</th><th>Direction</th><th>Amount</th><th>Reference</th><th>Matched Entry</th></tr></thead>
        <tbody>
          ${(transactions || [])
            .map(
              (t) => `<tr>
                <td>${escapeHtml(t.txnDate)}</td>
                <td>${escapeHtml(t.direction)}</td>
                <td class="tabular-nums">${escapeHtml(formatMoney(t.amountMinor))}</td>
                <td>${escapeHtml(t.rawReference)}</td>
                <td>${t.reconciledEntryId ? escapeHtml(t.reconciledEntryId) : 'Unmatched'}</td>
              </tr>`,
            )
            .join('') || '<tr><td colspan="5">No bank transactions imported.</td></tr>'}
        </tbody>
      </table>
    </div>`;
}

