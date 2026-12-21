import { escapeHtml } from '../utils.js';

export function renderExportMenu({ baseUrl, period = '' }) {
  const q = period ? `&period=${encodeURIComponent(period)}` : '';
  return `
    <details class="export-menu" style="position:relative;">
      <summary class="btn btn-secondary">Download</summary>
      <div class="card" style="position:absolute; right:0; z-index:50; padding:8px; min-width:170px;">
        <div class="stack-form" style="margin:0; gap:4px;">
          <a class="btn btn-ghost" href="${escapeHtml(baseUrl)}?format=csv${q}">CSV Spreadsheet</a>
          <a class="btn btn-ghost" href="${escapeHtml(baseUrl)}?format=xlsx${q}">Excel (.xlsx)</a>
          <a class="btn btn-ghost" href="${escapeHtml(baseUrl)}?format=pdf${q}">PDF Summary</a>
          <a class="btn btn-ghost" href="${escapeHtml(baseUrl)}?format=json${q}">Portal JSON</a>
          <a class="btn btn-ghost" href="${escapeHtml(baseUrl)}?format=xml${q}">Tally XML</a>
          <a class="btn btn-ghost" href="${escapeHtml(baseUrl)}?format=zip${q}">Full Period ZIP</a>
        </div>
      </div>
    </details>`;
}

