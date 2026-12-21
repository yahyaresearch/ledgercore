import { escapeHtml, formatMoney } from '../utils.js';

export function mountStatutoryCalcView(container, onCalculate) {
  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h2>India Payroll Statutory Calculator</h2>
          <p class="muted">Compare New vs Old Income Tax Regimes, monthly TDS, PF/EPS split, ESI, HRA, and Gratuity.</p>
        </div>
      </div>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px;margin-bottom:14px;">
        <label>Annual Gross Salary (INR)
          <input type="number" id="stat-gross-inr" value="1500000" min="0" step="1000" />
        </label>
        <label>Regime
          <select id="stat-regime">
            <option value="NEW">New Tax Regime (default)</option>
            <option value="OLD">Old Tax Regime</option>
          </select>
        </label>
        <label>Chapter VI-A Deductions (Old only)
          <input type="number" id="stat-ded-inr" value="150000" min="0" step="1000" />
        </label>
        <div style="display:flex;align-items:flex-end;">
          <button class="btn btn-primary" id="stat-calc-btn">Calculate Tax</button>
        </div>
      </div>
      <div id="stat-calc-output" class="stats-grid"></div>
    </div>
  `;

  container.querySelector('#stat-calc-btn')?.addEventListener('click', () => {
    const grossInr = Number(container.querySelector('#stat-gross-inr')?.value ?? 0) || 0;
    const regime = container.querySelector('#stat-regime')?.value ?? 'NEW';
    const dedInr = Number(container.querySelector('#stat-ded-inr')?.value ?? 0) || 0;
    if (typeof onCalculate === 'function') {
      onCalculate({
        grossAnnualMinor: Math.round(grossInr * 100),
        regime,
        chapter6ADeductionsMinor: Math.round(dedInr * 100),
      });
    }
  });
}

export function renderStatutoryTaxResult(container, res) {
  const out = container.querySelector('#stat-calc-output');
  if (!out || !res) return;
  out.innerHTML = `
    <div class="stat-card"><div class="stat-label">Taxable Income</div><div class="stat-value tabular-nums">${escapeHtml(formatMoney(res.taxableIncomeMinor ?? 0))}</div></div>
    <div class="stat-card"><div class="stat-label">Rebate u/s 87A</div><div class="stat-value tabular-nums">${escapeHtml(formatMoney(res.rebate87aMinor ?? 0))}</div></div>
    <div class="stat-card"><div class="stat-label">Total Annual Tax</div><div class="stat-value tabular-nums">${escapeHtml(formatMoney(res.totalAnnualTaxMinor ?? 0))}</div></div>
    <div class="stat-card"><div class="stat-label">Monthly TDS</div><div class="stat-value tabular-nums">${escapeHtml(formatMoney(res.monthlyTdsMinor ?? 0))}</div></div>
  `;
}

