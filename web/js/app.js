import { renderAccrualsPanel } from './accruals_views.js';
import { requestJson } from './api.js';
import { renderAssetsPanel } from './assets_views.js';
import { renderLoginScreen, renderUsersPanel } from './auth_views.js';
import { renderBackupPanel } from './backup_views.js';
import { renderAnomalyPanel } from './anomaly_views.js';
import { renderBudgetsPanel } from './budget_views.js';
import { initCommandPalette } from './command_palette.js';
import { renderCostCentersPanel } from './costcenter_views.js';
import { renderRecurringBillingView } from './crm_extended_views.js';
import { renderTicketsTasksView } from './crm_views.js';
import { renderCrudWorkspace } from './crud_views.js';
import { renderFxPanel } from './fx_views.js';
import { renderGstPanel } from './gst_views.js';
import { renderInventoryPanel } from './inventory_views.js';
import { renderPayrollPanel } from './payroll_views.js';
import { renderProcurementPanel } from './procurement_views.js';
import { renderReconcilePanel } from './reconcile_views.js';
import { openPrintableReceiptModal } from './reports_print.js';
import { APP_ROUTES, ROUTE_GROUPS } from './routes.js';
import { renderSchedulerPanel } from './scheduler_views.js';
import { renderSettingsPanel } from './settings_views.js';
import { renderSetupWizard } from './setup_wizard.js';
import { renderSyncPanel } from './sync_views.js';
import { renderTdsPanel } from './tds_views.js';
import { renderTemplateEditorPanel } from './template_editor.js';
import { escapeHtml, formatMoney } from './utils.js';
import { renderJournalsView } from './views.js';
import { renderDataTable } from './ui/data_table.js';
import { renderFormField, validateFormFields } from './ui/form_kit.js';
import { openConfirm, openDrawer, openModal } from './ui/modal.js';
import { renderSkeleton, renderTabs } from './ui/widgets.js';
import { renderDocumentTimeline } from './views/document_timeline.js';
import { renderHelpDrawerContent } from './views/help_panel.js';
import { renderImportWizardPanel } from './views/import_wizard.js';
import { renderNotificationsPanel } from './views/notifications_center.js';
import { renderOnboardingChecklist } from './views/onboarding_checklist.js';
import { renderReportCenterPanel } from './views/report_center.js';
import { renderAccountingDepthPanel } from './views/accounting_depth_views.js';
import { renderIntegrationsPanel } from './views/integrations_views.js';
import { loadLocale } from './i18n.js';

const state = {
  section: 'overview',
  health: null,
  user: null,
  permissions: null,
};

const RING_CIRCUMFERENCE = 2 * Math.PI * 15; // 94.2477

async function apiFetch(url, options = {}) {
  return requestJson(url, options);
}

function showToast(message, type = 'success') {
  const el = document.getElementById('toastBanner');
  if (!el) return;
  el.textContent = message;
  el.className = `toast-banner ${type}`;
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => {
    el.className = 'toast-banner hidden';
  }, 4000);
}

function updateProgressRing(percent) {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  const label = document.getElementById('cashflowRingValue');
  if (label) {
    label.textContent = `${clamped}%`;
  }
}

async function refreshHeaderStatus() {
  const pill = document.getElementById('livePulsePill');
  const text = document.getElementById('liveStatusText');
  try {
    const health = await apiFetch('/api/health');
    state.health = health;
    if (pill) pill.classList.remove('offline');
    if (text) {
      text.textContent = health.auditValid
        ? `Live · ${health.auditEvents ?? 0} audit events`
        : 'Live · Audit alert';
    }

    const bs = await apiFetch('/api/statements/balance-sheet').catch(() => null);
    if (bs && typeof bs.balanced === 'boolean') {
      updateProgressRing(bs.balanced ? 92 : 45);
    } else {
      updateProgressRing(health.auditValid ? 85 : 50);
    }
  } catch {
    if (pill) pill.classList.add('offline');
    if (text) text.textContent = 'Offline';
    updateProgressRing(0);
  }
}

async function renderOverview(main) {
  const [accountsRes, journalsRes, bsRes, pnlRes] = await Promise.all([
    apiFetch('/api/accounts').catch(() => ({ accounts: [] })),
    apiFetch('/api/journals?limit=15').catch(() => ({ entries: [] })),
    apiFetch('/api/statements/balance-sheet').catch(() => ({})),
    apiFetch('/api/statements/pnl').catch(() => ({})),
  ]);

  const accounts = accountsRes.accounts || [];
  const entries = journalsRes.entries || [];
  const totalAssets = bsRes.totalAssetsMinor ?? 0;
  const netIncome = pnlRes.netIncomeMinor ?? 0;

  main.innerHTML = `
    <section class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-label">Chart of Accounts</div>
        <div class="kpi-value">${accounts.length}</div>
        <div class="kpi-sub">Active ledger accounts</div>
      </div>
      <div class="kpi-card accent-green">
        <div class="kpi-label">Total Assets</div>
        <div class="kpi-value">${escapeHtml(formatMoney(totalAssets))}</div>
        <div class="kpi-sub">Balance sheet position</div>
      </div>
      <div class="kpi-card ${netIncome >= 0 ? 'accent-green' : 'accent-red'}">
        <div class="kpi-label">Net Income</div>
        <div class="kpi-value">${escapeHtml(formatMoney(netIncome))}</div>
        <div class="kpi-sub">Profit &amp; loss summary</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Recent Journals</div>
        <div class="kpi-value">${entries.length}</div>
        <div class="kpi-sub">Latest posted entries</div>
      </div>
    </section>

    <section class="grid-2">
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">Accounts</h2>
          <span class="badge blue">${accounts.length} total</span>
        </div>
        ${accounts.length === 0
          ? '<div class="empty-state">No accounts found. Workspace is clean.</div>'
          : `<div class="table-wrap"><table>
              <thead><tr><th>Code</th><th>Name</th><th>Type</th><th>Currency</th></tr></thead>
              <tbody>
                ${accounts.slice(0, 10).map((a) => `
                  <tr>
                    <td><strong>${escapeHtml(a.code || a.id)}</strong></td>
                    <td>${escapeHtml(a.name)}</td>
                    <td><span class="badge">${escapeHtml(a.type)}</span></td>
                    <td>${escapeHtml(a.currency || 'INR')}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table></div>`}
      </div>

      <div class="card">
        <div class="card-header">
          <h2 class="card-title">Recent Journal Entries</h2>
          <span class="badge">${entries.length} shown</span>
        </div>
        ${entries.length === 0
          ? '<div class="empty-state">No journal entries posted yet.</div>'
          : `<div class="table-wrap"><table>
              <thead><tr><th>Date</th><th>Description</th><th>Status</th></tr></thead>
              <tbody>
                ${entries.slice(0, 10).map((e) => `
                  <tr>
                    <td>${escapeHtml(e.entryDate || e.createdAt || '')}</td>
                    <td>${escapeHtml(e.description || e.reference || e.id)}</td>
                    <td><span class="badge ${e.reversedByEntryId ? 'red' : 'green'}">${e.reversedByEntryId ? 'Reversed' : 'Posted'}</span></td>
                  </tr>
                `).join('')}
              </tbody>
            </table></div>`}
      </div>
    </section>
  `;
}

async function renderCustomers(main) {
  const [contactsRes, leadsRes] = await Promise.all([
    apiFetch('/api/crud/contacts').catch(() => ({ contacts: [], items: [] })),
    apiFetch('/api/crm/leads').catch(() => ({ leads: [] })),
  ]);

  const contacts = contactsRes.contacts || contactsRes.items || [];
  const leads = leadsRes.leads || [];

  main.innerHTML = `
    <section class="grid-2">
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">Add Lead</h2>
        </div>
        <form id="leadForm">
          <div class="form-grid">
            <div class="field">
              <label for="leadName">Name</label>
              <input id="leadName" name="name" required placeholder="Acme Corp" />
            </div>
            <div class="field">
              <label for="leadEmail">Email</label>
              <input id="leadEmail" name="email" type="email" placeholder="finance@acme.test" />
            </div>
            <div class="field">
              <label for="leadValue">Est. Value (minor)</label>
              <input id="leadValue" name="estimatedValueMinor" type="number" value="50000" min="0" />
            </div>
          </div>
          <button type="submit" class="btn btn-primary">Create Lead</button>
        </form>
      </div>

      <div class="card">
        <div class="card-header">
          <h2 class="card-title">Contacts</h2>
          <span class="badge blue">${contacts.length}</span>
        </div>
        ${contacts.length === 0
          ? '<div class="empty-state">No contacts recorded.</div>'
          : `<div class="table-wrap"><table>
              <thead><tr><th>Name</th><th>Email</th><th>Type</th></tr></thead>
              <tbody>
                ${contacts.slice(0, 12).map((c) => `
                  <tr>
                    <td><strong>${escapeHtml(c.name)}</strong></td>
                    <td>${escapeHtml(c.email || '-')}</td>
                    <td><span class="badge">${escapeHtml(c.type || 'CONTACT')}</span></td>
                  </tr>
                `).join('')}
              </tbody>
            </table></div>`}
      </div>
    </section>

    <section class="card">
      <div class="card-header">
        <h2 class="card-title">CRM Pipeline Leads</h2>
        <span class="badge">${leads.length} total</span>
      </div>
      ${leads.length === 0
        ? '<div class="empty-state">No leads in pipeline.</div>'
        : `<div class="table-wrap"><table>
            <thead><tr><th>Name</th><th>Email</th><th>Stage</th><th>Est. Value</th></tr></thead>
            <tbody>
              ${leads.map((l) => `
                <tr>
                  <td><strong>${escapeHtml(l.name || l.title)}</strong></td>
                  <td>${escapeHtml(l.email || '-')}</td>
                  <td><span class="badge blue">${escapeHtml(l.stage || 'NEW')}</span></td>
                  <td>${escapeHtml(formatMoney(l.estimatedValueMinor ?? 0))}</td>
                </tr>
              `).join('')}
            </tbody>
          </table></div>`}
    </section>
  `;

  const leadForm = document.getElementById('leadForm');
  if (leadForm) {
    leadForm.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const fd = new FormData(leadForm);
      try {
        await apiFetch('/api/crm/leads', {
          method: 'POST',
          body: JSON.stringify({
            name: fd.get('name'),
            email: fd.get('email'),
            estimatedValueMinor: Number(fd.get('estimatedValueMinor') || 0),
          }),
        });
        showToast('Lead created.');
        await renderSection();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  }
}

async function renderQuotes(main) {
  const [quotesRes, invoicesRes] = await Promise.all([
    apiFetch('/api/crm/quotes').catch(() => ({ quotes: [] })),
    apiFetch('/api/tax/invoices').catch(() => ({ invoices: [] })),
  ]);

  const quotes = quotesRes.quotes || [];
  const invoices = invoicesRes.invoices || [];

  main.innerHTML = `
    <section class="grid-2">
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">Quotes</h2>
          <span class="badge blue">${quotes.length}</span>
        </div>
        ${quotes.length === 0
          ? '<div class="empty-state">No quotes created yet.</div>'
          : `<div class="table-wrap"><table>
              <thead><tr><th>Quote #</th><th>Customer</th><th>Status</th><th>Total</th></tr></thead>
              <tbody>
                ${quotes.map((q) => `
                  <tr>
                    <td><strong>${escapeHtml(q.quoteNumber || q.id)}</strong></td>
                    <td>${escapeHtml(q.customerName || q.customerId || '-')}</td>
                    <td><span class="badge">${escapeHtml(q.status || 'DRAFT')}</span></td>
                    <td>${escapeHtml(formatMoney(q.totalMinor ?? 0, q.currency))}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table></div>`}
      </div>

      <div class="card">
        <div class="card-header">
          <h2 class="card-title">Tax Invoices</h2>
          <span class="badge green">${invoices.length}</span>
        </div>
        ${invoices.length === 0
          ? '<div class="empty-state">No tax invoices recorded.</div>'
          : `<div class="table-wrap"><table>
              <thead><tr><th>Invoice #</th><th>Direction</th><th>Total</th><th>Tax</th></tr></thead>
              <tbody>
                ${invoices.map((inv) => `
                  <tr>
                    <td><strong>${escapeHtml(inv.invoiceNumber || inv.id)}</strong></td>
                    <td><span class="badge">${escapeHtml(inv.direction || 'OUTBOUND')}</span></td>
                    <td>${escapeHtml(formatMoney(inv.totalMinor ?? 0, inv.currency))}</td>
                    <td>${escapeHtml(formatMoney(inv.taxTotalMinor ?? 0, inv.currency))}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table></div>`}
      </div>
    </section>
  `;
}

async function renderExpenses(main) {
  const [expensesRes, billsRes] = await Promise.all([
    apiFetch('/api/crm-ext/expenses').catch(() => ({ expenses: [] })),
    apiFetch('/api/crm-ext/bills').catch(() => ({ bills: [] })),
  ]);

  const expenses = expensesRes.expenses || [];
  const bills = billsRes.bills || [];

  main.innerHTML = `
    <section class="grid-2">
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">Expense Claims</h2>
          <span class="badge">${expenses.length}</span>
        </div>
        ${expenses.length === 0
          ? '<div class="empty-state">No expense claims submitted.</div>'
          : `<div class="table-wrap"><table>
              <thead><tr><th>Description</th><th>Status</th><th>Amount</th></tr></thead>
              <tbody>
                ${expenses.map((e) => `
                  <tr>
                    <td><strong>${escapeHtml(e.description || e.category || e.id)}</strong></td>
                    <td><span class="badge">${escapeHtml(e.status || 'SUBMITTED')}</span></td>
                    <td>${escapeHtml(formatMoney(e.amountMinor ?? 0, e.currency))}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table></div>`}
      </div>

      <div class="card">
        <div class="card-header">
          <h2 class="card-title">Vendor Bills (AP)</h2>
          <span class="badge red">${bills.length}</span>
        </div>
        ${bills.length === 0
          ? '<div class="empty-state">No vendor bills recorded.</div>'
          : `<div class="table-wrap"><table>
              <thead><tr><th>Vendor</th><th>Due Date</th><th>Status</th><th>Amount</th></tr></thead>
              <tbody>
                ${bills.map((b) => `
                  <tr>
                    <td><strong>${escapeHtml(b.vendorName || b.billNumber || b.id)}</strong></td>
                    <td>${escapeHtml(b.dueDate || '-')}</td>
                    <td><span class="badge">${escapeHtml(b.status || 'OPEN')}</span></td>
                    <td>${escapeHtml(formatMoney(b.totalMinor ?? b.amountMinor ?? 0, b.currency))}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table></div>`}
      </div>
    </section>
  `;
}

async function renderReports(main) {
  const [tbRes, pnlRes, bsRes, healthRes] = await Promise.all([
    apiFetch('/api/statements/trial-balance').catch(() => ({ rows: [] })),
    apiFetch('/api/statements/pnl').catch(() => ({})),
    apiFetch('/api/statements/balance-sheet').catch(() => ({})),
    apiFetch('/api/health').catch(() => ({})),
  ]);

  const rows = tbRes.rows || [];

  main.innerHTML = `
    <section class="kpi-grid">
      <div class="kpi-card accent-green">
        <div class="kpi-label">Audit Chain</div>
        <div class="kpi-value">${healthRes.auditValid ? 'Verified' : 'Attention'}</div>
        <div class="kpi-sub">${healthRes.auditEvents ?? 0} anchored events</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Balance Sheet</div>
        <div class="kpi-value">${bsRes.balanced ? 'Balanced' : 'Unbalanced'}</div>
        <div class="kpi-sub">Assets: ${escapeHtml(formatMoney(bsRes.totalAssetsMinor ?? 0))}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">P&amp;L Revenue</div>
        <div class="kpi-value">${escapeHtml(formatMoney(pnlRes.totalRevenueMinor ?? 0))}</div>
        <div class="kpi-sub">Expenses: ${escapeHtml(formatMoney(pnlRes.totalExpenseMinor ?? 0))}</div>
      </div>
    </section>

    <section class="card">
      <div class="card-header">
        <h2 class="card-title">Trial Balance</h2>
        <span class="badge blue">${rows.length} accounts</span>
      </div>
      ${rows.length === 0
        ? '<div class="empty-state">No trial balance rows available.</div>'
        : `<div class="table-wrap"><table>
            <thead><tr><th>Account</th><th>Type</th><th>Debit</th><th>Credit</th></tr></thead>
            <tbody>
              ${rows.map((r) => `
                <tr>
                  <td><strong>${escapeHtml(r.accountName || r.accountId)}</strong></td>
                  <td><span class="badge">${escapeHtml(r.accountType || '')}</span></td>
                  <td>${escapeHtml(formatMoney(r.debitMinor ?? 0))}</td>
                  <td>${escapeHtml(formatMoney(r.creditMinor ?? 0))}</td>
                </tr>
              `).join('')}
            </tbody>
          </table></div>`}
    </section>
  `;
}

async function renderSection() {
  const main = document.getElementById('workspaceMain');
  if (!main) return;
  main.innerHTML = '<div class="loading-state">Loading...</div>';

  try {
    if (state.section === 'overview') await renderOverview(main);
    else if (state.section === 'journals') {
      const [accRes, jRes] = await Promise.all([apiFetch('/api/accounts'), apiFetch('/api/journals?limit=50')]);
      main.innerHTML = renderJournalsView({ accounts: accRes.accounts ?? [], journals: jRes.entries ?? [] });
    }
    else if (state.section === 'import') await renderImportWizardPanel(main, { api: apiFetch, toast: showToast });
    else if (state.section === 'notifications') await renderNotificationsPanel(main, { api: apiFetch, toast: showToast });
    else if (state.section === 'customers') await renderCustomers(main);
    else if (state.section === 'quotes') await renderQuotes(main);
    else if (state.section === 'subscriptions') {
      const data = await apiFetch('/api/crm-ext/subscriptions');
      renderRecurringBillingView(main, { subscriptions: data.subscriptions ?? [], subscriptionMetrics: data.metrics ?? {} }, {
        onCreateSub: async (body) => { await apiFetch('/api/crm-ext/subscriptions', { method: 'POST', body: JSON.stringify(body) }); await renderSection(); },
        onRunBilling: async () => { await apiFetch('/api/crm-ext/subscriptions/run-due', { method: 'POST', body: '{}' }); await renderSection(); },
      });
    }
    else if (state.section === 'tickets') {
      const [ticketsRes, tasksRes] = await Promise.all([apiFetch('/api/crm/tickets'), apiFetch('/api/crm/tasks')]);
      renderTicketsTasksView(main, { tickets: ticketsRes.tickets ?? [], tasks: tasksRes.tasks ?? [] }, {
        onCreateTicket: async (body) => { await apiFetch('/api/crm/tickets', { method: 'POST', body: JSON.stringify(body) }); await renderSection(); },
        onCreateTask: async (body) => { await apiFetch('/api/crm/tasks', { method: 'POST', body: JSON.stringify(body) }); await renderSection(); },
      });
    }
    else if (state.section === 'expenses') await renderExpenses(main);
    else if (state.section === 'reports') await renderReports(main);
    else if (state.section === 'report-center') await renderReportCenterPanel(main, { api: apiFetch, toast: showToast });
    else if (state.section === 'budgets') await renderBudgetsPanel(main, { api: apiFetch, toast: showToast });
    else if (state.section === 'assets') await renderAssetsPanel(main, { api: apiFetch, toast: showToast });
    else if (state.section === 'reconcile') await renderReconcilePanel(main, { api: apiFetch });
    else if (state.section === 'fx') await renderFxPanel(main, { api: apiFetch });
    else if (state.section === 'accruals') await renderAccrualsPanel(main, { api: apiFetch });
    else if (state.section === 'depth') await renderAccountingDepthPanel(main, { api: apiFetch, toast: showToast });
    else if (state.section === 'sync') await renderSyncPanel(main, { api: apiFetch, toast: showToast });
    else if (state.section === 'integrations') await renderIntegrationsPanel(main, { api: apiFetch, toast: showToast });
    else if (state.section === 'gst') await renderGstPanel(main, { api: apiFetch, toast: showToast });
    else if (state.section === 'tds') await renderTdsPanel(main, { api: apiFetch });
    else if (state.section === 'costcenters') await renderCostCentersPanel(main, { api: apiFetch, toast: showToast });
    else if (state.section === 'templates') await renderTemplateEditorPanel(main, { api: apiFetch, toast: showToast });
    else if (state.section === 'inventory') await renderInventoryPanel(main, { api: apiFetch });
    else if (state.section === 'procurement') await renderProcurementPanel(main, { api: apiFetch });
    else if (state.section === 'payroll') await renderPayrollPanel(main, { api: apiFetch });
    else if (state.section === 'scheduler') await renderSchedulerPanel(main, { api: apiFetch, toast: showToast });
    else if (state.section === 'anomalies') await renderAnomalyPanel(main, { api: apiFetch, toast: showToast });
    else if (state.section === 'settings') {
      await renderSettingsPanel(main, {
        api: apiFetch,
        toast: showToast,
        onCleared: () => window.location.reload(),
      });
    } else if (state.section === 'users') {
      await renderUsersPanel(main, { api: apiFetch, toast: showToast });
    } else if (state.section === 'backup') {
      await renderBackupPanel(main, { api: apiFetch, toast: showToast });
    } else if (state.section === 'crud') {
      const entityKey = 'accounts';
      const data = await apiFetch(`/api/crud/${entityKey}`);
      renderCrudWorkspace(main, entityKey, data.items ?? data.accounts ?? [], null, {
        onSelectEntity: async (nextKey) => {
          const d = await apiFetch(`/api/crud/${nextKey}`);
          renderCrudWorkspace(main, nextKey, d.items ?? [], null, {});
        },
        onSubmit: async (k, payload) => {
          await apiFetch(`/api/crud/${k}`, { method: 'POST', body: JSON.stringify(payload) });
          await renderSection();
        },
        onDelete: async (k, id) => {
          await apiFetch(`/api/crud/${k}/${encodeURIComponent(id)}`, { method: 'DELETE' });
          await renderSection();
        },
      });
    } else {
      main.innerHTML = `<div class="empty-state">Page not found: ${escapeHtml(state.section)}</div>`;
    }
  } catch (err) {
    main.innerHTML = `<div class="empty-state">Failed to load section: ${escapeHtml(err.message)}</div>`;
  }
}

function setActiveTab(section) {
  document.querySelectorAll('.nav-tab').forEach((b) => {
    const active = b.getAttribute('data-section') === section;
    b.classList.toggle('active', active);
    if (active) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });
  const route = APP_ROUTES.find((r) => r.path === section);
  const titleEl = document.getElementById('pageTitle');
  const bcEl = document.getElementById('breadcrumb');
  if (titleEl) titleEl.textContent = route ? route.title : 'Not Found';
  if (bcEl) bcEl.textContent = route ? `${route.group} / ${route.title}` : `LedgerCore / ${section}`;
}

function renderSidebar() {
  const nav = document.getElementById('sidebarNav');
  if (!nav) return;
  const collapsed = JSON.parse(localStorage.getItem('lc_collapsed_groups') || '{}');
  nav.innerHTML = ROUTE_GROUPS.map((group) => {
    const items = APP_ROUTES.filter((r) => {
      if (r.group !== group) return false;
      if (r.perm && state.permissions && !state.permissions[r.perm]?.read) return false;
      return true;
    });
    if (items.length === 0) return '';
    const isCollapsed = Boolean(collapsed[group]);
    return `
      <div class="nav-group">
        <button type="button" class="nav-group-btn" data-group="${escapeHtml(group)}">
          <span>${escapeHtml(group)}</span>
          <span>${isCollapsed ? '+' : '-'}</span>
        </button>
        <div class="nav-group-items" ${isCollapsed ? 'hidden' : ''}>
          ${items.map((r) => `<button type="button" class="nav-tab" data-section="${escapeHtml(r.path)}"><span>${escapeHtml(r.title)}</span></button>`).join('')}
        </div>
      </div>`;
  }).join('');

  nav.querySelectorAll('.nav-group-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const grp = btn.getAttribute('data-group');
      const itemsEl = btn.nextElementSibling;
      if (!grp || !itemsEl) return;
      const nextHidden = !itemsEl.hidden;
      itemsEl.hidden = nextHidden;
      collapsed[grp] = nextHidden;
      localStorage.setItem('lc_collapsed_groups', JSON.stringify(collapsed));
    });
  });

  document.getElementById('sidebarToggleBtn')?.addEventListener('click', () => {
    document.getElementById('appSidebar')?.classList.toggle('open');
  });
}

function initNavigation() {
  renderSidebar();
  const initial = window.location.hash.replace(/^#\/?/, '').trim();
  if (initial) {
    state.section = initial;
  }
  setActiveTab(state.section);

  window.addEventListener('hashchange', () => {
    const next = window.location.hash.replace(/^#\/?/, '').trim() || 'overview';
    if (next !== state.section) {
      state.section = next;
      setActiveTab(next);
      void renderSection();
    }
  });

  document.getElementById('sidebarNav')?.addEventListener('click', (e) => {
    const btn = e.target.closest('.nav-tab[data-section]');
    if (!btn) return;
    const target = btn.getAttribute('data-section');
    if (!target || target === state.section) return;
    state.section = target;
    window.location.hash = `#/${target}`;
    setActiveTab(target);
    document.getElementById('appSidebar')?.classList.remove('open');
    void renderSection();
  });
}

async function bootstrap() {
  const main = document.getElementById('workspaceMain');
  try {
    const setup = await apiFetch('/api/setup/status');
    if (setup.setupRequired) {
      renderSetupWizard(main, {
        api: apiFetch,
        toast: showToast,
        onComplete: () => bootstrap(),
      });
      return;
    }

    if (setup.authenticated === false) {
      renderLoginScreen(main, {
        api: apiFetch,
        onSuccess: () => bootstrap(),
      });
      return;
    }

    try {
      const me = await apiFetch('/api/auth/me');
      state.user = me.user;
      state.permissions = me.permissions;
    } catch {
      renderLoginScreen(main, {
        api: apiFetch,
        onSuccess: () => bootstrap(),
      });
      return;
    }

    const badge = document.getElementById('currentUserBadge');
    if (badge && state.user) {
      badge.textContent = `${state.user.fullName} (${state.user.role})`;
    }
    const logoutBtn = document.getElementById('logoutBtn');
    if (logoutBtn) {
      logoutBtn.hidden = false;
      logoutBtn.onclick = async () => {
        await apiFetch('/api/auth/logout', { method: 'POST', body: '{}' });
        window.location.reload();
      };
    }

    document.querySelectorAll('.nav-tab[data-perm]').forEach((tab) => {
      const perm = tab.getAttribute('data-perm');
      if (perm && state.permissions && !state.permissions[perm]?.read) {
        tab.hidden = true;
      } else {
        tab.hidden = false;
      }
    });

    initNavigation();
    initCommandPalette({
      onNavigate: (sec) => {
        state.section = sec;
        window.location.hash = `#/${sec}`;
        setActiveTab(sec);
        void renderSection();
      },
    });
    await refreshHeaderStatus();
    await renderSection();
  } catch (err) {
    if (main) main.innerHTML = `<div class="panel">Error: ${escapeHtml(err.message)}</div>`;
  }
}

document.addEventListener('DOMContentLoaded', () => {
  void bootstrap();
});
