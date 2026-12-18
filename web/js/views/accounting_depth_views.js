import { escapeHtml, formatMoney } from '../utils.js';

export async function renderAccountingDepthPanel(container, { api, toast }) {
  const data = await api('/api/depth/overview');

  container.innerHTML = `
    <div class="card">
      <div class="panel-header">
        <div>
          <h3>Treasury, Multi-Entity, Approvals &amp; Projects</h3>
          <p class="muted">Petty cash vouchers, EMI loan schedules, multi-entity consolidation, approvals, and project timesheets.</p>
        </div>
      </div>

      <div class="wizard-grid">
        <div class="card" style="margin:0;">
          <h4>Petty Cash Book (${(data.pettyCash || []).length})</h4>
          <form id="pettyCashForm" class="stack-form">
            <input name="voucherNo" required placeholder="PCV-001" />
            <input type="date" name="voucherDate" required value="2026-12-18" />
            <select name="direction"><option value="TOPUP">TOPUP</option><option value="DISBURSE">DISBURSE</option></select>
            <input type="number" name="amountMinor" min="1" value="100000" required />
            <input name="purpose" required placeholder="Office supplies" />
            <button type="submit" class="btn btn-primary">Post Voucher</button>
          </form>
        </div>

        <div class="card" style="margin:0;">
          <h4>Loans &amp; EMI Schedule (${(data.loans || []).length})</h4>
          <form id="loanForm" class="stack-form">
            <input name="lenderName" required placeholder="HDFC Term Loan" />
            <input type="number" name="principalMinor" min="1" value="50000000" required />
            <input type="number" name="annualRateBps" min="0" value="950" required />
            <input type="number" name="tenureMonths" min="1" value="12" required />
            <select name="method"><option value="REDUCING">REDUCING</option><option value="FLAT">FLAT</option></select>
            <input type="date" name="startDate" value="2026-12-01" required />
            <button type="submit" class="btn btn-primary">Generate EMI</button>
          </form>
        </div>
      </div>
    </div>

    <div class="card">
      <h4>Company Entities (${(data.entities || []).length}) &amp; Approvals (${(data.approvals || []).length})</h4>
      <form id="entityForm" class="form-grid">
        <label>Code <input name="code" required placeholder="BLR-01" /></label>
        <label>Entity Name <input name="name" required placeholder="Bengaluru Branch" /></label>
        <button type="submit" class="btn btn-secondary">Add Entity</button>
      </form>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Entity</th><th>Type</th><th class="num">Amount</th><th>Status</th><th>Action</th></tr></thead>
          <tbody>
            ${(data.approvals || []).map((a) => `
              <tr>
                <td>${escapeHtml(a.entity_id)}</td>
                <td>${escapeHtml(a.entity_type)}</td>
                <td class="num">${formatMoney(a.amount_minor)}</td>
                <td><span class="badge">${escapeHtml(a.status)}</span></td>
                <td>${a.status === 'PENDING' ? `<button type="button" class="btn btn-secondary" data-approve-req="${escapeHtml(a.id)}">Approve</button>` : '-'}</td>
              </tr>`).join('') || '<tr><td colspan="5" class="muted">No pending approval requests.</td></tr>'}
          </tbody>
        </table>
      </div>
    </div>`;

  container.querySelector('#pettyCashForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    await api('/api/depth/petty-cash', {
      method: 'POST',
      body: JSON.stringify({
        voucherNo: fd.get('voucherNo'),
        voucherDate: fd.get('voucherDate'),
        direction: fd.get('direction'),
        amountMinor: Number(fd.get('amountMinor')),
        purpose: fd.get('purpose'),
      }),
    });
    toast?.('Petty cash voucher posted');
    await renderAccountingDepthPanel(container, { api, toast });
  });

  container.querySelector('#loanForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    await api('/api/depth/loans', {
      method: 'POST',
      body: JSON.stringify({
        lenderName: fd.get('lenderName'),
        principalMinor: Number(fd.get('principalMinor')),
        annualRateBps: Number(fd.get('annualRateBps')),
        tenureMonths: Number(fd.get('tenureMonths')),
        method: fd.get('method'),
        startDate: fd.get('startDate'),
      }),
    });
    toast?.('Loan schedule generated');
    await renderAccountingDepthPanel(container, { api, toast });
  });

  container.querySelector('#entityForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    await api('/api/depth/entities', { method: 'POST', body: JSON.stringify({ code: fd.get('code'), name: fd.get('name') }) });
    toast?.('Entity added');
    await renderAccountingDepthPanel(container, { api, toast });
  });

  container.querySelectorAll('[data-approve-req]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      await api('/api/depth/approvals/decide', {
        method: 'POST',
        body: JSON.stringify({ id: btn.getAttribute('data-approve-req'), decision: 'APPROVED' }),
      });
      toast?.('Approved');
      await renderAccountingDepthPanel(container, { api, toast });
    });
  });
}

