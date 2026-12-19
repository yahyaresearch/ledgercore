import { escapeHtml } from '../utils.js';

export const FIELD_VALIDATORS = {
  gstin: (v) => !v || /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(String(v).trim().toUpperCase()),
  pan: (v) => !v || /^[A-Z]{5}[0-9]{4}[A-Z]$/.test(String(v).trim().toUpperCase()),
  ifsc: (v) => !v || /^[A-Z]{4}0[A-Z0-9]{6}$/.test(String(v).trim().toUpperCase()),
  phone: (v) => !v || /^[0-9+\-\s]{7,15}$/.test(String(v).trim()),
  email: (v) => !v || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v).trim()),
  date: (v) => !v || /^\d{4}-\d{2}-\d{2}$/.test(String(v).trim()),
  money: (v) => !v || /^-?\d+(?:\.\d{1,2})?$/.test(String(v).replace(/,/g, '').trim()),
  integer: (v) => !v || /^-?\d+$/.test(String(v).trim()),
};

export const INPUT_MASKS = {
  gstin: (raw) => String(raw || '').toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, 15),
  pan: (raw) => String(raw || '').toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, 10),
  ifsc: (raw) => String(raw || '').toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, 11),
  phone: (raw) => String(raw || '').replace(/[^0-9+\-\s]/g, '').slice(0, 15),
  money: (raw) => {
    const cleaned = String(raw || '').replace(/[^0-9.-]/g, '');
    const parts = cleaned.split('.');
    if (parts.length > 2) return `${parts[0]}.${parts.slice(1).join('')}`;
    if (parts.length === 2) return `${parts[0]}.${parts[1].slice(0, 2)}`;
    return cleaned;
  },
  currency: (raw) => String(raw || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 3),
};

export function parseMoneyDisplayToMinor(displayVal) {
  const clean = String(displayVal ?? '').replace(/,/g, '').trim();
  if (!clean) return 0;
  if (!/^-?\d+(?:\.\d{1,2})?$/.test(clean)) return 0;
  const neg = clean.startsWith('-');
  const abs = neg ? clean.slice(1) : clean;
  const [whole, frac = ''] = abs.split('.');
  const minor = Number(whole) * 100 + Number(frac.padEnd(2, '0'));
  return neg ? -minor : minor;
}

export function formatMinorToMoneyInput(minor) {
  const n = Number(minor || 0);
  return (n / 100).toFixed(2);
}

export function renderFormField({
  name,
  label,
  type = 'text',
  value = '',
  required = false,
  placeholder = '',
  options = [],
  mask = '',
  helpText = '',
  disabled = false,
  spanFull = false,
}) {
  const errId = `err_${name}`;
  const helpId = `help_${name}`;
  const cls = `field${spanFull ? ' full-span' : ''}`;
  const maskAttr = mask ? `data-mask="${escapeHtml(mask)}"` : '';

  if (type === 'select') {
    return `
      <label class="${cls}" for="fld_${escapeHtml(name)}">${escapeHtml(label)}${required ? ' *' : ''}
        <select id="fld_${escapeHtml(name)}" name="${escapeHtml(name)}" ${required ? 'required' : ''} ${disabled ? 'disabled' : ''} aria-describedby="${escapeHtml(errId)}">
          ${options.map((o) => `<option value="${escapeHtml(String(o.value))}" ${String(o.value) === String(value) ? 'selected' : ''}>${escapeHtml(String(o.label))}</option>`).join('')}
        </select>
        ${helpText ? `<span class="muted" id="${escapeHtml(helpId)}">${escapeHtml(helpText)}</span>` : ''}
        <span class="error-text" id="${escapeHtml(errId)}" data-err-for="${escapeHtml(name)}" role="alert" hidden></span>
      </label>`;
  }

  if (type === 'textarea') {
    return `
      <label class="${cls}" for="fld_${escapeHtml(name)}">${escapeHtml(label)}${required ? ' *' : ''}
        <textarea id="fld_${escapeHtml(name)}" name="${escapeHtml(name)}" rows="3" placeholder="${escapeHtml(placeholder)}" ${required ? 'required' : ''} ${disabled ? 'disabled' : ''} aria-describedby="${escapeHtml(errId)}">${escapeHtml(String(value))}</textarea>
        ${helpText ? `<span class="muted" id="${escapeHtml(helpId)}">${escapeHtml(helpText)}</span>` : ''}
        <span class="error-text" id="${escapeHtml(errId)}" data-err-for="${escapeHtml(name)}" role="alert" hidden></span>
      </label>`;
  }

  if (type === 'checkbox') {
    return `
      <label class="${cls}" style="flex-direction:row; align-items:center; gap:8px;" for="fld_${escapeHtml(name)}">
        <input id="fld_${escapeHtml(name)}" type="checkbox" name="${escapeHtml(name)}" ${value ? 'checked' : ''} ${disabled ? 'disabled' : ''} aria-describedby="${escapeHtml(errId)}" />
        <span>${escapeHtml(label)}</span>
        <span class="error-text" id="${escapeHtml(errId)}" data-err-for="${escapeHtml(name)}" role="alert" hidden></span>
      </label>`;
  }

  return `
    <label class="${cls}" for="fld_${escapeHtml(name)}">${escapeHtml(label)}${required ? ' *' : ''}
      <input id="fld_${escapeHtml(name)}" type="${escapeHtml(type)}" name="${escapeHtml(name)}" value="${escapeHtml(String(value))}" placeholder="${escapeHtml(placeholder)}" ${maskAttr} ${required ? 'required' : ''} ${disabled ? 'disabled' : ''} aria-describedby="${escapeHtml(errId)}" />
      ${helpText ? `<span class="muted" id="${escapeHtml(helpId)}">${escapeHtml(helpText)}</span>` : ''}
      <span class="error-text" id="${escapeHtml(errId)}" data-err-for="${escapeHtml(name)}" role="alert" hidden></span>
    </label>`;
}

export function validateFormFields(form, rules) {
  let valid = true;
  let firstInvalidEl = null;
  const fd = new FormData(form);

  for (const [name, rule] of Object.entries(rules)) {
    const inputEl = form.querySelector(`[name="${name}"]`);
    if (inputEl && inputEl.closest('[data-dep-hidden="1"]')) {
      continue;
    }
    const val = String(fd.get(name) ?? '').trim();
    const errEl = form.querySelector(`[data-err-for="${name}"]`);
    let msg = '';

    if (rule.required && !val) {
      msg = rule.requiredMessage || 'This field is required';
    } else if (rule.minLength && val.length < rule.minLength) {
      msg = `Minimum ${rule.minLength} characters required`;
    } else if (rule.maxLength && val.length > rule.maxLength) {
      msg = `Maximum ${rule.maxLength} characters allowed`;
    } else if (rule.validator && !rule.validator(val, fd)) {
      msg = rule.message || 'Invalid format';
    }

    if (errEl) {
      errEl.textContent = msg;
      errEl.hidden = !msg;
    }
    if (inputEl) {
      inputEl.setAttribute('aria-invalid', msg ? 'true' : 'false');
    }
    if (msg) {
      valid = false;
      if (!firstInvalidEl && inputEl) firstInvalidEl = inputEl;
    }
  }

  if (firstInvalidEl && typeof firstInvalidEl.focus === 'function') {
    firstInvalidEl.focus();
  }
  return valid;
}

export function applyInputMasks(form) {
  if (!form) return;
  form.querySelectorAll('[data-mask]').forEach((input) => {
    input.addEventListener('input', () => {
      const maskType = input.getAttribute('data-mask');
      const fn = INPUT_MASKS[maskType];
      if (!fn) return;
      const next = fn(input.value);
      if (input.value !== next) {
        input.value = next;
      }
    });
  });
}

export function attachDependentFields(form, dependencies = []) {
  if (!form || !dependencies.length) return () => {};
  const evaluate = () => {
    const fd = new FormData(form);
    for (const dep of dependencies) {
      const targetEl = form.querySelector(`[name="${dep.targetField}"]`)?.closest('.field');
      if (!targetEl) continue;
      const actual = String(fd.get(dep.sourceField) ?? '');
      const visible = dep.when ? dep.when(actual, fd) : actual === String(dep.equals ?? '');
      targetEl.hidden = !visible;
      targetEl.setAttribute('data-dep-hidden', visible ? '0' : '1');
    }
  };
  form.addEventListener('change', evaluate);
  form.addEventListener('input', evaluate);
  evaluate();
  return () => {
    form.removeEventListener('change', evaluate);
    form.removeEventListener('input', evaluate);
  };
}

export function renderAutocompleteField({ name, label, value = '', placeholder = '', required = false }) {
  return `
    <label class="field" style="position:relative;" for="ac_${escapeHtml(name)}">${escapeHtml(label)}${required ? ' *' : ''}
      <input id="ac_${escapeHtml(name)}" type="text" name="${escapeHtml(name)}" value="${escapeHtml(value)}" placeholder="${escapeHtml(placeholder)}" autocomplete="off" ${required ? 'required' : ''} />
      <div class="card ac-dropdown" data-ac-list="${escapeHtml(name)}" hidden style="position:absolute; top:100%; left:0; right:0; z-index:40; padding:4px; max-height:180px; overflow-y:auto;"></div>
      <span class="error-text" data-err-for="${escapeHtml(name)}" role="alert" hidden></span>
    </label>`;
}

export function bindAutocomplete(form, fieldName, fetchOptionsFn, onSelect) {
  const input = form.querySelector(`input[name="${fieldName}"]`);
  const listEl = form.querySelector(`[data-ac-list="${fieldName}"]`);
  if (!input || !listEl) return;

  let timer = null;
  const close = () => {
    listEl.hidden = true;
  };

  input.addEventListener('input', () => {
    clearTimeout(timer);
    const q = input.value.trim();
    if (q.length < 1) {
      close();
      return;
    }
    timer = setTimeout(async () => {
      const items = await fetchOptionsFn(q);
      if (!items || items.length === 0) {
        close();
        return;
      }
      listEl.innerHTML = items
        .slice(0, 10)
        .map(
          (item, idx) =>
            `<button type="button" class="btn btn-ghost" data-ac-idx="${idx}" style="width:100%; justify-content:space-between;"><span>${escapeHtml(item.label)}</span><span class="muted">${escapeHtml(item.sub || '')}</span></button>`,
        )
        .join('');
      listEl.hidden = false;
      listEl.querySelectorAll('[data-ac-idx]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const picked = items[Number(btn.getAttribute('data-ac-idx'))];
          input.value = picked.value ?? picked.label;
          close();
          onSelect?.(picked);
        });
      });
    }, 150);
  });

  document.addEventListener('click', (e) => {
    if (!e.target.closest?.(`[for="ac_${fieldName}"]`)) close();
  });
}

export function mountFileDropzone(container, { accept = ['application/pdf', 'image/png', 'image/jpeg'], maxBytes = 5 * 1024 * 1024, onFileSelected }) {
  if (!container) return;
  container.innerHTML = `
    <div class="card dropzone-box" style="border-style:dashed; text-align:center; padding:18px; cursor:pointer;" tabindex="0" role="button" aria-label="Upload file">
      <p style="margin:0 0 6px 0;"><strong>Drop PDF, PNG, or JPG here</strong> or click to browse</p>
      <p class="muted" style="margin:0;">Maximum size ${Math.round(maxBytes / 1048576)} MB</p>
      <input type="file" hidden />
      <div class="error-text drop-err" hidden></div>
      <div class="muted drop-status" style="margin-top:6px;"></div>
    </div>`;

  const box = container.querySelector('.dropzone-box');
  const fileInput = container.querySelector('input[type="file"]');
  const errEl = container.querySelector('.drop-err');
  const statusEl = container.querySelector('.drop-status');

  const handleFile = (file) => {
    if (!file) return;
    errEl.hidden = true;
    if (file.size > maxBytes) {
      errEl.textContent = `File exceeds ${Math.round(maxBytes / 1048576)} MB limit`;
      errEl.hidden = false;
      return;
    }
    if (accept.length > 0 && file.type && !accept.includes(file.type)) {
      errEl.textContent = `Unsupported file type: ${file.type}`;
      errEl.hidden = false;
      return;
    }
    statusEl.textContent = `Selected: ${file.name} (${Math.round(file.size / 1024)} KB)`;
    onFileSelected?.(file);
  };

  box?.addEventListener('click', () => fileInput?.click());
  box?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      fileInput?.click();
    }
  });
  fileInput?.addEventListener('change', (e) => handleFile(e.target.files?.[0]));
  box?.addEventListener('dragover', (e) => {
    e.preventDefault();
    box.style.borderColor = '#1d5fb4';
  });
  box?.addEventListener('dragleave', () => {
    box.style.borderColor = '';
  });
  box?.addEventListener('drop', (e) => {
    e.preventDefault();
    box.style.borderColor = '';
    handleFile(e.dataTransfer?.files?.[0]);
  });
}

export function mountRepeatingLineItems(container, { initialLines = [], itemOptions = [], onChange }) {
  let lines = initialLines.length > 0 ? initialLines.map((l) => ({ ...l })) : [{ description: '', qty: 1, unitPriceMinor: 0, taxRateBps: 1800 }];

  function computeTotals() {
    let subtotalMinor = 0;
    let taxMinor = 0;
    for (const l of lines) {
      const lineBase = Math.round(Number(l.qty || 0) * Number(l.unitPriceMinor || 0));
      const lineTax = Math.round((lineBase * Number(l.taxRateBps || 0)) / 10000);
      subtotalMinor += lineBase;
      taxMinor += lineTax;
    }
    return { subtotalMinor, taxMinor, grandTotalMinor: subtotalMinor + taxMinor };
  }

  function draw() {
    const totals = computeTotals();
    container.innerHTML = `
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Description / Item</th>
              <th class="num" style="width:90px;">Qty</th>
              <th class="num" style="width:130px;">Unit Price (Rs.)</th>
              <th class="num" style="width:100px;">GST %</th>
              <th class="num" style="width:120px;">Line Total</th>
              <th style="width:70px;"></th>
            </tr>
          </thead>
          <tbody>
            ${lines
              .map((l, idx) => {
                const base = Math.round(Number(l.qty || 0) * Number(l.unitPriceMinor || 0));
                const tax = Math.round((base * Number(l.taxRateBps || 0)) / 10000);
                return `
                  <tr data-line-idx="${idx}">
                    <td>
                      <input type="text" data-lf="description" list="lineItemOpts" value="${escapeHtml(l.description || '')}" placeholder="Description" required />
                    </td>
                    <td><input type="number" class="num" data-lf="qty" min="1" value="${Number(l.qty || 1)}" /></td>
                    <td><input type="number" class="num" data-lf="price" step="0.01" min="0" value="${formatMinorToMoneyInput(l.unitPriceMinor)}" /></td>
                    <td>
                      <select data-lf="tax">
                        <option value="0" ${l.taxRateBps === 0 ? 'selected' : ''}>0%</option>
                        <option value="500" ${l.taxRateBps === 500 ? 'selected' : ''}>5%</option>
                        <option value="1200" ${l.taxRateBps === 1200 ? 'selected' : ''}>12%</option>
                        <option value="1800" ${l.taxRateBps === 1800 ? 'selected' : ''}>18%</option>
                        <option value="2800" ${l.taxRateBps === 2800 ? 'selected' : ''}>28%</option>
                      </select>
                    </td>
                    <td class="num tabular-nums">${formatMinorToMoneyInput(base + tax)}</td>
                    <td><button type="button" class="btn btn-ghost" data-del-line="${idx}" ${lines.length <= 1 ? 'disabled' : ''}>X</button></td>
                  </tr>`;
              })
              .join('')}
          </tbody>
        </table>
      </div>
      <datalist id="lineItemOpts">${itemOptions.map((o) => `<option value="${escapeHtml(o.label)}"></option>`).join('')}</datalist>
      <div class="actions-row" style="justify-content:space-between; margin-top:10px;">
        <button type="button" class="btn btn-secondary" id="addLineItemBtn">+ Add Line</button>
        <div class="actions-row tabular-nums" style="gap:16px;">
          <span>Subtotal: <strong>Rs. ${formatMinorToMoneyInput(totals.subtotalMinor)}</strong></span>
          <span>Tax: <strong>Rs. ${formatMinorToMoneyInput(totals.taxMinor)}</strong></span>
          <span>Total: <strong>Rs. ${formatMinorToMoneyInput(totals.grandTotalMinor)}</strong></span>
        </div>
      </div>`;

    container.querySelector('#addLineItemBtn')?.addEventListener('click', () => {
      lines.push({ description: '', qty: 1, unitPriceMinor: 0, taxRateBps: 1800 });
      draw();
      onChange?.(lines, computeTotals());
    });

    container.querySelectorAll('[data-del-line]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.getAttribute('data-del-line'));
        if (lines.length > 1) {
          lines.splice(idx, 1);
          draw();
          onChange?.(lines, computeTotals());
        }
      });
    });

    container.querySelectorAll('tbody tr[data-line-idx]').forEach((tr) => {
      const idx = Number(tr.getAttribute('data-line-idx'));
      tr.querySelectorAll('[data-lf]').forEach((el) => {
        el.addEventListener('change', () => {
          const f = el.getAttribute('data-lf');
          if (f === 'description') lines[idx].description = el.value;
          if (f === 'qty') lines[idx].qty = Math.max(1, Number(el.value || 1));
          if (f === 'price') lines[idx].unitPriceMinor = parseMoneyDisplayToMinor(el.value);
          if (f === 'tax') lines[idx].taxRateBps = Number(el.value || 0);
          draw();
          onChange?.(lines, computeTotals());
        });
      });
    });
  }

  draw();
  return {
    getLines: () => lines.map((l) => ({ ...l })),
    getTotals: computeTotals,
  };
}

export function saveFormDraft(draftKey, form) {
  if (!draftKey || !form) return;
  const fd = new FormData(form);
  const obj = {};
  for (const [k, v] of fd.entries()) {
    obj[k] = typeof v === 'string' ? v : '';
  }
  localStorage.setItem(`lc_draft_${draftKey}`, JSON.stringify({ savedAt: Date.now(), data: obj }));
}

export function loadFormDraft(draftKey, form) {
  if (!draftKey || !form) return false;
  try {
    const raw = localStorage.getItem(`lc_draft_${draftKey}`);
    if (!raw) return false;
    const parsed = JSON.parse(raw);
    if (!parsed?.data) return false;
    for (const [k, v] of Object.entries(parsed.data)) {
      const el = form.querySelector(`[name="${k}"]`);
      if (el && el.type !== 'file') el.value = String(v);
    }
    return true;
  } catch {
    return false;
  }
}

export function clearFormDraft(draftKey) {
  if (draftKey) localStorage.removeItem(`lc_draft_${draftKey}`);
}

export function installDirtyGuard(form, draftKey = '') {
  if (!form) return { isDirty: () => false, resetDirty: () => {}, destroy: () => {} };
  let dirty = false;

  const markDirty = () => {
    dirty = true;
    if (draftKey) saveFormDraft(draftKey, form);
  };
  const onBeforeUnload = (e) => {
    if (dirty) {
      e.preventDefault();
      e.returnValue = '';
    }
  };

  form.addEventListener('input', markDirty);
  form.addEventListener('change', markDirty);
  window.addEventListener('beforeunload', onBeforeUnload);

  return {
    isDirty: () => dirty,
    resetDirty: () => {
      dirty = false;
      if (draftKey) clearFormDraft(draftKey);
    },
    destroy: () => {
      form.removeEventListener('input', markDirty);
      form.removeEventListener('change', markDirty);
      window.removeEventListener('beforeunload', onBeforeUnload);
    },
  };
}

export function serializeFormToPayload(form, schemaFields = []) {
  const fd = new FormData(form);
  const out = {};
  for (const field of schemaFields) {
    const raw = fd.get(field.name);
    if (field.type === 'checkbox') {
      out[field.name] = Boolean(form.querySelector(`input[name="${field.name}"]`)?.checked);
    } else if (field.type === 'number' || field.mask === 'money') {
      out[field.name] = field.mask === 'money' ? parseMoneyDisplayToMinor(raw) : Number(raw || 0);
    } else {
      out[field.name] = String(raw ?? '').trim();
    }
  }
  return out;
}

export function mountSchemaForm(container, options) {
  const {
    fields = [],
    rules = {},
    dependencies = [],
    draftKey = '',
    submitLabel = 'Save',
    cancelLabel = 'Cancel',
    onSubmit,
    onCancel,
  } = options;

  container.innerHTML = `
    <form class="stack-form" novalidate>
      <div class="wizard-grid">
        ${fields.map((f) => renderFormField(f)).join('')}
      </div>
      <div class="error-text form-global-err" role="alert" hidden></div>
      <div class="actions-row" style="justify-content:flex-end;">
        ${onCancel ? `<button type="button" class="btn btn-secondary" data-form-cancel>${escapeHtml(cancelLabel)}</button>` : ''}
        <button type="submit" class="btn btn-primary" data-form-submit>${escapeHtml(submitLabel)}</button>
      </div>
    </form>`;

  const form = container.querySelector('form');
  const globalErr = container.querySelector('.form-global-err');
  if (draftKey) loadFormDraft(draftKey, form);

  applyInputMasks(form);
  const depCleanup = attachDependentFields(form, dependencies);
  const guard = installDirtyGuard(form, draftKey);

  form.querySelector('[data-form-cancel]')?.addEventListener('click', () => {
    guard.resetDirty();
    onCancel?.();
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (globalErr) globalErr.hidden = true;
    if (!validateFormFields(form, rules)) return;
    const submitBtn = form.querySelector('[data-form-submit]');
    if (submitBtn) submitBtn.disabled = true;
    try {
      const payload = serializeFormToPayload(form, fields);
      await onSubmit?.(payload, form);
      guard.resetDirty();
    } catch (err) {
      if (globalErr) {
        globalErr.textContent = err?.message || 'Save failed';
        globalErr.hidden = false;
      }
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  });

  return {
    form,
    isDirty: guard.isDirty,
    destroy: () => {
      depCleanup();
      guard.destroy();
    },
  };
}

export function numberToIndianWords(amountWhole) {
  const n = Math.floor(Math.abs(Number(amountWhole || 0)));
  if (n === 0) return 'Zero';
  const ones = [
    '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
    'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen',
  ];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  const twoDigits = (x) => {
    if (x === 0) return '';
    if (x < 20) return ones[x];
    return `${tens[Math.floor(x / 10)]}${x % 10 ? ` ${ones[x % 10]}` : ''}`;
  };
  const threeDigits = (x) => {
    const h = Math.floor(x / 100);
    const rem = x % 100;
    const parts = [];
    if (h > 0) parts.push(`${ones[h]} Hundred`);
    if (rem > 0) parts.push(twoDigits(rem));
    return parts.join(' ');
  };

  const crore = Math.floor(n / 10_000_000);
  const lakh = Math.floor((n % 10_000_000) / 100_000);
  const thousand = Math.floor((n % 100_000) / 1000);
  const rest = n % 1000;

  const out = [];
  if (crore > 0) out.push(`${twoDigits(crore)} Crore`);
  if (lakh > 0) out.push(`${twoDigits(lakh)} Lakh`);
  if (thousand > 0) out.push(`${twoDigits(thousand)} Thousand`);
  if (rest > 0) out.push(threeDigits(rest));
  return out.join(' ').trim();
}

export function minorToIndianCurrencyWords(minor) {
  const abs = Math.abs(Math.round(Number(minor || 0)));
  const rupees = Math.floor(abs / 100);
  const paise = abs % 100;
  const prefix = minor < 0 ? 'Minus ' : '';
  const rText = `${numberToIndianWords(rupees)} Rupees`;
  const pText = paise > 0 ? ` and ${numberToIndianWords(paise)} Paise` : '';
  return `${prefix}${rText}${pText} Only`;
}

export const FORM_RULE_PRESETS = {
  party: {
    name: { required: true, minLength: 2, maxLength: 140 },
    email: { validator: FIELD_VALIDATORS.email, message: 'Enter a valid email address' },
    phone: { validator: FIELD_VALIDATORS.phone, message: 'Enter a valid phone number' },
    gstin: { validator: FIELD_VALIDATORS.gstin, message: 'GSTIN must be 15 characters (e.g. 29ABCDE1234F1Z5)' },
    pan: { validator: FIELD_VALIDATORS.pan, message: 'PAN must be 10 characters (e.g. ABCDE1234F)' },
  },
  bankAccount: {
    accountNumber: { required: true, minLength: 6, maxLength: 32 },
    ifsc: { required: true, validator: FIELD_VALIDATORS.ifsc, message: 'IFSC must be 11 characters (e.g. HDFC0001234)' },
  },
  employee: {
    empCode: { required: true, minLength: 2, maxLength: 24 },
    fullName: { required: true, minLength: 2, maxLength: 120 },
    basicMinor: { required: true, validator: FIELD_VALIDATORS.money, message: 'Enter a valid numeric amount' },
  },
};

export function computeFormDiff(beforeObj = {}, afterObj = {}) {
  const keys = new Set([...Object.keys(beforeObj), ...Object.keys(afterObj)]);
  const diffs = [];
  for (const k of keys) {
    const a = beforeObj[k] ?? '';
    const b = afterObj[k] ?? '';
    if (String(a) !== String(b)) {
      diffs.push({ field: k, before: String(a), after: String(b) });
    }
  }
  return diffs;
}

export function renderFormDiffTable(diffs = []) {
  if (!diffs.length) return '<div class="muted">No changes made.</div>';
  return `
    <div class="table-wrap">
      <table>
        <thead><tr><th>Field</th><th>Previous</th><th>New</th></tr></thead>
        <tbody>
          ${diffs.map((d) => `<tr><td><strong>${escapeHtml(d.field)}</strong></td><td class="muted">${escapeHtml(d.before)}</td><td>${escapeHtml(d.after)}</td></tr>`).join('')}
        </tbody>
      </table>
    </div>`;
}

export function mountMultiStepForm(container, { steps = [], initialData = {}, submitLabel = 'Finish', onFinish }) {
  let stepIdx = 0;
  const state = { ...initialData };

  function draw() {
    const cur = steps[stepIdx];
    if (!cur) return;
    container.innerHTML = `
      <div class="card">
        <div class="wizard-steps">
          ${steps.map((s, i) => `<div class="wizard-step ${i < stepIdx ? 'done' : i === stepIdx ? 'active' : ''}">${i + 1}. ${escapeHtml(s.title)}</div>`).join('')}
        </div>
        <form id="multiStepForm" novalidate>
          <div class="wizard-grid">
            ${cur.fields.map((f) => renderFormField({ ...f, value: state[f.name] ?? f.value ?? '' })).join('')}
          </div>
          <div class="error-text ms-err" role="alert" hidden></div>
          <div class="wizard-actions">
            <button type="button" class="btn btn-secondary ms-back" ${stepIdx === 0 ? 'disabled' : ''}>Back</button>
            <button type="submit" class="btn btn-primary ms-next">${stepIdx === steps.length - 1 ? escapeHtml(submitLabel) : 'Next'}</button>
          </div>
        </form>
      </div>`;

    const form = container.querySelector('#multiStepForm');
    applyInputMasks(form);
    const first = form?.querySelector('input, select, textarea');
    first?.focus();

    container.querySelector('.ms-back')?.addEventListener('click', () => {
      if (stepIdx > 0) {
        stepIdx -= 1;
        draw();
      }
    });

    form?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (cur.rules && !validateFormFields(form, cur.rules)) return;
      Object.assign(state, serializeFormToPayload(form, cur.fields));
      if (stepIdx < steps.length - 1) {
        stepIdx += 1;
        draw();
        return;
      }
      const nextBtn = container.querySelector('.ms-next');
      const errEl = container.querySelector('.ms-err');
      if (nextBtn) nextBtn.disabled = true;
      try {
        await onFinish?.(state);
      } catch (err) {
        if (errEl) {
          errEl.textContent = err?.message || 'Submission failed';
          errEl.hidden = false;
        }
        if (nextBtn) nextBtn.disabled = false;
      }
    });
  }

  draw();
  return { getData: () => ({ ...state }) };
}

export function attachAmountWordsPreview(inputEl, outputEl) {
  if (!inputEl || !outputEl) return () => {};
  const update = () => {
    const minor = parseMoneyDisplayToMinor(inputEl.value);
    outputEl.textContent = minorToIndianCurrencyWords(minor);
  };
  inputEl.addEventListener('input', update);
  update();
  return () => inputEl.removeEventListener('input', update);
}

export function renderDateRangeGroup({ fromName = 'fromDate', toName = 'toDate', fromVal = '', toVal = '' } = {}) {
  return `
    <div class="actions-row">
      ${renderFormField({ name: fromName, label: 'From Date', type: 'date', value: fromVal })}
      ${renderFormField({ name: toName, label: 'To Date', type: 'date', value: toVal })}
    </div>`;
}

export function setFieldError(form, fieldName, message) {
  if (!form) return;
  const errEl = form.querySelector(`[data-err-for="${fieldName}"]`);
  const inputEl = form.querySelector(`[name="${fieldName}"]`);
  if (errEl) {
    errEl.textContent = message || '';
    errEl.hidden = !message;
  }
  if (inputEl) {
    inputEl.setAttribute('aria-invalid', message ? 'true' : 'false');
  }
}

export function clearAllFormErrors(form) {
  if (!form) return;
  form.querySelectorAll('[data-err-for]').forEach((el) => {
    el.textContent = '';
    el.hidden = true;
  });
  form.querySelectorAll('[aria-invalid]').forEach((el) => {
    el.setAttribute('aria-invalid', 'false');
  });
}

export function disableFormDuringAsync(form, isBusy) {
  if (!form) return;
  form.querySelectorAll('button, input, select, textarea').forEach((el) => {
    if (isBusy) {
      el.setAttribute('data-prev-disabled', el.disabled ? '1' : '0');
      el.disabled = true;
    } else if (el.getAttribute('data-prev-disabled') !== '1') {
      el.disabled = false;
    }
  });
}

export function renderTagChipsInput({ name, label, tags = [] }) {
  return `
    <label class="field">${escapeHtml(label)}
      <div class="actions-row tag-chips-wrap" data-tag-field="${escapeHtml(name)}" style="border:1px solid #d1d5db; border-radius:6px; padding:6px;">
        <span class="tag-chips-list actions-row">${tags.map((t) => `<span class="badge">${escapeHtml(t)}</span>`).join('')}</span>
        <input type="text" class="tag-chip-entry" placeholder="Type &amp; press Enter" style="border:none; flex:1; min-width:120px; padding:2px;" />
        <input type="hidden" name="${escapeHtml(name)}" value="${escapeHtml(JSON.stringify(tags))}" />
      </div>
    </label>`;
}

export function bindTagChipsInput(form, name) {
  const wrap = form?.querySelector(`[data-tag-field="${name}"]`);
  if (!wrap) return;
  const hidden = wrap.querySelector(`input[name="${name}"]`);
  const entry = wrap.querySelector('.tag-chip-entry');
  const listEl = wrap.querySelector('.tag-chips-list');
  let tags = [];
  try {
    tags = JSON.parse(hidden?.value || '[]');
  } catch {
    tags = [];
  }

  const redraw = () => {
    if (hidden) hidden.value = JSON.stringify(tags);
    if (listEl) {
      listEl.innerHTML = tags
        .map((t, i) => `<span class="badge">${escapeHtml(t)} <button type="button" class="btn btn-ghost" data-rm-tag="${i}" style="padding:0 2px;">x</button></span>`)
        .join('');
      listEl.querySelectorAll('[data-rm-tag]').forEach((b) => {
        b.addEventListener('click', () => {
          tags.splice(Number(b.getAttribute('data-rm-tag')), 1);
          redraw();
        });
      });
    }
  };

  entry?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      const val = entry.value.trim().replace(/,$/, '');
      if (val && !tags.includes(val)) {
        tags.push(val);
        redraw();
      }
      entry.value = '';
    }
  });
  redraw();
}


