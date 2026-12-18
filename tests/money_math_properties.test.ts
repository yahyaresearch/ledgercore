import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateInvoiceTaxes, roundHalfEven } from '../src/tax.ts';

test('money math properties: roundHalfEven and GST split sum invariants', () => {
  for (let amt = 100; amt <= 10_000; amt += 37) {
    const intra = calculateInvoiceTaxes({
      currency: 'INR',
      supplyType: 'INTRA_STATE',
      taxInclusive: false,
      reverseCharge: false,
      items: [{ sku: 'S1', description: 'Item', hsnCode: '9983', quantity: 1, unitPriceMinor: amt, taxRateBps: 1800 }],
    });
    assert.equal(intra.totalCgstMinor + intra.totalSgstMinor, intra.totalTaxMinor);
    assert.equal(intra.totalIgstMinor, 0);
    assert.equal(intra.subtotalTaxableMinor + intra.totalTaxMinor, intra.grandTotalMinor);

    const inter = calculateInvoiceTaxes({
      currency: 'INR',
      supplyType: 'INTER_STATE',
      taxInclusive: false,
      reverseCharge: false,
      items: [{ sku: 'S1', description: 'Item', hsnCode: '9983', quantity: 1, unitPriceMinor: amt, taxRateBps: 1800 }],
    });
    assert.equal(inter.totalIgstMinor, inter.totalTaxMinor);
    assert.equal(inter.totalCgstMinor, 0);
    assert.equal(inter.totalSgstMinor, 0);
  }
  assert.equal(roundHalfEven(2.5), 2);
  assert.equal(roundHalfEven(3.5), 4);
});
