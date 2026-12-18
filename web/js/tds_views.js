import { escapeHtml } from './utils.js';

export async function renderTdsPanel(container, { api }) {
  const { sections } = await api('/api/tds/sections');
  container.innerHTML = `
    <div class="card">
      <div class="panel-head">
        <h3>TDS Sections &amp; Form 26Q</h3>
        <a class="btn btn-secondary" href="/api/tds/26q">Download 26Q CSV</a>
      </div>
      <table class="data-table">
        <thead><tr><th>Section</th><th>Description</th><th>Rate</th><th>Single Threshold</th></tr></thead>
        <tbody>
          ${(sections || [])
            .map(
              (s) => `<tr>
                <td>${escapeHtml(s.section_code)}</td>
                <td>${escapeHtml(s.description)}</td>
                <td class="tabular-nums">${(Number(s.rate_bps) / 100).toFixed(2)}%</td>
                <td class="tabular-nums">Rs.${(Number(s.single_threshold_minor) / 100).toFixed(2)}</td>
              </tr>`,
            )
            .join('')}
        </tbody>
      </table>
    </div>`;
}

