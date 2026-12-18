import { escapeHtml } from './utils.js';

export async function renderSchedulerPanel(container, { api, toast }) {
  const res = await api('/api/scheduler/jobs');
  const jobs = res.jobs || [];
  const history = res.history || [];

  container.innerHTML = `
    <div class="card">
      <div class="panel-header">
        <div>
          <h3>Automation &amp; Background Scheduler</h3>
          <p class="muted">In-process job queue with catch-up once on start and execution locks.</p>
        </div>
        <button type="button" class="btn btn-primary" id="runDueJobsBtn">Run Due Jobs Now</button>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Job</th><th>Interval (min)</th><th>Enabled</th><th>Last Status</th><th>Next Run</th><th>Action</th></tr></thead>
          <tbody>
            ${jobs.map((j) => `
              <tr>
                <td>${escapeHtml(j.label || j.job_key)}</td>
                <td>${Number(j.interval_minutes)}</td>
                <td><span class="badge">${Number(j.enabled) === 1 ? 'ENABLED' : 'PAUSED'}</span></td>
                <td>${escapeHtml(j.last_status || '-')}</td>
                <td>${escapeHtml(String(j.next_run_at || ''))}</td>
                <td><button type="button" class="btn btn-secondary" data-toggle-job="${escapeHtml(j.job_key)}">${Number(j.enabled) === 1 ? 'Pause' : 'Enable'}</button></td>
              </tr>`).join('') || '<tr><td colspan="6" class="muted">No scheduled jobs registered yet.</td></tr>'}
          </tbody>
        </table>
      </div>
    </div>

    <div class="card">
      <h4>Job Run History</h4>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Job</th><th>Status</th><th>Details</th><th>Started</th></tr></thead>
          <tbody>
            ${history.map((h) => `<tr><td>${escapeHtml(h.job_key)}</td><td><span class="badge">${escapeHtml(h.status)}</span></td><td>${escapeHtml(h.details)}</td><td>${escapeHtml(String(h.started_at))}</td></tr>`).join('') || '<tr><td colspan="4" class="muted">No job runs recorded yet.</td></tr>'}
          </tbody>
        </table>
      </div>
    </div>`;

  container.querySelector('#runDueJobsBtn')?.addEventListener('click', async () => {
    const out = await api('/api/scheduler/run-due', { method: 'POST', body: '{}' });
    toast?.(`Executed ${(out.results || []).length} due job(s).`);
    await renderSchedulerPanel(container, { api, toast });
  });

  container.querySelectorAll('[data-toggle-job]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      await api(`/api/scheduler/jobs/${encodeURIComponent(btn.getAttribute('data-toggle-job'))}/toggle`, { method: 'POST', body: '{}' });
      await renderSchedulerPanel(container, { api, toast });
    });
  });
}
