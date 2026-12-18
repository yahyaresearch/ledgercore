import { escapeHtml } from '../utils.js';

export const FIELD_VALIDATORS = {
  gstin: (v) => !v || /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(v.toUpperCase()),
  pan: (v) => !v || /^[A-Z]{5}[0-9]{4}[A-Z]$/.test(v.toUpperCase()),
  ifsc: (v) => !v || /^[A-Z]{4}0[A-Z0-9]{6}$/.test(v.toUpperCase()),
  phone: (v) => !v || /^[0-9+\-\s]{7,15}$/.test(v),
  email: (v) => !v || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v),
};

export function renderFormField({ name, label, type = 'text', value = '', required = false, placeholder = '', options = [] }) {
  if (type === 'select') {
    return `
      <label class="field">${escapeHtml(label)}
        <select name="${escapeHtml(name)}" ${required ? 'required' : ''}>
          ${options.map((o) => `<option value="${escapeHtml(o.value)}" ${String(o.value) === String(value) ? 'selected' : ''}>${escapeHtml(o.label)}</option>`).join('')}
        </select>
        <span class="error-text" data-err-for="${escapeHtml(name)}" hidden></span>
      </label>`;
  }
  return `
    <label class="field">${escapeHtml(label)}
      <input type="${escapeHtml(type)}" name="${escapeHtml(name)}" value="${escapeHtml(String(value))}" placeholder="${escapeHtml(placeholder)}" ${required ? 'required' : ''} />
      <span class="error-text" data-err-for="${escapeHtml(name)}" hidden></span>
    </label>`;
}

export function validateFormFields(form, rules) {
  let valid = true;
  const fd = new FormData(form);
  for (const [name, rule] of Object.entries(rules)) {
    const val = String(fd.get(name) ?? '').trim();
    const errEl = form.querySelector(`[data-err-for="${name}"]`);
    let msg = '';
    if (rule.required && !val) msg = 'Required';
    else if (rule.validator && !rule.validator(val)) msg = rule.message || 'Invalid format';
    if (errEl) {
      errEl.textContent = msg;
      errEl.hidden = !msg;
    }
    if (msg) valid = false;
  }
  return valid;
}

