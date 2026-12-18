import { escapeHtml } from '../utils.js';

export function renderOnboardingChecklist({ accountsCount = 0, customersCount = 0, journalsCount = 0, templatesCount = 0 }) {
  const steps = [
    { label: 'Add Chart of Accounts', done: accountsCount > 0, section: 'crud' },
    { label: 'Add First Customer', done: customersCount > 0, section: 'customers' },
    { label: 'Post First Journal or Invoice', done: journalsCount > 0, section: 'journals' },
    { label: 'Review Print Templates', done: templatesCount > 0, section: 'templates' },
  ];
  const doneCount = steps.filter((s) => s.done).length;
  const pct = Math.round((doneCount / steps.length) * 100);

  return `
    <div class="card">
      <div class="panel-header">
        <div>
          <h4>Workspace Onboarding (${doneCount}/${steps.length})</h4>
          <p class="muted">Complete these steps to get your books ready.</p>
        </div>
        <span class="badge">${pct}%</span>
      </div>
      <div class="wizard-grid">
        ${steps.map((s) => `
          <a href="#/${escapeHtml(s.section)}" class="card" style="margin:0; padding:10px; display:flex; justify-content:space-between; align-items:center;">
            <span>${escapeHtml(s.label)}</span>
            <span class="badge ${s.done ? 'badge-success' : ''}">${s.done ? 'Done' : 'Pending'}</span>
          </a>`).join('')}
      </div>
    </div>`;
}

