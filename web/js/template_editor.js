import { escapeHtml } from './utils.js';

export async function renderTemplateEditorPanel(container, { api, toast }) {
  const { templates } = await api('/api/templates');
  container.innerHTML = `
    <div class="card">
      <h3>Print Templates (A4 &amp; 80mm)</h3>
      <form id="cloneTplForm" class="inline-form">
        <select name="sourceId">
          ${(templates || []).map((t) => `<option value="${escapeHtml(t.id)}">${escapeHtml(t.name)} (${escapeHtml(t.paperSize)})</option>`).join('')}
        </select>
        <input name="newName" placeholder="Cloned Template Name" required />
        <button type="submit" class="btn btn-primary">Clone Template</button>
      </form>
      <table class="data-table" style="margin-top:12px;">
        <thead><tr><th>Name</th><th>Type</th><th>Paper</th><th>Default</th><th>Preview</th></tr></thead>
        <tbody>
          ${(templates || [])
            .map(
              (t) => `<tr>
                <td>${escapeHtml(t.name)}</td>
                <td>${escapeHtml(t.docType)}</td>
                <td>${escapeHtml(t.paperSize)}</td>
                <td>${t.isDefault ? 'Yes' : 'No'}</td>
                <td><a class="btn btn-secondary" href="/api/templates/preview/${escapeHtml(t.id)}" target="_blank">Sample PDF</a></td>
              </tr>`,
            )
            .join('')}
        </tbody>
      </table>
    </div>`;

  container.querySelector('#cloneTplForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    await api('/api/templates/clone', {
      method: 'POST',
      body: JSON.stringify({
        sourceId: String(fd.get('sourceId') || ''),
        newName: String(fd.get('newName') || ''),
      }),
    });
    toast?.('Template cloned');
    await renderTemplateEditorPanel(container, { api, toast });
  });
}

