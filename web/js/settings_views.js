import { escapeHtml } from './utils.js';

export async function renderSettingsPanel(container, { api, toast, onCleared }) {
  const { settings } = await api('/api/settings');

  container.innerHTML = `
    <div class="card">
      <h3>Business &amp; Invoice Settings</h3>
      <form id="settingsForm" class="stack-form">
        <label>Business Name <input name="businessName" value="${escapeHtml(settings.businessName)}" required /></label>
        <label>Owner Name <input name="ownerName" value="${escapeHtml(settings.ownerName)}" /></label>
        <label>Address <textarea name="address" rows="2">${escapeHtml(settings.address)}</textarea></label>
        <label>GSTIN <input name="gstin" value="${escapeHtml(settings.gstin)}" /></label>
        <label>PAN <input name="pan" value="${escapeHtml(settings.pan)}" /></label>
        <label>Base Currency <input name="baseCurrency" value="${escapeHtml(settings.baseCurrency)}" maxlength="3" /></label>
        <label>Invoice Prefix <input name="invoicePrefix" value="${escapeHtml(settings.invoicePrefix)}" /></label>
        <label>Next Invoice Seq <input type="number" name="invoiceNextSeq" value="${settings.invoiceNextSeq}" /></label>
        <label>Default Bill Format
          <select name="defaultBillFormat">
            <option value="A4" ${settings.defaultBillFormat === 'A4' ? 'selected' : ''}>A4</option>
            <option value="80mm" ${settings.defaultBillFormat === '80mm' ? 'selected' : ''}>80mm Thermal</option>
          </select>
        </label>
        <label>Business Logo (PNG/JPG, max 300KB)
          <input type="file" id="logoFileInput" accept="image/png,image/jpeg" />
        </label>
        <button type="submit" class="btn btn-primary">Save Settings</button>
      </form>

      <div class="danger-zone">
        <h4>Danger Zone (Admin Only)</h4>
        <p>Type <strong>${escapeHtml(settings.businessName)}</strong> to permanently clear all workspace records.</p>
        <div class="inline-form">
          <input id="confirmClearInput" placeholder="Type exact business name" />
          <button id="btnDangerClear" type="button" class="btn btn-danger">Clear Workspace</button>
        </div>
      </div>
    </div>`;

  let logoDataUrl = settings.logoDataUrl || '';
  container.querySelector('#logoFileInput')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 300 * 1024) {
      toast?.('Logo must be 300KB or smaller');
      return;
    }
    logoDataUrl = await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.readAsDataURL(file);
    });
  });

  container.querySelector('#settingsForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    await api('/api/settings', {
      method: 'PUT',
      body: JSON.stringify({
        businessName: String(fd.get('businessName') || ''),
        ownerName: String(fd.get('ownerName') || ''),
        address: String(fd.get('address') || ''),
        gstin: String(fd.get('gstin') || '').trim() || undefined,
        pan: String(fd.get('pan') || '').trim() || undefined,
        baseCurrency: String(fd.get('baseCurrency') || 'INR'),
        invoicePrefix: String(fd.get('invoicePrefix') || 'INV-'),
        invoiceNextSeq: Number(fd.get('invoiceNextSeq') || 1001),
        defaultBillFormat: String(fd.get('defaultBillFormat') || 'A4'),
        logoDataUrl,
      }),
    });
    toast?.('Settings saved');
  });

  container.querySelector('#btnDangerClear')?.addEventListener('click', async () => {
    const confirmBusinessName = container.querySelector('#confirmClearInput')?.value || '';
    await api('/api/workspace/clear', {
      method: 'POST',
      body: JSON.stringify({ confirmBusinessName }),
    });
    toast?.('Workspace cleared');
    onCleared?.();
  });
}

