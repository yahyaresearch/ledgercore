import { escapeHtml } from '../utils.js';
import { renderExportMenu } from '../ui/export_menu.js';

export function mountGstCenter(container) {
  const defaultPeriod = new Date().toISOString().slice(0, 7);
  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h2>GST Compliance & Export Center</h2>
          <p class="muted">Download GSTR-1, GSTR-3B, Tally XML, Excel workbooks, and full ZIP audit packs.</p>
        </div>
        <div class="row-actions">
          <label class="field-inline">
            <span>Period</span>
            <input type="month" id="gst-period-input" value="${escapeHtml(defaultPeriod)}" />
          </label>
        </div>
      </div>
      <div id="gst-export-mount"></div>
    </div>
  `;

  const periodInput = container.querySelector('#gst-period-input');
  const exportMount = container.querySelector('#gst-export-mount');

  function renderButtons() {
    const period = encodeURIComponent(periodInput.value || defaultPeriod);
    exportMount.innerHTML = renderExportMenu([
      { label: 'Excel Workbook (.xlsx)', href: `/api/gst-export/bundle?period=${period}&format=xlsx` },
      { label: 'Tally XML (.xml)', href: `/api/gst-export/bundle?period=${period}&format=xml` },
      { label: 'Full Pack (.zip)', href: `/api/gst-export/bundle?period=${period}&format=zip` },
      { label: 'CSV Summary (.csv)', href: `/api/gst-export/bundle?period=${period}&format=csv` },
      { label: 'Portal JSON (.json)', href: `/api/gst-export/bundle?period=${period}&format=json` },
    ]);
  }

  periodInput.addEventListener('change', renderButtons);
  renderButtons();
}

