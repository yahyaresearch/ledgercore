import { escapeHtml } from './utils.js';

const STEPS = ['Business', 'Admin Account', 'Accounting', 'Review'];

function checkSvg() {
  return '<svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><polyline points="4 10 8 14 16 6" /></svg>';
}

function passwordStrength(pw) {
  let score = 0;
  if (pw.length >= 8) score += 1;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score += 1;
  if (/[0-9]/.test(pw)) score += 1;
  if (/[^A-Za-z0-9]/.test(pw)) score += 1;
  if (score <= 1) return { pct: 25, color: '#b91c1c', label: 'Weak' };
  if (score === 2) return { pct: 50, color: '#b45309', label: 'Fair' };
  if (score === 3) return { pct: 75, color: '#1d5fb4', label: 'Good' };
  return { pct: 100, color: '#15803d', label: 'Strong' };
}

export function renderSetupWizard(container, { api, onComplete, toast }) {
  let step = 0;
  const draft = {
    businessName: '',
    ownerName: '',
    address: '',
    gstin: '',
    pan: '',
    email: '',
    password: '',
    confirmPassword: '',
    baseCurrency: 'INR',
    fiscalYearStartMonth: 4,
    invoicePrefix: 'INV-',
    defaultBillFormat: 'A4',
    timezone: 'Asia/Kolkata',
  };

  function draw() {
    const st = passwordStrength(draft.password);
    container.innerHTML = `
      <div class="auth-overlay">
        <div class="auth-card wizard-card">
          <div class="auth-brand">
            <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="#1d5fb4" stroke-width="1.75" aria-hidden="true">
              <rect x="3" y="3" width="18" height="18" rx="3" />
              <path d="M8 15V9" /><path d="M12 15V7" /><path d="M16 15v-4" />
            </svg>
            <div>
              <h2 style="margin:0;">Initial Business Setup</h2>
              <p class="muted" style="margin:0;">Create your administrator account and workspace profile.</p>
            </div>
          </div>

          <div class="wizard-steps">
            ${STEPS.map((label, idx) => {
              const cls = idx < step ? 'done' : idx === step ? 'active' : '';
              return `<div class="wizard-step ${cls}">${idx < step ? checkSvg() : `<span>${idx + 1}.</span>`}<span>${label}</span></div>`;
            }).join('')}
          </div>

          <form id="setupForm" novalidate>
            ${step === 0 ? `
              <div class="wizard-grid">
                <label class="full-span">Business Name <input name="businessName" required minlength="2" placeholder="Acme Trading Pvt Ltd" value="${escapeHtml(draft.businessName)}" /></label>
                <label>Owner Full Name <input name="ownerName" required minlength="2" value="${escapeHtml(draft.ownerName)}" /></label>
                <label>GSTIN (Optional) <input name="gstin" value="${escapeHtml(draft.gstin)}" /></label>
                <label>PAN (Optional) <input name="pan" value="${escapeHtml(draft.pan)}" /></label>
                <label class="full-span">Business Address (Optional) <input name="address" value="${escapeHtml(draft.address)}" /></label>
              </div>` : ''}

            ${step === 1 ? `
              <div class="wizard-grid">
                <label class="full-span">Admin Email <input type="email" name="email" required value="${escapeHtml(draft.email)}" /></label>
                <label>Password (min 8 chars)
                  <input type="password" name="password" required minlength="8" value="${escapeHtml(draft.password)}" />
                  <div class="strength-bar"><span id="pwBar" style="width:${st.pct}%;background:${st.color};"></span></div>
                  <span class="muted" id="pwLabel">${draft.password ? st.label : 'Enter at least 8 characters'}</span>
                </label>
                <label>Confirm Password <input type="password" name="confirmPassword" required minlength="8" value="${escapeHtml(draft.confirmPassword)}" /></label>
              </div>` : ''}

            ${step === 2 ? `
              <div class="wizard-grid">
                <label>Base Currency <input name="baseCurrency" maxlength="3" required value="${escapeHtml(draft.baseCurrency)}" /></label>
                <label>Fiscal Year Start Month
                  <select name="fiscalYearStartMonth">
                    <option value="4" ${draft.fiscalYearStartMonth === 4 ? 'selected' : ''}>April (4)</option>
                    <option value="1" ${draft.fiscalYearStartMonth === 1 ? 'selected' : ''}>January (1)</option>
                  </select>
                </label>
                <label>Invoice Prefix <input name="invoicePrefix" maxlength="16" required value="${escapeHtml(draft.invoicePrefix)}" /></label>
                <label>Default Bill Format
                  <select name="defaultBillFormat">
                    <option value="A4" ${draft.defaultBillFormat === 'A4' ? 'selected' : ''}>A4 Tax Invoice</option>
                    <option value="80MM" ${draft.defaultBillFormat === '80MM' ? 'selected' : ''}>80mm Thermal Receipt</option>
                  </select>
                </label>
                <label class="full-span">Timezone <input name="timezone" value="${escapeHtml(draft.timezone)}" /></label>
              </div>` : ''}

            ${step === 3 ? `
              <div class="card" style="margin-bottom:0;">
                <p><strong>Business:</strong> ${escapeHtml(draft.businessName)} (${escapeHtml(draft.ownerName)})</p>
                <p><strong>Admin Email:</strong> ${escapeHtml(draft.email)}</p>
                <p><strong>Accounting:</strong> ${escapeHtml(draft.baseCurrency)} | FY Start Month ${draft.fiscalYearStartMonth} | Prefix ${escapeHtml(draft.invoicePrefix)} | ${escapeHtml(draft.defaultBillFormat)}</p>
              </div>` : ''}

            <div id="setupError" class="error-text" hidden></div>
            <div class="wizard-actions">
              <button type="button" class="btn btn-secondary" id="wizardBackBtn" ${step === 0 ? 'disabled' : ''}>Back</button>
              <button type="submit" class="btn btn-primary" id="wizardNextBtn">${step === 3 ? 'Complete Setup &amp; Sign In' : 'Next'}</button>
            </div>
          </form>
        </div>
      </div>`;

    const form = container.querySelector('#setupForm');
    const errEl = container.querySelector('#setupError');
    const firstInput = form?.querySelector('input, select');
    firstInput?.focus();

    const showErr = (msg) => {
      if (errEl) {
        errEl.textContent = msg;
        errEl.hidden = false;
      }
    };

    if (step === 1) {
      form?.querySelector('input[name="password"]')?.addEventListener('input', (e) => {
        const cur = passwordStrength(e.target.value);
        const bar = container.querySelector('#pwBar');
        const lbl = container.querySelector('#pwLabel');
        if (bar) {
          bar.style.width = `${cur.pct}%`;
          bar.style.background = cur.color;
        }
        if (lbl) lbl.textContent = cur.label;
      });
    }

    container.querySelector('#wizardBackBtn')?.addEventListener('click', () => {
      if (step > 0) {
        step -= 1;
        draw();
      }
    });

    form?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(form);
      if (step === 0) {
        draft.businessName = String(fd.get('businessName') || '').trim();
        draft.ownerName = String(fd.get('ownerName') || '').trim();
        draft.gstin = String(fd.get('gstin') || '').trim();
        draft.pan = String(fd.get('pan') || '').trim();
        draft.address = String(fd.get('address') || '').trim();
        if (draft.businessName.length < 2) return showErr('Business name must be at least 2 characters.');
        if (draft.ownerName.length < 2) return showErr('Owner name must be at least 2 characters.');
        step = 1;
        draw();
        return;
      }
      if (step === 1) {
        draft.email = String(fd.get('email') || '').trim();
        draft.password = String(fd.get('password') || '');
        draft.confirmPassword = String(fd.get('confirmPassword') || '');
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(draft.email)) return showErr('Enter a valid admin email.');
        if (draft.password.length < 8) return showErr('Password must be at least 8 characters.');
        if (draft.password !== draft.confirmPassword) return showErr('Passwords do not match.');
        step = 2;
        draw();
        return;
      }
      if (step === 2) {
        draft.baseCurrency = String(fd.get('baseCurrency') || 'INR').trim().toUpperCase();
        draft.fiscalYearStartMonth = Number(fd.get('fiscalYearStartMonth') || 4);
        draft.invoicePrefix = String(fd.get('invoicePrefix') || 'INV-').trim();
        draft.defaultBillFormat = String(fd.get('defaultBillFormat') || 'A4');
        draft.timezone = String(fd.get('timezone') || 'Asia/Kolkata').trim();
        if (draft.baseCurrency.length !== 3) return showErr('Currency must be a 3-letter ISO code.');
        step = 3;
        draw();
        return;
      }

      const btn = container.querySelector('#wizardNextBtn');
      if (btn) btn.disabled = true;
      try {
        await api('/api/setup', {
          method: 'POST',
          body: JSON.stringify({
            businessName: draft.businessName,
            ownerName: draft.ownerName,
            email: draft.email,
            password: draft.password,
            confirmPassword: draft.confirmPassword,
            gstin: draft.gstin || undefined,
            pan: draft.pan || undefined,
            address: draft.address || undefined,
            baseCurrency: draft.baseCurrency,
            fiscalYearStartMonth: draft.fiscalYearStartMonth,
            invoicePrefix: draft.invoicePrefix,
            defaultBillFormat: draft.defaultBillFormat,
          }),
        });
        toast?.('Setup complete');
        await onComplete();
      } catch (err) {
        showErr(escapeHtml(err.message));
        if (btn) btn.disabled = false;
      }
    });
  }

  draw();
}
