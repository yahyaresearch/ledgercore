export async function renderGstPanel(container, { api, toast }) {
  container.innerHTML = `
    <div class="card">
      <h3>GST Returns (GSTR-1 &amp; GSTR-3B)</h3>
      <form id="gstForm" class="inline-form">
        <input name="periodKey" value="2026-10" placeholder="YYYY-MM" required />
        <button type="submit" class="btn btn-primary">Preview GSTR-1</button>
        <button type="button" id="btnFileGst" class="btn btn-secondary">Mark Period Filed &amp; Lock</button>
      </form>
      <pre id="gstPreview" class="code-preview" style="margin-top:12px;">Select a period to preview GSTR-1.</pre>
    </div>`;

  container.querySelector('#gstForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const periodKey = String(new FormData(e.target).get('periodKey') || '2026-10');
    const res = await api('/api/gst/gstr1', {
      method: 'POST',
      body: JSON.stringify({ periodKey, invoices: [] }),
    });
    container.querySelector('#gstPreview').textContent = JSON.stringify(res.gstr1, null, 2);
  });

  container.querySelector('#btnFileGst')?.addEventListener('click', async () => {
    const periodKey = container.querySelector('input[name="periodKey"]')?.value || '2026-10';
    await api('/api/gst/file', {
      method: 'POST',
      body: JSON.stringify({ returnType: 'GSTR1', periodKey }),
    });
    toast?.(`Period ${periodKey} marked filed and locked`);
  });
}

