const STAGES = ['NEW', 'CONTACTED', 'QUALIFIED', 'PROPOSAL', 'WON', 'LOST'];

function formatMoney(cents, currency = 'USD') {
  const amount = (Number(cents || 0) / 100).toFixed(2);
  return `${currency} ${amount}`;
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function renderCrmPipelineView(container, data, handlers) {
  const leads = data.leads || [];
  const viewMode = data.pipelineViewMode || 'kanban';

  const stageCards = STAGES.map((stage) => {
    const stageLeads = leads.filter((l) => l.stage === stage);
    const totalCents = stageLeads.reduce((sum, l) => sum + (l.estimatedValueCents || 0), 0);
    const cardsHtml = stageLeads
      .map(
        (lead) => `
      <div class="kanban-card" data-lead-id="${escapeHtml(lead.id)}">
        <div class="kanban-card-title">${escapeHtml(lead.companyName)}</div>
        <div class="kanban-card-sub">${escapeHtml(lead.contactName)} · ${escapeHtml(lead.email)}</div>
        <div class="kanban-card-meta">
          <span class="badge">${formatMoney(lead.estimatedValueCents, lead.currency)}</span>
          <select class="stage-select" data-lead-stage="${escapeHtml(lead.id)}" aria-label="Change stage">
            ${STAGES.map(
              (s) => `<option value="${s}" ${s === lead.stage ? 'selected' : ''}>${s}</option>`,
            ).join('')}
          </select>
        </div>
      </div>`,
      )
      .join('');

    return `
      <div class="kanban-column">
        <div class="kanban-col-header">
          <span>${stage}</span>
          <span class="badge">${stageLeads.length} · ${formatMoney(totalCents)}</span>
        </div>
        <div class="kanban-col-body">${cardsHtml || '<p class="muted">No leads</p>'}</div>
      </div>`;
  }).join('');

  const listRows = leads
    .map(
      (lead) => `
    <tr>
      <td>${escapeHtml(lead.companyName)}</td>
      <td>${escapeHtml(lead.contactName)}</td>
      <td>${escapeHtml(lead.email)}</td>
      <td><span class="badge">${escapeHtml(lead.stage)}</span></td>
      <td>${formatMoney(lead.estimatedValueCents, lead.currency)}</td>
      <td>${escapeHtml(lead.ownerName)}</td>
      <td>
        <button class="btn-secondary" data-delete-lead="${escapeHtml(lead.id)}" type="button">Delete</button>
      </td>
    </tr>`,
    )
    .join('');

  container.innerHTML = `
    <section class="panel">
      <div class="panel-header">
        <div>
          <h2>Lead-to-Customer Pipeline</h2>
          <p class="muted">Track prospects from first contact to won deal.</p>
        </div>
        <div class="panel-actions">
          <button class="btn-secondary" id="toggle-pipeline-view" type="button">
            ${viewMode === 'kanban' ? 'Switch to List' : 'Switch to Kanban'}
          </button>
          <a class="btn-secondary" href="/api/crm/leads/export" download="crm_leads.csv">Export CSV</a>
        </div>
      </div>

      <form id="crm-lead-form" class="inline-form">
        <input name="companyName" placeholder="Company name" required />
        <input name="contactName" placeholder="Contact name" required />
        <input name="email" type="email" placeholder="Email" required />
        <input name="estimatedValue" type="number" step="0.01" placeholder="Est. value ($)" />
        <input name="ownerName" placeholder="Owner" />
        <button class="btn-primary" type="submit">Add Lead</button>
      </form>

      ${
        viewMode === 'kanban'
          ? `<div class="kanban-board">${stageCards}</div>`
          : `<table class="data-table">
              <thead><tr><th>Company</th><th>Contact</th><th>Email</th><th>Stage</th><th>Value</th><th>Owner</th><th>Actions</th></tr></thead>
              <tbody>${listRows || '<tr><td colspan="7" class="muted">No leads yet.</td></tr>'}</tbody>
            </table>`
      }
    </section>
  `;

  container.querySelector('#toggle-pipeline-view')?.addEventListener('click', () => {
    handlers.onTogglePipelineView();
  });

  container.querySelector('#crm-lead-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    handlers.onCreateLead({
      companyName: String(fd.get('companyName') || ''),
      contactName: String(fd.get('contactName') || ''),
      email: String(fd.get('email') || ''),
      estimatedValueCents: Math.round(Number(fd.get('estimatedValue') || 0) * 100),
      ownerName: String(fd.get('ownerName') || 'Unassigned'),
    });
  });

  container.querySelectorAll('[data-lead-stage]').forEach((el) => {
    el.addEventListener('change', (e) => {
      handlers.onUpdateLeadStage(el.getAttribute('data-lead-stage'), e.target.value);
    });
  });

  container.querySelectorAll('[data-delete-lead]').forEach((el) => {
    el.addEventListener('click', () => {
      handlers.onDeleteLead(el.getAttribute('data-delete-lead'));
    });
  });
}

export function renderQuotesBillingView(container, data, handlers) {
  const quotes = data.quotes || [];
  const receipts = data.receipts || [];

  const quoteRows = quotes
    .map(
      (q) => `
    <tr>
      <td><strong>${escapeHtml(q.quoteNumber)}</strong></td>
      <td>${escapeHtml(q.customerName)}</td>
      <td><span class="badge">${escapeHtml(q.status)}</span></td>
      <td>${formatMoney(q.totalCents, q.currency)}</td>
      <td>${q.convertedJournalId ? `<code>${escapeHtml(q.convertedJournalId.slice(0, 8))}</code>` : '—'}</td>
      <td class="actions-cell">
        ${
          q.status !== 'CONVERTED'
            ? `<button class="btn-primary" data-convert-quote="${escapeHtml(q.id)}" type="button">Convert to Invoice</button>`
            : `<button class="btn-secondary" data-issue-receipt="${escapeHtml(q.id)}" type="button">Issue Receipt</button>`
        }
      </td>
    </tr>`,
    )
    .join('');

  const receiptRows = receipts
    .map(
      (r) => `
    <tr>
      <td><strong>${escapeHtml(r.receiptNumber)}</strong></td>
      <td>${escapeHtml(r.payerName)}</td>
      <td>${formatMoney(r.amountCents, r.currency)}</td>
      <td>${escapeHtml(r.paymentMethod)}</td>
      <td>
        <button class="btn-secondary" data-print-receipt="${escapeHtml(r.id)}" type="button">Print Receipt</button>
      </td>
    </tr>`,
    )
    .join('');

  container.innerHTML = `
    <section class="panel">
      <div class="panel-header">
        <div>
          <h2>Quotes &amp; 1-Click Invoice Converter</h2>
          <p class="muted">Build customer quotes and convert them directly into balanced ledger journals.</p>
        </div>
        <div class="panel-actions">
          <a class="btn-secondary" href="/api/crm/quotes/export" download="crm_quotes.csv">Export Quotes CSV</a>
        </div>
      </div>

      <form id="crm-quote-form" class="inline-form">
        <input name="customerName" placeholder="Customer name" required />
        <input name="customerEmail" type="email" placeholder="Customer email" />
        <input name="description" placeholder="Line item description" required />
        <input name="quantity" type="number" step="1" min="1" value="1" required />
        <input name="unitPrice" type="number" step="0.01" placeholder="Unit price ($)" required />
        <input name="taxRatePct" type="number" step="0.1" placeholder="Tax %" value="0" />
        <button class="btn-primary" type="submit">Create Quote</button>
      </form>

      <table class="data-table">
        <thead><tr><th>Quote #</th><th>Customer</th><th>Status</th><th>Total</th><th>Journal</th><th>Actions</th></tr></thead>
        <tbody>${quoteRows || '<tr><td colspan="6" class="muted">No quotes yet.</td></tr>'}</tbody>
      </table>
    </section>

    <section class="panel">
      <div class="panel-header">
        <div>
          <h2>Payment Receipts</h2>
          <p class="muted">Issue and print clean payment receipts.</p>
        </div>
      </div>
      <table class="data-table">
        <thead><tr><th>Receipt #</th><th>Payer</th><th>Amount</th><th>Method</th><th>Print</th></tr></thead>
        <tbody>${receiptRows || '<tr><td colspan="5" class="muted">No receipts issued yet.</td></tr>'}</tbody>
      </table>
    </section>
  `;

  container.querySelector('#crm-quote-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    handlers.onCreateQuote({
      customerName: String(fd.get('customerName') || ''),
      customerEmail: String(fd.get('customerEmail') || ''),
      lines: [
        {
          description: String(fd.get('description') || ''),
          quantity: Number(fd.get('quantity') || 1),
          unitPriceCents: Math.round(Number(fd.get('unitPrice') || 0) * 100),
          taxRateBps: Math.round(Number(fd.get('taxRatePct') || 0) * 100),
        },
      ],
    });
  });

  container.querySelectorAll('[data-convert-quote]').forEach((el) => {
    el.addEventListener('click', () => {
      handlers.onConvertQuote(el.getAttribute('data-convert-quote'));
    });
  });

  container.querySelectorAll('[data-issue-receipt]').forEach((el) => {
    el.addEventListener('click', () => {
      handlers.onIssueReceiptForQuote(el.getAttribute('data-issue-receipt'));
    });
  });

  container.querySelectorAll('[data-print-receipt]').forEach((el) => {
    el.addEventListener('click', () => {
      handlers.onPrintReceipt(el.getAttribute('data-print-receipt'));
    });
  });
}

export function renderTicketsTasksView(container, data, handlers) {
  const tickets = data.tickets || [];
  const tasks = data.tasks || [];

  const ticketRows = tickets
    .map(
      (t) => `
    <tr>
      <td><strong>${escapeHtml(t.ticketNumber)}</strong></td>
      <td>${escapeHtml(t.subject)}</td>
      <td>${escapeHtml(t.customerName)}</td>
      <td><span class="badge">${escapeHtml(t.priority)}</span></td>
      <td>
        <select data-ticket-status="${escapeHtml(t.id)}">
          ${['OPEN', 'IN_PROGRESS', 'WAITING', 'RESOLVED', 'CLOSED']
            .map((s) => `<option value="${s}" ${s === t.status ? 'selected' : ''}>${s}</option>`)
            .join('')}
        </select>
      </td>
    </tr>`,
    )
    .join('');

  const taskRows = tasks
    .map(
      (t) => `
    <tr>
      <td>${escapeHtml(t.title)}</td>
      <td>${escapeHtml(t.dueDate || '—')}</td>
      <td><span class="badge">${escapeHtml(t.priority)}</span></td>
      <td>
        <select data-task-status="${escapeHtml(t.id)}">
          ${['TODO', 'IN_PROGRESS', 'DONE']
            .map((s) => `<option value="${s}" ${s === t.status ? 'selected' : ''}>${s}</option>`)
            .join('')}
        </select>
      </td>
    </tr>`,
    )
    .join('');

  container.innerHTML = `
    <section class="panel">
      <div class="panel-header">
        <div>
          <h2>Support Tickets</h2>
          <p class="muted">Track customer billing and accounting inquiries.</p>
        </div>
        <div class="panel-actions">
          <a class="btn-secondary" href="/api/crm/tickets/export" download="crm_tickets.csv">Export Tickets CSV</a>
        </div>
      </div>
      <form id="crm-ticket-form" class="inline-form">
        <input name="subject" placeholder="Ticket subject" required />
        <input name="customerName" placeholder="Customer name" required />
        <select name="priority">
          <option value="LOW">LOW</option>
          <option value="MEDIUM" selected>MEDIUM</option>
          <option value="HIGH">HIGH</option>
          <option value="URGENT">URGENT</option>
        </select>
        <button class="btn-primary" type="submit">Create Ticket</button>
      </form>
      <table class="data-table">
        <thead><tr><th>Ticket #</th><th>Subject</th><th>Customer</th><th>Priority</th><th>Status</th></tr></thead>
        <tbody>${ticketRows || '<tr><td colspan="5" class="muted">No tickets yet.</td></tr>'}</tbody>
      </table>
    </section>

    <section class="panel">
      <div class="panel-header">
        <div>
          <h2>Team Tasks</h2>
          <p class="muted">Assign follow-ups, month-end close tasks, and reminders.</p>
        </div>
        <div class="panel-actions">
          <a class="btn-secondary" href="/api/crm/tasks/export" download="crm_tasks.csv">Export Tasks CSV</a>
        </div>
      </div>
      <form id="crm-task-form" class="inline-form">
        <input name="title" placeholder="Task title" required />
        <input name="dueDate" type="date" />
        <select name="priority">
          <option value="LOW">LOW</option>
          <option value="MEDIUM" selected>MEDIUM</option>
          <option value="HIGH">HIGH</option>
        </select>
        <button class="btn-primary" type="submit">Add Task</button>
      </form>
      <table class="data-table">
        <thead><tr><th>Task</th><th>Due Date</th><th>Priority</th><th>Status</th></tr></thead>
        <tbody>${taskRows || '<tr><td colspan="4" class="muted">No tasks yet.</td></tr>'}</tbody>
      </table>
    </section>
  `;

  container.querySelector('#crm-ticket-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    handlers.onCreateTicket({
      subject: String(fd.get('subject') || ''),
      customerName: String(fd.get('customerName') || ''),
      priority: String(fd.get('priority') || 'MEDIUM'),
    });
  });

  container.querySelector('#crm-task-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    handlers.onCreateTask({
      title: String(fd.get('title') || ''),
      dueDate: String(fd.get('dueDate') || ''),
      priority: String(fd.get('priority') || 'MEDIUM'),
    });
  });

  container.querySelectorAll('[data-ticket-status]').forEach((el) => {
    el.addEventListener('change', (e) => {
      handlers.onUpdateTicketStatus(el.getAttribute('data-ticket-status'), e.target.value);
    });
  });

  container.querySelectorAll('[data-task-status]').forEach((el) => {
    el.addEventListener('change', (e) => {
      handlers.onUpdateTaskStatus(el.getAttribute('data-task-status'), e.target.value);
    });
  });
}
