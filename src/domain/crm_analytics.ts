import type { SubscriptionMetrics } from './subscriptions.ts';
import type { ApAgingSummary, ExpenseSpendSummary } from './expenses_bills.ts';

export interface PipelineLeadSnapshot {
  stage: string;
  estimatedValueMinor: number;
}

export interface QuoteSnapshot {
  status: string;
  totalMinor: number;
}

export interface TicketSnapshot {
  status: string;
  priority: string;
}

export interface ExecutiveKpiReport {
  generatedAt: string;
  revenue: {
    mrrMinor: number;
    arrMinor: number;
    pipelineWeightedMinor: number;
    quoteConversionRatePct: number;
    wonQuotesTotalMinor: number;
  };
  operations: {
    activeSubscriptions: number;
    churnRatePct: number;
    upcomingRenewalsCount: number;
    openTicketsCount: number;
    urgentTicketsCount: number;
  };
  payablesAndSpend: {
    apOutstandingMinor: number;
    apOverdueCount: number;
    expensesApprovedMinor: number;
    expensesReimbursedMinor: number;
    pendingExpenseApprovals: number;
  };
  netMonthlyRunRateMinor: number;
}

const STAGE_WEIGHTS: Record<string, number> = {
  NEW: 0.1,
  QUALIFIED: 0.25,
  PROPOSAL: 0.5,
  NEGOTIATION: 0.75,
  WON: 1.0,
  LOST: 0,
};

/**
 * Aggregates CRM pipeline, quotes, tickets, subscriptions, and AP/expense metrics
 * into an executive KPI report.
 */
export class CrmAnalyticsEngine {
  buildExecutiveReport(input: {
    leads: PipelineLeadSnapshot[];
    quotes: QuoteSnapshot[];
    tickets: TicketSnapshot[];
    subscriptionMetrics: SubscriptionMetrics;
    apAging: ApAgingSummary;
    expenseSummary: ExpenseSpendSummary;
  }): ExecutiveKpiReport {
    let pipelineWeightedMinor = 0;
    for (const lead of input.leads) {
      const weight = STAGE_WEIGHTS[lead.stage] ?? 0.2;
      pipelineWeightedMinor += Math.round(lead.estimatedValueMinor * weight);
    }

    const totalQuotes = input.quotes.length;
    const wonQuotes = input.quotes.filter((q) => q.status === 'ACCEPTED' || q.status === 'CONVERTED');
    const wonQuotesTotalMinor = wonQuotes.reduce((acc, q) => acc + q.totalMinor, 0);
    const quoteConversionRatePct =
      totalQuotes > 0 ? Number(((wonQuotes.length / totalQuotes) * 100).toFixed(2)) : 0;

    const openTickets = input.tickets.filter((t) => t.status !== 'RESOLVED' && t.status !== 'CLOSED');
    const urgentTickets = openTickets.filter((t) => t.priority === 'URGENT' || t.priority === 'HIGH');

    const netMonthlyRunRateMinor =
      input.subscriptionMetrics.mrrMinor - input.expenseSummary.totalApprovedMinor;

    return {
      generatedAt: new Date().toISOString(),
      revenue: {
        mrrMinor: input.subscriptionMetrics.mrrMinor,
        arrMinor: input.subscriptionMetrics.arrMinor,
        pipelineWeightedMinor,
        quoteConversionRatePct,
        wonQuotesTotalMinor,
      },
      operations: {
        activeSubscriptions: input.subscriptionMetrics.activeCount,
        churnRatePct: input.subscriptionMetrics.churnRatePct,
        upcomingRenewalsCount: input.subscriptionMetrics.upcomingRenewalsCount,
        openTicketsCount: openTickets.length,
        urgentTicketsCount: urgentTickets.length,
      },
      payablesAndSpend: {
        apOutstandingMinor: input.apAging.totalOutstandingMinor,
        apOverdueCount: input.apAging.overdueCount,
        expensesApprovedMinor: input.expenseSummary.totalApprovedMinor,
        expensesReimbursedMinor: input.expenseSummary.totalReimbursedMinor,
        pendingExpenseApprovals: input.expenseSummary.pendingApprovalCount,
      },
      netMonthlyRunRateMinor,
    };
  }
}
