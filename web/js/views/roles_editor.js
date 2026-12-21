import { escapeHtml } from '../utils.js';

export function mountRolesEditorView(container, roles = [], permissions = [], onSave, onClone) {
  let selectedRole = roles[0] ?? null;
  let draftPerms = new Set(selectedRole?.permissions ?? []);
  let searchTerm = '';

  function render() {
    const roleOptions = roles
      .map((r) => `<option value="${escapeHtml(r.id)}" ${selectedRole?.id === r.id ? 'selected' : ''}>${escapeHtml(r.name)}${r.isSystem ? ' (System)' : ''}</option>`)
      .join('');

    const grouped = {};
    const q = searchTerm.trim().toLowerCase();
    for (const p of permissions) {
      if (q && !p.label.toLowerCase().includes(q) && !p.key.toLowerCase().includes(q) && !p.module.toLowerCase().includes(q)) {
        continue;
      }
      if (!grouped[p.module]) grouped[p.module] = [];
      grouped[p.module].push(p);
    }

    const groupsHtml = Object.entries(grouped)
      .map(([mod, list]) => {
        const itemsHtml = list
          .map((p) => `
            <label class="perm-row" style="display:flex;gap:8px;align-items:flex-start;padding:6px 0;border-bottom:1px solid var(--border,#e5e7eb);">
              <input type="checkbox" data-perm="${escapeHtml(p.key)}" ${draftPerms.has(p.key) ? 'checked' : ''} ${selectedRole?.isSystem ? 'disabled' : ''} />
              <span>
                <strong>${escapeHtml(p.label)}</strong> <code class="muted">${escapeHtml(p.key)}</code><br />
                <span class="muted" style="font-size:0.85em;">${escapeHtml(p.description)}</span>
              </span>
            </label>
          `)
          .join('');
        return `
          <div class="card" style="margin-top:12px;">
            <div class="card-header">
              <strong style="text-transform:uppercase;letter-spacing:0.04em;">${escapeHtml(mod)}</strong>
              ${selectedRole?.isSystem ? '' : `<button class="btn btn-sm" data-toggle-group="${escapeHtml(mod)}">Toggle Group</button>`}
            </div>
            <div>${itemsHtml}</div>
          </div>
        `;
      })
      .join('');

    container.innerHTML = `
      <div class="card">
        <div class="card-header">
          <div>
            <h2>Roles & Permission Matrix</h2>
            <p class="muted">Inspect system roles or clone them to create custom access profiles.</p>
          </div>
          <div class="row-actions" style="display:flex;gap:8px;flex-wrap:wrap;">
            <select id="roles-select">${roleOptions}</select>
            <input type="search" id="roles-search" value="${escapeHtml(searchTerm)}" placeholder="Filter permissions..." />
            <button class="btn" id="roles-clone-btn">Clone Role</button>
            ${selectedRole?.isSystem ? '' : '<button class="btn btn-primary" id="roles-save-btn">Save Changes</button>'}
          </div>
        </div>
        <div>
          ${selectedRole?.isSystem ? '<p class="muted">System roles are read-only. Click Clone Role to customize permissions.</p>' : ''}
          ${groupsHtml || '<div class="empty">No matching permissions.</div>'}
        </div>
      </div>
    `;

    const sel = container.querySelector('#roles-select');
    if (sel) {
      sel.addEventListener('change', () => {
        selectedRole = roles.find((r) => r.id === sel.value) ?? null;
        draftPerms = new Set(selectedRole?.permissions ?? []);
        render();
      });
    }

    const search = container.querySelector('#roles-search');
    if (search) {
      search.addEventListener('input', () => {
        searchTerm = search.value;
        render();
      });
    }

    container.querySelectorAll('[data-perm]').forEach((chk) => {
      chk.addEventListener('change', () => {
        const key = chk.getAttribute('data-perm');
        if (chk.checked) draftPerms.add(key);
        else draftPerms.delete(key);
      });
    });

    container.querySelectorAll('[data-toggle-group]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mod = btn.getAttribute('data-toggle-group');
        const modKeys = permissions.filter((p) => p.module === mod).map((p) => p.key);
        const allChecked = modKeys.every((k) => draftPerms.has(k));
        for (const k of modKeys) {
          if (allChecked) draftPerms.delete(k);
          else draftPerms.add(k);
        }
        render();
      });
    });

    const cloneBtn = container.querySelector('#roles-clone-btn');
    if (cloneBtn && typeof onClone === 'function' && selectedRole) {
      cloneBtn.addEventListener('click', () => onClone(selectedRole.id));
    }

    const saveBtn = container.querySelector('#roles-save-btn');
    if (saveBtn && typeof onSave === 'function' && selectedRole && !selectedRole.isSystem) {
      saveBtn.addEventListener('click', () => onSave(selectedRole.id, [...draftPerms]));
    }
  }

  render();
}

