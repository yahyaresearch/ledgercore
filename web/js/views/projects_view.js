import { escapeHtml, formatMoney } from '../utils.js';

export function mountProjectsView(container, data = {}, onAction) {
  const projects = Array.isArray(data.projects) ? data.projects : [];
  const summary = data.activeSummary ?? null;
  const unbilled = Array.isArray(data.unbilledLines) ? data.unbilledLines : [];
  const utilization = Array.isArray(data.utilization) ? data.utilization : [];

  const projectRows = projects
    .map((p) => `
      <tr>
        <td><strong>${escapeHtml(p.code)}</strong></td>
        <td>${escapeHtml(p.name)}</td>
        <td>${escapeHtml(String(p.billingModel || '').replace(/_/g, ' '))}</td>
        <td><span class="pill pill-${escapeHtml(p.status === 'ACTIVE' ? 'ok' : p.status === 'ON_HOLD' ? 'warning' : 'info')}">${escapeHtml(p.status)}</span></td>
        <td class="num tabular-nums">${escapeHtml(String(p.budgetHours ?? 0))}h</td>
        <td class="num tabular-nums">${escapeHtml(formatMoney(p.budgetAmountMinor ?? 0))}</td>
        <td><button class="btn btn-sm" data-action="inspect-project" data-id="${escapeHtml(p.id)}">Inspect</button></td>
      </tr>
    `)
    .join('');

  const summaryHtml = summary
    ? `
      <div class="stats-grid" style="margin-top:14px;">
        <div class="stat-card">
          <div class="stat-label">Actual vs Budget Hours</div>
          <div class="stat-value tabular-nums">${escapeHtml(String(summary.actualHours))} / ${escapeHtml(String(summary.budgetHours))}h</div>
          <div class="stat-meta">Utilization: ${escapeHtml(String(summary.utilizationPct))}%</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">Total Cost</div>
          <div class="stat-value tabular-nums">${escapeHtml(formatMoney(summary.totalCostMinor))}</div>
          <div class="stat-meta">Labor ${escapeHtml(formatMoney(summary.laborCostMinor))} &middot; Exp ${escapeHtml(formatMoney(summary.expenseCostMinor))}</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">Unbilled WIP</div>
          <div class="stat-value tabular-nums">${escapeHtml(formatMoney(summary.unbilledWipMinor))}</div>
          <div class="stat-meta">Invoiced: ${escapeHtml(formatMoney(summary.invoicedAmountMinor))}</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">Gross Margin</div>
          <div class="stat-value tabular-nums">${escapeHtml(formatMoney(summary.grossMarginMinor))}</div>
          <div class="stat-meta">${escapeHtml(String(summary.grossMarginPct))}% ${summary.overBudget ? '&middot; OVER BUDGET' : ''}</div>
        </div>
      </div>
    `
    : '';

  const unbilledRows = unbilled
    .map((l) => `
      <tr>
        <td>${escapeHtml(l.workDate)}</td>
        <td>${escapeHtml(l.sourceType)}</td>
        <td>${escapeHtml(l.description)}</td>
        <td class="num tabular-nums">${escapeHtml(String(l.quantity))}</td>
        <td class="num tabular-nums">${escapeHtml(formatMoney(l.unitRateMinor))}</td>
        <td class="num tabular-nums">${escapeHtml(formatMoney(l.amountMinor))}</td>
      </tr>
    `)
    .join('');

  const utilRows = utilization
    .map((u) => `
      <tr>
        <td>${escapeHtml(u.employeeId)}</td>
        <td class="num tabular-nums">${escapeHtml(String(u.totalHours))}h</td>
        <td class="num tabular-nums">${escapeHtml(String(u.billableHours))}h</td>
        <td class="num tabular-nums">${escapeHtml(String(u.utilizationPct))}%</td>
        <td class="num tabular-nums">${escapeHtml(String(u.billablePct))}%</td>
        <td class="num tabular-nums">${escapeHtml(formatMoney(u.billableValueMinor))}</td>
      </tr>
    `)
    .join('');

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h2>Projects & Timesheets</h2>
          <p class="muted">Track budgets, billable utilization, unbilled WIP, and invoice-ready time entries.</p>
        </div>
        <div class="row-actions">
          <button class="btn btn-primary btn-sm" data-action="new-project">New Project</button>
        </div>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr><th>Code</th><th>Project</th><th>Billing Model</th><th>Status</th><th class="num">Budget Hrs</th><th class="num">Budget Amt</th><th></th></tr>
          </thead>
          <tbody>
            ${projectRows || '<tr><td colspan="7" class="empty">No projects created yet.</td></tr>'}
          </tbody>
        </table>
      </div>
      ${summaryHtml}
    </div>

    <div class="card" style="margin-top:16px;">
      <div class="card-header">
        <div>
          <h3>Unbilled WIP Lines</h3>
          <p class="muted">Approved billable timesheets and expenses ready to convert into a customer invoice.</p>
        </div>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr><th>Date</th><th>Source</th><th>Description</th><th class="num">Qty</th><th class="num">Rate</th><th class="num">Amount</th></tr>
          </thead>
          <tbody>
            ${unbilledRows || '<tr><td colspan="6" class="empty">No unbilled lines pending.</td></tr>'}
          </tbody>
        </table>
      </div>
    </div>

    <div class="card" style="margin-top:16px;">
      <div class="card-header">
        <div>
          <h3>Team Utilization</h3>
          <p class="muted">Billable vs capacity hours across logged project timesheets.</p>
        </div>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr><th>Employee</th><th class="num">Total</th><th class="num">Billable</th><th class="num">Util %</th><th class="num">Billable %</th><th class="num">Billable Value</th></tr>
          </thead>
          <tbody>
            ${utilRows || '<tr><td colspan="6" class="empty">No timesheet data logged yet.</td></tr>'}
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

