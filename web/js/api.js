import { escapeHtml, formatMoney } from './utils.js';

export { escapeHtml, formatMoney };

export function formatMinor(minor, currency = 'INR') {
  return formatMoney(minor, currency);
}

export async function requestJson(url, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch(url, {
      headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
      signal: controller.signal,
      ...options,
    });
    const payload = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (res.status === 401) {
        throw new Error(payload.message || 'Please sign in to continue.');
      }
      if (res.status === 403) {
        throw new Error(payload.message || 'You do not have permission for this action.');
      }
      throw new Error(payload.message || payload.error || `Request failed with HTTP ${res.status}`);
    }
    return payload;
  } finally {
    clearTimeout(timer);
  }
}

export const api = {
  getHealth: () => requestJson('/api/health'),
  getAccounts: () => requestJson('/api/accounts'),
  createAccount: (body) => requestJson('/api/accounts', { method: 'POST', body: JSON.stringify(body) }),
  getJournals: () => requestJson('/api/journals?limit=50'),
  postJournal: (body) => requestJson('/api/journals', { method: 'POST', body: JSON.stringify(body) }),
  reverseJournal: (body) =>
    requestJson('/api/journals/reverse', { method: 'POST', body: JSON.stringify(body) }),
  getTrialBalance: () => requestJson('/api/statements/trial-balance?currency=INR'),
  getPnl: () => requestJson('/api/statements/pnl?currency=INR'),
  getBalanceSheet: () => requestJson('/api/statements/balance-sheet?currency=INR'),
  getCashFlow: () => requestJson('/api/statements/cash-flow?currency=INR'),
  calculateTax: (body) => requestJson('/api/tax/calculate', { method: 'POST', body: JSON.stringify(body) }),
  getTaxInvoices: () => requestJson('/api/tax/invoices'),
  getItcCredits: () => requestJson('/api/tax/itc'),
  getBankTransactions: () => requestJson('/api/reconcile/transactions'),
  reconcileCsv: (body) => requestJson('/api/reconcile/csv', { method: 'POST', body: JSON.stringify(body) }),
  getFxRates: () => requestJson('/api/fx/rates'),
  upsertFxRate: (body) => requestJson('/api/fx/rates', { method: 'POST', body: JSON.stringify(body) }),
  revalueFx: (body) => requestJson('/api/fx/revalue', { method: 'POST', body: JSON.stringify(body) }),
  getAccruals: () => requestJson('/api/accruals'),
  createAccrualSchedule: (body) =>
    requestJson('/api/accruals/schedule', { method: 'POST', body: JSON.stringify(body) }),
  runAccruals: (body) => requestJson('/api/accruals/run', { method: 'POST', body: JSON.stringify(body) }),
  getDunning: () => requestJson('/api/dunning?asOfDate=2026-11-29'),
  evaluateDunning: (body) =>
    requestJson('/api/dunning/evaluate', { method: 'POST', body: JSON.stringify(body) }),
  settleDunningInvoice: (body) =>
    requestJson('/api/dunning/settle', { method: 'POST', body: JSON.stringify(body) }),
  verifyAudit: () => requestJson('/api/audit/verify'),
  getAuditEvents: () => requestJson('/api/audit/events?limit=60'),
};
