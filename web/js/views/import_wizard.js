import { escapeHtml } from '../utils.js';

export async function renderImportWizardPanel(container, { api, toast }) {
  container.innerHTML = `
    <div class="card">
      <div class="panel-header">
        <div>
          <h3>CSV Import Wizard</h3>
          <p class="muted">Bulk import accounts, customers, vendors, or inventory items with validation preview.</p>
        </div>
      </div>
      <form id="importForm" class="stack-form">
        <div class="form-grid">
          <label>Entity Type
            <select name="entityType">
              <option value="ACCOUNTS">Chart of Accounts</option>
              <option value="CUSTOMERS">Customers</option>
              <option value="VENDORS">Vendors</option>
              <option value="ITEMS">Inventory Items</option>
            </select>
          </label>
          <label>CSV File <input type="file" name="file" accept=".csv,text/csv" /></label>
        </div>
        <label>Or Paste CSV Data
          <textarea name="csvText" rows="5" placeholder="code,name,accountType&#10;1050,Petty Cash,ASSET"></textarea>
        </label>
        <div class="actions-row">
          <button type="button" class="btn btn-secondary" id="importPreviewBtn">Preview &amp; Validate</button>
          <button type="submit" class="btn btn-primary">Commit Import</button>
        </div>
      </form>
      <div id="importPreviewBox" style="margin-top:12px;"></div>
    </div>`;

  const form = container.querySelector('#importForm');
  const box = container.querySelector('#importPreviewBox');

  form?.querySelector('input[type="file"]')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (file) {
      form.querySelector('textarea[name="csvText"]').value = await file.text();
    }
  });

  const buildMapping = (entityType) => {
    if (entityType === 'ACCOUNTS') return { code: 'code', name: 'name', accountType: 'accountType' };
    if (entityType === 'ITEMS') return { sku: 'sku', name: 'name', unit: 'unit' };
    return { name: 'name', email: 'email', phone: 'phone', gstin: 'gstin' };
  };

  container.querySelector('#importPreviewBtn')?.addEventListener('click', async () => {
    const fd = new FormData(form);
    const entityType = fd.get('entityType');
    const res = await api('/api/import/preview', {
      method: 'POST',
      body: JSON.stringify({ entityType, csvText: fd.get('csvText'), mapping: buildMapping(entityType) }),
    });
    box.innerHTML = `<div class="badge badge-success">Valid: ${res.validCount}</div> <div class="badge badge-danger">Errors: ${res.errorCount}</div>`;
  });

  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(form);
    const entityType = fd.get('entityType');
    const out = await api('/api/import/commit', {
      method: 'POST',
      body: JSON.stringify({ entityType, filename: 'import.csv', csvText: fd.get('csvText'), mapping: buildMapping(entityType) }),
    });
    toast?.(`Imported ${out.importedCount} record(s).`);
    box.innerHTML = `<div class="card">Imported ${escapeHtml(String(out.importedCount))} rows (Job ${escapeHtml(out.jobId)}).</div>`;
  });
}

