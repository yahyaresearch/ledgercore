export function renderExportButtons(reportName) {
  return `
    <span class="export-group no-print">
      <a class="btn btn-secondary" href="/api/export/${reportName}?format=csv">CSV</a>
      <a class="btn btn-secondary" href="/api/export/${reportName}?format=pdf">PDF</a>
    </span>`;
}

