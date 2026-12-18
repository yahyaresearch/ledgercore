import { escapeHtml } from '../utils.js';

export function renderDataTable(container, options) {
  const {
    columns = [],
    rows = [],
    selectable = false,
    bulkActions = [],
    emptyMessage = 'No records found.',
    onRowClick,
    onBulkAction,
  } = options;

  let sortKey = options.initialSortKey || '';
  let sortDir = options.initialSortDir || 'asc';
  let search = '';
  const selected = new Set();
  const visibleCols = new Set(columns.map((c) => c.key));

  function getSortedFiltered() {
    const q = search.trim().toLowerCase();
    let list = q
      ? rows.filter((r) => columns.some((c) => String(r[c.key] ?? '').toLowerCase().includes(q)))
      : [...rows];
    if (sortKey) {
      list.sort((a, b) => {
        const av = a[sortKey] ?? '';
        const bv = b[sortKey] ?? '';
        const cmp = typeof av === 'number' && typeof bv === 'number' ? av - bv : String(av).localeCompare(String(bv));
        return sortDir === 'asc' ? cmp : -cmp;
      });
    }
    return list;
  }

  function draw() {
    const data = getSortedFiltered();
    const activeCols = columns.filter((c) => visibleCols.has(c.key));
    container.innerHTML = `
      <div class="dt-toolbar actions-row" style="justify-content:space-between; margin-bottom:10px;">
        <input type="search" class="dt-search" placeholder="Filter table..." value="${escapeHtml(search)}" style="max-width:260px;" />
        <div class="actions-row">
          ${selectable && selected.size > 0 ? bulkActions.map((a) => `<button type="button" class="btn btn-secondary" data-bulk="${escapeHtml(a.id)}">${escapeHtml(a.label)} (${selected.size})</button>`).join('') : ''}
          <details class="dt-col-picker">
            <summary class="btn btn-secondary">Columns</summary>
            <div class="card" style="position:absolute; z-index:30; padding:10px; min-width:180px;">
              ${columns.map((c) => `<label style="flex-direction:row; gap:6px; font-weight:400;"><input type="checkbox" data-col-toggle="${escapeHtml(c.key)}" ${visibleCols.has(c.key) ? 'checked' : ''} /> ${escapeHtml(c.label)}</label>`).join('')}
            </div>
          </details>
        </div>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              ${selectable ? '<th><input type="checkbox" class="dt-select-all" /></th>' : ''}
              ${activeCols.map((c) => `<th class="${c.align === 'right' ? 'num' : ''}" data-sort="${escapeHtml(c.key)}" style="cursor:pointer;">${escapeHtml(c.label)}${sortKey === c.key ? (sortDir === 'asc' ? ' ▲' : ' ▼') : ''}</th>`).join('')}
            </tr>
          </thead>
          <tbody>
            ${data.length === 0
              ? `<tr><td colspan="${activeCols.length + (selectable ? 1 : 0)}" class="muted">${escapeHtml(emptyMessage)}</td></tr>`
              : data.map((row, idx) => `
                <tr data-row-idx="${idx}" ${onRowClick ? 'style="cursor:pointer;"' : ''}>
                  ${selectable ? `<td><input type="checkbox" class="dt-row-check" data-row-id="${escapeHtml(String(row.id ?? idx))}" ${selected.has(String(row.id ?? idx)) ? 'checked' : ''} /></td>` : ''}
                  ${activeCols.map((c) => `<td class="${c.align === 'right' ? 'num' : ''}">${c.render ? c.render(row) : escapeHtml(String(row[c.key] ?? ''))}</td>`).join('')}
                </tr>`).join('')}
          </tbody>
        </table>
      </div>`;

    container.querySelector('.dt-search')?.addEventListener('input', (e) => {
      search = e.target.value;
      draw();
    });
    container.querySelectorAll('th[data-sort]').forEach((th) => {
      th.addEventListener('click', () => {
        const k = th.getAttribute('data-sort');
        if (sortKey === k) sortDir = sortDir === 'asc' ? 'desc' : 'asc';
        else { sortKey = k; sortDir = 'asc'; }
        draw();
      });
    });
    container.querySelectorAll('[data-col-toggle]').forEach((cb) => {
      cb.addEventListener('change', () => {
        const k = cb.getAttribute('data-col-toggle');
        if (cb.checked) visibleCols.add(k);
        else if (visibleCols.size > 1) visibleCols.delete(k);
        draw();
      });
    });
    container.querySelector('.dt-select-all')?.addEventListener('change', (e) => {
      if (e.target.checked) data.forEach((r, idx) => selected.add(String(r.id ?? idx)));
      else selected.clear();
      draw();
    });
    container.querySelectorAll('.dt-row-check').forEach((cb) => {
      cb.addEventListener('change', () => {
        const id = cb.getAttribute('data-row-id');
        if (cb.checked) selected.add(id);
        else selected.delete(id);
        draw();
      });
    });
    container.querySelectorAll('[data-bulk]').forEach((btn) => {
      btn.addEventListener('click', () => onBulkAction?.(btn.getAttribute('data-bulk'), [...selected]));
    });
    if (onRowClick) {
      container.querySelectorAll('tbody tr[data-row-idx]').forEach((tr) => {
        tr.addEventListener('click', (e) => {
          if (e.target.tagName === 'INPUT' || e.target.tagName === 'BUTTON') return;
          onRowClick(data[Number(tr.getAttribute('data-row-idx'))]);
        });
      });
    }
  }

  draw();
}

