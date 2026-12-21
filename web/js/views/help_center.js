import { escapeHtml } from '../utils.js';

const HELP_TOPICS = [
  {
    id: 'overview',
    title: 'Overview & KPI Dashboard',
    summary: 'Monitor receivables, payables, cash position, and compliance health at a glance.',
    steps: [
      'Review the top KPI cards for net revenue, collections, and pending approvals.',
      'Check the sync pill in the header to verify whether offline changes are pending upload.',
      'Use Ctrl+K to jump straight to any module without leaving the keyboard.',
    ],
    tips: 'Click any warning badge to jump directly to the underlying exceptions list.',
  },
  {
    id: 'gst',
    title: 'GST Returns & Export Center',
    summary: 'Generate GSTR-1, GSTR-3B, Tally XML, Excel workbooks, and ZIP audit packs.',
    steps: [
      'Select the target filing month using the period picker.',
      'Run the Data Quality Scanner first to catch missing HSN codes or GSTINs.',
      'Download the format required by your CA or upload portal.',
    ],
    tips: 'All exports are restricted to ADMIN and ACCOUNTANT roles and logged in export_log.',
  },
  {
    id: 'journals',
    title: 'Double-Entry Journals',
    summary: 'Record manual adjusting entries with strict debit/credit balance enforcement.',
    steps: [
      'Select posting date within an open fiscal period.',
      'Add at least two ledger lines; total debits must equal total credits in minor units.',
      'Post the entry permanently. Mistakes are corrected only via counter-posting reversal.',
    ],
    tips: 'Posted journals are immutable for audit compliance.',
  },
  {
    id: 'backup',
    title: 'Backup & Disaster Recovery',
    summary: 'Take hot SQLite backups with optional AES-256-GCM password encryption.',
    steps: [
      'Open Settings > Backup & Restore as an ADMIN.',
      'Choose Download Backup; optionally enter a passphrase to encrypt the archive.',
      'When restoring, LedgerCore automatically verifies integrity and backs up the current DB first.',
    ],
    tips: 'Store encrypted backups on an external drive or offline vault regularly.',
  },
];

export function mountHelpCenterView(container) {
  let query = '';

  function render() {
    const q = query.trim().toLowerCase();
    const list = q
      ? HELP_TOPICS.filter((t) => t.title.toLowerCase().includes(q) || t.summary.toLowerCase().includes(q))
      : HELP_TOPICS;

    const cards = list
      .map((t) => `
        <div class="card" style="margin-top:12px;">
          <h3>${escapeHtml(t.title)}</h3>
          <p class="muted">${escapeHtml(t.summary)}</p>
          <ol>${t.steps.map((s) => `<li>${escapeHtml(s)}</li>`).join('')}</ol>
          <p><strong>Tip:</strong> ${escapeHtml(t.tips)}</p>
        </div>
      `)
      .join('');

    container.innerHTML = `
      <div class="card">
        <div class="card-header">
          <div>
            <h2>Help Center</h2>
            <p class="muted">Offline guides for everyday accounting, GST compliance, and administration.</p>
          </div>
          <input type="search" id="help-search-input" value="${escapeHtml(query)}" placeholder="Search guides..." />
        </div>
        ${cards || '<div class="empty">No matching help topics found.</div>'}
      </div>
    `;

    const input = container.querySelector('#help-search-input');
    if (input) {
      input.addEventListener('input', () => {
        query = input.value;
        render();
      });
    }
  }

  render();
}

