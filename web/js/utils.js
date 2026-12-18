export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatMoney(minorUnits, currency = 'INR') {
  const major = (Number(minorUnits || 0) / 100).toFixed(2);
  return `${currency} ${major}`;
}

