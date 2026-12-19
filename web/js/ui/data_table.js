import { escapeHtml } from '../utils.js';

export function sanitizeCsvOutputCell(raw) {
  const s = String(raw ?? '');
  const trimmed = s.trimStart();
  const safe = /^[=+\-@\t\r]/.test(trimmed) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function exportRowsToCsv(columns, rows, filename = 'export.csv') {
  const headerLine = columns.map((c) => sanitizeCsvOutputCell(c.label)).join(',');
  const bodyLines = rows.map((row) => columns.map((c) => sanitizeCsvOutputCell(row[c.key] ?? '')).join(','));
  const csv = `\uFEFF${[headerLine, ...bodyLines].join('\r\n')}`;
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function loadSavedTableViews(screenKey) {
  if (!screenKey) return [];
  try {
    return JSON.parse(localStorage.getItem(`lc_table_views_${screenKey}`) || '[]');
  } catch {
    return [];
  }
}

export function saveTableView(screenKey, view) {
  if (!screenKey) return [];
  const list = loadSavedTableViews(screenKey).filter((v) => v.name !== view.name);
  list.unshift({ ...view, savedAt: new Date().toISOString() });
  localStorage.setItem(`lc_table_views_${screenKey}`, JSON.stringify(list.slice(0, 10)));
  return list;
}

export function deleteSavedTableView(screenKey, name) {
  const list = loadSavedTableViews(screenKey).filter((v) => v.name !== name);
  localStorage.setItem(`lc_table_views_${screenKey}`, JSON.stringify(list));
  return list;
}

export function renderTableSkeleton(columnCount = 5, rowCount = 5) {
  return `
    <div class="table-wrap">
      <table>
        <thead><tr>${Array.from({ length: columnCount }).map(() => '<th><div style="height:12px; background:#e5e7eb; border-radius:4px;"></div></th>').join('')}</tr></thead>
        <tbody>
          ${Array.from({ length: rowCount })
            .map(
              () =>
                `<tr>${Array.from({ length: columnCount })
                  .map(() => '<td><div style="height:14px; background:#f3f4f6; border-radius:4px;"></div></td>')
                  .join('')}</tr>`,
            )
            .join('')}
        </tbody>
      </table>
    </div>`;
}

export function renderDataTable(container, options) {
  const {
    screenKey = '',
    columns = [],
    rows = [],
    loading = false,
    selectable = false,
    bulkActions = [],
    filterFields = [],
    emptyMessage = 'No records found.',
    emptyActionLabel = '',
    pageSize = 25,
    serverPagination = null,
    exportFilename = 'table-export.csv',
    onRowClick,
    onBulkAction,
    onEmptyAction,
    onPageChange,
  } = options;

  let sortKey = options.initialSortKey || '';
  let sortDir = options.initialSortDir || 'asc';
  let search = '';
  let currentPage = serverPagination?.page || 1;
  let activeFilters = {};
  const selected = new Set();
  const visibleCols = new Set(columns.map((c) => c.key));
  const colWidths = {};
  let focusedRowIdx = -1;

  function getSortedFiltered() {
    const q = search.trim().toLowerCase();
    let list = rows.filter((r) => {
      if (q && !columns.some((c) => String(r[c.key] ?? '').toLowerCase().includes(q))) {
        return false;
      }
      for (const [fk, fv] of Object.entries(activeFilters)) {
        if (fv && String(r[fk] ?? '') !== String(fv)) return false;
      }
      return true;
    });

    if (sortKey) {
      list = [...list].sort((a, b) => {
        const av = a[sortKey] ?? '';
        const bv = b[sortKey] ?? '';
        const cmp =
          typeof av === 'number' && typeof bv === 'number'
            ? av - bv
            : String(av).localeCompare(String(bv), undefined, { numeric: true });
        return sortDir === 'asc' ? cmp : -cmp;
      });
    }
    return list;
  }

  function paginateRows(list) {
    if (serverPagination) {
      return {
        pageRows: list,
        totalPages: Math.max(1, serverPagination.totalPages || 1),
        totalItems: serverPagination.totalItems ?? list.length,
      };
    }
    const totalPages = Math.max(1, Math.ceil(list.length / pageSize));
    if (currentPage > totalPages) currentPage = totalPages;
    const start = (currentPage - 1) * pageSize;
    return {
      pageRows: list.slice(start, start + pageSize),
      totalPages,
      totalItems: list.length,
    };
  }

  function draw() {
    if (loading) {
      container.innerHTML = renderTableSkeleton(Math.max(3, columns.length));
      return;
    }

    const filtered = getSortedFiltered();
    const { pageRows, totalPages, totalItems } = paginateRows(filtered);
    const activeCols = columns.filter((c) => visibleCols.has(c.key));
    const savedViews = loadSavedTableViews(screenKey);

    container.innerHTML = `
      <div class="dt-shell">
        <div class="dt-toolbar actions-row" style="justify-content:space-between; margin-bottom:10px;">
          <div class="actions-row">
            <input type="search" class="dt-search" placeholder="Search records..." value="${escapeHtml(search)}" style="width:220px;" />
            ${filterFields
              .map(
                (ff) => `
              <select class="dt-filter-sel" data-filter-key="${escapeHtml(ff.key)}" style="width:auto;">
                <option value="">All ${escapeHtml(ff.label)}</option>
                ${(ff.options || [])
                  .map(
                    (opt) =>
                      `<option value="${escapeHtml(String(opt))}" ${String(activeFilters[ff.key] || '') === String(opt) ? 'selected' : ''}>${escapeHtml(String(opt))}</option>`,
                  )
                  .join('')}
              </select>`,
              )
              .join('')}
          </div>

          <div class="actions-row">
            ${
              selectable && selected.size > 0
                ? `<div class="actions-row" style="background:#eaf1fb; padding:4px 8px; border-radius:6px;">
                    <span class="muted">${selected.size} selected</span>
                    ${bulkActions.map((a) => `<button type="button" class="btn btn-secondary" data-bulk="${escapeHtml(a.id)}">${escapeHtml(a.label)}</button>`).join('')}
                   </div>`
                : ''
            }
            ${
              screenKey
                ? `
              <select class="dt-saved-views" style="width:auto;">
                <option value="">Saved Views (${savedViews.length})</option>
                ${savedViews.map((v) => `<option value="${escapeHtml(v.name)}">${escapeHtml(v.name)}</option>`).join('')}
              </select>
              <button type="button" class="btn btn-secondary dt-save-view-btn">Save View</button>`
                : ''
            }
            <button type="button" class="btn btn-secondary dt-export-csv">Export CSV</button>
            <details class="dt-col-picker" style="position:relative;">
              <summary class="btn btn-secondary">Columns</summary>
              <div class="card" style="position:absolute; right:0; z-index:40; padding:10px; min-width:190px;">
                ${columns
                  .map(
                    (c) =>
                      `<label style="flex-direction:row; align-items:center; gap:6px; font-weight:400;"><input type="checkbox" data-col-toggle="${escapeHtml(c.key)}" ${visibleCols.has(c.key) ? 'checked' : ''} /> ${escapeHtml(c.label)}</label>`,
                  )
                  .join('')}
              </div>
            </details>
          </div>
        </div>

        <div class="table-wrap" tabindex="0">
          <table>
            <thead>
              <tr>
                ${selectable ? '<th style="width:36px;"><input type="checkbox" class="dt-select-all" aria-label="Select all rows" /></th>' : ''}
                ${activeCols
                  .map((c) => {
                    const widthStyle = colWidths[c.key] ? `width:${colWidths[c.key]}px; min-width:${colWidths[c.key]}px;` : '';
                    const arrow = sortKey === c.key ? (sortDir === 'asc' ? ' ▲' : ' ▼') : '';
                    return `
                      <th class="${c.align === 'right' ? 'num' : ''}" data-sort="${escapeHtml(c.key)}" style="cursor:pointer; position:relative; ${widthStyle}">
                        <span>${escapeHtml(c.label)}${arrow}</span>
                        <span class="dt-resize-handle" data-resize-col="${escapeHtml(c.key)}" title="Drag to resize" style="position:absolute; right:0; top:0; bottom:0; width:6px; cursor:col-resize;"></span>
                      </th>`;
                  })
                  .join('')}
              </tr>
            </thead>
            <tbody>
              ${
                pageRows.length === 0
                  ? `<tr><td colspan="${activeCols.length + (selectable ? 1 : 0)}">
                      <div class="empty-state" style="margin:8px 0;">
                        <p class="muted" style="margin:0;">${escapeHtml(emptyMessage)}</p>
                        ${emptyActionLabel ? `<button type="button" class="btn btn-primary dt-empty-btn" style="margin-top:8px;">${escapeHtml(emptyActionLabel)}</button>` : ''}
                      </div>
                    </td></tr>`
                  : pageRows
                      .map((row, idx) => {
                        const rowId = String(row.id ?? idx);
                        const isFocused = idx === focusedRowIdx;
                        return `
                          <tr data-row-idx="${idx}" class="${isFocused ? 'dt-row-focused' : ''}" style="${isFocused ? 'background:#eaf1fb;' : ''}${onRowClick ? 'cursor:pointer;' : ''}">
                            ${selectable ? `<td><input type="checkbox" class="dt-row-check" data-row-id="${escapeHtml(rowId)}" ${selected.has(rowId) ? 'checked' : ''} /></td>` : ''}
                            ${activeCols.map((c) => `<td class="${c.align === 'right' ? 'num tabular-nums' : ''}">${c.render ? c.render(row) : escapeHtml(String(row[c.key] ?? ''))}</td>`).join('')}
                          </tr>`;
                      })
                      .join('')
              }
            </tbody>
          </table>
        </div>

        <div class="actions-row" style="justify-content:space-between; margin-top:10px;">
          <span class="muted">${totalItems} record(s)</span>
          <div class="actions-row">
            <button type="button" class="btn btn-secondary dt-page-prev" ${currentPage <= 1 ? 'disabled' : ''}>Prev</button>
            <span class="muted">Page ${currentPage} of ${totalPages}</span>
            <button type="button" class="btn btn-secondary dt-page-next" ${currentPage >= totalPages ? 'disabled' : ''}>Next</button>
          </div>
        </div>
      </div>`;

    container.querySelector('.dt-search')?.addEventListener('input', (e) => {
      search = e.target.value;
      currentPage = 1;
      draw();
    });

    container.querySelectorAll('.dt-filter-sel').forEach((sel) => {
      sel.addEventListener('change', () => {
        const fk = sel.getAttribute('data-filter-key');
        activeFilters[fk] = sel.value;
        currentPage = 1;
        draw();
      });
    });

    container.querySelectorAll('th[data-sort]').forEach((th) => {
      th.addEventListener('click', (e) => {
        if (e.target.classList?.contains('dt-resize-handle')) return;
        const k = th.getAttribute('data-sort');
        if (sortKey === k) sortDir = sortDir === 'asc' ? 'desc' : 'asc';
        else {
          sortKey = k;
          sortDir = 'asc';
        }
        draw();
      });
    });

    container.querySelectorAll('.dt-resize-handle').forEach((handle) => {
      handle.addEventListener('mousedown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const colKey = handle.getAttribute('data-resize-col');
        const th = handle.closest('th');
        const startX = e.clientX;
        const startW = th ? th.getBoundingClientRect().width : 120;
        const onMove = (mv) => {
          colWidths[colKey] = Math.max(60, Math.round(startW + (mv.clientX - startX)));
          if (th) th.style.width = `${colWidths[colKey]}px`;
        };
        const onUp = () => {
          document.removeEventListener('mousemove', onMove);
          document.removeEventListener('mouseup', onUp);
        };
        document.addEventListener('mousemove', onMove);
        document.addEventListener('mouseup', onUp);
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
      if (e.target.checked) pageRows.forEach((r, idx) => selected.add(String(r.id ?? idx)));
      else pageRows.forEach((r, idx) => selected.delete(String(r.id ?? idx)));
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

    container.querySelector('.dt-export-csv')?.addEventListener('click', () => {
      exportRowsToCsv(activeCols, filtered, exportFilename);
    });

    container.querySelector('.dt-save-view-btn')?.addEventListener('click', () => {
      const name = window.prompt('Save current filter & column view as:');
      if (!name || !name.trim()) return;
      saveTableView(screenKey, {
        name: name.trim(),
        search,
        sortKey,
        sortDir,
        filters: activeFilters,
        columns: [...visibleCols],
      });
      draw();
    });

    container.querySelector('.dt-saved-views')?.addEventListener('change', (e) => {
      const chosen = e.target.value;
      if (!chosen) return;
      const view = loadSavedTableViews(screenKey).find((v) => v.name === chosen);
      if (view) {
        search = view.search || '';
        sortKey = view.sortKey || '';
        sortDir = view.sortDir || 'asc';
        activeFilters = view.filters || {};
        if (Array.isArray(view.columns) && view.columns.length > 0) {
          visibleCols.clear();
          view.columns.forEach((c) => visibleCols.add(c));
        }
        currentPage = 1;
        draw();
      }
    });

    container.querySelector('.dt-page-prev')?.addEventListener('click', () => {
      if (currentPage <= 1) return;
      currentPage -= 1;
      if (onPageChange) onPageChange(currentPage);
      else draw();
    });

    container.querySelector('.dt-page-next')?.addEventListener('click', () => {
      if (currentPage >= totalPages) return;
      currentPage += 1;
      if (onPageChange) onPageChange(currentPage);
      else draw();
    });

    container.querySelector('.dt-empty-btn')?.addEventListener('click', () => onEmptyAction?.());

    const tableWrap = container.querySelector('.table-wrap');
    tableWrap?.addEventListener('keydown', (e) => {
      if (pageRows.length === 0) return;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        focusedRowIdx = Math.min(pageRows.length - 1, focusedRowIdx + 1);
        draw();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        focusedRowIdx = Math.max(0, focusedRowIdx - 1);
        draw();
      } else if (e.key === 'Enter' && focusedRowIdx >= 0 && pageRows[focusedRowIdx]) {
        onRowClick?.(pageRows[focusedRowIdx]);
      } else if (e.key === ' ' && selectable && focusedRowIdx >= 0 && pageRows[focusedRowIdx]) {
        e.preventDefault();
        const id = String(pageRows[focusedRowIdx].id ?? focusedRowIdx);
        if (selected.has(id)) selected.delete(id);
        else selected.add(id);
        draw();
      }
    });

    if (onRowClick) {
      container.querySelectorAll('tbody tr[data-row-idx]').forEach((tr) => {
        tr.addEventListener('click', (e) => {
          if (e.target.tagName === 'INPUT' || e.target.tagName === 'BUTTON') return;
          onRowClick(pageRows[Number(tr.getAttribute('data-row-idx'))]);
        });
      });
    }
  }

  draw();
  return { refresh: draw, getSelectedIds: () => [...selected] };
}

export const CELL_FORMATTERS = {
  money: (val, currency = 'INR') => {
    const major = Number(val || 0) / 100;
    const formatted = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(major);
    return `${escapeHtml(currency)} ${formatted}`;
  },
  indianNumber: (val) => new Intl.NumberFormat('en-IN').format(Number(val || 0)),
  percentBps: (bps) => `${(Number(bps || 0) / 100).toFixed(2)}%`,
  date: (val) => escapeHtml(String(val || '').slice(0, 10)),
  badge: (val) => {
    const s = String(val || '').toUpperCase();
    let cls = '';
    if (['PAID', 'APPROVED', 'ACTIVE', 'POSTED', 'COMPLETED', 'SUCCESS'].includes(s)) cls = 'badge-success';
    else if (['PENDING', 'DRAFT', 'WARNING', 'PARTIAL', 'ESCALATED'].includes(s)) cls = 'badge-warning';
    else if (['OVERDUE', 'REJECTED', 'FAILED', 'VOID', 'CANCELLED', 'EXCEEDED'].includes(s)) cls = 'badge-danger';
    return `<span class="badge ${cls}">${escapeHtml(String(val || ''))}</span>`;
  },
};

export function computeColumnAggregates(rows = [], columns = []) {
  const totals = {};
  for (const col of columns) {
    if (!col.aggregate) continue;
    const vals = rows.map((r) => Number(r[col.key] || 0));
    if (col.aggregate === 'sum') {
      totals[col.key] = vals.reduce((a, b) => a + b, 0);
    } else if (col.aggregate === 'avg') {
      totals[col.key] = vals.length > 0 ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length) : 0;
    } else if (col.aggregate === 'count') {
      totals[col.key] = rows.length;
    } else if (col.aggregate === 'max') {
      totals[col.key] = vals.length > 0 ? Math.max(...vals) : 0;
    } else if (col.aggregate === 'min') {
      totals[col.key] = vals.length > 0 ? Math.min(...vals) : 0;
    }
  }
  return totals;
}

export function renderAggregateFooterHtml(columns = [], aggregates = {}, selectable = false) {
  if (Object.keys(aggregates).length === 0) return '';
  return `
    <tfoot>
      <tr style="background:#f8fafc; font-weight:600;">
        ${selectable ? '<td></td>' : ''}
        ${columns
          .map((col, idx) => {
            if (col.key in aggregates) {
              const formatted = col.render ? col.render({ [col.key]: aggregates[col.key] }) : escapeHtml(String(aggregates[col.key]));
              return `<td class="${col.align === 'right' ? 'num tabular-nums' : ''}">${formatted}</td>`;
            }
            return `<td>${idx === 0 ? 'Total' : ''}</td>`;
          })
          .join('')}
      </tr>
    </tfoot>`;
}

export function renderFilterChipsBar(filters = {}, search = '') {
  const chips = [];
  if (search) chips.push({ key: '__search', label: `Search: "${search}"` });
  for (const [k, v] of Object.entries(filters)) {
    if (v) chips.push({ key: k, label: `${k}: ${v}` });
  }
  if (chips.length === 0) return '';
  return `
    <div class="actions-row" style="margin-bottom:8px;">
      ${chips
        .map(
          (c) => `
          <span class="badge">${escapeHtml(c.label)}
            <button type="button" class="btn btn-ghost" data-clear-chip="${escapeHtml(c.key)}" style="padding:0 4px; font-size:11px;">x</button>
          </span>`,
        )
        .join('')}
      <button type="button" class="btn btn-ghost" data-clear-all-chips style="font-size:12px;">Clear all</button>
    </div>`;
}

export function renderResponsiveCardList(rows = [], columns = [], emptyMessage = 'No records found.') {
  if (!rows.length) {
    return `<div class="empty-state">${escapeHtml(emptyMessage)}</div>`;
  }
  return `
    <div class="stack-form">
      ${rows
        .map(
          (row, idx) => `
        <div class="card" data-card-idx="${idx}" style="margin-bottom:0; padding:12px;">
          ${columns
            .map(
              (c) => `
            <div class="actions-row" style="justify-content:space-between; padding:3px 0; border-bottom:1px solid #f3f4f6;">
              <span class="muted">${escapeHtml(c.label)}</span>
              <span class="${c.align === 'right' ? 'tabular-nums' : ''}">${c.render ? c.render(row) : escapeHtml(String(row[c.key] ?? ''))}</span>
            </div>`,
            )
            .join('')}
        </div>`,
        )
        .join('')}
    </div>`;
}

export function copyRowsAsTsv(columns = [], rows = []) {
  const header = columns.map((c) => String(c.label ?? '')).join('\t');
  const lines = rows.map((r) => columns.map((c) => String(r[c.key] ?? '').replace(/\t|\r|\n/g, ' ')).join('\t'));
  const tsv = [header, ...lines].join('\n');
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    void navigator.clipboard.writeText(tsv);
  }
  return tsv;
}

export function sortRowsMultiColumn(rows = [], sortSpecs = []) {
  if (!sortSpecs.length) return [...rows];
  return [...rows].sort((a, b) => {
    for (const spec of sortSpecs) {
      const av = a[spec.key] ?? '';
      const bv = b[spec.key] ?? '';
      const cmp =
        typeof av === 'number' && typeof bv === 'number'
          ? av - bv
          : String(av).localeCompare(String(bv), undefined, { numeric: true });
      if (cmp !== 0) return spec.dir === 'desc' ? -cmp : cmp;
    }
    return 0;
  });
}

export function filterRowsByDateRange(rows = [], dateKey, fromDate = '', toDate = '') {
  if (!dateKey || (!fromDate && !toDate)) return rows;
  return rows.filter((r) => {
    const val = String(r[dateKey] ?? '').slice(0, 10);
    if (!val) return false;
    if (fromDate && val < fromDate) return false;
    if (toDate && val > toDate) return false;
    return true;
  });
}

export function mountInlineEditTable(container, { columns = [], rows = [], onCellSave }) {
  function draw() {
    container.innerHTML = `
      <div class="table-wrap">
        <table>
          <thead>
            <tr>${columns.map((c) => `<th class="${c.align === 'right' ? 'num' : ''}">${escapeHtml(c.label)}</th>`).join('')}</tr>
          </thead>
          <tbody>
            ${rows
              .map(
                (r, rIdx) => `
              <tr>
                ${columns
                  .map((c) => {
                    const val = r[c.key] ?? '';
                    if (c.editable) {
                      return `<td><input type="${escapeHtml(c.inputType || 'text')}" class="${c.align === 'right' ? 'num' : ''}" data-edit-row="${rIdx}" data-edit-key="${escapeHtml(c.key)}" value="${escapeHtml(String(val))}" /></td>`;
                    }
                    return `<td class="${c.align === 'right' ? 'num tabular-nums' : ''}">${c.render ? c.render(r) : escapeHtml(String(val))}</td>`;
                  })
                  .join('')}
              </tr>`,
              )
              .join('') || `<tr><td colspan="${columns.length}" class="muted">No editable rows.</td></tr>`}
          </tbody>
        </table>
      </div>`;

    container.querySelectorAll('[data-edit-row]').forEach((inp) => {
      inp.addEventListener('change', async () => {
        const idx = Number(inp.getAttribute('data-edit-row'));
        const key = inp.getAttribute('data-edit-key');
        const nextVal = inp.type === 'number' ? Number(inp.value) : inp.value;
        rows[idx][key] = nextVal;
        await onCellSave?.(rows[idx], key, nextVal, idx);
      });
    });
  }
  draw();
  return { refresh: draw, getRows: () => rows };
}

export function buildServerQueryString({ page = 1, pageSize = 25, sortKey = '', sortDir = 'asc', search = '', filters = {} } = {}) {
  const params = new URLSearchParams();
  params.set('page', String(page));
  params.set('limit', String(pageSize));
  if (sortKey) {
    params.set('sortBy', sortKey);
    params.set('sortDir', sortDir);
  }
  if (search.trim()) params.set('q', search.trim());
  for (const [k, v] of Object.entries(filters)) {
    if (v !== '' && v !== undefined && v !== null) params.set(`filter_${k}`, String(v));
  }
  return params.toString();
}

export function renderSavedViewsBar(screenKey, onApply, onDelete) {
  const views = loadSavedTableViews(screenKey);
  if (!views.length) return '';
  return `
    <div class="actions-row" style="margin-bottom:8px;">
      <span class="muted">Views:</span>
      ${views
        .map(
          (v) => `
          <span class="badge">
            <button type="button" class="btn btn-ghost" data-apply-sv="${escapeHtml(v.name)}" style="padding:0 4px;">${escapeHtml(v.name)}</button>
            <button type="button" class="btn btn-ghost" data-del-sv="${escapeHtml(v.name)}" style="padding:0 4px; color:#b91c1c;">x</button>
          </span>`,
        )
        .join('')}
    </div>`;
}

export function bindSavedViewsBar(container, screenKey, onApply, onChanged) {
  container?.querySelectorAll('[data-apply-sv]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const name = btn.getAttribute('data-apply-sv');
      const view = loadSavedTableViews(screenKey).find((v) => v.name === name);
      if (view) onApply?.(view);
    });
  });
  container?.querySelectorAll('[data-del-sv]').forEach((btn) => {
    btn.addEventListener('click', () => {
      deleteSavedTableView(screenKey, btn.getAttribute('data-del-sv'));
      onChanged?.();
    });
  });
}

export function exportRowsToJson(rows = [], filename = 'export.json') {
  const json = JSON.stringify(rows, null, 2);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function groupRowsByKey(rows = [], groupKey = '', sumKeys = []) {
  if (!groupKey) return [];
  const groups = new Map();
  for (const row of rows) {
    const keyVal = String(row[groupKey] ?? '(None)');
    const entry = groups.get(keyVal) ?? { group: keyVal, rows: [], sums: {} };
    entry.rows.push(row);
    for (const sk of sumKeys) {
      entry.sums[sk] = (entry.sums[sk] ?? 0) + Number(row[sk] || 0);
    }
    groups.set(keyVal, entry);
  }
  return [...groups.values()];
}

export function renderGroupedTableHtml(groups = [], columns = []) {
  if (!groups.length) return '<div class="empty-state">No grouped data available.</div>';
  return `
    <div class="table-wrap">
      <table>
        <thead>
          <tr>${columns.map((c) => `<th class="${c.align === 'right' ? 'num' : ''}">${escapeHtml(c.label)}</th>`).join('')}</tr>
        </thead>
        <tbody>
          ${groups
            .map(
              (g) => `
              <tr style="background:#f8fafc; font-weight:600;">
                <td colspan="${columns.length}">${escapeHtml(g.group)} (${g.rows.length})</td>
              </tr>
              ${g.rows
                .map(
                  (r) => `
                  <tr>
                    ${columns
                      .map((c) => `<td class="${c.align === 'right' ? 'num tabular-nums' : ''}">${c.render ? c.render(r) : escapeHtml(String(r[c.key] ?? ''))}</td>`)
                      .join('')}
                  </tr>`,
                )
                .join('')}`,
            )
            .join('')}
        </tbody>
      </table>
    </div>`;
}

export function renderTablePrintSummary({ title = 'Table Report', columns = [], rows = [] }) {
  const agg = computeColumnAggregates(rows, columns);
  return `
    <div class="card">
      <div class="panel-header">
        <strong>${escapeHtml(title)}</strong>
        <span class="muted">${rows.length} rows</span>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr>${columns.map((c) => `<th class="${c.align === 'right' ? 'num' : ''}">${escapeHtml(c.label)}</th>`).join('')}</tr></thead>
          <tbody>
            ${rows
              .map(
                (r) => `<tr>${columns.map((c) => `<td class="${c.align === 'right' ? 'num tabular-nums' : ''}">${c.render ? c.render(r) : escapeHtml(String(r[c.key] ?? ''))}</td>`).join('')}</tr>`,
              )
              .join('')}
          </tbody>
          ${renderAggregateFooterHtml(columns, agg, false)}
        </table>
      </div>
    </div>`;
}

export function createTableStateController(initialState = {}) {
  const state = {
    page: 1,
    pageSize: 25,
    sortKey: '',
    sortDir: 'asc',
    search: '',
    filters: {},
    ...initialState,
  };
  return {
    getState: () => ({ ...state, filters: { ...state.filters } }),
    setPage: (p) => { state.page = Math.max(1, Number(p || 1)); },
    setSort: (key) => {
      if (state.sortKey === key) state.sortDir = state.sortDir === 'asc' ? 'desc' : 'asc';
      else { state.sortKey = key; state.sortDir = 'asc'; }
      state.page = 1;
    },
    setSearch: (q) => { state.search = String(q || ''); state.page = 1; },
    setFilter: (k, v) => { state.filters[k] = v; state.page = 1; },
    reset: () => { state.page = 1; state.sortKey = ''; state.sortDir = 'asc'; state.search = ''; state.filters = {}; },
  };
}

export function buildColumnWidthsStorage(tableId) {
  const key = `lc_col_widths_${tableId}`;
  return {
    load: () => {
      try { return JSON.parse(localStorage.getItem(key) || '{}'); } catch { return {}; }
    },
    save: (widths) => {
      localStorage.setItem(key, JSON.stringify(widths || {}));
    },
  };
}

export function filterRowsByNumberRange(rows = [], numKey, minVal = null, maxVal = null) {
  if (!numKey) return rows;
  return rows.filter((r) => {
    const val = Number(r[numKey] ?? 0);
    if (minVal !== null && val < Number(minVal)) return false;
    if (maxVal !== null && val > Number(maxVal)) return false;
    return true;
  });
}

export function encodeTableStateToQuery(state = {}) {
  const p = new URLSearchParams();
  if (state.page) p.set('p', String(state.page));
  if (state.sortKey) p.set('sk', String(state.sortKey));
  if (state.sortDir) p.set('sd', String(state.sortDir));
  if (state.search) p.set('q', String(state.search));
  return p.toString();
}

export function decodeTableStateFromQuery(queryString = '') {
  const p = new URLSearchParams(queryString.replace(/^\?/, ''));
  return {
    page: Math.max(1, Number(p.get('p') || '1')),
    sortKey: p.get('sk') || '',
    sortDir: p.get('sd') === 'desc' ? 'desc' : 'asc',
    search: p.get('q') || '',
  };
}



