import { escapeHtml } from '../utils.js';

export function mountEinvoiceEwayView(container, onCheckValidity) {
  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h2>e-Invoice (INV-01) & e-Way Bill Workbench</h2>
          <p class="muted">Validate NIC payloads, compute e-Way Bill validity windows, and preview export JSON offline.</p>
        </div>
      </div>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:16px;">
        <div class="card">
          <h3>e-Way Bill Validity Calculator</h3>
          <p class="muted">Uses 200 km/day for regular cargo and 20 km/day for over-dimensional cargo (ODC).</p>
          <div style="display:flex;flex-direction:column;gap:10px;margin-top:10px;">
            <label>Distance (km)
              <input type="number" id="eway-km-input" min="1" max="4000" value="350" />
            </label>
            <label style="display:flex;gap:8px;align-items:center;">
              <input type="checkbox" id="eway-odc-check" /> Over-Dimensional Cargo (ODC)
            </label>
            <button class="btn btn-primary btn-sm" id="eway-calc-btn">Calculate Validity</button>
            <div id="eway-result" class="muted"></div>
          </div>
        </div>
        <div class="card">
          <h3>Pre-Submission Checklist</h3>
          <ul>
            <li>Seller and buyer 15-character GSTINs validated against state codes.</li>
            <li>6-digit pincodes required for domestic supplies.</li>
            <li>4 to 8 digit HSN/SAC codes mandatory on every line item.</li>
            <li>Vehicle number format verified for road transport mode.</li>
          </ul>
        </div>
      </div>
      <div id="einvoice-preview-wrap" style="margin-top:16px;">
        <h3>Payload Preview</h3>
        <pre id="einvoice-json-out" style="background:#0f172a;color:#e2e8f0;padding:12px;border-radius:8px;overflow:auto;max-height:280px;font-size:12px;">${escapeHtml('// Build an e-Invoice or e-Way Bill payload from an issued invoice to inspect JSON here.')}</pre>
      </div>
    </div>
  `;

  const btn = container.querySelector('#eway-calc-btn');
  const kmInput = container.querySelector('#eway-km-input');
  const odcCheck = container.querySelector('#eway-odc-check');
  const resultEl = container.querySelector('#eway-result');

  btn?.addEventListener('click', () => {
    const km = Math.max(1, Math.min(4000, Number(kmInput?.value ?? 1) || 1));
    const isOdc = Boolean(odcCheck?.checked);
    const days = Math.max(1, Math.ceil(km / (isOdc ? 20 : 200)));
    if (resultEl) {
      resultEl.textContent = `Valid for ${days} day${days === 1 ? '' : 's'} (${isOdc ? 'ODC 20 km/day' : 'Regular 200 km/day'}).`;
    }
    if (typeof onCheckValidity === 'function') {
      onCheckValidity({ km, isOdc, days });
    }
  });
}

