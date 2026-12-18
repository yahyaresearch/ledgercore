import { escapeHtml } from './utils.js';

export function renderSetupWizard(container, { api, onComplete, toast }) {
  container.innerHTML = `
    <div class="auth-overlay">
      <div class="auth-card">
        <h2>Initial Business Setup</h2>
        <p class="muted">Create your administrator account and business profile. No default credentials exist.</p>
        <form id="setupForm" class="stack-form">
          <label>Business Name <input name="businessName" required minlength="2" placeholder="Acme Trading Pvt Ltd" /></label>
          <label>Owner Full Name <input name="ownerName" required minlength="2" placeholder="Owner Name" /></label>
          <label>Admin Email <input type="email" name="email" required placeholder="owner@company.com" /></label>
          <label>Password (min 8 chars) <input type="password" name="password" required minlength="8" /></label>
          <label>Confirm Password <input type="password" name="confirmPassword" required minlength="8" /></label>
          <label>GSTIN (Optional) <input name="gstin" placeholder="29ABCDE1234F1Z5" /></label>
          <label>Base Currency <input name="baseCurrency" value="INR" maxlength="3" /></label>
          <label>Fiscal Year Start Month
            <select name="fiscalYearStartMonth">
              <option value="4" selected>April (4)</option>
              <option value="1">January (1)</option>
            </select>
          </label>
          <label>Invoice Prefix <input name="invoicePrefix" value="INV-" maxlength="16" /></label>
          <button type="submit" class="btn btn-primary">Complete Setup &amp; Sign In</button>
        </form>
        <div id="setupError" class="error-text" hidden></div>
      </div>
    </div>`;

  const form = container.querySelector('#setupForm');
  const errEl = container.querySelector('#setupError');
  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(form);
    const payload = {
      businessName: String(fd.get('businessName') || '').trim(),
      ownerName: String(fd.get('ownerName') || '').trim(),
      email: String(fd.get('email') || '').trim(),
      password: String(fd.get('password') || ''),
      confirmPassword: String(fd.get('confirmPassword') || ''),
      gstin: String(fd.get('gstin') || '').trim() || undefined,
      baseCurrency: String(fd.get('baseCurrency') || 'INR').trim().toUpperCase(),
      fiscalYearStartMonth: Number(fd.get('fiscalYearStartMonth') || 4),
      invoicePrefix: String(fd.get('invoicePrefix') || 'INV-').trim(),
    };
    try {
      await api('/api/setup', { method: 'POST', body: JSON.stringify(payload) });
      toast?.('Setup complete');
      await onComplete();
    } catch (err) {
      if (errEl) {
        errEl.textContent = escapeHtml(err.message);
        errEl.hidden = false;
      }
    }
  });
}

