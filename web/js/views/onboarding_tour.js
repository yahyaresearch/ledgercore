import { escapeHtml } from '../utils.js';

const TOUR_STEPS = [
  { title: 'Configure Business Profile', body: 'Verify your legal name, GSTIN, currency, fiscal year, and invoice prefix in Settings.' },
  { title: 'Load Chart of Accounts', body: 'Pick an industry template under COA Templates to seed standard ledger accounts in one transaction.' },
  { title: 'Add Customers & Items', body: 'Create customers with GSTINs and inventory items with HSN/SAC codes for accurate tax splits.' },
  { title: 'Record & Print Invoices', body: 'Issue GST tax invoices and print using A4 Classic, A4 Modern, or 80mm thermal templates.' },
  { title: 'Verify & Back Up', body: 'Run the Data Quality Scanner monthly and keep an encrypted SQLite backup offline.' },
];

export function mountOnboardingTour(container, onFinish) {
  let index = 0;

  function render() {
    const step = TOUR_STEPS[index];
    const pct = Math.round(((index + 1) / TOUR_STEPS.length) * 100);
    container.innerHTML = `
      <div class="card" style="max-width:600px;margin:16px auto;">
        <div class="card-header">
          <div>
            <span class="pill pill-ok">Step ${index + 1} of ${TOUR_STEPS.length}</span>
            <h2 style="margin-top:8px;">${escapeHtml(step.title)}</h2>
          </div>
        </div>
        <p>${escapeHtml(step.body)}</p>
        <div style="height:6px;background:#e5e7eb;border-radius:99px;margin:16px 0;overflow:hidden;">
          <div style="height:100%;width:${pct}%;background:#047857;"></div>
        </div>
        <div style="display:flex;justify-content:space-between;gap:8px;">
          <button class="btn" id="tour-prev" ${index === 0 ? 'disabled' : ''}>Previous</button>
          <div style="display:flex;gap:8px;">
            <button class="btn" id="tour-skip">Dismiss</button>
            <button class="btn btn-primary" id="tour-next">${index === TOUR_STEPS.length - 1 ? 'Finish' : 'Next'}</button>
          </div>
        </div>
      </div>
    `;

    container.querySelector('#tour-prev')?.addEventListener('click', () => {
      if (index > 0) {
        index -= 1;
        render();
      }
    });
    container.querySelector('#tour-next')?.addEventListener('click', () => {
      if (index < TOUR_STEPS.length - 1) {
        index += 1;
        render();
      } else if (typeof onFinish === 'function') {
        onFinish();
      }
    });
    container.querySelector('#tour-skip')?.addEventListener('click', () => {
      if (typeof onFinish === 'function') onFinish();
    });
  }

  render();
}

