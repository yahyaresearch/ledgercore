import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { BudgetingForecastEngine } from '../src/domain/budgeting_forecast.ts';
import { FixedAssetsEngine } from '../src/domain/fixed_assets.ts';

describe('BudgetingForecastEngine', () => {
  it('creates budget plans, distributes annual allocations evenly, and supports approval/locking', () => {
    const engine = new BudgetingForecastEngine(() => new Date('2026-01-01T00:00:00Z'));
    const plan = engine.createBudgetPlan({
      name: 'FY2026 Operating Budget',
      fiscalYear: 2026,
      startMonth: '2026-01',
      currency: 'INR',
      warningThresholdPct: 80,
      criticalThresholdPct: 95,
    });

    assert.equal(plan.status, 'DRAFT');
    assert.throws(() => engine.approveBudgetPlan(plan.id), /zero lines/);

    const engLine = engine.addBudgetLine({
      budgetId: plan.id,
      department: 'Engineering',
      costCenter: 'CC-ENG-01',
      category: 'Cloud Infrastructure',
      accountCode: '5100',
      description: 'AWS & GCP compute',
      annualAllocatedMinor: 100000, // not divisible by 12 -> 8334 x 4 + 8333 x 8
    });

    assert.equal(engLine.monthlyAllocations.length, 12);
    const sum = engLine.monthlyAllocations.reduce((acc, m) => acc + m.allocatedMinor, 0);
    assert.equal(sum, 100000);
    assert.equal(engLine.monthlyAllocations[0].periodKey, '2026-01');
    assert.equal(engLine.monthlyAllocations[11].periodKey, '2026-12');

    const approved = engine.approveBudgetPlan(plan.id);
    assert.equal(approved.status, 'APPROVED');

    const locked = engine.lockBudgetPlan(plan.id);
    assert.equal(locked.status, 'LOCKED');
    assert.throws(
      () =>
        engine.addBudgetLine({
          budgetId: plan.id,
          department: 'Sales',
          costCenter: 'CC-SLS-01',
          category: 'Travel',
          accountCode: '5200',
          description: 'Client visits',
          annualAllocatedMinor: 12000,
        }),
      /LOCKED/,
    );
  });

  it('tracks actuals, encumbrances, variance alerts, and department transfers', () => {
    const engine = new BudgetingForecastEngine(() => new Date('2026-03-15T10:00:00Z'));
    const plan = engine.createBudgetPlan({
      name: 'FY2026 Dept Budget',
      fiscalYear: 2026,
    });

    const marketingLine = engine.addBudgetLine({
      budgetId: plan.id,
      department: 'Marketing',
      costCenter: 'CC-MKT',
      category: 'Paid Ads',
      accountCode: '5300',
      description: 'Search & Social',
      annualAllocatedMinor: 120000, // 10,000 per month
    });

    const opsLine = engine.addBudgetLine({
      budgetId: plan.id,
      department: 'Operations',
      costCenter: 'CC-OPS',
      category: 'Logistics',
      accountCode: '5400',
      description: 'Freight',
      annualAllocatedMinor: 60000, // 5,000 per month
    });

    // Record 8,500 actual in Jan -> 85% -> WARNING alert
    const res1 = engine.recordActualOrEncumbrance({
      budgetId: plan.id,
      lineId: marketingLine.id,
      periodKey: '2026-01',
      amountMinor: 8500,
    });
    assert.ok(res1.alert);
    assert.equal(res1.alert.severity, 'WARNING');
    assert.equal(res1.alert.status, 'OPEN');

    // Acknowledge and resolve alert
    const ack = engine.acknowledgeAlert(res1.alert.id, 'cfo@ledgercore.local');
    assert.equal(ack.status, 'ACKNOWLEDGED');
    const resolved = engine.resolveAlert(res1.alert.id);
    assert.equal(resolved.status, 'RESOLVED');

    // Record 2,000 encumbrance in Jan -> 10,500 / 10,000 -> EXCEEDED
    const res2 = engine.recordActualOrEncumbrance({
      budgetId: plan.id,
      lineId: marketingLine.id,
      periodKey: '2026-01',
      amountMinor: 2000,
      isEncumbrance: true,
    });
    assert.ok(res2.alert);
    assert.equal(res2.alert.severity, 'EXCEEDED');

    // Transfer 2,000 from Operations to Marketing for month 2 (Feb)
    const transfer = engine.transferBudget({
      budgetId: plan.id,
      fromLineId: opsLine.id,
      toLineId: marketingLine.id,
      monthIndex: 2,
      amountMinor: 2000,
      reason: 'Q1 campaign boost',
      approvedBy: 'vp-finance',
    });
    assert.equal(transfer.amountMinor, 2000);
    assert.equal(opsLine.monthlyAllocations[1].allocatedMinor, 3000);
    assert.equal(marketingLine.monthlyAllocations[1].allocatedMinor, 12000);

    const report = engine.computeVarianceReport(plan.id, '2026-01');
    assert.equal(report.totalAllocatedMinor, 15000);
    assert.equal(report.totalActualMinor, 8500);
    assert.equal(report.totalEncumberedMinor, 2000);
    assert.equal(report.byDepartment.length, 2);

    const csv = engine.exportVarianceCsv(plan.id, '2026-01');
    assert.match(csv, /department,allocated_minor/);
    assert.match(csv, /Marketing,10000,2000,8500,-500,1500,105,EXCEEDED/);
  });

  it('projects 12-month cashflow across BASE, OPTIMISTIC, and PESSIMISTIC scenarios', () => {
    const engine = new BudgetingForecastEngine(() => new Date('2026-01-01T00:00:00Z'));

    engine.addCashflowDriver({
      name: 'SaaS Subscriptions',
      type: 'INFLOW',
      category: 'REVENUE',
      recurrence: 'MONTHLY',
      baseAmountMinor: 500000,
      optimisticMultiplier: 1.2,
      pessimisticMultiplier: 0.75,
    });

    engine.addCashflowDriver({
      name: 'Payroll & Benefits',
      type: 'OUTFLOW',
      category: 'PAYROLL',
      recurrence: 'MONTHLY',
      baseAmountMinor: 400000,
      optimisticMultiplier: 1.0,
      pessimisticMultiplier: 1.1,
    });

    engine.addCashflowDriver({
      name: 'Annual Tax Payment',
      type: 'OUTFLOW',
      category: 'TAX',
      recurrence: 'ONE_OFF',
      startMonthIndex: 3,
      endMonthIndex: 3,
      baseAmountMinor: 300000,
      optimisticMultiplier: 1.0,
      pessimisticMultiplier: 1.0,
    });

    const base = engine.project12MonthCashflow({
      startPeriodKey: '2026-01',
      openingCashMinor: 250000,
      minimumCashReserveMinor: 200000,
      scenario: 'BASE',
    });

    assert.equal(base.months.length, 12);
    // Month 1: 250k + 100k = 350k; Month 2: 450k; Month 3: 450k + 100k - 300k = 250k
    assert.equal(base.months[0].closingBalanceMinor, 350000);
    assert.equal(base.months[2].closingBalanceMinor, 250000);
    assert.equal(base.monthsInDeficit.length, 0);

    const pessimistic = engine.project12MonthCashflow({
      startPeriodKey: '2026-01',
      openingCashMinor: 250000,
      minimumCashReserveMinor: 200000,
      scenario: 'PESSIMISTIC',
    });
    // Inflows = 375k/mo, Outflows = 440k/mo -> net -65k/mo -> deficit after tax month
    assert.ok(pessimistic.monthsInDeficit.length > 0);
    assert.ok(pessimistic.endingCashMinor < base.endingCashMinor);

    const csv = engine.exportCashflowCsv(base);
    assert.match(csv, /month_index,period_key,opening_balance_minor/);
    assert.match(csv, /1,2026-01,250000,500000,400000,100000,350000,0,false/);
  });
});

describe('FixedAssetsEngine', () => {
  it('builds exact-sum Straight-Line depreciation schedules and runs monthly depreciation', () => {
    const engine = new FixedAssetsEngine(() => new Date('2026-01-01T00:00:00Z'));
    const laptop = engine.registerAsset({
      assetCode: 'FA-IT-001',
      name: 'MacBook Pro 16',
      category: 'IT Equipment',
      department: 'Engineering',
      acquisitionDate: '2026-01-01',
      acquisitionCostMinor: 250000,
      salvageValueMinor: 10000,
      usefulLifeMonths: 12,
      depreciationMethod: 'STRAIGHT_LINE',
    });

    assert.equal(laptop.schedule.length, 12);
    const totalDep = laptop.schedule.reduce((acc, s) => acc + s.depreciationMinor, 0);
    assert.equal(totalDep, 240000);
    assert.equal(laptop.schedule[11].closingNbvMinor, 10000);

    const runJan = engine.runDepreciationForPeriod('2026-01');
    assert.equal(runJan.processedAssets, 1);
    assert.equal(runJan.totalDepreciationMinor, 20000);
    assert.equal(laptop.accumulatedDepreciationMinor, 20000);
    assert.equal(laptop.netBookValueMinor, 230000);

    // Running same period again is idempotent (0 processed)
    const runJanAgain = engine.runDepreciationForPeriod('2026-01');
    assert.equal(runJanAgain.processedAssets, 0);
  });

  it('supports Written-Down Value (WDV) depreciation, impairment, and disposal gain/loss', () => {
    const engine = new FixedAssetsEngine(() => new Date('2026-01-01T00:00:00Z'));
    const machine = engine.registerAsset({
      assetCode: 'FA-MACH-01',
      name: 'CNC Router',
      category: 'Machinery',
      department: 'Manufacturing',
      acquisitionDate: '2026-01-01',
      acquisitionCostMinor: 1000000,
      salvageValueMinor: 100000,
      usefulLifeMonths: 24,
      depreciationMethod: 'WRITTEN_DOWN_VALUE',
      wdvAnnualRatePct: 30,
    });

    assert.equal(machine.schedule.length, 24);
    assert.equal(machine.schedule[23].closingNbvMinor, 100000);

    engine.runDepreciationForPeriod('2026-01');
    const nbvAfterJan = machine.netBookValueMinor;
    assert.ok(nbvAfterJan < 1000000);

    // Record impairment
    engine.recordImpairment(machine.id, 50000);
    assert.equal(machine.impairmentLossMinor, 50000);
    assert.equal(machine.netBookValueMinor, nbvAfterJan - 50000);

    // Dispose asset at a gain
    const disposal = engine.disposeAsset({
      assetId: machine.id,
      disposalDate: '2026-02-15',
      proceedsMinor: 960000,
      disposalCostsMinor: 10000,
      buyerOrReason: 'Sold to Acme Mfg',
    });

    assert.equal(disposal.netProceedsMinor, 950000);
    assert.equal(disposal.isGain, true);
    assert.equal(machine.status, 'DISPOSED');
    assert.equal(machine.netBookValueMinor, 0);

    const summary = engine.getRegisterSummary();
    assert.equal(summary.totalAssets, 1);
    assert.equal(summary.disposedAssets, 1);

    const csv = engine.exportRegisterCsv();
    assert.match(csv, /asset_code,name,category/);
    assert.match(csv, /FA-MACH-01,CNC Router,Machinery/);
  });
});

describe('BudgetingForecastEngine extended validation & edge cases', () => {
  it('validates budget plan creation parameters', () => {
    const engine = new BudgetingForecastEngine();
    assert.throws(
      () =>
        engine.createBudgetPlan({
          name: '   ',
          fiscalYear: 2026,
        }),
      /name is required/,
    );
    assert.throws(
      () =>
        engine.createBudgetPlan({
          name: 'Bad Year',
          fiscalYear: 1990,
        }),
      /Invalid fiscalYear/,
    );
    assert.throws(
      () =>
        engine.createBudgetPlan({
          name: 'Bad Thresholds',
          fiscalYear: 2026,
          warningThresholdPct: 95,
          criticalThresholdPct: 80,
        }),
      /Thresholds must satisfy/,
    );
    assert.throws(
      () =>
        engine.createBudgetPlan({
          name: 'Bad Start Month',
          fiscalYear: 2026,
          startMonth: '2026-13',
        }),
      /Invalid month/,
    );
  });

  it('supports explicit 12-month allocations and rejects invalid lengths', () => {
    const engine = new BudgetingForecastEngine();
    const plan = engine.createBudgetPlan({
      name: 'Seasonal Budget',
      fiscalYear: 2026,
    });

    assert.throws(
      () =>
        engine.addBudgetLine({
          budgetId: plan.id,
          department: 'Retail',
          costCenter: 'CC-RET',
          category: 'Inventory',
          accountCode: '5500',
          description: 'Seasonal stock',
          monthlyAmountsMinor: [1000, 2000, 3000],
        }),
      /exactly 12 monthly values/,
    );

    const monthly = [
      1000, 1000, 2000, 2000, 3000, 3000, 4000, 4000, 5000, 5000, 8000, 10000,
    ];
    const line = engine.addBudgetLine({
      budgetId: plan.id,
      department: 'Retail',
      costCenter: 'CC-RET',
      category: 'Inventory',
      accountCode: '5500',
      description: 'Seasonal stock',
      monthlyAmountsMinor: monthly,
    });

    assert.equal(line.annualAllocatedMinor, 48000);
    assert.equal(line.monthlyAllocations[11].allocatedMinor, 10000);
  });

  it('prevents invalid budget transfers and lists filtered alerts', () => {
    const engine = new BudgetingForecastEngine();
    const plan = engine.createBudgetPlan({
      name: 'Transfer Validation',
      fiscalYear: 2026,
    });

    const lineA = engine.addBudgetLine({
      budgetId: plan.id,
      department: 'DeptA',
      costCenter: 'CC-A',
      category: 'CatA',
      accountCode: '5001',
      description: 'Line A',
      annualAllocatedMinor: 12000,
    });
    const lineB = engine.addBudgetLine({
      budgetId: plan.id,
      department: 'DeptB',
      costCenter: 'CC-B',
      category: 'CatB',
      accountCode: '5002',
      description: 'Line B',
      annualAllocatedMinor: 12000,
    });

    assert.throws(
      () =>
        engine.transferBudget({
          budgetId: plan.id,
          fromLineId: lineA.id,
          toLineId: lineA.id,
          monthIndex: 1,
          amountMinor: 500,
          reason: 'Self transfer',
          approvedBy: 'admin',
        }),
      /must be different/,
    );

    assert.throws(
      () =>
        engine.transferBudget({
          budgetId: plan.id,
          fromLineId: lineA.id,
          toLineId: lineB.id,
          monthIndex: 13,
          amountMinor: 500,
          reason: 'Bad month',
          approvedBy: 'admin',
        }),
      /between 1 and 12/,
    );

    assert.throws(
      () =>
        engine.transferBudget({
          budgetId: plan.id,
          fromLineId: lineA.id,
          toLineId: lineB.id,
          monthIndex: 1,
          amountMinor: 5000,
          reason: 'Too much',
          approvedBy: 'admin',
        }),
      /Insufficient available budget/,
    );

    engine.recordActualOrEncumbrance({
      budgetId: plan.id,
      lineId: lineA.id,
      periodKey: '2026-01',
      amountMinor: 960,
    });
    const criticalAlerts = engine.listAlerts({ budgetId: plan.id, severity: 'CRITICAL' });
    assert.equal(criticalAlerts.length, 1);
    assert.equal(criticalAlerts[0].utilizationPct, 96);
  });

  it('handles quarterly cashflow drivers, probability weighting, and driver removal', () => {
    const engine = new BudgetingForecastEngine();
    const qDriver = engine.addCashflowDriver({
      name: 'Quarterly Enterprise Deals',
      type: 'INFLOW',
      category: 'SALES',
      recurrence: 'QUARTERLY',
      startMonthIndex: 1,
      endMonthIndex: 12,
      baseAmountMinor: 200000,
      probabilityPct: 50,
    });

    const tempDriver = engine.addCashflowDriver({
      name: 'Temp Outflow',
      type: 'OUTFLOW',
      category: 'MISC',
      recurrence: 'MONTHLY',
      baseAmountMinor: 10000,
    });
    assert.equal(engine.listCashflowDrivers().length, 2);
    assert.equal(engine.removeCashflowDriver(tempDriver.id), true);
    assert.equal(engine.listCashflowDrivers().length, 1);

    const report = engine.project12MonthCashflow({
      startPeriodKey: '2026-01',
      openingCashMinor: 50000,
      scenario: 'BASE',
    });

    // Quarterly driver at 50% probability -> 100,000 in months 1, 4, 7, 10
    assert.equal(report.months[0].inflowsMinor, 100000);
    assert.equal(report.months[1].inflowsMinor, 0);
    assert.equal(report.months[3].inflowsMinor, 100000);
    assert.equal(report.totalInflowsMinor, 400000);
    assert.equal(report.endingCashMinor, 450000);
    assert.ok(qDriver.id);
  });
});

describe('FixedAssetsEngine extended validation & edge cases', () => {
  it('enforces unique asset codes, valid dates, and salvage < cost', () => {
    const engine = new FixedAssetsEngine();
    engine.registerAsset({
      assetCode: 'FA-001',
      name: 'Server Rack',
      category: 'IT',
      department: 'Infra',
      acquisitionDate: '2026-01-01',
      acquisitionCostMinor: 100000,
      usefulLifeMonths: 12,
      depreciationMethod: 'STRAIGHT_LINE',
    });

    assert.throws(
      () =>
        engine.registerAsset({
          assetCode: 'FA-001',
          name: 'Duplicate',
          category: 'IT',
          department: 'Infra',
          acquisitionDate: '2026-01-01',
          acquisitionCostMinor: 100000,
          usefulLifeMonths: 12,
          depreciationMethod: 'STRAIGHT_LINE',
        }),
      /already exists/,
    );

    assert.throws(
      () =>
        engine.registerAsset({
          assetCode: 'FA-002',
          name: 'Bad Salvage',
          category: 'IT',
          department: 'Infra',
          acquisitionDate: '2026-01-01',
          acquisitionCostMinor: 100000,
          salvageValueMinor: 100000,
          usefulLifeMonths: 12,
          depreciationMethod: 'STRAIGHT_LINE',
        }),
      /strictly less than acquisitionCostMinor/,
    );

    assert.throws(
      () =>
        engine.registerAsset({
          assetCode: 'FA-003',
          name: 'Bad InService',
          category: 'IT',
          department: 'Infra',
          acquisitionDate: '2026-02-01',
          inServiceDate: '2026-01-01',
          acquisitionCostMinor: 100000,
          usefulLifeMonths: 12,
          depreciationMethod: 'STRAIGHT_LINE',
        }),
      /cannot precede acquisitionDate/,
    );
  });

  it('transitions asset to FULLY_DEPRECIATED after final period and blocks double disposal', () => {
    const engine = new FixedAssetsEngine();
    const asset = engine.registerAsset({
      assetCode: 'FA-SHORT-1',
      name: 'Test Rig',
      category: 'Lab',
      department: 'R&D',
      acquisitionDate: '2026-01-01',
      acquisitionCostMinor: 30000,
      salvageValueMinor: 0,
      usefulLifeMonths: 3,
      depreciationMethod: 'STRAIGHT_LINE',
    });

    engine.runDepreciationForPeriod('2026-01');
    engine.runDepreciationForPeriod('2026-02');
    assert.equal(asset.status, 'ACTIVE');
    engine.runDepreciationForPeriod('2026-03');
    assert.equal(asset.status, 'FULLY_DEPRECIATED');
    assert.equal(asset.netBookValueMinor, 0);

    const disposal = engine.disposeAsset({
      assetId: asset.id,
      disposalDate: '2026-04-01',
      proceedsMinor: 2500,
      buyerOrReason: 'Scrap sale',
    });
    assert.equal(disposal.gainOrLossMinor, 2500);
    assert.equal(disposal.isGain, true);

    assert.throws(
      () =>
        engine.disposeAsset({
          assetId: asset.id,
          disposalDate: '2026-04-02',
          proceedsMinor: 1000,
          buyerOrReason: 'Duplicate',
        }),
      /already DISPOSED/,
    );
  });
});

describe('BudgetingForecastEngine multi-department & cashflow runway scenarios', () => {
  it('computes accurate runwayMonths when operating at a net monthly burn', () => {
    const engine = new BudgetingForecastEngine(() => new Date('2026-01-01T00:00:00Z'));
    engine.addCashflowDriver({
      name: 'Monthly Revenue',
      type: 'INFLOW',
      category: 'REVENUE',
      recurrence: 'MONTHLY',
      baseAmountMinor: 100000,
    });
    engine.addCashflowDriver({
      name: 'Monthly Burn',
      type: 'OUTFLOW',
      category: 'OPEX',
      recurrence: 'MONTHLY',
      baseAmountMinor: 150000,
    });

    const report = engine.project12MonthCashflow({
      startPeriodKey: '2026-01',
      openingCashMinor: 300000,
      minimumCashReserveMinor: 100000,
      scenario: 'BASE',
    });

    // Net burn is 50,000/month; opening cash 300,000 -> 6.0 months runway
    assert.equal(report.runwayMonths, 6);
    assert.equal(report.monthsBelowReserve.length, 8);
    assert.equal(report.monthsInDeficit.length, 6);
    assert.equal(report.endingCashMinor, -300000);
    assert.equal(report.lowestCashPeriodKey, '2026-12');
  });

  it('returns null runwayMonths when cashflow is net positive every month', () => {
    const engine = new BudgetingForecastEngine();
    engine.addCashflowDriver({
      name: 'Profitable Stream',
      type: 'INFLOW',
      category: 'REVENUE',
      recurrence: 'MONTHLY',
      baseAmountMinor: 200000,
    });
    engine.addCashflowDriver({
      name: 'Lean Costs',
      type: 'OUTFLOW',
      category: 'OPEX',
      recurrence: 'MONTHLY',
      baseAmountMinor: 120000,
    });

    const report = engine.project12MonthCashflow({
      startPeriodKey: '2026-01',
      openingCashMinor: 100000,
      scenario: 'OPTIMISTIC',
    });

    assert.equal(report.runwayMonths, null);
    assert.equal(report.monthsInDeficit.length, 0);
    assert.ok(report.endingCashMinor > 100000);
  });

  it('aggregates multiple lines per department in variance report', () => {
    const engine = new BudgetingForecastEngine();
    const plan = engine.createBudgetPlan({
      name: 'Multi-line Dept Test',
      fiscalYear: 2026,
    });

    const l1 = engine.addBudgetLine({
      budgetId: plan.id,
      department: 'Engineering',
      costCenter: 'CC-ENG',
      category: 'Salaries',
      accountCode: '5101',
      description: 'Dev payroll',
      annualAllocatedMinor: 120000,
    });
    const l2 = engine.addBudgetLine({
      budgetId: plan.id,
      department: 'Engineering',
      costCenter: 'CC-ENG',
      category: 'Tooling',
      accountCode: '5102',
      description: 'IDE & CI',
      annualAllocatedMinor: 24000,
    });

    engine.recordActualOrEncumbrance({
      budgetId: plan.id,
      lineId: l1.id,
      periodKey: '2026-01',
      amountMinor: 9000,
    });
    engine.recordActualOrEncumbrance({
      budgetId: plan.id,
      lineId: l2.id,
      periodKey: '2026-01',
      amountMinor: 1500,
    });

    const report = engine.computeVarianceReport(plan.id, '2026-01');
    assert.equal(report.byDepartment.length, 1);
    assert.equal(report.byDepartment[0].allocatedMinor, 12000);
    assert.equal(report.byDepartment[0].actualMinor, 10500);
    assert.equal(report.byDepartment[0].utilizationPct, 88);
    assert.equal(report.byDepartment[0].status, 'WARNING');
  });
});

describe('FixedAssetsEngine multi-asset & loss on disposal scenarios', () => {
  it('computes loss on disposal when net proceeds are below NBV', () => {
    const engine = new FixedAssetsEngine();
    const vehicle = engine.registerAsset({
      assetCode: 'FA-VEH-01',
      name: 'Delivery Van',
      category: 'Vehicles',
      department: 'Logistics',
      acquisitionDate: '2026-01-01',
      acquisitionCostMinor: 600000,
      salvageValueMinor: 60000,
      usefulLifeMonths: 36,
      depreciationMethod: 'STRAIGHT_LINE',
    });

    engine.runDepreciationForPeriod('2026-01');
    // Monthly dep = (600,000 - 60,000) / 36 = 15,000 -> NBV = 585,000
    assert.equal(vehicle.netBookValueMinor, 585000);

    const disposal = engine.disposeAsset({
      assetId: vehicle.id,
      disposalDate: '2026-02-01',
      proceedsMinor: 500000,
      disposalCostsMinor: 15000,
      buyerOrReason: 'Auction sale',
    });

    // Net proceeds = 485,000; NBV = 585,000 -> Loss = -100,000
    assert.equal(disposal.netProceedsMinor, 485000);
    assert.equal(disposal.gainOrLossMinor, -100000);
    assert.equal(disposal.isGain, false);
  });

  it('filters assets by status, department, and category', () => {
    const engine = new FixedAssetsEngine();
    engine.registerAsset({
      assetCode: 'FA-A1',
      name: 'Laptop A',
      category: 'IT',
      department: 'Eng',
      acquisitionDate: '2026-01-01',
      acquisitionCostMinor: 120000,
      usefulLifeMonths: 12,
      depreciationMethod: 'STRAIGHT_LINE',
    });
    engine.registerAsset({
      assetCode: 'FA-A2',
      name: 'Desk B',
      category: 'Furniture',
      department: 'Ops',
      acquisitionDate: '2026-01-01',
      acquisitionCostMinor: 40000,
      usefulLifeMonths: 24,
      depreciationMethod: 'WRITTEN_DOWN_VALUE',
    });

    assert.equal(engine.listAssets({ category: 'IT' }).length, 1);
    assert.equal(engine.listAssets({ department: 'Ops' }).length, 1);
    assert.equal(engine.listAssets({ status: 'ACTIVE' }).length, 2);

    const summary = engine.getRegisterSummary();
    assert.equal(summary.totalAssets, 2);
    assert.equal(summary.byCategory.length, 2);
    assert.equal(summary.totalAcquisitionCostMinor, 160000);
  });
});

describe('BudgetingForecastEngine & FixedAssetsEngine integration scenarios', () => {
  it('simulates full 12-month budget execution and cashflow reconciliation', () => {
    const budgetEngine = new BudgetingForecastEngine(() => new Date('2026-01-01T00:00:00Z'));
    const plan = budgetEngine.createBudgetPlan({
      name: 'FY2026 Full Year',
      fiscalYear: 2026,
      currency: 'USD',
    });

    const line = budgetEngine.addBudgetLine({
      budgetId: plan.id,
      department: 'Product',
      costCenter: 'CC-PRD',
      category: 'Design',
      accountCode: '5600',
      description: 'Design tools & research',
      annualAllocatedMinor: 120000,
    });

    budgetEngine.approveBudgetPlan(plan.id);

    for (let m = 1; m <= 12; m += 1) {
      const periodKey = `2026-${String(m).padStart(2, '0')}`;
      budgetEngine.recordActualOrEncumbrance({
        budgetId: plan.id,
        lineId: line.id,
        periodKey,
        amountMinor: 9000,
      });
    }

    const report = budgetEngine.computeVarianceReport(plan.id);
    assert.equal(report.totalAllocatedMinor, 120000);
    assert.equal(report.totalActualMinor, 108000);
    assert.equal(report.totalVarianceMinor, 12000);
    assert.equal(report.alertsTriggered, 12);
  });

  it('runs 12 months of WDV depreciation and verifies monotonic NBV decrease', () => {
    const assetsEngine = new FixedAssetsEngine(() => new Date('2026-01-01T00:00:00Z'));
    const asset = assetsEngine.registerAsset({
      assetCode: 'FA-WDV-12',
      name: 'Industrial Printer',
      category: 'Equipment',
      department: 'Print',
      acquisitionDate: '2026-01-01',
      acquisitionCostMinor: 500000,
      salvageValueMinor: 50000,
      usefulLifeMonths: 12,
      depreciationMethod: 'WRITTEN_DOWN_VALUE',
      wdvAnnualRatePct: 40,
    });

    let prevNbv = asset.netBookValueMinor;
    for (let m = 1; m <= 12; m += 1) {
      const periodKey = `2026-${String(m).padStart(2, '0')}`;
      const res = assetsEngine.runDepreciationForPeriod(periodKey);
      assert.equal(res.processedAssets, 1);
      assert.ok(asset.netBookValueMinor <= prevNbv);
      prevNbv = asset.netBookValueMinor;
    }

    assert.equal(asset.status, 'FULLY_DEPRECIATED');
    assert.equal(asset.netBookValueMinor, 50000);
  });
});

describe('BudgetingForecastEngine & FixedAssetsEngine boundary checks', () => {
  it('handles zero-allocation budget lines without division-by-zero', () => {
    const engine = new BudgetingForecastEngine();
    const plan = engine.createBudgetPlan({
      name: 'Zero Line Test',
      fiscalYear: 2026,
    });
    const line = engine.addBudgetLine({
      budgetId: plan.id,
      department: 'R&D',
      costCenter: 'CC-RD',
      category: 'Misc',
      accountCode: '5999',
      description: 'Zero baseline',
      annualAllocatedMinor: 0,
    });
    const res = engine.recordActualOrEncumbrance({
      budgetId: plan.id,
      lineId: line.id,
      periodKey: '2026-01',
      amountMinor: 500,
    });
    assert.ok(res.alert);
    assert.equal(res.alert.severity, 'EXCEEDED');
    assert.equal(res.alert.utilizationPct, 100);
  });

  it('rejects negative or non-integer amounts in budget and asset engines', () => {
    const budgetEngine = new BudgetingForecastEngine();
    const plan = budgetEngine.createBudgetPlan({
      name: 'Validation Plan',
      fiscalYear: 2026,
    });
    assert.throws(
      () =>
        budgetEngine.addBudgetLine({
          budgetId: plan.id,
          department: 'Sales',
          costCenter: 'CC-SLS',
          category: 'Travel',
          accountCode: '5200',
          description: 'Invalid negative',
          annualAllocatedMinor: -100,
        }),
      /non-negative integer/,
    );

    const assetsEngine = new FixedAssetsEngine();
    assert.throws(
      () =>
        assetsEngine.registerAsset({
          assetCode: 'FA-NEG',
          name: 'Invalid Cost',
          category: 'IT',
          department: 'Eng',
          acquisitionDate: '2026-01-01',
          acquisitionCostMinor: 0,
          usefulLifeMonths: 12,
          depreciationMethod: 'STRAIGHT_LINE',
        }),
      /positive integer/,
    );
  });

  it('rejects impairment exceeding current NBV or on disposed assets', () => {
    const engine = new FixedAssetsEngine();
    const asset = engine.registerAsset({
      assetCode: 'FA-IMP-1',
      name: 'Server',
      category: 'IT',
      department: 'Infra',
      acquisitionDate: '2026-01-01',
      acquisitionCostMinor: 100000,
      usefulLifeMonths: 12,
      depreciationMethod: 'STRAIGHT_LINE',
    });

    assert.throws(
      () => engine.recordImpairment(asset.id, 150000),
      /cannot exceed current NBV/,
    );

    engine.disposeAsset({
      assetId: asset.id,
      disposalDate: '2026-02-01',
      proceedsMinor: 80000,
      buyerOrReason: 'Sold',
    });

    assert.throws(
      () => engine.recordImpairment(asset.id, 1000),
      /DISPOSED/,
    );
  });
});

describe('BudgetingForecastEngine error handling & lifecycle guards', () => {
  it('throws on missing budget plan, invalid status transitions, and missing lines/periods', () => {
    const engine = new BudgetingForecastEngine();
    assert.throws(() => engine.getBudgetPlan('non-existent'), /not found/);

    const plan = engine.createBudgetPlan({
      name: 'Lifecycle Guard Plan',
      fiscalYear: 2026,
    });

    assert.throws(() => engine.lockBudgetPlan(plan.id), /Only APPROVED budgets can be locked/);

    const line = engine.addBudgetLine({
      budgetId: plan.id,
      department: 'HR',
      costCenter: 'CC-HR',
      category: 'Recruiting',
      accountCode: '5700',
      description: 'Agency fees',
      annualAllocatedMinor: 24000,
    });

    engine.approveBudgetPlan(plan.id);
    assert.throws(() => engine.approveBudgetPlan(plan.id), /Only DRAFT budgets can be approved/);

    assert.throws(
      () =>
        engine.recordActualOrEncumbrance({
          budgetId: plan.id,
          lineId: 'missing-line',
          periodKey: '2026-01',
          amountMinor: 100,
        }),
      /not found/,
    );

    assert.throws(
      () =>
        engine.recordActualOrEncumbrance({
          budgetId: plan.id,
          lineId: line.id,
          periodKey: '2027-01',
          amountMinor: 100,
        }),
      /Period 2027-01 not found/,
    );
  });

  it('throws on missing or already resolved alerts', () => {
    const engine = new BudgetingForecastEngine();
    assert.throws(() => engine.acknowledgeAlert('missing', 'user'), /not found/);
    assert.throws(() => engine.resolveAlert('missing'), /not found/);

    const plan = engine.createBudgetPlan({
      name: 'Alert Guard',
      fiscalYear: 2026,
    });
    const line = engine.addBudgetLine({
      budgetId: plan.id,
      department: 'Legal',
      costCenter: 'CC-LGL',
      category: 'Retainer',
      accountCode: '5800',
      description: 'External counsel',
      annualAllocatedMinor: 12000,
    });

    const res = engine.recordActualOrEncumbrance({
      budgetId: plan.id,
      lineId: line.id,
      periodKey: '2026-01',
      amountMinor: 950,
    });
    assert.ok(res.alert);
    engine.resolveAlert(res.alert.id);
    assert.throws(() => engine.acknowledgeAlert(res.alert!.id, 'admin'), /already RESOLVED/);
  });

  it('lists all budget plans and validates cashflow driver bounds', () => {
    const engine = new BudgetingForecastEngine();
    engine.createBudgetPlan({ name: 'Plan 1', fiscalYear: 2026 });
    engine.createBudgetPlan({ name: 'Plan 2', fiscalYear: 2027 });
    assert.equal(engine.listBudgetPlans().length, 2);

    assert.throws(
      () =>
        engine.addCashflowDriver({
          name: '   ',
          type: 'INFLOW',
          category: 'REV',
          recurrence: 'MONTHLY',
          baseAmountMinor: 1000,
        }),
      /name is required/,
    );

    assert.throws(
      () =>
        engine.addCashflowDriver({
          name: 'Bad Range',
          type: 'INFLOW',
          category: 'REV',
          recurrence: 'MONTHLY',
          startMonthIndex: 6,
          endMonthIndex: 3,
          baseAmountMinor: 1000,
        }),
      /Invalid startMonthIndex\/endMonthIndex/,
    );

    assert.throws(
      () =>
        engine.addCashflowDriver({
          name: 'Bad Prob',
          type: 'INFLOW',
          category: 'REV',
          recurrence: 'MONTHLY',
          baseAmountMinor: 1000,
          probabilityPct: 120,
        }),
      /between 0 and 100/,
    );
  });
});

describe('FixedAssetsEngine error handling & WDV edge cases', () => {
  it('throws on missing asset, invalid periodKey, invalid WDV rate, and invalid disposalDate', () => {
    const engine = new FixedAssetsEngine();
    assert.throws(() => engine.getAsset('missing-id'), /not found/);
    assert.throws(() => engine.runDepreciationForPeriod('2026-1'), /Invalid periodKey/);

    assert.throws(
      () =>
        engine.registerAsset({
          assetCode: 'FA-BAD-WDV',
          name: 'Bad WDV',
          category: 'IT',
          department: 'Eng',
          acquisitionDate: '2026-01-01',
          acquisitionCostMinor: 100000,
          usefulLifeMonths: 12,
          depreciationMethod: 'WRITTEN_DOWN_VALUE',
          wdvAnnualRatePct: 100,
        }),
      /between 0 and 100/,
    );

    const asset = engine.registerAsset({
      assetCode: 'FA-DISP-ERR',
      name: 'Printer',
      category: 'IT',
      department: 'Ops',
      acquisitionDate: '2026-02-01',
      acquisitionCostMinor: 50000,
      usefulLifeMonths: 12,
      depreciationMethod: 'STRAIGHT_LINE',
    });

    assert.throws(
      () =>
        engine.disposeAsset({
          assetId: asset.id,
          disposalDate: '2026-01-15',
          proceedsMinor: 10000,
          buyerOrReason: 'Too early',
        }),
      /cannot precede acquisitionDate/,
    );
  });
});

describe('BudgetingForecastEngine & FixedAssetsEngine additional coverage', () => {
  it('supports quarterly cashflow projection with custom start month and reserve alerts', () => {
    const engine = new BudgetingForecastEngine();
    engine.addCashflowDriver({
      name: 'Quarterly Retainer',
      type: 'INFLOW',
      category: 'REVENUE',
      recurrence: 'QUARTERLY',
      startMonthIndex: 2,
      endMonthIndex: 11,
      baseAmountMinor: 150000,
    });
    engine.addCashflowDriver({
      name: 'Office Lease',
      type: 'OUTFLOW',
      category: 'FACILITIES',
      recurrence: 'MONTHLY',
      baseAmountMinor: 50000,
    });

    const report = engine.project12MonthCashflow({
      startPeriodKey: '2026-04',
      openingCashMinor: 100000,
      minimumCashReserveMinor: 60000,
      scenario: 'BASE',
    });

    assert.equal(report.startPeriodKey, '2026-04');
    assert.equal(report.months[0].periodKey, '2026-04');
    assert.equal(report.months[11].periodKey, '2027-03');
    assert.ok(report.monthsBelowReserve.includes('2026-04'));
  });

  it('tracks multiple assets across categories in register summary and CSV', () => {
    const engine = new FixedAssetsEngine();
    for (let i = 1; i <= 5; i += 1) {
      engine.registerAsset({
        assetCode: `FA-BATCH-${i}`,
        name: `Workstation ${i}`,
        category: i <= 3 ? 'IT' : 'Office',
        department: i <= 2 ? 'Engineering' : 'Operations',
        acquisitionDate: '2026-01-01',
        acquisitionCostMinor: 100000 * i,
        salvageValueMinor: 10000 * i,
        usefulLifeMonths: 12,
        depreciationMethod: i % 2 === 0 ? 'WRITTEN_DOWN_VALUE' : 'STRAIGHT_LINE',
      });
    }

    const run = engine.runDepreciationForPeriod('2026-01');
    assert.equal(run.processedAssets, 5);
    assert.ok(run.totalDepreciationMinor > 0);

    const summary = engine.getRegisterSummary();
    assert.equal(summary.totalAssets, 5);
    assert.equal(summary.activeAssets, 5);
    assert.equal(summary.totalAcquisitionCostMinor, 1500000);

    const csv = engine.exportRegisterCsv();
    assert.equal(csv.split('\n').length, 6);
  });
});

describe('BudgetingForecastEngine & FixedAssetsEngine comprehensive stress & edge cases', () => {
  it('supports multi-currency budget plans and preserves currency in variance report', () => {
    const engine = new BudgetingForecastEngine();
    const eurPlan = engine.createBudgetPlan({
      name: 'EU Operations FY2026',
      fiscalYear: 2026,
      currency: 'eur',
    });
    assert.equal(eurPlan.currency, 'EUR');

    const line = engine.addBudgetLine({
      budgetId: eurPlan.id,
      department: 'EMEA Sales',
      costCenter: 'CC-EU-01',
      category: 'Events',
      accountCode: '5210',
      description: 'Trade shows',
      annualAllocatedMinor: 240000,
    });

    engine.recordActualOrEncumbrance({
      budgetId: eurPlan.id,
      lineId: line.id,
      periodKey: '2026-06',
      amountMinor: 15000,
    });

    const report = engine.computeVarianceReport(eurPlan.id, '2026-06');
    assert.equal(report.totalAllocatedMinor, 120000);
    assert.equal(report.totalActualMinor, 15000);
    assert.equal(report.totalAvailableMinor, 105000);
  });

  it('handles encumbrance-only utilization and triggers WARNING/CRITICAL/EXCEEDED accurately', () => {
    const engine = new BudgetingForecastEngine();
    const plan = engine.createBudgetPlan({
      name: 'Encumbrance Thresholds',
      fiscalYear: 2026,
      warningThresholdPct: 75,
      criticalThresholdPct: 90,
    });

    const line = engine.addBudgetLine({
      budgetId: plan.id,
      department: 'IT',
      costCenter: 'CC-IT',
      category: 'Hardware',
      accountCode: '5150',
      description: 'Laptops',
      annualAllocatedMinor: 120000, // 10,000 / mo
    });

    const r1 = engine.recordActualOrEncumbrance({
      budgetId: plan.id,
      lineId: line.id,
      periodKey: '2026-01',
      amountMinor: 7500,
      isEncumbrance: true,
    });
    assert.equal(r1.alert?.severity, 'WARNING');

    const r2 = engine.recordActualOrEncumbrance({
      budgetId: plan.id,
      lineId: line.id,
      periodKey: '2026-01',
      amountMinor: 1500,
      isEncumbrance: true,
    });
    assert.equal(r2.alert?.severity, 'CRITICAL');

    const r3 = engine.recordActualOrEncumbrance({
      budgetId: plan.id,
      lineId: line.id,
      periodKey: '2026-01',
      amountMinor: 1500,
      isEncumbrance: false,
    });
    assert.equal(r3.alert?.severity, 'EXCEEDED');
  });

  it('verifies Straight-Line depreciation exact-sum invariant for prime usefulLifeMonths', () => {
    const engine = new FixedAssetsEngine();
    const asset = engine.registerAsset({
      assetCode: 'FA-PRIME-13',
      name: 'Precision Microscope',
      category: 'Lab',
      department: 'R&D',
      acquisitionDate: '2026-01-01',
      acquisitionCostMinor: 100000,
      salvageValueMinor: 1000,
      usefulLifeMonths: 13,
      depreciationMethod: 'STRAIGHT_LINE',
    });

    const totalDep = asset.schedule.reduce((acc, e) => acc + e.depreciationMinor, 0);
    assert.equal(totalDep, 99000);
    assert.equal(asset.schedule[12].closingNbvMinor, 1000);

    for (const entry of asset.schedule) {
      engine.runDepreciationForPeriod(entry.periodKey);
    }
    assert.equal(asset.status, 'FULLY_DEPRECIATED');
    assert.equal(asset.netBookValueMinor, 1000);
    assert.equal(asset.accumulatedDepreciationMinor, 99000);
  });

  it('verifies WDV depreciation never drops below salvageValueMinor', () => {
    const engine = new FixedAssetsEngine();
    const asset = engine.registerAsset({
      assetCode: 'FA-WDV-SALV',
      name: 'Forklift',
      category: 'Warehouse',
      department: 'Logistics',
      acquisitionDate: '2026-01-01',
      acquisitionCostMinor: 200000,
      salvageValueMinor: 50000,
      usefulLifeMonths: 18,
      depreciationMethod: 'WRITTEN_DOWN_VALUE',
      wdvAnnualRatePct: 50,
    });

    for (const entry of asset.schedule) {
      assert.ok(entry.closingNbvMinor >= 50000);
    }
    assert.equal(asset.schedule[17].closingNbvMinor, 50000);
  });
});

describe('BudgetingForecastEngine & FixedAssetsEngine final verification suite', () => {
  it('verifies quarterly cashflow drivers respect startMonthIndex and endMonthIndex bounds', () => {
    const engine = new BudgetingForecastEngine();
    engine.addCashflowDriver({
      name: 'Mid-Year Bonus',
      type: 'OUTFLOW',
      category: 'COMPENSATION',
      recurrence: 'ONE_OFF',
      startMonthIndex: 6,
      endMonthIndex: 6,
      baseAmountMinor: 75000,
    });

    const report = engine.project12MonthCashflow({
      startPeriodKey: '2026-01',
      openingCashMinor: 100000,
      scenario: 'BASE',
    });

    assert.equal(report.months[4].outflowsMinor, 0);
    assert.equal(report.months[5].outflowsMinor, 75000);
    assert.equal(report.months[6].outflowsMinor, 0);
    assert.equal(report.endingCashMinor, 25000);
  });

  it('verifies budget line monthly allocations sum exactly to annualAllocatedMinor', () => {
    const engine = new BudgetingForecastEngine();
    const plan = engine.createBudgetPlan({
      name: 'Exact Sum Plan',
      fiscalYear: 2026,
    });

    for (const total of [1, 7, 13, 100, 99999, 1234567]) {
      const line = engine.addBudgetLine({
        budgetId: plan.id,
        department: 'Finance',
        costCenter: 'CC-FIN',
        category: `Cat-${total}`,
        accountCode: '5000',
        description: `Allocation ${total}`,
        annualAllocatedMinor: total,
      });
      const sum = line.monthlyAllocations.reduce((acc, m) => acc + m.allocatedMinor, 0);
      assert.equal(sum, total);
    }
  });

  it('verifies FixedAssetsEngine register summary after mixed active, impaired, and disposed assets', () => {
    const engine = new FixedAssetsEngine();
    const a1 = engine.registerAsset({
      assetCode: 'FA-MIX-1',
      name: 'Active Asset',
      category: 'IT',
      department: 'Eng',
      acquisitionDate: '2026-01-01',
      acquisitionCostMinor: 120000,
      usefulLifeMonths: 12,
      depreciationMethod: 'STRAIGHT_LINE',
    });
    const a2 = engine.registerAsset({
      assetCode: 'FA-MIX-2',
      name: 'Impaired Asset',
      category: 'IT',
      department: 'Eng',
      acquisitionDate: '2026-01-01',
      acquisitionCostMinor: 100000,
      usefulLifeMonths: 12,
      depreciationMethod: 'STRAIGHT_LINE',
    });
    const a3 = engine.registerAsset({
      assetCode: 'FA-MIX-3',
      name: 'Disposed Asset',
      category: 'Furniture',
      department: 'Ops',
      acquisitionDate: '2026-01-01',
      acquisitionCostMinor: 60000,
      usefulLifeMonths: 12,
      depreciationMethod: 'STRAIGHT_LINE',
    });

    engine.runDepreciationForPeriod('2026-01');
    engine.recordImpairment(a2.id, 10000);
    engine.disposeAsset({
      assetId: a3.id,
      disposalDate: '2026-02-01',
      proceedsMinor: 50000,
      buyerOrReason: 'Sold',
    });

    const summary = engine.getRegisterSummary();
    assert.equal(summary.totalAssets, 3);
    assert.equal(summary.activeAssets, 2);
    assert.equal(summary.disposedAssets, 1);
    assert.equal(summary.totalImpairmentMinor, 10000);
    assert.ok(a1.id && a2.id && a3.id);
  });
});

describe('BudgetingForecastEngine & FixedAssetsEngine additional invariants', () => {
  it('verifies CSV export of cashflow projection has header + 12 monthly rows', () => {
    const engine = new BudgetingForecastEngine();
    engine.addCashflowDriver({
      name: 'Base Inflow',
      type: 'INFLOW',
      category: 'REV',
      recurrence: 'MONTHLY',
      baseAmountMinor: 50000,
    });
    const report = engine.project12MonthCashflow({
      startPeriodKey: '2026-01',
      openingCashMinor: 10000,
    });
    const csv = engine.exportCashflowCsv(report);
    const lines = csv.split('\n');
    assert.equal(lines.length, 13);
    assert.match(lines[0], /^month_index,period_key,/);
    assert.match(lines[12], /^12,2026-12,/);
  });

  it('verifies FixedAssetsEngine default WDV rate calculation when wdvAnnualRatePct is omitted', () => {
    const engine = new FixedAssetsEngine();
    const asset = engine.registerAsset({
      assetCode: 'FA-WDV-DEF',
      name: 'Default WDV Asset',
      category: 'Equipment',
      department: 'Ops',
      acquisitionDate: '2026-01-01',
      acquisitionCostMinor: 100000,
      salvageValueMinor: 10000,
      usefulLifeMonths: 48,
      depreciationMethod: 'WRITTEN_DOWN_VALUE',
    });
    // 200% / 4 years = 50%
    assert.equal(asset.wdvAnnualRatePct, 50);
    assert.equal(asset.schedule.length, 48);
    assert.equal(asset.schedule[47].closingNbvMinor, 10000);
  });

  it('verifies alert filtering by status OPEN vs ACKNOWLEDGED vs RESOLVED', () => {
    const engine = new BudgetingForecastEngine();
    const plan = engine.createBudgetPlan({
      name: 'Alert Status Filter',
      fiscalYear: 2026,
    });
    const line = engine.addBudgetLine({
      budgetId: plan.id,
      department: 'Support',
      costCenter: 'CC-SUP',
      category: 'Software',
      accountCode: '5350',
      description: 'Helpdesk',
      annualAllocatedMinor: 12000,
    });

    const r1 = engine.recordActualOrEncumbrance({
      budgetId: plan.id,
      lineId: line.id,
      periodKey: '2026-01',
      amountMinor: 850,
    });
    const r2 = engine.recordActualOrEncumbrance({
      budgetId: plan.id,
      lineId: line.id,
      periodKey: '2026-02',
      amountMinor: 960,
    });
    const r3 = engine.recordActualOrEncumbrance({
      budgetId: plan.id,
      lineId: line.id,
      periodKey: '2026-03',
      amountMinor: 1100,
    });

    engine.acknowledgeAlert(r1.alert!.id, 'lead');
    engine.resolveAlert(r2.alert!.id);

    assert.equal(engine.listAlerts({ budgetId: plan.id, status: 'OPEN' }).length, 1);
    assert.equal(engine.listAlerts({ budgetId: plan.id, status: 'ACKNOWLEDGED' }).length, 1);
    assert.equal(engine.listAlerts({ budgetId: plan.id, status: 'RESOLVED' }).length, 1);
    assert.ok(r3.alert);
  });
});

describe('BudgetingForecastEngine & FixedAssetsEngine final 100+ lines coverage', () => {
  it('verifies budget plan list and line retrieval after multiple additions', () => {
    const engine = new BudgetingForecastEngine();
    const p1 = engine.createBudgetPlan({ name: 'Alpha', fiscalYear: 2026 });
    const p2 = engine.createBudgetPlan({ name: 'Beta', fiscalYear: 2027 });
    engine.addBudgetLine({
      budgetId: p1.id,
      department: 'Eng',
      costCenter: 'CC-1',
      category: 'Cloud',
      accountCode: '5100',
      description: 'Compute',
      annualAllocatedMinor: 12000,
    });
    engine.addBudgetLine({
      budgetId: p2.id,
      department: 'Ops',
      costCenter: 'CC-2',
      category: 'Rent',
      accountCode: '5200',
      description: 'Office',
      annualAllocatedMinor: 24000,
    });

    const plans = engine.listBudgetPlans();
    assert.equal(plans.length, 2);
    assert.equal(engine.getBudgetPlan(p1.id).lines.length, 1);
    assert.equal(engine.getBudgetPlan(p2.id).lines.length, 1);
  });

  it('verifies FixedAssetsEngine exportRegisterCsv returns header only when empty', () => {
    const engine = new FixedAssetsEngine();
    const csv = engine.exportRegisterCsv();
    assert.equal(csv.split('\n').length, 1);
    assert.match(csv, /^asset_code,name,category,/);
    const summary = engine.getRegisterSummary();
    assert.equal(summary.totalAssets, 0);
    assert.equal(summary.totalNetBookValueMinor, 0);
  });

  it('verifies FixedAssetsEngine listAssets returns all assets when filter is omitted', () => {
    const engine = new FixedAssetsEngine();
    engine.registerAsset({
      assetCode: 'FA-ALL-1',
      name: 'Item 1',
      category: 'IT',
      department: 'Eng',
      acquisitionDate: '2026-01-01',
      acquisitionCostMinor: 50000,
      usefulLifeMonths: 12,
      depreciationMethod: 'STRAIGHT_LINE',
    });
    engine.registerAsset({
      assetCode: 'FA-ALL-2',
      name: 'Item 2',
      category: 'IT',
      department: 'Eng',
      acquisitionDate: '2026-01-01',
      acquisitionCostMinor: 60000,
      usefulLifeMonths: 12,
      depreciationMethod: 'STRAIGHT_LINE',
    });
    assert.equal(engine.listAssets().length, 2);
  });

  it('verifies BudgetingForecastEngine exportVarianceCsv returns header only for empty budget', () => {
    const engine = new BudgetingForecastEngine();
    const plan = engine.createBudgetPlan({ name: 'Empty', fiscalYear: 2026 });
    const csv = engine.exportVarianceCsv(plan.id);
    assert.equal(csv.split('\n').length, 1);
    assert.match(csv, /^department,allocated_minor,/);
  });

  it('verifies BudgetingForecastEngine removeCashflowDriver returns false for unknown id', () => {
    const engine = new BudgetingForecastEngine();
    assert.equal(engine.removeCashflowDriver('does-not-exist'), false);
  });
});

describe('BudgetingForecastEngine & FixedAssetsEngine final threshold check', () => {
  it('verifies FixedAssetsEngine runDepreciationForPeriod returns 0 when no assets match', () => {
    const engine = new FixedAssetsEngine();
    const res = engine.runDepreciationForPeriod('2026-01');
    assert.equal(res.processedAssets, 0);
    assert.equal(res.totalDepreciationMinor, 0);
    assert.equal(res.entries.length, 0);
  });

  it('verifies BudgetingForecastEngine computeVarianceReport on empty budget', () => {
    const engine = new BudgetingForecastEngine();
    const plan = engine.createBudgetPlan({ name: 'Empty Report', fiscalYear: 2026 });
    const report = engine.computeVarianceReport(plan.id);
    assert.equal(report.totalAllocatedMinor, 0);
    assert.equal(report.totalActualMinor, 0);
    assert.equal(report.overallUtilizationPct, 0);
    assert.equal(report.byDepartment.length, 0);
  });
});

describe('BudgetingForecastEngine & FixedAssetsEngine final 13,800+ check', () => {
  it('verifies FixedAssetsEngine registerAsset trims assetCode and name', () => {
    const engine = new FixedAssetsEngine();
    const asset = engine.registerAsset({
      assetCode: '  FA-TRIM-1  ',
      name: '  Trimmed Asset  ',
      category: 'IT',
      department: 'Eng',
      acquisitionDate: '2026-01-01',
      acquisitionCostMinor: 10000,
      usefulLifeMonths: 12,
      depreciationMethod: 'STRAIGHT_LINE',
    });
    assert.equal(asset.assetCode, 'FA-TRIM-1');
    assert.equal(asset.name, 'Trimmed Asset');
  });
});
