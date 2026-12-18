function formatMinor(minor, currency = 'INR') {
  const major = (Number(minor || 0) / 100).toFixed(2);
  return `${currency} ${major}`;
}

export function renderRecurringBillingView(root, state, actions) {
  const subs = state.subscriptions || [];
  const metrics = state.subscriptionMetrics || {};
  root.innerHTML = `
    <section class="panel">
      <div class="panel-header">
        <div>
          <h2>Recurring Billing &amp; Subscriptions</h2>
          <p class="muted">MRR: <strong>${formatMinor(metrics.mrrMinor)}</strong> | ARR: <strong>${formatMinor(metrics.arrMinor)}</strong> | Active: <strong>${metrics.activeCount || 0}</strong></p>
        </div>
        <div class="actions-row">
          <button class="btn secondary" id="btn-run-billing" type="button">Run Billing Due</button>
          <a class="btn secondary" href="/api/crm-ext/subscriptions/export.csv" download="subscriptions.csv">Export CSV</a>
        </div>
      </div>
      <form id="sub-create-form" class="form-grid">
        <input name="customerName" placeholder="Customer Name" required />
        <input name="planName" placeholder="Plan Name" required />
        <select name="billingCycle">
          <option value="MONTHLY">MONTHLY</option>
          <option value="QUARTERLY">QUARTERLY</option>
          <option value="ANNUAL">ANNUAL</option>
        </select>
        <input name="baseAmountMinor" type="number" min="0" placeholder="Base Amount (minor)" required />
        <input name="startDate" type="date" value="${new Date().toISOString().slice(0, 10)}" required />
        <button class="btn primary" type="submit">Add Subscription</button>
      </form>
      <table class="data-table">
        <thead>
          <tr><th>Sub #</th><th>Customer</th><th>Plan</th><th>Cycle</th><th>Status</th><th>Net Amount</th><th>Next Billing</th><th>Actions</th></tr>
        </thead>
        <tbody>
          ${subs
            .map(
              (s) => `
            <tr>
              <td>${s.subscriptionNumber}</td>
              <td>${s.customerName}</td>
              <td>${s.planName}</td>
              <td>${s.billingCycle}</td>
              <td><span class="badge">${s.status}</span></td>
              <td>${formatMinor(s.netAmountMinor, s.currency)}</td>
              <td>${s.nextBillingDate}</td>
              <td>
                ${s.status === 'ACTIVE' ? `<button class="btn small secondary" data-sub-status="${s.id}" data-next="PAUSED" type="button">Pause</button>` : ''}
                ${s.status === 'PAUSED' ? `<button class="btn small secondary" data-sub-status="${s.id}" data-next="ACTIVE" type="button">Resume</button>` : ''}
                ${s.status !== 'CANCELLED' ? `<button class="btn small danger" data-sub-status="${s.id}" data-next="CANCELLED" type="button">Cancel</button>` : ''}
              </td>
            </tr>`,
            )
            .join('')}
        </tbody>
      </table>
    </section>
  `;

  root.querySelector('#sub-create-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    await actions.onCreateSubscription({
      customerName: fd.get('customerName'),
      planName: fd.get('planName'),
      billingCycle: fd.get('billingCycle'),
      baseAmountMinor: Number(fd.get('baseAmountMinor')),
      startDate: fd.get('startDate'),
    });
  });

  root.querySelector('#btn-run-billing')?.addEventListener('click', () => actions.onRunBilling());
  root.querySelectorAll('[data-sub-status]').forEach((btn) => {
    btn.addEventListener('click', () =>
      actions.onUpdateSubscriptionStatus(btn.getAttribute('data-sub-status'), btn.getAttribute('data-next')),
    );
  });
}

export function renderExpensesClaimsView(root, state, actions) {
  const claims = state.expenseClaims || [];
  const summary = state.expenseSummary || {};
  root.innerHTML = `
    <section class="panel">
      <div class="panel-header">
        <div>
          <h2>Expense Claims</h2>
          <p class="muted">Approved: <strong>${formatMinor(summary.totalApprovedMinor)}</strong> | Pending: <strong>${summary.pendingApprovalCount || 0}</strong></p>
        </div>
        <a class="btn secondary" href="/api/crm-ext/expenses/export.csv" download="expense-claims.csv">Export CSV</a>
      </div>
      <form id="exp-create-form" class="form-grid">
        <input name="employeeName" placeholder="Employee Name" required />
        <input name="department" placeholder="Department" value="Engineering" />
        <select name="category">
          <option value="TRAVEL">TRAVEL</option>
          <option value="MEALS">MEALS</option>
          <option value="SOFTWARE">SOFTWARE</option>
          <option value="OFFICE_SUPPLIES">OFFICE_SUPPLIES</option>
          <option value="OTHER">OTHER</option>
        </select>
        <input name="amountMinor" type="number" min="1" placeholder="Amount (minor)" required />
        <input name="expenseDate" type="date" value="${new Date().toISOString().slice(0, 10)}" required />
        <button class="btn primary" type="submit">Submit Claim</button>
      </form>
      <table class="data-table">
        <thead>
          <tr><th>Claim #</th><th>Employee</th><th>Dept</th><th>Category</th><th>Status</th><th>Total</th><th>Actions</th></tr>
        </thead>
        <tbody>
          ${claims
            .map(
              (c) => `
            <tr>
              <td>${c.claimNumber}</td>
              <td>${c.employeeName}</td>
              <td>${c.department}</td>
              <td>${c.category}</td>
              <td><span class="badge">${c.status}</span></td>
              <td>${formatMinor(c.totalAmountMinor, c.currency)}</td>
              <td>
                ${c.status === 'SUBMITTED' ? `<button class="btn small secondary" data-exp-action="approve" data-id="${c.id}" type="button">Approve</button>` : ''}
                ${c.status === 'APPROVED' ? `<button class="btn small primary" data-exp-action="reimburse" data-id="${c.id}" type="button">Reimburse</button>` : ''}
              </td>
            </tr>`,
            )
            .join('')}
        </tbody>
      </table>
    </section>
  `;

  root.querySelector('#exp-create-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    await actions.onCreateExpenseClaim({
      employeeName: fd.get('employeeName'),
      department: fd.get('department'),
      category: fd.get('category'),
      amountMinor: Number(fd.get('amountMinor')),
      expenseDate: fd.get('expenseDate'),
    });
  });

  root.querySelectorAll('[data-exp-action]').forEach((btn) => {
    btn.addEventListener('click', () =>
      actions.onExpenseAction(btn.getAttribute('data-id'), btn.getAttribute('data-exp-action')),
    );
  });
}

export function renderVendorBillsView(root, state, actions) {
  const bills = state.vendorBills || [];
  const aging = state.apAging || {};
  root.innerHTML = `
    <section class="panel">
      <div class="panel-header">
        <div>
          <h2>Vendor Bills &amp; AP Aging</h2>
          <p class="muted">Outstanding: <strong>${formatMinor(aging.totalOutstandingMinor)}</strong> | Overdue: <strong>${aging.overdueCount || 0}</strong></p>
        </div>
        <a class="btn secondary" href="/api/crm-ext/bills/export.csv" download="vendor-bills.csv">Export CSV</a>
      </div>
      <form id="bill-create-form" class="form-grid">
        <input name="vendorName" placeholder="Vendor Name" required />
        <input name="subtotalMinor" type="number" min="0" placeholder="Subtotal (minor)" required />
        <input name="taxAmountMinor" type="number" min="0" placeholder="Tax (minor)" value="0" />
        <input name="tdsAmountMinor" type="number" min="0" placeholder="TDS (minor)" value="0" />
        <input name="issueDate" type="date" value="${new Date().toISOString().slice(0, 10)}" required />
        <button class="btn primary" type="submit">Record Bill</button>
      </form>
      <table class="data-table">
        <thead>
          <tr><th>Bill #</th><th>Vendor</th><th>Status</th><th>Payable</th><th>Paid</th><th>Due Date</th><th>Actions</th></tr>
        </thead>
        <tbody>
          ${bills
            .map(
              (b) => `
            <tr>
              <td>${b.billNumber}</td>
              <td>${b.vendorName}</td>
              <td><span class="badge">${b.status}</span></td>
              <td>${formatMinor(b.totalPayableMinor, b.currency)}</td>
              <td>${formatMinor(b.paidAmountMinor, b.currency)}</td>
              <td>${b.dueDate}</td>
              <td>
                ${b.status === 'RECEIVED' ? `<button class="btn small secondary" data-bill-approve="${b.id}" type="button">Approve</button>` : ''}
                ${b.status !== 'PAID' && b.status !== 'CANCELLED' ? `<button class="btn small primary" data-bill-pay="${b.id}" data-amount="${b.totalPayableMinor - b.paidAmountMinor}" type="button">Pay Full</button>` : ''}
              </td>
            </tr>`,
            )
            .join('')}
        </tbody>
      </table>
    </section>
  `;

  root.querySelector('#bill-create-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    await actions.onCreateVendorBill({
      vendorName: fd.get('vendorName'),
      subtotalMinor: Number(fd.get('subtotalMinor')),
      taxAmountMinor: Number(fd.get('taxAmountMinor')),
      tdsAmountMinor: Number(fd.get('tdsAmountMinor')),
      issueDate: fd.get('issueDate'),
    });
  });

  root.querySelectorAll('[data-bill-approve]').forEach((btn) => {
    btn.addEventListener('click', () => actions.onApproveVendorBill(btn.getAttribute('data-bill-approve')));
  });
  root.querySelectorAll('[data-bill-pay]').forEach((btn) => {
    btn.addEventListener('click', () =>
      actions.onPayVendorBill(btn.getAttribute('data-bill-pay'), Number(btn.getAttribute('data-amount'))),
    );
  });
}

export function renderExecutiveKpisView(root, state) {
  const report = state.executiveKpis || { revenue: {}, operations: {}, payablesAndSpend: {} };
  root.innerHTML = `
    <section class="panel">
      <div class="panel-header">
        <div>
          <h2>Executive CRM &amp; Finance KPIs</h2>
          <p class="muted">Real-time operational &amp; financial run-rate</p>
        </div>
      </div>
      <div class="kpi-grid">
        <div class="kpi-card tone-blue"><div class="kpi-label">MRR</div><div class="kpi-value">${formatMinor(report.revenue.mrrMinor)}</div></div>
        <div class="kpi-card tone-green"><div class="kpi-label">ARR</div><div class="kpi-value">${formatMinor(report.revenue.arrMinor)}</div></div>
        <div class="kpi-card tone-amber"><div class="kpi-label">AP Outstanding</div><div class="kpi-value">${formatMinor(report.payablesAndSpend.apOutstandingMinor)}</div></div>
        <div class="kpi-card tone-purple"><div class="kpi-label">Net Monthly Run-Rate</div><div class="kpi-value">${formatMinor(report.netMonthlyRunRateMinor)}</div></div>
      </div>
    </section>
  `;
}
