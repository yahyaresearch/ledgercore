import { api } from './api.js';
import {
  renderDunningAuditView, renderFxAccrualsView, renderJournalsView,
  renderReconcileView, renderStatementsView, renderTaxView,
} from './views.js';

const VIEW_TITLES = {
  statements: 'Financial Statements & Trial Balance',
  journals: 'Double-Column Journal Entry Builder',
  tax: 'GST / TDS Compliance & Input Tax Credit',
  reconcile: 'Bank Statement CSV Reconciler',
  'fx-accruals': 'Multi-Currency FX & Accrual Schedules',
  'dunning-audit': 'AR Dunning Escalation & Audit Chain',
};

const state = {
  activeView: 'statements', accounts: [], journals: [], pnl: null, balanceSheet: null, cashFlow: null,
  trialBalance: null, taxCalcResult: null, itcCredits: [], bankTransactions: [], fxRates: [],
  accruals: [], dunningCases: [], auditReport: null, auditEvents: [],
  journalDraft: { debits: [{ accountId: '', amountMinor: 10000 }], credits: [{ accountId: '', amountMinor: 10000 }] },
};

function showToast(message, kind = 'ok') {
  const el = document.getElementById('toast-banner');
  el.textContent = message;
  el.className = `toast ${kind}`;
  setTimeout(() => { el.className = 'toast hidden'; }, 4500);
}

function renderActiveView() {
  const container = document.getElementById(`view-${state.activeView}`);
  if (!container) return;
  if (state.activeView === 'statements') container.innerHTML = renderStatementsView(state);
  else if (state.activeView === 'journals') { container.innerHTML = renderJournalsView(state); bindJournalHandlers(); }
  else if (state.activeView === 'tax') { container.innerHTML = renderTaxView(state); bindTaxHandlers(); }
  else if (state.activeView === 'reconcile') { container.innerHTML = renderReconcileView(state); bindReconcileHandlers(); }
  else if (state.activeView === 'fx-accruals') { container.innerHTML = renderFxAccrualsView(state); bindFxAccrualHandlers(); }
  else if (state.activeView === 'dunning-audit') { container.innerHTML = renderDunningAuditView(state); bindDunningHandlers(); }
}

function updateGlobalIndicators() {
  const pill = document.getElementById('sidebar-audit-pill');
  const hashEl = document.getElementById('sidebar-hash-preview');
  const bsBadge = document.getElementById('top-bs-badge');
  if (state.auditReport) {
    pill.className = `audit-pill ${state.auditReport.valid ? 'valid' : 'invalid'}`;
    pill.innerHTML = `<span class="dot"></span><span>Audit Chain: ${state.auditReport.valid ? 'Verified' : 'Fault'} (${state.auditReport.totalEvents})</span>`;
    hashEl.textContent = `SHA-256 ${state.auditReport.latestChainHash.slice(0, 20)}…`;
  }
  if (state.balanceSheet) {
    bsBadge.className = `badge-invariant ${state.balanceSheet.isBalanced ? 'ok' : 'err'}`;
    bsBadge.textContent = state.balanceSheet.isBalanced ? 'Balance Sheet: Assets === Liab + Equity' : 'Balance Sheet: Out of Balance';
  }
}

async function refreshAllData() {
  const [accRes, jRes, pnl, bs, cf, tb, itcRes, bankRes, fxRes, accrRes, dunRes, auditReport, auditEv] = await Promise.all([
    api.getAccounts(), api.getJournals(), api.getPnl(), api.getBalanceSheet(), api.getCashFlow(),
    api.getTrialBalance(), api.getItcCredits(), api.getBankTransactions(), api.getFxRates(),
    api.getAccruals(), api.getDunning(), api.verifyAudit(), api.getAuditEvents(),
  ]);
  state.accounts = accRes.accounts || []; state.journals = jRes.entries || [];
  state.pnl = pnl; state.balanceSheet = bs; state.cashFlow = cf; state.trialBalance = tb;
  state.itcCredits = itcRes.itcCredits || []; state.bankTransactions = bankRes.transactions || [];
  state.fxRates = fxRes.rates || []; state.accruals = accrRes.schedules || [];
  state.dunningCases = dunRes.cases || []; state.auditReport = auditReport; state.auditEvents = auditEv.events || [];

  const inrAccounts = state.accounts.filter((a) => a.currency === 'INR' && a.isActive);
  if (inrAccounts.length >= 2) {
    if (!state.journalDraft.debits[0].accountId) state.journalDraft.debits[0].accountId = inrAccounts[0].id;
    if (!state.journalDraft.credits[0].accountId) state.journalDraft.credits[0].accountId = inrAccounts[inrAccounts.length - 1].id;
  }
  updateGlobalIndicators();
  renderActiveView();
}

function switchView(viewName) {
  state.activeView = viewName;
  document.getElementById('page-title').textContent = VIEW_TITLES[viewName] || 'ledgercore';
  document.querySelectorAll('.view-panel').forEach((p) => p.classList.remove('active'));
  document.getElementById(`view-${viewName}`)?.classList.add('active');
  document.querySelectorAll('[data-view]').forEach((btn) => btn.classList.toggle('active', btn.dataset.view === viewName));
  renderActiveView();
}

function bindJournalHandlers() {
  const defaultAccId = state.accounts.find((a) => a.currency === 'INR')?.id || '';
  document.getElementById('btn-add-debit')?.addEventListener('click', () => { state.journalDraft.debits.push({ accountId: defaultAccId, amountMinor: 1000 }); renderActiveView(); });
  document.getElementById('btn-add-credit')?.addEventListener('click', () => { state.journalDraft.credits.push({ accountId: defaultAccId, amountMinor: 1000 }); renderActiveView(); });
  document.querySelectorAll('.jl-account').forEach((el) => el.addEventListener('change', (ev) => {
    const t = ev.currentTarget;
    (t.dataset.side === 'DEBIT' ? state.journalDraft.debits : state.journalDraft.credits)[Number(t.dataset.idx)].accountId = t.value;
  }));
  document.querySelectorAll('.jl-amount').forEach((el) => el.addEventListener('input', (ev) => {
    const t = ev.currentTarget;
    (t.dataset.side === 'DEBIT' ? state.journalDraft.debits : state.journalDraft.credits)[Number(t.dataset.idx)].amountMinor = Number(t.value || 0);
  }));
  document.querySelectorAll('.jl-remove').forEach((el) => el.addEventListener('click', (ev) => {
    const t = ev.currentTarget;
    const list = t.dataset.side === 'DEBIT' ? state.journalDraft.debits : state.journalDraft.credits;
    if (list.length > 1) { list.splice(Number(t.dataset.idx), 1); renderActiveView(); }
  }));
  document.getElementById('form-post-journal')?.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const fd = new FormData(ev.currentTarget);
    try {
      await api.postJournal({
        entryDate: fd.get('entryDate'), reference: fd.get('reference'), description: fd.get('description'), currency: 'INR',
        lines: [
          ...state.journalDraft.debits.map((d) => ({ accountId: d.accountId, side: 'DEBIT', amountMinor: Number(d.amountMinor) })),
          ...state.journalDraft.credits.map((c) => ({ accountId: c.accountId, side: 'CREDIT', amountMinor: Number(c.amountMinor) })),
        ],
      });
      showToast('Balanced journal entry posted and audit-anchored.');
      await refreshAllData();
    } catch (err) { showToast(err.message, 'err'); }
  });
  document.querySelectorAll('.btn-reverse-journal').forEach((btn) => btn.addEventListener('click', async (ev) => {
    try {
      await api.reverseJournal({ entryId: ev.currentTarget.dataset.entryId, reversalDate: '2026-11-29', reason: 'Controller reversal from web ledger' });
      showToast('Mirrored reversal journal posted.');
      await refreshAllData();
    } catch (err) { showToast(err.message, 'err'); }
  }));
}

function bindTaxHandlers() {
  document.getElementById('form-tax-calc')?.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const fd = new FormData(ev.currentTarget);
    try {
      state.taxCalcResult = await api.calculateTax({
        currency: 'INR', supplyType: fd.get('supplyType'), taxInclusive: fd.get('taxInclusive') === 'true',
        reverseCharge: false, tdsSection: fd.get('tdsSection'), panProvided: true,
        items: [{ sku: 'CALC-ITEM', description: 'Calculated Line Item', quantity: Number(fd.get('quantity')), unitPriceMinor: Number(fd.get('unitPriceMinor')), discountPercent: Number(fd.get('discountPercent') || 0), taxRateBps: Number(fd.get('taxRateBps')), hsnCode: String(fd.get('hsnCode')) }],
      });
      renderActiveView();
    } catch (err) { showToast(err.message, 'err'); }
  });
}

function bindReconcileHandlers() {
  document.getElementById('form-reconcile-csv')?.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const fd = new FormData(ev.currentTarget);
    try {
      const res = await api.reconcileCsv({ bankAccountId: fd.get('bankAccountId'), csvText: fd.get('csvText'), maxDateWindowDays: Number(fd.get('maxDateWindowDays')) });
      showToast(`Imported ${res.importedCount} rows; matched ${res.matchedCount} ledger entries.`);
      await refreshAllData();
    } catch (err) { showToast(err.message, 'err'); }
  });
}

function bindFxAccrualHandlers() {
  document.getElementById('btn-run-fx-reval')?.addEventListener('click', async () => {
    try {
      const res = await api.revalueFx({ asOfDate: '2026-11-29', functionalCurrency: 'INR' });
      showToast(`FX revaluation complete. Net unrealized: ${res.report.netUnrealizedGainLossMinor} minor units.`);
      await refreshAllData();
    } catch (err) { showToast(err.message, 'err'); }
  });
  document.getElementById('btn-run-accruals')?.addEventListener('click', async () => {
    try {
      const res = await api.runAccruals({ periodKey: '2026-11' });
      showToast(`Accruals 2026-11: posted ${res.postedCount}, skipped ${res.skippedCount}.`);
      await refreshAllData();
    } catch (err) { showToast(err.message, 'err'); }
  });
}

function bindDunningHandlers() {
  document.getElementById('btn-eval-dunning')?.addEventListener('click', async () => {
    try {
      const res = await api.evaluateDunning({ asOfDate: '2026-11-29' });
      showToast(`Evaluated ${res.cases.length} receivable dunning cases.`);
      await refreshAllData();
    } catch (err) { showToast(err.message, 'err'); }
  });
}

document.querySelectorAll('[data-view]').forEach((btn) => btn.addEventListener('click', () => switchView(btn.dataset.view)));
document.getElementById('btn-refresh-all')?.addEventListener('click', () => refreshAllData().catch((err) => showToast(err.message, 'err')));
refreshAllData().catch((err) => showToast(err.message, 'err'));
