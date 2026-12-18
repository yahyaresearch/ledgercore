import { escapeHtml } from './utils.js';

export async function renderBackupPanel(container, { api, toast }) {
  const { history } = await api('/api/backup/history');

  container.innerHTML = `
    <div class="card">
      <h3>Backup &amp; Restore</h3>
      <div class="inline-form">
        <input type="password" id="backupPassInput" placeholder="Optional encryption password (min 8 chars)" />
        <button id="btnDownloadBackup" type="button" class="btn btn-primary">Download Backup</button>
      </div>
      <div class="inline-form" style="margin-top:12px;">
        <input type="file" id="restoreFileInput" />
        <input type="password" id="restorePassInput" placeholder="Password (if encrypted)" />
        <button id="btnRestoreBackup" type="button" class="btn btn-secondary">Verify &amp; Restore</button>
      </div>
      <table class="data-table" style="margin-top:14px;">
        <thead><tr><th>Action</th><th>Filename</th><th>Encrypted</th><th>Size</th><th>Date</th></tr></thead>
        <tbody>
          ${(history || [])
            .map(
              (h) => `<tr>
                <td>${escapeHtml(h.action)}</td>
                <td>${escapeHtml(h.filename)}</td>
                <td>${h.encrypted ? 'AES-256-GCM' : 'Plain'}</td>
                <td class="tabular-nums">${h.size_bytes} B</td>
                <td>${escapeHtml(String(h.created_at).slice(0, 19))}</td>
              </tr>`,
            )
            .join('')}
        </tbody>
      </table>
    </div>`;

  container.querySelector('#btnDownloadBackup')?.addEventListener('click', () => {
    const pass = container.querySelector('#backupPassInput')?.value || '';
    const qs = pass.length >= 8 ? `?password=${encodeURIComponent(pass)}` : '';
    window.location.href = `/api/backup/download${qs}`;
  });

  container.querySelector('#btnRestoreBackup')?.addEventListener('click', async () => {
    const file = container.querySelector('#restoreFileInput')?.files?.[0];
    if (!file) return toast?.('Select a backup file first');
    const bytes = new Uint8Array(await file.arrayBuffer());
    let binary = '';
    for (let i = 0; i < bytes.length; i += 1) {
      binary += String.fromCharCode(bytes[i]);
    }
    const dataBase64 = btoa(binary);
    const password = container.querySelector('#restorePassInput')?.value || undefined;
    await api('/api/backup/restore', {
      method: 'POST',
      body: JSON.stringify({ dataBase64, password, filename: file.name }),
    });
    toast?.('Backup verified & restored');
    await renderBackupPanel(container, { api, toast });
  });
}

