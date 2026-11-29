import { escapeHtml, formatMinor } from './api.js';

export function renderStatementsView(state) {
  const { pnl, balanceSheet: bs, cashFlow: cf, trialBalance: tb, auditReport: audit } = state;
  if (!pnl || !bs || !tb || !cf) return '<div class="card">Loading financial statements…</div>';

  return `
    <div class="grid-4" style="margin-bottom: 16px;">
      <div class="card"><div class="kpi-label">Total Revenue (INR)</div><div class="kpi-value positive">${formatMinor(pnl.totalRevenueMinor)}</div></div>
      <div class="card"><div class="kpi-label">Total Expenses (INR)</div><div class="kpi-value">${formatMinor(pnl.totalExpensesMinor)}</div></div>
      <div class="card"><div class="kpi-label">Net Income (INR)</div><div class="kpi-value ${pnl.netIncomeMinor >= 0 ? 'positive' : 'negative'}">${formatMinor(pnl.netIncomeMinor)}</div></div>
      <div class="card"><div class="kpi-label">Ending Cash Flow</div><div class="kpi-value">${formatMinor(cf.endingCashMinor)}</div></div>
    </div>

    <div class="grid-2">
      <div class="card">
        <div class="card-header"><h3 class="card-title">Profit &amp; Loss Statement</h3><span class="badge ok">NET ${formatMinor(pnl.netIncomeMinor)}</span></div>
        <div class="table-wrap"><table>
          <thead><tr><th>Code</th><th>Account</th><th class="num">Amount</th></tr></thead>
          <tbody>
            ${pnl.revenueLines.map((l) => `<tr><td>${escapeHtml(l.code)}</td><td>${escapeHtml(l.name)}</td><td class="num">${formatMinor(l.amountMinor)}</td></tr>`).join('')}
            ${pnl.expenseLines.map((l) => `<tr><td>${escapeHtml(l.code)}</td><td>${escapeHtml(l.name)}</td><td class="num">-${formatMinor(l.amountMinor)}</td></tr>`).join('')}
          </tbody>
        </table></div>
      </div>

      <div class="card">
        <div class="card-header">
          <h3 class="card-title">Balance Sheet</h3>
          <span class="badge ${bs.isBalanced ? 'ok' : 'err'}">${bs.isBalanced ? 'Assets === Liab + Equity' : 'IMBALANCE DETECTED'}</span>
        </div>
        <div class="table-wrap"><table>
          <thead><tr><th>Section</th><th>Account</th><th class="num">Balance</th></tr></thead>
          <tbody>
            ${bs.assets.map((a) => `<tr><td>ASSET</td><td>${escapeHtml(a.code)} · ${escapeHtml(a.name)}</td><td class="num">${formatMinor(a.amountMinor)}</td></tr>`).join('')}
            ${bs.liabilities.map((l) => `<tr><td>LIABILITY</td><td>${escapeHtml(l.code)} · ${escapeHtml(l.name)}</td><td class="num">${formatMinor(l.amountMinor)}</td></tr>`).join('')}
            ${bs.equity.map((e) => `<tr><td>EQUITY</td><td>${escapeHtml(e.code)} · ${escapeHtml(e.name)}</td><td class="num">${formatMinor(e.amountMinor)}</td></tr>`).join('')}
            <tr><td>EQUITY</td><td>Current Retained Earnings</td><td class="num">${formatMinor(bs.retainedEarningsMinor)}</td></tr>
            <tr><th colspan="2">Total Assets / Liabilities + Equity</th><th class="num">${formatMinor(bs.totalAssetsMinor)} / ${formatMinor(bs.liabilitiesPlusEquityMinor)}</th></tr>
          </tbody>
        </table></div>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <h3 class="card-title">Trial Balance &amp; Audit Integrity</h3>
        <span class="badge ${audit?.valid ? 'ok' : 'err'}">${audit?.valid ? `SHA-256 Chain Verified (${audit.totalEvents} events)` : 'Audit Chain Fault'}</span>
      </div>
      <div class="table-wrap"><table>
        <thead><tr><th>Code</th><th>Type</th><th class="num">Debits</th><th class="num">Credits</th><th class="num">Net Normal</th></tr></thead>
        <tbody>
          ${tb.accounts.map((a) => `<tr><td>${escapeHtml(a.code)}</td><td>${escapeHtml(a.accountType)}</td><td class="num">${formatMinor(a.debitTotalMinor)}</td><td class="num">${formatMinor(a.creditTotalMinor)}</td><td class="num">${formatMinor(a.netBalanceMinor)}</td></tr>`).join('')}
        </tbody>
      </table></div>
    </div>`;
}

export function renderJournalsView(state) {
  const inrAccounts = state.accounts.filter((a) => a.currency === 'INR' && a.isActive);
  const debitTotal = state.journalDraft.debits.reduce((s, l) => s + Number(l.amountMinor || 0), 0);
  const creditTotal = state.journalDraft.credits.reduce((s, l) => s + Number(l.amountMinor || 0), 0);
  const balanced = debitTotal > 0 && debitTotal === creditTotal;

  const renderLines = (side, rows) => rows.map((row, idx) => `
    <div class="journal-line-row">
      <select data-side="${side}" data-idx="${idx}" class="jl-account">
        ${inrAccounts.map((a) => `<option value="${escapeHtml(a.id)}" ${a.id === row.accountId ? 'selected' : ''}>${escapeHtml(a.code)} — ${escapeHtml(a.name)}</option>`).join('')}
      </select>
      <input type="number" min="1" step="1" data-side="${side}" data-idx="${idx}" class="jl-amount" value="${escapeHtml(row.amountMinor)}" placeholder="Minor units" />
      <button type="button" class="btn btn-secondary btn-sm jl-remove" data-side="${side}" data-idx="${idx}">×</button>
    </div>`).join('');

  return `
    <div class="card">
      <div class="card-header">
        <h3 class="card-title">Double-Column Journal Entry Builder</h3>
        <span class="badge ${balanced ? 'ok' : 'warn'}" id="journal-balance-badge">DR ${formatMinor(debitTotal)} vs CR ${formatMinor(creditTotal)} ${balanced ? '· BALANCED' : '· UNBALANCED'}</span>
      </div>
      <form id="form-post-journal">
        <div class="form-grid">
          <label class="field">Entry Date <input type="date" name="entryDate" value="2026-11-29" required /></label>
          <label class="field">Reference <input type="text" name="reference" placeholder="JV-2026-019" required /></label>
          <label class="field">Description <input type="text" name="description" placeholder="Monthly cloud adjustment" required /></label>
        </div>
        <div class="journal-columns">
          <div class="journal-col">
            <div class="card-header" style="padding-bottom:8px; margin-bottom:10px;"><h4>Debit Lines</h4><button type="button" class="btn btn-secondary btn-sm" id="btn-add-debit">+ Add Debit</button></div>
            ${renderLines('DEBIT', state.journalDraft.debits)}
          </div>
          <div class="journal-col">
            <div class="card-header" style="padding-bottom:8px; margin-bottom:10px;"><h4>Credit Lines</h4><button type="button" class="btn btn-secondary btn-sm" id="btn-add-credit">+ Add Credit</button></div>
            ${renderLines('CREDIT', state.journalDraft.credits)}
          </div>
        </div>
        <button type="submit" class="btn btn-emerald">Post Balanced Journal Entry</button>
      </form>
    </div>

    <div class="card">
      <div class="card-header"><h3 class="card-title">Posted General Ledger Entries</h3><span class="badge">${state.journals.length} entries</span></div>
      <div class="table-wrap"><table>
        <thead><tr><th>Date</th><th>Reference</th><th>Description</th><th>Status</th><th class="num">Total</th><th>Action</th></tr></thead>
        <tbody>
          ${state.journals.map((j) => {
            const total = j.lines.filter((l) => l.side === 'DEBIT').reduce((s, l) => s + l.amountMinor, 0);
            return `<tr><td>${escapeHtml(j.entryDate)}</td><td><code>${escapeHtml(j.reference)}</code></td><td>${escapeHtml(j.description)}</td><td><span class="badge ${j.status === 'POSTED' ? 'ok' : 'warn'}">${escapeHtml(j.status)}</span></td><td class="num">${formatMinor(total, j.currency)}</td><td>${j.status === 'POSTED' ? `<button class="btn btn-secondary btn-sm btn-reverse-journal" data-entry-id="${escapeHtml(j.id)}" type="button">Reverse</button>` : 'Reversed'}</td></tr>`;
          }).join('')}
        </tbody>
      </table></div>
    </div>`;
}

export function renderTaxView(state) {
  const res = state.taxCalcResult;
  return `
    <div class="grid-2">
      <div class="card">
        <div class="card-header"><h3 class="card-title">Live GST + TDS Invoice Calculator</h3><span class="badge ok">Banker's Rounding</span></div>
        <form id="form-tax-calc">
          <div class="form-grid">
            <label class="field">Supply Type <select name="supplyType"><option value="INTRA_STATE">Intra-State (CGST + SGST)</option><option value="INTER_STATE">Inter-State (IGST)</option><option value="EXPORT_ZERO_RATED">Export Zero-Rated (0%)</option></select></label>
            <label class="field">TDS Section <select name="tdsSection"><option value="NONE">None</option><option value="194J_TECH">194J Tech (2%)</option><option value="194J_PROF">194J Prof (10%)</option><option value="194C_CORP">194C Corp (2%)</option><option value="194I_RENT">194I Rent (10%)</option></select></label>
            <label class="field">Unit Price (Paise) <input type="number" name="unitPriceMinor" value="100000" min="1" required /></label>
            <label class="field">Quantity <input type="number" name="quantity" value="1" min="1" required /></label>
            <label class="field">GST Rate (bps) <input type="number" name="taxRateBps" value="1800" min="0" step="100" required /></label>
            <label class="field">Discount (%) <input type="number" name="discountPercent" value="0" min="0" max="100" /></label>
            <label class="field">HSN / SAC <input type="text" name="hsnCode" value="998314" required /></label>
            <label class="field">Tax Mode <select name="taxInclusive"><option value="false">Tax Exclusive</option><option value="true">Tax Inclusive (MRP)</option></select></label>
          </div>
          <button type="submit" class="btn btn-emerald">Calculate Tax &amp; TDS</button>
        </form>
      </div>
      <div class="card">
        <div class="card-header"><h3 class="card-title">Tax Split &amp; Withholding Breakdown</h3><span class="badge">${res ? escapeHtml(res.computed.supplyType) : 'Ready'}</span></div>
        ${res ? `<table><tbody>
          <tr><td>Taxable Value</td><td class="num">${formatMinor(res.computed.subtotalTaxableMinor)}</td></tr>
          <tr><td>CGST / SGST</td><td class="num">${formatMinor(res.computed.totalCgstMinor)} / ${formatMinor(res.computed.totalSgstMinor)}</td></tr>
          <tr><td>IGST</td><td class="num">${formatMinor(res.computed.totalIgstMinor)}</td></tr>
          <tr><td>Invoice Grand Total</td><td class="num">${formatMinor(res.computed.grandTotalMinor)}</td></tr>
          <tr><td>TDS Withheld (${escapeHtml(res.tds.section)})</td><td class="num">-${formatMinor(res.tds.withheldMinor)}</td></tr>
          <tr><th>Net Payable</th><th class="num">${formatMinor(res.tds.netPayableMinor)}</th></tr>
        </tbody></table>` : '<p>Run the calculator to inspect CGST/SGST/IGST splits and TDS withholding.</p>'}
      </div>
    </div>
    <div class="card">
      <div class="card-header"><h3 class="card-title">Input Tax Credit (ITC) Eligibility Ledger</h3><span class="badge">${state.itcCredits.length} records</span></div>
      <div class="table-wrap"><table>
        <thead><tr><th>Period</th><th>Supplier GSTIN</th><th>Status</th><th>Reason</th><th class="num">Claimable ITC</th></tr></thead>
        <tbody>
          ${state.itcCredits.map((c) => `<tr><td>${escapeHtml(c.periodKey)}</td><td><code>${escapeHtml(c.supplierGstin)}</code></td><td><span class="badge ${c.eligibilityStatus === 'ELIGIBLE' ? 'ok' : 'warn'}">${escapeHtml(c.eligibilityStatus)}</span></td><td>${escapeHtml(c.blockedReason || 'GSTR-2B Verified')}</td><td class="num">${formatMinor(c.totalItcMinor)}</td></tr>`).join('')}
        </tbody>
      </table></div>
    </div>`;
}

export function renderReconcileView(state) {
  const bankAccounts = state.accounts.filter((a) => a.accountType === 'ASSET' && a.code.startsWith('10'));
  const sampleCsv = 'txn_date,amount_minor,direction,raw_reference,counterparty\n2026-10-25,1416000,INFLOW,UTR NS 10199 NORTHSTAR,NORTHSTAR LOGISTICS';
  return `
    <div class="card">
      <div class="card-header"><h3 class="card-title">Bank Statement CSV Reconciler</h3><span class="badge">${state.bankTransactions.length} bank rows</span></div>
      <form id="form-reconcile-csv">
        <div class="form-grid">
          <label class="field">Bank Account <select name="bankAccountId">${bankAccounts.map((a) => `<option value="${escapeHtml(a.id)}">${escapeHtml(a.code)} — ${escapeHtml(a.name)} (${escapeHtml(a.currency)})</option>`).join('')}</select></label>
          <label class="field">Date Window (Days) <input type="number" name="maxDateWindowDays" value="5" min="0" max="30" /></label>
        </div>
        <label class="field" style="margin-bottom:12px;">CSV Feed (<code>txn_date,amount_minor,direction,raw_reference,counterparty</code>)<textarea name="csvText" rows="4">${escapeHtml(sampleCsv)}</textarea></label>
        <button type="submit" class="btn btn-emerald">Import &amp; Auto-Reconcile CSV</button>
      </form>
    </div>
    <div class="card">
      <div class="card-header"><h3 class="card-title">Bank Transactions &amp; Match Confidence</h3></div>
      <div class="table-wrap"><table>
        <thead><tr><th>Date</th><th>Counterparty</th><th>Reference</th><th>Direction</th><th class="num">Amount</th><th>Match</th></tr></thead>
        <tbody>
          ${state.bankTransactions.map((t) => `<tr><td>${escapeHtml(t.txnDate)}</td><td>${escapeHtml(t.counterparty)}</td><td><code>${escapeHtml(t.rawReference)}</code></td><td>${escapeHtml(t.direction)}</td><td class="num">${formatMinor(t.amountMinor)}</td><td>${t.reconciledEntryId ? `<span class="badge ok">Matched (${Math.round((t.matchConfidence || 0) * 100)}%)</span>` : '<span class="badge warn">Unreconciled</span>'}</td></tr>`).join('')}
        </tbody>
      </table></div>
    </div>`;
}

export function renderFxAccrualsView(state) {
  return `
    <div class="grid-2">
      <div class="card">
        <div class="card-header"><h3 class="card-title">Multi-Currency FX Desk</h3><button type="button" class="btn btn-secondary btn-sm" id="btn-run-fx-reval">Run FX Revaluation</button></div>
        <div class="table-wrap"><table>
          <thead><tr><th>Pair</th><th>Effective Date</th><th>Source</th><th class="num">Rate</th></tr></thead>
          <tbody>${state.fxRates.map((r) => `<tr><td><strong>${escapeHtml(r.baseCurrency)}/${escapeHtml(r.quoteCurrency)}</strong></td><td>${escapeHtml(r.effectiveDate)}</td><td>${escapeHtml(r.source)}</td><td class="num">${(r.rateMicros / 1_000_000).toFixed(4)}</td></tr>`).join('')}</tbody>
        </table></div>
      </div>
      <div class="card">
        <div class="card-header"><h3 class="card-title">Accrual &amp; Deferral Schedules</h3><button type="button" class="btn btn-emerald btn-sm" id="btn-run-accruals">Post 2026-11 Accruals</button></div>
        <div class="table-wrap"><table>
          <thead><tr><th>Reference</th><th>Type</th><th>Method</th><th class="num">Total</th><th>Progress</th></tr></thead>
          <tbody>${state.accruals.map((s) => `<tr><td><code>${escapeHtml(s.reference)}</code></td><td>${escapeHtml(s.scheduleType)}</td><td>${escapeHtml(s.method)}</td><td class="num">${formatMinor(s.totalAmountMinor, s.currency)}</td><td><span class="badge ok">${s.periods.filter((p) => p.status === 'POSTED').length} / ${s.periods.length}</span></td></tr>`).join('')}</tbody>
        </table></div>
      </div>
    </div>`;
}

export function renderDunningAuditView(state) {
  const audit = state.auditReport;
  return `
    <div class="card">
      <div class="card-header"><h3 class="card-title">AR Dunning &amp; Aging Escalation</h3><button type="button" class="btn btn-secondary btn-sm" id="btn-eval-dunning">Evaluate Receivables</button></div>
      <div class="table-wrap"><table>
        <thead><tr><th>Customer</th><th>Due Date</th><th>DPD</th><th>Bucket</th><th>Stage</th><th class="num">Late Fee</th><th class="num">Outstanding</th></tr></thead>
        <tbody>${state.dunningCases.map((c) => `<tr><td>${escapeHtml(c.customerName)}</td><td>${escapeHtml(c.dueDate)}</td><td class="num">${c.daysPastDue}</td><td><span class="badge">${escapeHtml(c.agingBucket)}</span></td><td><span class="badge ${c.stage === 'SETTLED' ? 'ok' : c.stage === 'COLLECTIONS' ? 'err' : 'warn'}">${escapeHtml(c.stage)}</span></td><td class="num">${formatMinor(c.lateFeeMinor, c.currency)}</td><td class="num">${formatMinor(c.outstandingMinor, c.currency)}</td></tr>`).join('')}</tbody>
      </table></div>
    </div>
    <div class="card">
      <div class="card-header"><h3 class="card-title">Cryptographic Audit Hash Chain</h3><span class="badge ${audit?.valid ? 'ok' : 'err'}">${audit?.valid ? `INTACT · ${audit.anchoredEvents}/${audit.totalEvents} ANCHORED` : 'TAMPER DETECTED'}</span></div>
      <p class="mono-meta" style="margin-bottom:12px;">Latest Chain Hash: ${escapeHtml(audit?.latestChainHash || '—')}</p>
      <div class="table-wrap"><table>
        <thead><tr><th>Seq</th><th>Entity</th><th>Action</th><th>Actor</th><th>Checksum (SHA-256)</th></tr></thead>
        <tbody>${state.auditEvents.slice(-15).reverse().map((e) => `<tr><td class="num">#${e.seq}</td><td>${escapeHtml(e.entityType)}</td><td><span class="badge">${escapeHtml(e.action)}</span></td><td>${escapeHtml(e.actorId)}</td><td><code>${escapeHtml(e.checksumSha256.slice(0, 18))}…</code></td></tr>`).join('')}</tbody>
      </table></div>
    </div>`;
}
