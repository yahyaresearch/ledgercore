export interface GatewaySettlementRow {
  settlementId: string;
  transactionId: string;
  grossAmountMinor: number;
  gatewayFeeMinor: number;
  gstOnFeeMinor: number;
  netSettledMinor: number;
  settlementDate: string;
}

export interface BookPaymentRow {
  paymentId: string;
  reference: string;
  amountMinor: number;
  paymentDate: string;
}

export interface GatewayMatchResult {
  settlementId: string;
  transactionId: string;
  matchedPaymentId: string | null;
  status: 'MATCHED' | 'AMOUNT_DIFF' | 'UNMATCHED_SETTLEMENT';
  grossAmountMinor: number;
  feeMinor: number;
  gstOnFeeMinor: number;
  netSettledMinor: number;
  varianceMinor: number;
}

export function reconcileGatewaySettlements(
  settlements: GatewaySettlementRow[],
  bookPayments: BookPaymentRow[],
  toleranceMinor = 100,
): {
  matchedCount: number;
  unmatchedCount: number;
  totalGrossMinor: number;
  totalFeesMinor: number;
  totalGstOnFeesMinor: number;
  totalNetSettledMinor: number;
  rows: GatewayMatchResult[];
} {
  const usedPayments = new Set<string>();
  let matchedCount = 0;
  let unmatchedCount = 0;
  let totalGrossMinor = 0;
  let totalFeesMinor = 0;
  let totalGstOnFeesMinor = 0;
  let totalNetSettledMinor = 0;

  const rows: GatewayMatchResult[] = settlements.map((s) => {
    totalGrossMinor += Math.trunc(s.grossAmountMinor);
    totalFeesMinor += Math.trunc(s.gatewayFeeMinor);
    totalGstOnFeesMinor += Math.trunc(s.gstOnFeeMinor);
    totalNetSettledMinor += Math.trunc(s.netSettledMinor);

    const match = bookPayments.find(
      (p) =>
        !usedPayments.has(p.paymentId) &&
        p.reference.trim().toUpperCase() === s.transactionId.trim().toUpperCase(),
    );

    if (!match) {
      unmatchedCount += 1;
      return {
        settlementId: s.settlementId,
        transactionId: s.transactionId,
        matchedPaymentId: null,
        status: 'UNMATCHED_SETTLEMENT',
        grossAmountMinor: s.grossAmountMinor,
        feeMinor: s.gatewayFeeMinor,
        gstOnFeeMinor: s.gstOnFeeMinor,
        netSettledMinor: s.netSettledMinor,
        varianceMinor: s.grossAmountMinor,
      };
    }

    usedPayments.add(match.paymentId);
    const variance = s.grossAmountMinor - match.amountMinor;
    const isOk = Math.abs(variance) <= Math.max(0, Math.trunc(toleranceMinor));
    if (isOk) matchedCount += 1;
    else unmatchedCount += 1;

    return {
      settlementId: s.settlementId,
      transactionId: s.transactionId,
      matchedPaymentId: match.paymentId,
      status: isOk ? 'MATCHED' : 'AMOUNT_DIFF',
      grossAmountMinor: s.grossAmountMinor,
      feeMinor: s.gatewayFeeMinor,
      gstOnFeeMinor: s.gstOnFeeMinor,
      netSettledMinor: s.netSettledMinor,
      varianceMinor: variance,
    };
  });

  return {
    matchedCount,
    unmatchedCount,
    totalGrossMinor,
    totalFeesMinor,
    totalGstOnFeesMinor,
    totalNetSettledMinor,
    rows,
  };
}

