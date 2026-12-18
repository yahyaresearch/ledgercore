import { renderExportButtons } from './export_buttons.js';

export function openPrintableReceiptModal(receipt) {
  if (!receipt) return;
  const existing = document.getElementById('receipt-print-modal');
  if (existing) existing.remove();

  const amount = (Number(receipt.amountCents || 0) / 100).toFixed(2);
  const modal = document.createElement('div');
  modal.id = 'receipt-print-modal';
  modal.className = 'modal-backdrop';
  modal.innerHTML = `
    <div class="modal-card printable-receipt">
      <div class="modal-header">
        <h2>Payment Receipt</h2>
        <button id="close-receipt-modal" class="btn-secondary" type="button">Close</button>
      </div>
      <div class="receipt-body">
        <p><strong>Receipt #:</strong> ${receipt.receiptNumber}</p>
        <p><strong>Issued At:</strong> ${new Date(receipt.issuedAt).toLocaleString()}</p>
        <p><strong>Payer:</strong> ${receipt.payerName}</p>
        <p><strong>Amount Paid:</strong> ${receipt.currency} ${amount}</p>
        <p><strong>Payment Method:</strong> ${receipt.paymentMethod}</p>
        ${receipt.referenceNumber ? `<p><strong>Reference:</strong> ${receipt.referenceNumber}</p>` : ''}
        ${receipt.notes ? `<p><strong>Notes:</strong> ${receipt.notes}</p>` : ''}
      </div>
      <div class="modal-footer">
        ${renderExportButtons('journals')}
        <button id="print-receipt-btn" class="btn-primary" type="button">Print Receipt</button>
      </div>
    </div>
  `;
  document.body.appendChild(modal);

  modal.querySelector('#close-receipt-modal')?.addEventListener('click', () => modal.remove());
  modal.querySelector('#print-receipt-btn')?.addEventListener('click', () => window.print());
}
