import type { StatementQueryPort } from '../ports/ledger_port.ts';
import type {
  AccountBalance,
  AccountRecord,
  BalanceSheetStatement,
  CashFlowStatement,
  ProfitAndLossStatement,
  StatementLineItem,
} from '../types.ts';

function computeSignedNormalBalance(
  account: AccountRecord,
  debitTotalMinor: number,
  creditTotalMinor: number,
): number {
  const isDebitNormal = account.accountType === 'ASSET' || account.accountType === 'EXPENSE';
  return isDebitNormal ? debitTotalMinor - creditTotalMinor : creditTotalMinor - debitTotalMinor;
}

function toStatementLine(account: AccountRecord, amountMinor: number): StatementLineItem {
  return {
    accountId: account.id,
    code: account.code,
    name: account.name,
    accountType: account.accountType,
    currency: account.currency,
    amountMinor,
  };
}

function isCashAccount(account: AccountRecord): boolean {
  return account.accountType === 'ASSET' && account.code.startsWith('10');
}

function isNonCashAdjustmentAccount(account: AccountRecord): boolean {
  const lower = account.name.toLowerCase();
  return (
    account.code.startsWith('59') ||
    lower.includes('depreciation') ||
    lower.includes('amortization') ||
    lower.includes('unrealized fx')
  );
}

function isInvestingAssetAccount(account: AccountRecord): boolean {
  return account.accountType === 'ASSET' && /^1[5-9]/.test(account.code);
}

function isFinancingAccount(account: AccountRecord): boolean {
  return (
    account.accountType === 'EQUITY' ||
    (account.accountType === 'LIABILITY' && /^2[5-9]/.test(account.code))
  );
}

/**
 * Generates GAAP/IFRS-aligned Trial Balance, Profit & Loss, Balance Sheet,
 * and Indirect Cash Flow statements directly from posted journal lines.
 */
export class FinancialStatementsEngine {
  private readonly queryPort: StatementQueryPort;

  constructor(queryPort: StatementQueryPort) {
    this.queryPort = queryPort;
  }

  public getTrialBalance(params: { asOfPeriod?: string | null; currency?: string } = {}): {
    asOfPeriod: string | null;
    currency: string;
    accounts: AccountBalance[];
    totalDebitsMinor: number;
    totalCreditsMinor: number;
    isBalanced: boolean;
  } {
    const currency = (params.currency ?? 'INR').toUpperCase();
    const rows = this.queryPort
      .getAccountBalancesUpToPeriod(params.asOfPeriod ?? null)
      .filter((r) => r.account.currency === currency);

    const accounts: AccountBalance[] = [];
    let totalDebitsMinor = 0;
    let totalCreditsMinor = 0;

    for (const row of rows) {
      totalDebitsMinor += row.debitTotalMinor;
      totalCreditsMinor += row.creditTotalMinor;
      accounts.push({
        accountId: row.account.id,
        code: row.account.code,
        accountType: row.account.accountType,
        debitTotalMinor: row.debitTotalMinor,
        creditTotalMinor: row.creditTotalMinor,
        netBalanceMinor: computeSignedNormalBalance(row.account, row.debitTotalMinor, row.creditTotalMinor),
      });
    }

    return {
      asOfPeriod: params.asOfPeriod ?? null,
      currency,
      accounts,
      totalDebitsMinor,
      totalCreditsMinor,
      isBalanced: totalDebitsMinor === totalCreditsMinor,
    };
  }

  public getProfitAndLoss(params: {
    fromPeriod?: string | null;
    toPeriod?: string | null;
    currency?: string;
  } = {}): ProfitAndLossStatement {
    const currency = (params.currency ?? 'INR').toUpperCase();
    const rows = this.queryPort
      .getAccountBalancesInRange(params.fromPeriod ?? null, params.toPeriod ?? null)
      .filter((r) => r.account.currency === currency);

    const revenueLines: StatementLineItem[] = [];
    const expenseLines: StatementLineItem[] = [];
    let totalRevenueMinor = 0;
    let totalExpensesMinor = 0;

    for (const row of rows) {
      const bal = computeSignedNormalBalance(row.account, row.debitTotalMinor, row.creditTotalMinor);
      if (row.account.accountType === 'REVENUE' && bal !== 0) {
        revenueLines.push(toStatementLine(row.account, bal));
        totalRevenueMinor += bal;
      } else if (row.account.accountType === 'EXPENSE' && bal !== 0) {
        expenseLines.push(toStatementLine(row.account, bal));
        totalExpensesMinor += bal;
      }
    }

    return {
      fromPeriod: params.fromPeriod ?? null,
      toPeriod: params.toPeriod ?? null,
      currency,
      revenueLines,
      expenseLines,
      totalRevenueMinor,
      totalExpensesMinor,
      netIncomeMinor: totalRevenueMinor - totalExpensesMinor,
    };
  }

  /**
   * Computes Balance Sheet up to `asOfPeriod`, rolling cumulative Net Income into
   * Retained Earnings so `totalAssetsMinor === totalLiabilitiesMinor + totalEquityMinor`.
   */
  public getBalanceSheet(params: { asOfPeriod?: string | null; currency?: string } = {}): BalanceSheetStatement {
    const currency = (params.currency ?? 'INR').toUpperCase();
    const asOfPeriod = params.asOfPeriod ?? null;
    const rows = this.queryPort
      .getAccountBalancesUpToPeriod(asOfPeriod)
      .filter((r) => r.account.currency === currency);

    const assets: StatementLineItem[] = [];
    const liabilities: StatementLineItem[] = [];
    const equity: StatementLineItem[] = [];

    let totalAssetsMinor = 0;
    let totalLiabilitiesMinor = 0;
    let baseEquityMinor = 0;
    let cumulativeRevenueMinor = 0;
    let cumulativeExpensesMinor = 0;

    for (const row of rows) {
      const bal = computeSignedNormalBalance(row.account, row.debitTotalMinor, row.creditTotalMinor);
      switch (row.account.accountType) {
        case 'ASSET':
          if (bal !== 0) {
            assets.push(toStatementLine(row.account, bal));
          }
          totalAssetsMinor += bal;
          break;
        case 'LIABILITY':
          if (bal !== 0) {
            liabilities.push(toStatementLine(row.account, bal));
          }
          totalLiabilitiesMinor += bal;
          break;
        case 'EQUITY':
          if (bal !== 0) {
            equity.push(toStatementLine(row.account, bal));
          }
          baseEquityMinor += bal;
          break;
        case 'REVENUE':
          cumulativeRevenueMinor += bal;
          break;
        case 'EXPENSE':
          cumulativeExpensesMinor += bal;
          break;
      }
    }

    const retainedEarningsMinor = cumulativeRevenueMinor - cumulativeExpensesMinor;
    const totalEquityMinor = baseEquityMinor + retainedEarningsMinor;
    const liabilitiesPlusEquityMinor = totalLiabilitiesMinor + totalEquityMinor;

    return {
      asOfPeriod,
      currency,
      assets,
      liabilities,
      equity,
      retainedEarningsMinor,
      totalAssetsMinor,
      totalLiabilitiesMinor,
      totalEquityMinor,
      liabilitiesPlusEquityMinor,
      isBalanced: totalAssetsMinor === liabilitiesPlusEquityMinor,
    };
  }

  /**
   * Indirect Cash Flow statement reconciling Net Income to Net Cash Change across
   * Operating, Investing, and Financing activities.
   */
  public getCashFlowStatement(params: {
    fromPeriod?: string | null;
    toPeriod?: string | null;
    currency?: string;
  } = {}): CashFlowStatement {
    const currency = (params.currency ?? 'INR').toUpperCase();
    const fromPeriod = params.fromPeriod ?? null;
    const toPeriod = params.toPeriod ?? null;

    const pnl = this.getProfitAndLoss({ fromPeriod, toPeriod, currency });
    const periodRows = this.queryPort
      .getAccountBalancesInRange(fromPeriod, toPeriod)
      .filter((r) => r.account.currency === currency);

    let nonCashAdjustmentsMinor = 0;
    let workingCapitalChangesMinor = 0;
    let investingCashFlowMinor = 0;
    let financingCashFlowMinor = 0;

    for (const row of periodRows) {
      const acc = row.account;
      const delta = computeSignedNormalBalance(acc, row.debitTotalMinor, row.creditTotalMinor);
      if (delta === 0) {
        continue;
      }

      if (acc.accountType === 'EXPENSE' && isNonCashAdjustmentAccount(acc)) {
        nonCashAdjustmentsMinor += delta;
      } else if (acc.accountType === 'REVENUE' && isNonCashAdjustmentAccount(acc)) {
        nonCashAdjustmentsMinor -= delta;
      } else if (isCashAccount(acc)) {
        continue;
      } else if (isInvestingAssetAccount(acc)) {
        investingCashFlowMinor -= delta;
      } else if (isFinancingAccount(acc)) {
        financingCashFlowMinor += delta;
      } else if (acc.accountType === 'ASSET') {
        workingCapitalChangesMinor -= delta;
      } else if (acc.accountType === 'LIABILITY') {
        workingCapitalChangesMinor += delta;
      }
    }

    const operatingCashFlowMinor =
      pnl.netIncomeMinor + nonCashAdjustmentsMinor + workingCapitalChangesMinor;
    const netCashChangeMinor =
      operatingCashFlowMinor + investingCashFlowMinor + financingCashFlowMinor;

    const upToRows = this.queryPort
      .getAccountBalancesUpToPeriod(toPeriod)
      .filter((r) => r.account.currency === currency && isCashAccount(r.account));

    let endingCashMinor = 0;
    for (const row of upToRows) {
      endingCashMinor += computeSignedNormalBalance(row.account, row.debitTotalMinor, row.creditTotalMinor);
    }

    return {
      fromPeriod,
      toPeriod,
      currency,
      netIncomeMinor: pnl.netIncomeMinor,
      nonCashAdjustmentsMinor,
      workingCapitalChangesMinor,
      operatingCashFlowMinor,
      investingCashFlowMinor,
      financingCashFlowMinor,
      netCashChangeMinor,
      endingCashMinor,
    };
  }
}
