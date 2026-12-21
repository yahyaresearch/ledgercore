export interface BankAccountPosition {
  accountId: string;
  bankName: string;
  accountMask: string;
  currency: string;
  balanceMinor: number;
  targetMinBalanceMinor: number;
  targetMaxBalanceMinor: number;
  odLimitMinor: number;
}

export interface CashSweepInstruction {
  fromAccountId: string;
  toAccountId: string;
  amountMinor: number;
  reason: string;
}

export interface FixedDepositRecord {
  id: string;
  bankName: string;
  fdNumber: string;
  principalMinor: number;
  annualRateBps: number; // 725 = 7.25%
  startDate: string; // YYYY-MM-DD
  maturityDate: string; // YYYY-MM-DD
  compoundingPerYear: 1 | 2 | 4 | 12;
  tdsRateBps: number; // 1000 = 10%
}

export interface FixedDepositValuation {
  fdId: string;
  daysElapsed: number;
  totalDays: number;
  accruedInterestMinor: number;
  maturityValueMinor: number;
  estimatedTdsMinor: number;
  netMaturityValueMinor: number;
  isMatured: boolean;
}

export interface GuaranteeInstrument {
  id: string;
  type: 'BANK_GUARANTEE' | 'LETTER_OF_CREDIT';
  beneficiary: string;
  amountMinor: number;
  marginHeldMinor: number;
  issueDate: string;
  expiryDate: string;
  status: 'ACTIVE' | 'RELEASED' | 'EXPIRED';
}

function daysBetweenInclusive(aIso: string, bIso: string): number {
  const a = Date.parse(`${aIso.slice(0, 10)}T00:00:00Z`);
  const b = Date.parse(`${bIso.slice(0, 10)}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b) || b < a) return 0;
  return Math.floor((b - a) / 86400000);
}

export function planZeroBalanceSweeps(
  accounts: BankAccountPosition[],
  hubAccountId: string,
): CashSweepInstruction[] {
  const instructions: CashSweepInstruction[] = [];
  const hub = accounts.find((a) => a.accountId === hubAccountId);
  if (!hub) return instructions;

  for (const acc of accounts) {
    if (acc.accountId === hubAccountId || acc.currency !== hub.currency) continue;
    if (acc.balanceMinor < acc.targetMinBalanceMinor) {
      const deficit = acc.targetMinBalanceMinor - acc.balanceMinor;
      instructions.push({
        fromAccountId: hubAccountId,
        toAccountId: acc.accountId,
        amountMinor: deficit,
        reason: `Top up ${acc.bankName} (${acc.accountMask}) to minimum operating balance.`,
      });
    } else if (acc.targetMaxBalanceMinor > 0 && acc.balanceMinor > acc.targetMaxBalanceMinor) {
      const surplus = acc.balanceMinor - acc.targetMaxBalanceMinor;
      instructions.push({
        fromAccountId: acc.accountId,
        toAccountId: hubAccountId,
        amountMinor: surplus,
        reason: `Sweep excess liquidity from ${acc.bankName} (${acc.accountMask}) to concentration hub.`,
      });
    }
  }
  return instructions;
}

export function valueFixedDeposit(fd: FixedDepositRecord, asOfDate: string): FixedDepositValuation {
  const principal = Math.max(0, Math.trunc(fd.principalMinor));
  const totalDays = Math.max(1, daysBetweenInclusive(fd.startDate, fd.maturityDate));
  const elapsedRaw = daysBetweenInclusive(fd.startDate, asOfDate);
  const daysElapsed = Math.min(totalDays, Math.max(0, elapsedRaw));
  const r = Math.max(0, fd.annualRateBps) / 10000;
  const n = fd.compoundingPerYear;

  const totalYears = totalDays / 365;
  const elapsedYears = daysElapsed / 365;
  const maturityValueMinor = Math.round(principal * Math.pow(1 + r / n, n * totalYears));
  const valueAtDate = Math.round(principal * Math.pow(1 + r / n, n * elapsedYears));
  const accruedInterestMinor = Math.max(0, valueAtDate - principal);
  const totalInterest = Math.max(0, maturityValueMinor - principal);
  const estimatedTdsMinor = Math.round((totalInterest * Math.max(0, fd.tdsRateBps)) / 10000);

  return {
    fdId: fd.id,
    daysElapsed,
    totalDays,
    accruedInterestMinor,
    maturityValueMinor,
    estimatedTdsMinor,
    netMaturityValueMinor: Math.max(0, maturityValueMinor - estimatedTdsMinor),
    isMatured: asOfDate >= fd.maturityDate,
  };
}

export function summarizeTreasuryExposure(
  accounts: BankAccountPosition[],
  instruments: GuaranteeInstrument[],
  asOfDate: string,
): {
  totalCashMinor: number;
  totalOdLimitMinor: number;
  availableLiquidityMinor: number;
  activeGuaranteeExposureMinor: number;
  totalMarginLockedMinor: number;
  expiringWithin30Days: GuaranteeInstrument[];
} {
  const totalCashMinor = accounts.reduce((s, a) => s + Math.trunc(a.balanceMinor), 0);
  const totalOdLimitMinor = accounts.reduce((s, a) => s + Math.max(0, Math.trunc(a.odLimitMinor)), 0);
  const active = instruments.filter((i) => i.status === 'ACTIVE');
  const activeGuaranteeExposureMinor = active.reduce((s, i) => s + Math.max(0, Math.trunc(i.amountMinor)), 0);
  const totalMarginLockedMinor = active.reduce((s, i) => s + Math.max(0, Math.trunc(i.marginHeldMinor)), 0);
  const expiringWithin30Days = active.filter((i) => {
    const days = daysBetweenInclusive(asOfDate, i.expiryDate);
    return i.expiryDate >= asOfDate && days <= 30;
  });

  return {
    totalCashMinor,
    totalOdLimitMinor,
    availableLiquidityMinor: totalCashMinor + totalOdLimitMinor - totalMarginLockedMinor,
    activeGuaranteeExposureMinor,
    totalMarginLockedMinor,
    expiringWithin30Days,
  };
}

