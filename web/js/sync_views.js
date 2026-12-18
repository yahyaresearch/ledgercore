import { escapeHtml } from './utils.js';

export async function renderSyncPanel(container, { api, toast }) {
  const [status, conflictsRes] = await Promise.all([api('/api/sync/status'), api('/api/sync/conflicts')]);
  container.innerHTML = `
    <div class="card">
      <h3>Offline-First Supabase Sync</h3>
      <p>Configured: <strong>${status.configured ? 'Yes' : 'No (Local-Only)'}</strong> | Pending: <strong>${status.pending}</strong> | Failed: <strong>${status.failed}</strong> | Conflicts: <strong>${status.conflicts}</strong></p>
      <div class="inline-form">
        <button id="btnSyncNow" type="button" class="btn btn-primary">Sync Now</button>
        <button id="btnTogglePause" type="button" class="btn btn-secondary">${status.paused ? 'Resume Sync' : 'Pause Sync'}</button>
      </div>
      <table class="data-table" style="margin-top:12px;">
        <thead><tr><th>Table</th><th>Record</th><th>Resolution</th></tr></thead>
        <tbody>
          ${(conflictsRes.conflicts || [])
            .map((c) => `<tr><td>${escapeHtml(c.table_name)}</td><td>${escapeHtml(c.record_id)}</td><td>${escapeHtml(c.resolution)}</td></tr>`)
            .join('') || '<tr><td colspan="3">No sync conflicts.</td></tr>'}
        </tbody>
      </table>
    </div>`;

  container.querySelector('#btnSyncNow')?.addEventListener('click', async () => {
    const res = await api('/api/sync/now', { method: 'POST', body: '{}' });
    toast?.(res.enabled ? `Synced ${res.pushed} items` : 'Supabase not configured; staying local');
    await renderSyncPanel(container, { api, toast });
  });

  container.querySelector('#btnTogglePause')?.addEventListener('click', async () => {
    await api('/api/sync/pause', { method: 'POST', body: JSON.stringify({ paused: !status.paused }) });
    await renderSyncPanel(container, { api, toast });
  });
}

