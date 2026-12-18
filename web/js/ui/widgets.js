import { escapeHtml } from '../utils.js';

export function renderTabs(tabs, activeId) {
  return `
    <div class="actions-row" role="tablist" style="border-bottom:1px solid var(--border); padding-bottom:8px; margin-bottom:12px;">
      ${tabs.map((t) => `<button type="button" class="btn ${t.id === activeId ? 'btn-primary' : 'btn-secondary'}" data-tab-id="${escapeHtml(t.id)}" role="tab" aria-selected="${t.id === activeId}">${escapeHtml(t.label)}</button>`).join('')}
    </div>`;
}

export function renderPagination({ page, totalPages }) {
  return `
    <div class="actions-row" style="justify-content:flex-end; margin-top:12px;">
      <button type="button" class="btn btn-secondary" data-page-prev ${page <= 1 ? 'disabled' : ''}>Prev</button>
      <span class="muted">Page ${page} of ${Math.max(1, totalPages)}</span>
      <button type="button" class="btn btn-secondary" data-page-next ${page >= totalPages ? 'disabled' : ''}>Next</button>
    </div>`;
}

export function renderSkeleton(rows = 4) {
  return `<div class="card">${Array.from({ length: rows }).map(() => '<div style="height:16px; background:var(--border); border-radius:4px; margin-bottom:10px;"></div>').join('')}</div>`;
}

export function renderEmptyState({ title, message, actionLabel, actionId }) {
  return `
    <div class="empty-state">
      <h4>${escapeHtml(title)}</h4>
      <p class="muted">${escapeHtml(message)}</p>
      ${actionLabel ? `<button type="button" class="btn btn-primary" id="${escapeHtml(actionId || 'emptyActionBtn')}">${escapeHtml(actionLabel)}</button>` : ''}
    </div>`;
}

export function renderDateRangeFilter(from = '', to = '') {
  return `
    <div class="actions-row">
      <label class="field">From <input type="date" name="from" value="${escapeHtml(from)}" /></label>
      <label class="field">To <input type="date" name="to" value="${escapeHtml(to)}" /></label>
    </div>`;
}

