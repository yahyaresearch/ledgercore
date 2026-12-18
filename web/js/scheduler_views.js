import { escapeHtml } from './utils.js';

export async function renderSchedulerPanel(container, { api, toast }) {
  const { jobs, history } = await api('/api/scheduler/jobs');
  container.innerHTML = `
    <div class="card">
      <div class="panel-head">
        <h3>Automation &amp; Scheduled Jobs</h3>
        <button id="btnRunDueJobs" type="button" class="btn btn-primary">Run Due Jobs Now</button>
      </div>
      <table class="data-table">
        <thead><tr><th>Job</th><th>Interval</th><th>Last Status</th><th>Next Run</th></tr></thead>
        <tbody>
          ${(jobs || [])
            .map(
              (j) => `<tr>
                <td>${escapeHtml(j.label)}</td>
                <td>${j.interval_minutes}m</td>
                <td>${escapeHtml(j.last_status || 'NEVER')}</td>
                <td>${escapeHtml(String(j.next_run_at).slice(0, 19))}</td>
              </tr>`,
            )
            .join('') || '<tr><td colspan="4">No scheduled jobs registered.</td></tr>'}
        </tbody>
      </table>
      <p style="margin-top:10px;">Recent runs: ${(history || []).length}</p>
    </div>`;

  container.querySelector('#btnRunDueJobs')?.addEventListener('click', async () => {
    const res = await api('/api/scheduler/run-due', { method: 'POST', body: '{}' });
    toast?.(`Executed ${(res.results || []).length} due jobs`);
    await renderSchedulerPanel(container, { api, toast });
  });
}

