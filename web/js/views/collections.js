import { escapeHtml, formatMoney } from '../utils.js';

export function mountCollectionsView(container, tasks) {
  const list = Array.isArray(tasks) ? tasks : [];
  const body = list.map((t) => `
    <tr>
      <td>${escapeHtml(t.invoiceNumber)}</td>
      <td>${escapeHtml(t.customerName)}</td>
      <td class="num tabular-nums">${escapeHtml(String(t.daysOverdue ?? 0))}</td>
      <td><span class="pill pill-${escapeHtml(t.priority)}">${escapeHtml(String(t.bucket).replace('_', '-'))}</span></td>
      <td class="num tabular-nums">${escapeHtml(formatMoney(t.amountDueMinor ?? 0))}</td>
      <td>${escapeHtml(t.suggestedAction ?? '')}</td>
    </tr>
  `).join('');

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h2>Collections & Receivables Queue</h2>
          <p class="muted">Prioritized overdue follow-ups grouped by aging bucket.</p>
        </div>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Invoice</th>
              <th>Customer</th>
              <th class="num">Days Overdue</th>
              <th>Bucket</th>
              <th class="num">Amount Due</th>
              <th>Suggested Action</th>
            </tr>
          </thead>
          <tbody>
            ${body || '<tr><td colspan="6" class="empty">All receivables are current.</td></tr>'}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

