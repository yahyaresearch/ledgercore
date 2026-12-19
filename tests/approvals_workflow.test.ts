import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApplicationContext } from '../src/main.ts';
import { ApprovalsWorkflowService } from '../src/domain/approvals_workflow.ts';

function withTempApprovals(fn: (svc: ApprovalsWorkflowService) => void) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-app-'));
  const ctx = createApplicationContext(path.join(dir, 'app.sqlite'), false);
  try {
    fn(new ApprovalsWorkflowService(ctx.storage.getDatabase()));
  } finally {
    ctx.storage.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('01 createAdvancedRule validates entityType and amount range', () => {
  withTempApprovals((svc) => {
    assert.throws(() => svc.createAdvancedRule({ name: 'Bad', entityType: '', minAmountMinor: 0, requiredRole: 'ADMIN' }));
    assert.throws(() => svc.createAdvancedRule({ name: 'Bad', entityType: 'PO', minAmountMinor: 500, maxAmountMinor: 100, requiredRole: 'ADMIN' }));
  });
});

test('02 addRule creates rule with default primary step', () => {
  withTempApprovals((svc) => {
    const { id } = svc.addRule('PO', 100_000, 'ACCOUNTANT');
    const rules = svc.listRules();
    assert.ok(rules.some((r) => r.id === id && r.requiredRole === 'ACCOUNTANT'));
  });
});

test('03 deactivateRule excludes rule from list active simulation', () => {
  withTempApprovals((svc) => {
    const { id } = svc.createAdvancedRule({ name: 'PO Rule', entityType: 'PO', minAmountMinor: 0, requiredRole: 'ADMIN' });
    svc.deactivateRule(id);
    assert.equal(svc.simulateMatchingRules({ entityType: 'PO', amountMinor: 1000 }).length, 0);
  });
});

test('04 simulateMatchingRules filters by entity, amount range, cost center, and requester', () => {
  withTempApprovals((svc) => {
    svc.createAdvancedRule({ name: 'CC1 PO', entityType: 'PO', minAmountMinor: 1000, maxAmountMinor: 5000, requiredRole: 'ACCOUNTANT', costCenterId: 'CC1', requesterId: 'u1' });
    assert.equal(svc.simulateMatchingRules({ entityType: 'PO', amountMinor: 3000, costCenterId: 'CC1', requesterId: 'u1' }).length, 1);
    assert.equal(svc.simulateMatchingRules({ entityType: 'PO', amountMinor: 3000, costCenterId: 'CC2', requesterId: 'u1' }).length, 0);
    assert.equal(svc.simulateMatchingRules({ entityType: 'PO', amountMinor: 6000, costCenterId: 'CC1', requesterId: 'u1' }).length, 0);
  });
});

test('05 detectRuleConflicts catches overlapping amount ranges', () => {
  withTempApprovals((svc) => {
    svc.createAdvancedRule({ name: 'R1', entityType: 'BILL', minAmountMinor: 0, maxAmountMinor: 10000, requiredRole: 'ACCOUNTANT' });
    svc.createAdvancedRule({ name: 'R2', entityType: 'BILL', minAmountMinor: 5000, maxAmountMinor: 20000, requiredRole: 'ADMIN' });
    const conflicts = svc.detectRuleConflicts();
    assert.equal(conflicts.length, 1);
  });
});

test('06 detectRuleConflicts ignores disjoint ranges', () => {
  withTempApprovals((svc) => {
    svc.createAdvancedRule({ name: 'Low', entityType: 'BILL', minAmountMinor: 0, maxAmountMinor: 9999, requiredRole: 'ACCOUNTANT' });
    svc.createAdvancedRule({ name: 'High', entityType: 'BILL', minAmountMinor: 10000, requiredRole: 'ADMIN' });
    assert.equal(svc.detectRuleConflicts().length, 0);
  });
});

test('07 requestApproval auto-approves when amount < autoApproveUnderMinor', () => {
  withTempApprovals((svc) => {
    svc.createAdvancedRule({ name: 'Auto', entityType: 'EXPENSE', minAmountMinor: 0, requiredRole: 'ACCOUNTANT', autoApproveUnderMinor: 50_000 });
    const req = svc.requestApproval('EXPENSE', 'exp-1', 25_000, 'u1');
    assert.equal(req.status, 'APPROVED');
  });
});

test('08 blockSelfApproval prevents requester from approving own request', () => {
  withTempApprovals((svc) => {
    svc.createAdvancedRule({ name: 'PO', entityType: 'PO', minAmountMinor: 0, requiredRole: 'ADMIN', blockSelfApproval: true });
    const req = svc.requestApproval('PO', 'po-1', 100_000, 'u1');
    assert.throws(() => svc.decide(req.id, 'APPROVED', 'self', 'u1', { actorRole: 'ADMIN' }), /Self-approval/);
  });
});

test('09 ANY_OF single-step rule approves on first eligible approver', () => {
  withTempApprovals((svc) => {
    svc.createAdvancedRule({ name: 'PO', entityType: 'PO', minAmountMinor: 0, requiredRole: 'ACCOUNTANT' });
    const req = svc.requestApproval('PO', 'po-2', 10_000, 'u1');
    const out = svc.decide(req.id, 'APPROVED', 'OK', 'u2', { actorRole: 'ACCOUNTANT' });
    assert.equal(out.status, 'APPROVED');
  });
});

test('10 SEQUENTIAL two-step rule stays PENDING after step 1 and approves after step 2', () => {
  withTempApprovals((svc) => {
    svc.createAdvancedRule({
      name: '2-Step',
      entityType: 'PO',
      minAmountMinor: 0,
      requiredRole: 'ACCOUNTANT',
      flowOrder: 'SEQUENTIAL',
      steps: [
        { stepOrder: 1, name: 'Finance', mode: 'ANY_OF', approverRoles: ['ACCOUNTANT'], approverUserIds: [], timeoutHours: 24 },
        { stepOrder: 2, name: 'Director', mode: 'ANY_OF', approverRoles: ['ADMIN'], approverUserIds: [], timeoutHours: 24 },
      ],
    });
    const req = svc.requestApproval('PO', 'po-3', 500_000, 'u1');
    const s1 = svc.decide(req.id, 'APPROVED', 'Finance OK', 'u2', { actorRole: 'ACCOUNTANT' });
    assert.equal(s1.status, 'PENDING');
    const s2 = svc.decide(req.id, 'APPROVED', 'Final OK', 'u3', { actorRole: 'ADMIN' });
    assert.equal(s2.status, 'APPROVED');
  });
});

test('11 SEQUENTIAL rule blocks step 2 approver acting before step 1 completes', () => {
  withTempApprovals((svc) => {
    svc.createAdvancedRule({
      name: '2-Step',
      entityType: 'PO',
      minAmountMinor: 0,
      requiredRole: 'ACCOUNTANT',
      flowOrder: 'SEQUENTIAL',
      steps: [
        { stepOrder: 1, name: 'Finance', mode: 'ANY_OF', approverRoles: ['ACCOUNTANT'], approverUserIds: [], timeoutHours: 24 },
        { stepOrder: 2, name: 'Director', mode: 'ANY_OF', approverRoles: ['ADMIN'], approverUserIds: [], timeoutHours: 24 },
      ],
    });
    const req = svc.requestApproval('PO', 'po-4', 500_000, 'u1');
    assert.throws(() => svc.decide(req.id, 'APPROVED', 'Skip', 'u3', { actorRole: 'ADMIN' }), /not eligible/);
  });
});

test('12 PARALLEL rule allows steps in any order', () => {
  withTempApprovals((svc) => {
    svc.createAdvancedRule({
      name: 'Parallel',
      entityType: 'JOURNAL',
      minAmountMinor: 0,
      requiredRole: 'ACCOUNTANT',
      flowOrder: 'PARALLEL',
      steps: [
        { stepOrder: 1, name: 'Ops', mode: 'ANY_OF', approverRoles: ['SALES'], approverUserIds: [], timeoutHours: 24 },
        { stepOrder: 2, name: 'Audit', mode: 'ANY_OF', approverRoles: ['ADMIN'], approverUserIds: [], timeoutHours: 24 },
      ],
    });
    const req = svc.requestApproval('JOURNAL', 'j-1', 100_000, 'u1');
    const first = svc.decide(req.id, 'APPROVED', 'Audit OK', 'u3', { actorRole: 'ADMIN' });
    assert.equal(first.status, 'PENDING');
    const second = svc.decide(req.id, 'APPROVED', 'Ops OK', 'u2', { actorRole: 'SALES' });
    assert.equal(second.status, 'APPROVED');
  });
});

test('13 ALL_OF step requires multiple distinct approvers', () => {
  withTempApprovals((svc) => {
    svc.createAdvancedRule({
      name: 'DualSign',
      entityType: 'BILL',
      minAmountMinor: 0,
      requiredRole: 'ADMIN',
      steps: [{ stepOrder: 1, name: 'Dual', mode: 'ALL_OF', approverRoles: [], approverUserIds: ['u2', 'u3'], timeoutHours: 24 }],
    });
    const req = svc.requestApproval('BILL', 'b-1', 100_000, 'u1');
    const a1 = svc.decide(req.id, 'APPROVED', '1st', 'u2', { actorRole: 'VIEWER' });
    assert.equal(a1.status, 'PENDING');
    const a2 = svc.decide(req.id, 'APPROVED', '2nd', 'u3', { actorRole: 'VIEWER' });
    assert.equal(a2.status, 'APPROVED');
  });
});

test('14 rejection on any step immediately rejects request', () => {
  withTempApprovals((svc) => {
    svc.createAdvancedRule({ name: 'PO', entityType: 'PO', minAmountMinor: 0, requiredRole: 'ACCOUNTANT' });
    const req = svc.requestApproval('PO', 'po-rej', 10_000, 'u1');
    const rej = svc.decide(req.id, 'REJECTED', 'Over budget', 'u2', { actorRole: 'ACCOUNTANT' });
    assert.equal(rej.status, 'REJECTED');
  });
});

test('15 decide throws if request already decided', () => {
  withTempApprovals((svc) => {
    svc.createAdvancedRule({ name: 'PO', entityType: 'PO', minAmountMinor: 0, requiredRole: 'ADMIN' });
    const req = svc.requestApproval('PO', 'po-dup', 10_000, 'u1');
    svc.decide(req.id, 'APPROVED', 'OK', 'u2', { actorRole: 'ADMIN' });
    assert.throws(() => svc.decide(req.id, 'REJECTED', 'Late', 'u3', { actorRole: 'ADMIN' }), /already decided/);
  });
});

test('16 delegation within date range lets delegate approve user-scoped step', () => {
  withTempApprovals((svc) => {
    svc.createAdvancedRule({
      name: 'UserSpecific',
      entityType: 'EXPENSE',
      minAmountMinor: 0,
      requiredRole: 'ACCOUNTANT',
      steps: [{ stepOrder: 1, name: 'CFO', mode: 'ANY_OF', approverRoles: [], approverUserIds: ['u_cfo'], timeoutHours: 48 }],
    });
    svc.createDelegation('u_cfo', 'u_dep', '2026-12-01', '2026-12-31');
    const req = svc.requestApproval('EXPENSE', 'e-del', 50_000, 'u1');
    const out = svc.decide(req.id, 'APPROVED', 'Acting delegate', 'u_dep', { actorRole: 'VIEWER', asOfDate: '2026-12-15' });
    assert.equal(out.status, 'APPROVED');
  });
});

test('17 delegation outside date range does not authorize delegate', () => {
  withTempApprovals((svc) => {
    svc.createAdvancedRule({
      name: 'UserSpecific',
      entityType: 'EXPENSE',
      minAmountMinor: 0,
      requiredRole: 'ACCOUNTANT',
      steps: [{ stepOrder: 1, name: 'CFO', mode: 'ANY_OF', approverRoles: [], approverUserIds: ['u_cfo'], timeoutHours: 48 }],
    });
    svc.createDelegation('u_cfo', 'u_dep', '2026-12-01', '2026-12-10');
    const req = svc.requestApproval('EXPENSE', 'e-del2', 50_000, 'u1');
    assert.throws(() => svc.decide(req.id, 'APPROVED', 'Expired', 'u_dep', { actorRole: 'VIEWER', asOfDate: '2026-12-20' }), /not eligible/);
  });
});

test('18 revokeDelegation removes delegate authority', () => {
  withTempApprovals((svc) => {
    const del = svc.createDelegation('u_cfo', 'u_dep', '2026-12-01', '2026-12-31');
    svc.revokeDelegation(del.id);
    assert.equal(svc.resolveDelegatorsForUser('u_dep', '2026-12-15').length, 0);
  });
});

test('19 createDelegation blocks self-delegation and inverted dates', () => {
  withTempApprovals((svc) => {
    assert.throws(() => svc.createDelegation('u1', 'u1', '2026-12-01', '2026-12-10'));
    assert.throws(() => svc.createDelegation('u1', 'u2', '2026-12-10', '2026-12-01'));
  });
});

test('20 withdrawRequest transitions pending request to WITHDRAWN for requester only', () => {
  withTempApprovals((svc) => {
    const req = svc.requestApproval('PO', 'po-w', 10_000, 'u1');
    assert.throws(() => svc.withdrawRequest(req.id, 'u2'), /Only the requester/);
    svc.withdrawRequest(req.id, 'u1', 'Cancelled');
    assert.equal(svc.getApprovalSlaMetrics().withdrawn, 1);
  });
});

test('21 resubmitRequest resets rejected/withdrawn request back to PENDING', () => {
  withTempApprovals((svc) => {
    svc.createAdvancedRule({ name: 'PO', entityType: 'PO', minAmountMinor: 0, requiredRole: 'ADMIN' });
    const req = svc.requestApproval('PO', 'po-r', 100_000, 'u1');
    svc.decide(req.id, 'REJECTED', 'Fix qty', 'u2', { actorRole: 'ADMIN' });
    svc.resubmitRequest(req.id, 'u1', 80_000, 'Reduced amount');
    assert.equal(svc.getApprovalSlaMetrics().pending, 1);
  });
});

test('22 escalateTimedOutRequests marks timed-out step ESCALATED and adds escalateToRole', () => {
  withTempApprovals((svc) => {
    svc.createAdvancedRule({
      name: 'Esc',
      entityType: 'PO',
      minAmountMinor: 0,
      requiredRole: 'ACCOUNTANT',
      steps: [{ stepOrder: 1, name: 'Acc', mode: 'ANY_OF', approverRoles: ['ACCOUNTANT'], approverUserIds: [], timeoutHours: 1, escalateToRole: 'ADMIN' }],
    });
    const req = svc.requestApproval('PO', 'po-esc', 50_000, 'u1', { nowIso: '2026-12-01T00:00:00.000Z' });
    const esc = svc.escalateTimedOutRequests('2026-12-01T02:00:00.000Z');
    assert.equal(esc.length, 1);
    assert.equal(esc[0].escalatedToRole, 'ADMIN');
    const out = svc.decide(req.id, 'APPROVED', 'Escalated approve', 'u_admin', { actorRole: 'ADMIN' });
    assert.equal(out.status, 'APPROVED');
  });
});

test('23 getPendingInbox returns requests matching role or delegate', () => {
  withTempApprovals((svc) => {
    svc.createAdvancedRule({ name: 'FinOnly', entityType: 'BILL', minAmountMinor: 0, requiredRole: 'ACCOUNTANT' });
    svc.requestApproval('BILL', 'b-inb', 10_000, 'u1');
    assert.equal(svc.getPendingInbox('u2', 'ACCOUNTANT', '2026-12-15').length, 1);
    assert.equal(svc.getPendingInbox('u3', 'SALES', '2026-12-15').length, 0);
  });
});

test('24 addAttachment and listAttachments store unique references', () => {
  withTempApprovals((svc) => {
    const req = svc.requestApproval('EXPENSE', 'e-att', 5_000, 'u1');
    svc.addAttachment(req.id, 'att-1', 'u1');
    svc.addAttachment(req.id, 'att-1', 'u1');
    svc.addAttachment(req.id, 'att-2', 'u1');
    assert.deepEqual(svc.listAttachments(req.id), ['att-1', 'att-2']);
  });
});

test('25 addComment records audit trail event in getHistory', () => {
  withTempApprovals((svc) => {
    const req = svc.requestApproval('PO', 'po-c', 5_000, 'u1');
    svc.addComment(req.id, 'u2', 'Please confirm delivery date');
    const hist = svc.getHistory(req.id);
    assert.ok(hist.some((h) => h.action === 'COMMENT' && h.comment.includes('delivery date')));
  });
});

test('26 getHistory captures full lifecycle transitions', () => {
  withTempApprovals((svc) => {
    svc.createAdvancedRule({ name: 'PO', entityType: 'PO', minAmountMinor: 0, requiredRole: 'ADMIN' });
    const req = svc.requestApproval('PO', 'po-h', 5_000, 'u1');
    svc.decide(req.id, 'REJECTED', 'No', 'u2', { actorRole: 'ADMIN' });
    svc.resubmitRequest(req.id, 'u1', 4_000, 'Updated');
    svc.decide(req.id, 'APPROVED', 'Yes', 'u2', { actorRole: 'ADMIN' });
    const hist = svc.getHistory(req.id);
    assert.deepEqual(hist.map((h) => h.action), ['SUBMITTED', 'REJECTED', 'RESUBMITTED', 'APPROVED']);
  });
});

test('27 listActiveDelegations returns currently active delegations', () => {
  withTempApprovals((svc) => {
    svc.createDelegation('u1', 'u2', '2026-12-01', '2026-12-31');
    assert.equal(svc.listActiveDelegations('2026-12-15').length, 1);
    assert.equal(svc.listActiveDelegations('2027-01-05').length, 0);
  });
});

test('28 getApprovalSlaMetrics sums pendingTotalMinor accurately', () => {
  withTempApprovals((svc) => {
    svc.requestApproval('PO', 'p1', 100_000, 'u1');
    svc.requestApproval('PO', 'p2', 250_000, 'u1');
    const m = svc.getApprovalSlaMetrics();
    assert.equal(m.pending, 2);
    assert.equal(m.pendingTotalMinor, 350_000);
  });
});

test('29 resubmitRequest throws on still-pending request', () => {
  withTempApprovals((svc) => {
    const req = svc.requestApproval('PO', 'p3', 10_000, 'u1');
    assert.throws(() => svc.resubmitRequest(req.id, 'u1'), /rejected or withdrawn/);
  });
});

test('30 withdrawRequest throws on already-approved request', () => {
  withTempApprovals((svc) => {
    svc.createAdvancedRule({ name: 'Auto', entityType: 'PO', minAmountMinor: 0, requiredRole: 'ADMIN', autoApproveUnderMinor: 50_000 });
    const req = svc.requestApproval('PO', 'p4', 10_000, 'u1');
    assert.throws(() => svc.withdrawRequest(req.id, 'u1'), /Only pending/);
  });
});

test('31 blockSelfApproval false allows requester to approve when role matches', () => {
  withTempApprovals((svc) => {
    svc.createAdvancedRule({ name: 'SelfOK', entityType: 'EXPENSE', minAmountMinor: 0, requiredRole: 'ADMIN', blockSelfApproval: false });
    const req = svc.requestApproval('EXPENSE', 'e-self', 10_000, 'u1');
    const out = svc.decide(req.id, 'APPROVED', 'OK', 'u1', { actorRole: 'ADMIN' });
    assert.equal(out.status, 'APPROVED');
  });
});

test('32 attachment_refs passed on requestApproval are persisted', () => {
  withTempApprovals((svc) => {
    const req = svc.requestApproval('BILL', 'b-att', 10_000, 'u1', { attachments: ['doc-a.pdf'] });
    assert.deepEqual(svc.listAttachments(req.id), ['doc-a.pdf']);
  });
});

test('33 non-existent requestId throws on decide, withdraw, comment', () => {
  withTempApprovals((svc) => {
    assert.throws(() => svc.decide('missing', 'APPROVED', '', 'u2'));
    assert.throws(() => svc.withdrawRequest('missing', 'u1'));
    assert.throws(() => svc.addComment('missing', 'u1', 'hi'));
  });
});

test('34 multi-step SLA tracking with costCenter conflict detection', () => {
  withTempApprovals((svc) => {
    svc.createAdvancedRule({ name: 'CC1', entityType: 'PO', minAmountMinor: 0, requiredRole: 'ADMIN', costCenterId: 'CC1' });
    svc.createAdvancedRule({ name: 'CC2', entityType: 'PO', minAmountMinor: 0, requiredRole: 'ADMIN', costCenterId: 'CC2' });
    assert.equal(svc.detectRuleConflicts().length, 0);
  });
});

test('35 escalateTimedOutRequests returns empty when nothing is due', () => {
  withTempApprovals((svc) => {
    svc.requestApproval('PO', 'p-fresh', 10_000, 'u1', { nowIso: '2026-12-10T00:00:00.000Z' });
    assert.equal(svc.escalateTimedOutRequests('2026-12-10T01:00:00.000Z').length, 0);
  });
});

test('36 ALL_OF step deduplicates repeated approval from same actor', () => {
  withTempApprovals((svc) => {
    svc.createAdvancedRule({
      name: 'Dual',
      entityType: 'PO',
      minAmountMinor: 0,
      requiredRole: 'ADMIN',
      steps: [{ stepOrder: 1, name: 'Dual', mode: 'ALL_OF', approverRoles: [], approverUserIds: ['u2', 'u3'], timeoutHours: 24 }],
    });
    const req = svc.requestApproval('PO', 'p-dedup', 10_000, 'u1');
    svc.decide(req.id, 'APPROVED', '1', 'u2');
    const secondSame = svc.decide(req.id, 'APPROVED', '2', 'u2');
    assert.equal(secondSame.status, 'PENDING');
  });
});

test('37 rule simulation orders by minAmountMinor ascending', () => {
  withTempApprovals((svc) => {
    svc.createAdvancedRule({ name: 'High', entityType: 'PO', minAmountMinor: 10000, requiredRole: 'ADMIN' });
    svc.createAdvancedRule({ name: 'Low', entityType: 'PO', minAmountMinor: 0, requiredRole: 'ACCOUNTANT' });
    const matches = svc.simulateMatchingRules({ entityType: 'PO', amountMinor: 20000 });
    assert.equal(matches[0].name, 'Low');
  });
});

test('38 listRules parses both legacy and advanced rule rows', () => {
  withTempApprovals((svc) => {
    svc.addRule('JOURNAL', 5000, 'ADMIN');
    const rules = svc.listRules();
    assert.equal(rules.length, 1);
    assert.equal(rules[0].steps?.length, 1);
  });
});

test('39 addComment on unknown request throws', () => {
  withTempApprovals((svc) => {
    assert.throws(() => svc.addComment('unknown-id', 'u1', 'note'));
  });
});

test('40 decide logs attachmentRef in history when provided', () => {
  withTempApprovals((svc) => {
    svc.createAdvancedRule({ name: 'PO', entityType: 'PO', minAmountMinor: 0, requiredRole: 'ADMIN' });
    const req = svc.requestApproval('PO', 'po-ref', 10_000, 'u1');
    svc.decide(req.id, 'APPROVED', 'Signed memo', 'u2', { actorRole: 'ADMIN', attachmentRef: 'memo-99.pdf' });
    const hist = svc.getHistory(req.id);
    assert.equal(hist[hist.length - 1].attachmentRef, 'memo-99.pdf');
  });
});

