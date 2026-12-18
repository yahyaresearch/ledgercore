import { escapeHtml } from '../utils.js';

export function renderDocumentTimeline(events = []) {
  if (!events.length) {
    return '<div class="muted">No audit history recorded for this document yet.</div>';
  }
  return `
    <div class="stack-form">
      ${events.map((e) => `
        <div style="border-left:2px solid var(--accent); padding-left:10px;">
          <div><strong>${escapeHtml(e.action || e.event_type || 'EVENT')}</strong> <span class="muted">by ${escapeHtml(e.actor_id || 'system')}</span></div>
          <div class="muted">${escapeHtml(e.created_at || '')}</div>
        </div>`).join('')}
    </div>`;
}

