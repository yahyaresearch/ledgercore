export interface PettyCashEntry {
  id: string;
  date: string;
  type: 'REPLENISH' | 'VOUCHER';
  amountMinor: number;
  category: string;
  memo: string;
  approvedBy?: string;
}

export interface PettyCashSummary {
  imprestLimitMinor: number;
  currentBalanceMinor: number;
  replenishmentNeededMinor: number;
  totalSpentMinor: number;
}

export function summarizePettyCash(imprestLimitMinor: number, entries: PettyCashEntry[]): PettyCashSummary {
  let balance = 0;
  let totalSpentMinor = 0;
  for (const e of entries) {
    const amt = Math.max(0, Math.trunc(e.amountMinor));
    if (e.type === 'REPLENISH') {
      balance += amt;
    } else {
      balance -= amt;
      totalSpentMinor += amt;
    }
  }
  const replenishmentNeededMinor = Math.max(0, Math.trunc(imprestLimitMinor) - balance);
  return {
    imprestLimitMinor: Math.trunc(imprestLimitMinor),
    currentBalanceMinor: balance,
    replenishmentNeededMinor,
    totalSpentMinor,
  };
}

