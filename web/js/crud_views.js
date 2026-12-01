/**
 * Interactive CRUD UI views for Accounts, Journals, Contacts, Profiles, and Templates.
 * Uses simple labels and inline SVG icons (no emojis).
 */

export const ENTITY_CONFIGS = {
  accounts: {
    title: 'Chart of Accounts',
    endpoint: '/api/crud/accounts',
    listKey: 'accounts',
    itemKey: 'account',
    fields: [
      { name: 'code', label: 'Account Code', type: 'text', required: true, placeholder: '1010' },
      { name: 'name', label: 'Account Name', type: 'text', required: true, placeholder: 'Petty Cash' },
      { name: 'type', label: 'Type', type: 'select', options: ['ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE'] },
      { name: 'currency', label: 'Currency', type: 'text', placeholder: 'INR', defaultValue: 'INR' },
      { name: 'description', label: 'Description', type: 'text', placeholder: 'Optional notes' },
    ],
    columns: [
      { key: 'code', label: 'Code' },
      { key: 'name', label: 'Name' },
      { key: 'type', label: 'Type', badge: true },
      { key: 'currency', label: 'Currency' },
    ],
  },
  journals: {
    title: 'Journal Entries',
    endpoint: '/api/crud/journals',
    listKey: 'journals',
    itemKey: 'journal',
    fields: [
      { name: 'entryDate', label: 'Entry Date', type: 'date', required: true },
      { name: 'reference', label: 'Reference', type: 'text', required: true, placeholder: 'JRN-2026-001' },
      { name: 'description', label: 'Description', type: 'text', required: true, placeholder: 'Monthly office rent' },
      { name: 'amountCents', label: 'Amount (Cents)', type: 'number', placeholder: '50000', defaultValue: 0 },
      { name: 'currency', label: 'Currency', type: 'text', placeholder: 'INR', defaultValue: 'INR' },
      { name: 'status', label: 'Status', type: 'select', options: ['DRAFT', 'POSTED', 'VOID'] },
    ],
    columns: [
      { key: 'entryDate', label: 'Date' },
      { key: 'reference', label: 'Reference' },
      { key: 'description', label: 'Description' },
      { key: 'amountCents', label: 'Amount (Cents)' },
      { key: 'status', label: 'Status', badge: true },
    ],
  },
  contacts: {
    title: 'Vendors & Customers',
    endpoint: '/api/crud/contacts',
    listKey: 'contacts',
    itemKey: 'contact',
    fields: [
      { name: 'kind', label: 'Kind', type: 'select', options: ['CUSTOMER', 'VENDOR', 'BOTH'] },
      { name: 'name', label: 'Name', type: 'text', required: true, placeholder: 'Acme Supplies' },
      { name: 'email', label: 'Email', type: 'email', placeholder: 'billing@acme.example' },
      { name: 'phone', label: 'Phone', type: 'text', placeholder: '+91-80-4000-1000' },
      { name: 'taxNumber', label: 'Tax / GSTIN', type: 'text', placeholder: '29AABCU9603R1ZM' },
      { name: 'currency', label: 'Currency', type: 'text', placeholder: 'INR', defaultValue: 'INR' },
      { name: 'paymentTermsDays', label: 'Payment Terms (Days)', type: 'number', defaultValue: 30 },
    ],
    columns: [
      { key: 'kind', label: 'Kind', badge: true },
      { key: 'name', label: 'Name' },
      { key: 'email', label: 'Email' },
      { key: 'currency', label: 'Currency' },
    ],
  },
  profiles: {
    title: 'Workspace Profiles',
    endpoint: '/api/crud/profiles',
    listKey: 'profiles',
    itemKey: 'profile',
    fields: [
      { name: 'displayName', label: 'Display Name', type: 'text', required: true, placeholder: 'LedgerCore Demo' },
      { name: 'legalName', label: 'Legal Name', type: 'text', placeholder: 'LedgerCore Pvt Ltd' },
      { name: 'taxId', label: 'Tax ID', type: 'text', placeholder: '29AABCU9603R1ZM' },
      { name: 'baseCurrency', label: 'Base Currency', type: 'text', placeholder: 'INR', defaultValue: 'INR' },
      { name: 'contactEmail', label: 'Contact Email', type: 'email', placeholder: 'finance@company.example' },
    ],
    columns: [
      { key: 'displayName', label: 'Display Name' },
      { key: 'legalName', label: 'Legal Name' },
      { key: 'baseCurrency', label: 'Currency' },
      { key: 'taxId', label: 'Tax ID' },
    ],
  },
  templates: {
    title: 'Invoice Templates',
    endpoint: '/api/crud/templates',
    listKey: 'templates',
    itemKey: 'template',
    fields: [
      { name: 'name', label: 'Template Name', type: 'text', required: true, placeholder: 'Standard GST Invoice' },
      { name: 'prefix', label: 'Number Prefix', type: 'text', placeholder: 'INV-', defaultValue: 'INV-' },
      { name: 'defaultCurrency', label: 'Default Currency', type: 'text', placeholder: 'INR', defaultValue: 'INR' },
      { name: 'defaultDueDays', label: 'Default Due Days', type: 'number', defaultValue: 30 },
      { name: 'taxRateBps', label: 'Tax Rate (bps)', type: 'number', defaultValue: 1800 },
      { name: 'footerNotes', label: 'Footer Notes', type: 'text', placeholder: 'Thank you for your business.' },
    ],
    columns: [
      { key: 'name', label: 'Name' },
      { key: 'prefix', label: 'Prefix' },
      { key: 'defaultCurrency', label: 'Currency' },
      { key: 'taxRateBps', label: 'Tax (bps)' },
    ],
  },
};

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function renderCrudWorkspace(root, entityKey, items, editingItem, handlers) {
  const cfg = ENTITY_CONFIGS[entityKey];
  if (!cfg) return;

  const isEditing = Boolean(editingItem);
  const formTitle = isEditing ? `Edit ${cfg.title}` : `New ${cfg.title}`;

  const fieldsHtml = cfg.fields
    .map((field) => {
      const val = isEditing
        ? editingItem[field.name] ?? ''
        : field.defaultValue ?? (field.type === 'date' ? new Date().toISOString().slice(0, 10) : '');

      if (field.type === 'select') {
        const optionsHtml = field.options
          .map((opt) => `<option value="${escapeHtml(opt)}" ${val === opt ? 'selected' : ''}>${escapeHtml(opt)}</option>`)
          .join('');
        return `
          <div class="field">
            <label for="field-${field.name}">${escapeHtml(field.label)}</label>
            <select id="field-${field.name}" name="${field.name}">${optionsHtml}</select>
          </div>`;
      }

      return `
        <div class="field">
          <label for="field-${field.name}">${escapeHtml(field.label)}</label>
          <input
            id="field-${field.name}"
            name="${field.name}"
            type="${field.type}"
            value="${escapeHtml(val)}"
            placeholder="${escapeHtml(field.placeholder ?? '')}"
            ${field.required ? 'required' : ''}
          />
        </div>`;
    })
    .join('');

  const headersHtml = cfg.columns.map((c) => `<th>${escapeHtml(c.label)}</th>`).join('') + '<th>Actions</th>';
  const rowsHtml =
    items.length === 0
      ? `<tr><td colspan="${cfg.columns.length + 1}">No records yet. Use the form on the left to add one.</td></tr>`
      : items
          .map((item) => {
            const cells = cfg.columns
              .map((c) => {
                const raw = item[c.key] ?? '';
                return c.badge
                  ? `<td><span class="badge">${escapeHtml(raw)}</span></td>`
                  : `<td>${escapeHtml(raw)}</td>`;
              })
              .join('');
            return `
              <tr>
                ${cells}
                <td>
                  <div class="btn-row" style="margin-top:0">
                    <button class="btn btn-sm" data-action="edit" data-id="${escapeHtml(item.id)}" type="button">Edit</button>
                    <button class="btn btn-danger btn-sm" data-action="delete" data-id="${escapeHtml(item.id)}" type="button">Delete</button>
                  </div>
                </td>
              </tr>`;
          })
          .join('');

  root.innerHTML = `
    <section class="panel">
      <div class="panel-header">
        <h2 class="panel-title">
          <svg class="svg-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"></path></svg>
          <span>${escapeHtml(formTitle)}</span>
        </h2>
      </div>
      <form id="crud-form" class="form-grid">
        ${fieldsHtml}
        <div class="btn-row">
          <button class="btn btn-primary" type="submit">${isEditing ? 'Save Changes' : 'Create Record'}</button>
          ${isEditing ? '<button class="btn" id="cancel-edit-btn" type="button">Cancel</button>' : ''}
        </div>
      </form>
    </section>

    <section class="panel">
      <div class="panel-header">
        <h2 class="panel-title">
          <svg class="svg-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18M3 12h18M3 18h18"></path></svg>
          <span>${escapeHtml(cfg.title)} (${items.length})</span>
        </h2>
        <button class="btn btn-sm" id="refresh-list-btn" type="button">Refresh</button>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr>${headersHtml}</tr></thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
    </section>
  `;

  const form = root.querySelector('#crud-form');
  form?.addEventListener('submit', (event) => {
    event.preventDefault();
    const formData = new FormData(form);
    const payload = {};
    for (const field of cfg.fields) {
      const raw = formData.get(field.name);
      payload[field.name] = field.type === 'number' ? Number(raw || 0) : String(raw ?? '');
    }
    handlers.onSubmit(payload);
  });

  root.querySelector('#cancel-edit-btn')?.addEventListener('click', () => handlers.onCancelEdit());
  root.querySelector('#refresh-list-btn')?.addEventListener('click', () => handlers.onRefresh());

  root.querySelectorAll('button[data-action="edit"]').forEach((btn) => {
    btn.addEventListener('click', () => handlers.onEdit(btn.getAttribute('data-id')));
  });
  root.querySelectorAll('button[data-action="delete"]').forEach((btn) => {
    btn.addEventListener('click', () => handlers.onDelete(btn.getAttribute('data-id')));
  });
}
