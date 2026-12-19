import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';

export type ApprovalStepMode = 'ANY_OF' | 'ALL_OF';
export type ApprovalFlowOrder = 'SEQUENTIAL' | 'PARALLEL';
export type RequestLifecycleStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'WITHDRAWN' | 'ESCALATED';

export interface ApprovalStepDef {
  stepOrder: number;
  name: string;
  mode: ApprovalStepMode;
  approverRoles: string[];
  approverUserIds: string[];
  timeoutHours: number;
  escalateToRole?: string;
}

export interface ApprovalRuleInput {
  name: string;
  entityType: string;
  minAmountMinor: number;
  maxAmountMinor?: number;
  requiredRole: string;
  costCenterId?: string;
  requesterId?: string;
  flowOrder?: ApprovalFlowOrder;
  autoApproveUnderMinor?: number;
  blockSelfApproval?: boolean;
  steps?: ApprovalStepDef[];
}

export interface ApprovalRuleRecord extends ApprovalRuleInput {
  id: string;
  isActive: boolean;
  createdAt: string;
}

export interface ApprovalStepState {
  stepOrder: number;
  name: string;
  mode: ApprovalStepMode;
  approverRoles: string[];
  approverUserIds: string[];
  approvedBy: string[];
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'ESCALATED';
  timeoutHours: number;
  dueAt: string;
  escalateToRole?: string;
}

export interface ApprovalCommentRecord {
  id: string;
  requestId: string;
  actorId: string;
  action: string;
  comment: string;
  attachmentRef: string;
  createdAt: string;
}

export interface RuleConflict {
  ruleAId: string;
  ruleAName: string;
  ruleBId: string;
  ruleBName: string;
  reason: string;
}

export class ApprovalsWorkflowService {
  private readonly db: DatabaseSync;

  constructor(db: DatabaseSync) {
    this.db = db;
    this.ensureSchema();
  }

  private ensureSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS approval_rule_configs (
        rule_id TEXT PRIMARY KEY,
        config_json TEXT NOT NULL,
        is_active INTEGER NOT NULL DEFAULT 1
      );
      CREATE TABLE IF NOT EXISTS approval_step_states (
        request_id TEXT PRIMARY KEY,
        rule_id TEXT NOT NULL,
        flow_order TEXT NOT NULL,
        steps_json TEXT NOT NULL,
        attachment_refs_json TEXT NOT NULL DEFAULT '[]',
        updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS approval_delegations (
        id TEXT PRIMARY KEY,
        from_user_id TEXT NOT NULL,
        to_user_id TEXT NOT NULL,
        from_date TEXT NOT NULL,
        to_date TEXT NOT NULL,
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS approval_history (
        id TEXT PRIMARY KEY,
        request_id TEXT NOT NULL,
        actor_id TEXT NOT NULL,
        action TEXT NOT NULL,
        comment TEXT NOT NULL DEFAULT '',
        attachment_ref TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
      );
    `);
  }

  public addRule(entityType: string, minAmountMinor: number, requiredRole: string): { id: string } {
    return this.createAdvancedRule({
      name: `${entityType} >= ${minAmountMinor}`,
      entityType,
      minAmountMinor,
      requiredRole,
    });
  }

  public createAdvancedRule(input: ApprovalRuleInput): { id: string } {
    if (!input.entityType.trim()) throw new Error('entityType is required');
    if (input.minAmountMinor < 0) throw new Error('minAmountMinor cannot be negative');
    if (input.maxAmountMinor !== undefined && input.maxAmountMinor < input.minAmountMinor) {
      throw new Error('maxAmountMinor cannot be below minAmountMinor');
    }

    const id = randomUUID();
    const now = new Date().toISOString();
    const normalizedSteps: ApprovalStepDef[] =
      input.steps && input.steps.length > 0
        ? input.steps
        : [
            {
              stepOrder: 1,
              name: 'Primary Approval',
              mode: 'ANY_OF',
              approverRoles: [input.requiredRole],
              approverUserIds: [],
              timeoutHours: 48,
              escalateToRole: 'ADMIN',
            },
          ];

    const storedCfg: ApprovalRuleInput = {
      name: input.name.trim() || `${input.entityType} Rule`,
      entityType: input.entityType.trim().toUpperCase(),
      minAmountMinor: input.minAmountMinor,
      maxAmountMinor: input.maxAmountMinor,
      requiredRole: input.requiredRole.trim().toUpperCase(),
      costCenterId: input.costCenterId?.trim() || undefined,
      requesterId: input.requesterId?.trim() || undefined,
      flowOrder: input.flowOrder ?? 'SEQUENTIAL',
      autoApproveUnderMinor: input.autoApproveUnderMinor ?? 0,
      blockSelfApproval: input.blockSelfApproval ?? true,
      steps: normalizedSteps,
    };

    this.db.exec('BEGIN IMMEDIATE;');
    try {
      this.db
        .prepare('INSERT INTO approval_rules (id, entity_type, min_amount_minor, required_role, created_at) VALUES (?, ?, ?, ?, ?)')
        .run(id, storedCfg.entityType, storedCfg.minAmountMinor, storedCfg.requiredRole, now);
      this.db
        .prepare('INSERT INTO approval_rule_configs (rule_id, config_json, is_active) VALUES (?, ?, 1)')
        .run(id, JSON.stringify(storedCfg));
      this.db.exec('COMMIT;');
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }
    return { id };
  }

  public listRules(): ApprovalRuleRecord[] {
    const rows = this.db
      .prepare(
        `SELECT r.*, c.config_json, COALESCE(c.is_active, 1) AS is_active
         FROM approval_rules r
         LEFT JOIN approval_rule_configs c ON c.rule_id = r.id
         ORDER BY r.min_amount_minor ASC`,
      )
      .all() as Record<string, unknown>[];

    return rows.map((r) => {
      if (r.config_json) {
        const cfg = JSON.parse(String(r.config_json)) as ApprovalRuleInput;
        return {
          ...cfg,
          id: String(r.id),
          isActive: Number(r.is_active) === 1,
          createdAt: String(r.created_at),
        };
      }
      return {
        id: String(r.id),
        name: `${String(r.entity_type)} >= ${Number(r.min_amount_minor)}`,
        entityType: String(r.entity_type),
        minAmountMinor: Number(r.min_amount_minor),
        requiredRole: String(r.required_role),
        flowOrder: 'SEQUENTIAL',
        autoApproveUnderMinor: 0,
        blockSelfApproval: true,
        steps: [
          {
            stepOrder: 1,
            name: 'Primary Approval',
            mode: 'ANY_OF',
            approverRoles: [String(r.required_role)],
            approverUserIds: [],
            timeoutHours: 48,
          },
        ],
        isActive: Number(r.is_active) === 1,
        createdAt: String(r.created_at),
      };
    });
  }

  public deactivateRule(ruleId: string): void {
    this.db.prepare('UPDATE approval_rule_configs SET is_active = 0 WHERE rule_id = ?').run(ruleId);
  }

  public simulateMatchingRules(params: {
    entityType: string;
    amountMinor: number;
    costCenterId?: string;
    requesterId?: string;
  }): ApprovalRuleRecord[] {
    const entity = params.entityType.trim().toUpperCase();
    return this.listRules().filter((rule) => {
      if (!rule.isActive) return false;
      if (rule.entityType !== entity) return false;
      if (params.amountMinor < rule.minAmountMinor) return false;
      if (rule.maxAmountMinor !== undefined && params.amountMinor > rule.maxAmountMinor) return false;
      if (rule.costCenterId && rule.costCenterId !== params.costCenterId) return false;
      if (rule.requesterId && rule.requesterId !== params.requesterId) return false;
      return true;
    });
  }

  public detectRuleConflicts(): RuleConflict[] {
    const active = this.listRules().filter((r) => r.isActive);
    const conflicts: RuleConflict[] = [];
    for (let i = 0; i < active.length; i += 1) {
      for (let j = i + 1; j < active.length; j += 1) {
        const a = active[i];
        const b = active[j];
        if (a.entityType !== b.entityType) continue;
        if ((a.costCenterId ?? '') !== (b.costCenterId ?? '')) continue;
        if ((a.requesterId ?? '') !== (b.requesterId ?? '')) continue;

        const aMax = a.maxAmountMinor ?? Number.MAX_SAFE_INTEGER;
        const bMax = b.maxAmountMinor ?? Number.MAX_SAFE_INTEGER;
        const overlaps = a.minAmountMinor <= bMax && b.minAmountMinor <= aMax;
        if (overlaps) {
          conflicts.push({
            ruleAId: a.id,
            ruleAName: a.name,
            ruleBId: b.id,
            ruleBName: b.name,
            reason: `Overlapping amount ranges on ${a.entityType} (${a.minAmountMinor}..${aMax} vs ${b.minAmountMinor}..${bMax})`,
          });
        }
      }
    }
    return conflicts;
  }

  public createDelegation(fromUserId: string, toUserId: string, fromDate: string, toDate: string): { id: string } {
    if (fromUserId === toUserId) throw new Error('Cannot delegate to self');
    if (toDate < fromDate) throw new Error('toDate cannot precede fromDate');
    const id = randomUUID();
    this.db
      .prepare('INSERT INTO approval_delegations (id, from_user_id, to_user_id, from_date, to_date, is_active, created_at) VALUES (?, ?, ?, ?, ?, 1, ?)')
      .run(id, fromUserId, toUserId, fromDate, toDate, new Date().toISOString());
    return { id };
  }

  public revokeDelegation(delegationId: string): void {
    this.db.prepare('UPDATE approval_delegations SET is_active = 0 WHERE id = ?').run(delegationId);
  }

  public resolveDelegatorsForUser(delegateUserId: string, asOfDate: string): string[] {
    const rows = this.db
      .prepare('SELECT from_user_id FROM approval_delegations WHERE to_user_id = ? AND is_active = 1 AND from_date <= ? AND to_date >= ?')
      .all(delegateUserId, asOfDate, asOfDate) as Array<{ from_user_id: string }>;
    return rows.map((r) => r.from_user_id);
  }

  public requestApproval(
    entityType: string,
    entityId: string,
    amountMinor: number,
    actorId: string,
    options?: { costCenterId?: string; attachments?: string[]; nowIso?: string },
  ): { id: string; status: RequestLifecycleStatus; matchedRuleId: string | null } {
    const id = randomUUID();
    const now = options?.nowIso ?? new Date().toISOString();
    const matches = this.simulateMatchingRules({
      entityType,
      amountMinor,
      costCenterId: options?.costCenterId,
      requesterId: actorId,
    });
    const chosenRule = matches[0] ?? null;

    if (chosenRule && chosenRule.autoApproveUnderMinor && amountMinor < chosenRule.autoApproveUnderMinor) {
      this.db.exec('BEGIN IMMEDIATE;');
      try {
        this.db
          .prepare("INSERT INTO approval_requests (id, entity_type, entity_id, amount_minor, status, requested_by, decided_by, comment, created_at) VALUES (?, ?, ?, ?, 'APPROVED', ?, 'AUTO_POLICY', 'Auto-approved below threshold', ?)")
          .run(id, entityType, entityId, amountMinor, actorId, now);
        this.recordHistory(id, 'AUTO_POLICY', 'AUTO_APPROVED', `Amount ${amountMinor} under ${chosenRule.autoApproveUnderMinor}`, '');
        this.db.exec('COMMIT;');
      } catch (err) {
        this.db.exec('ROLLBACK;');
        throw err;
      }
      return { id, status: 'APPROVED', matchedRuleId: chosenRule.id };
    }

    const baseTimeMs = Date.parse(now);
    const stepDefs: ApprovalStepDef[] = chosenRule?.steps ?? [
      { stepOrder: 1, name: 'Default Approval', mode: 'ANY_OF', approverRoles: ['ADMIN', 'ACCOUNTANT'], approverUserIds: [], timeoutHours: 48 },
    ];
    const stepStates: ApprovalStepState[] = stepDefs.map((s) => ({
      stepOrder: s.stepOrder,
      name: s.name,
      mode: s.mode,
      approverRoles: s.approverRoles,
      approverUserIds: s.approverUserIds,
      approvedBy: [],
      status: 'PENDING',
      timeoutHours: s.timeoutHours,
      dueAt: new Date(baseTimeMs + s.timeoutHours * 3_600_000).toISOString(),
      escalateToRole: s.escalateToRole,
    }));

    this.db.exec('BEGIN IMMEDIATE;');
    try {
      this.db
        .prepare("INSERT INTO approval_requests (id, entity_type, entity_id, amount_minor, status, requested_by, created_at) VALUES (?, ?, ?, ?, 'PENDING', ?, ?)")
        .run(id, entityType, entityId, amountMinor, actorId, now);
      this.db
        .prepare('INSERT INTO approval_step_states (request_id, rule_id, flow_order, steps_json, attachment_refs_json, updated_at) VALUES (?, ?, ?, ?, ?, ?)')
        .run(id, chosenRule?.id ?? 'DEFAULT', chosenRule?.flowOrder ?? 'SEQUENTIAL', JSON.stringify(stepStates), JSON.stringify(options?.attachments ?? []), now);
      this.recordHistory(id, actorId, 'SUBMITTED', 'Submitted for approval', '');
      this.db.exec('COMMIT;');
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }

    return { id, status: 'PENDING', matchedRuleId: chosenRule?.id ?? null };
  }

  private canActOnStep(step: ApprovalStepState, actorId: string, actorRole: string, asOfDate: string): boolean {
    if (step.approverRoles.includes(actorRole)) return true;
    if (step.approverUserIds.includes(actorId)) return true;
    const delegators = this.resolveDelegatorsForUser(actorId, asOfDate);
    return delegators.some((d) => step.approverUserIds.includes(d));
  }

  public decide(
    id: string,
    decision: 'APPROVED' | 'REJECTED',
    comment: string,
    actorId: string,
    options?: { actorRole?: string; asOfDate?: string; attachmentRef?: string },
  ): { status: RequestLifecycleStatus } {
    const reqRow = this.db.prepare('SELECT * FROM approval_requests WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    if (!reqRow) throw new Error('Approval request not found');
    if (reqRow.status !== 'PENDING' && reqRow.status !== 'ESCALATED') {
      throw new Error('Approval request not found or already decided');
    }

    const stateRow = this.db.prepare('SELECT * FROM approval_step_states WHERE request_id = ?').get(id) as Record<string, unknown> | undefined;
    const rule = stateRow ? this.listRules().find((r) => r.id === String(stateRow.rule_id)) : undefined;
    const blockSelf = rule?.blockSelfApproval ?? true;
    if (blockSelf && String(reqRow.requested_by) === actorId) {
      throw new Error('Self-approval is blocked by workflow policy');
    }

    const now = new Date().toISOString();
    const asOfDate = options?.asOfDate ?? now.slice(0, 10);
    const actorRole = (options?.actorRole ?? 'ADMIN').toUpperCase();

    if (!stateRow) {
      this.db
        .prepare('UPDATE approval_requests SET status = ?, decided_by = ?, comment = ? WHERE id = ?')
        .run(decision, actorId, comment, id);
      this.recordHistory(id, actorId, decision, comment, options?.attachmentRef ?? '');
      return { status: decision };
    }

    const steps = JSON.parse(String(stateRow.steps_json)) as ApprovalStepState[];
    const flowOrder = String(stateRow.flow_order) as ApprovalFlowOrder;

    if (decision === 'REJECTED') {
      for (const s of steps) {
        if (s.status === 'PENDING' || s.status === 'ESCALATED') {
          s.status = 'REJECTED';
        }
      }
      this.db.exec('BEGIN IMMEDIATE;');
      try {
        this.db.prepare('UPDATE approval_step_states SET steps_json = ?, updated_at = ? WHERE request_id = ?').run(JSON.stringify(steps), now, id);
        this.db.prepare("UPDATE approval_requests SET status = 'REJECTED', decided_by = ?, comment = ? WHERE id = ?").run(actorId, comment, id);
        this.recordHistory(id, actorId, 'REJECTED', comment, options?.attachmentRef ?? '');
        this.db.exec('COMMIT;');
      } catch (err) {
        this.db.exec('ROLLBACK;');
        throw err;
      }
      return { status: 'REJECTED' };
    }

    const eligibleSteps =
      flowOrder === 'SEQUENTIAL'
        ? steps.filter((s) => s.status === 'PENDING' || s.status === 'ESCALATED').slice(0, 1)
        : steps.filter((s) => s.status === 'PENDING' || s.status === 'ESCALATED');

    const targetStep = eligibleSteps.find((s) => this.canActOnStep(s, actorId, actorRole, asOfDate));
    if (!targetStep) {
      throw new Error(`Actor ${actorId} (${actorRole}) is not eligible for any active approval step`);
    }

    if (!targetStep.approvedBy.includes(actorId)) {
      targetStep.approvedBy.push(actorId);
    }

    if (targetStep.mode === 'ANY_OF') {
      targetStep.status = 'APPROVED';
    } else {
      const requiredCount = Math.max(1, targetStep.approverUserIds.length || targetStep.approverRoles.length);
      if (targetStep.approvedBy.length >= requiredCount) {
        targetStep.status = 'APPROVED';
      }
    }

    const allDone = steps.every((s) => s.status === 'APPROVED');
    const finalStatus: RequestLifecycleStatus = allDone ? 'APPROVED' : 'PENDING';

    this.db.exec('BEGIN IMMEDIATE;');
    try {
      this.db.prepare('UPDATE approval_step_states SET steps_json = ?, updated_at = ? WHERE request_id = ?').run(JSON.stringify(steps), now, id);
      if (allDone) {
        this.db.prepare("UPDATE approval_requests SET status = 'APPROVED', decided_by = ?, comment = ? WHERE id = ?").run(actorId, comment, id);
      }
      this.recordHistory(id, actorId, allDone ? 'APPROVED' : 'STEP_APPROVED', comment, options?.attachmentRef ?? '');
      this.db.exec('COMMIT;');
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }

    return { status: finalStatus };
  }

  public withdrawRequest(id: string, actorId: string, reason: string = ''): void {
    const reqRow = this.db.prepare('SELECT status, requested_by FROM approval_requests WHERE id = ?').get(id) as
      | { status: string; requested_by: string }
      | undefined;
    if (!reqRow) throw new Error('Approval request not found');
    if (reqRow.requested_by !== actorId) throw new Error('Only the requester can withdraw');
    if (reqRow.status !== 'PENDING' && reqRow.status !== 'ESCALATED') throw new Error('Only pending requests can be withdrawn');

    this.db.prepare("UPDATE approval_requests SET status = 'WITHDRAWN', comment = ? WHERE id = ?").run(reason, id);
    this.recordHistory(id, actorId, 'WITHDRAWN', reason, '');
  }

  public resubmitRequest(id: string, actorId: string, newAmountMinor?: number, comment: string = ''): void {
    const reqRow = this.db.prepare('SELECT * FROM approval_requests WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    if (!reqRow) throw new Error('Approval request not found');
    if (reqRow.status !== 'REJECTED' && reqRow.status !== 'WITHDRAWN') {
      throw new Error('Only rejected or withdrawn requests can be resubmitted');
    }

    const now = new Date().toISOString();
    const stateRow = this.db.prepare('SELECT steps_json FROM approval_step_states WHERE request_id = ?').get(id) as { steps_json: string } | undefined;
    this.db.exec('BEGIN IMMEDIATE;');
    try {
      if (stateRow) {
        const steps = JSON.parse(stateRow.steps_json) as ApprovalStepState[];
        for (const s of steps) {
          s.status = 'PENDING';
          s.approvedBy = [];
          s.dueAt = new Date(Date.now() + s.timeoutHours * 3_600_000).toISOString();
        }
        this.db.prepare('UPDATE approval_step_states SET steps_json = ?, updated_at = ? WHERE request_id = ?').run(JSON.stringify(steps), now, id);
      }
      this.db
        .prepare("UPDATE approval_requests SET status = 'PENDING', amount_minor = ?, decided_by = NULL, comment = ? WHERE id = ?")
        .run(newAmountMinor ?? Number(reqRow.amount_minor), comment, id);
      this.recordHistory(id, actorId, 'RESUBMITTED', comment, '');
      this.db.exec('COMMIT;');
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }
  }

  public escalateTimedOutRequests(asOfIso: string): Array<{ requestId: string; stepOrder: number; escalatedToRole: string }> {
    const pendingRows = this.db
      .prepare("SELECT id FROM approval_requests WHERE status = 'PENDING'")
      .all() as Array<{ id: string }>;
    const escalated: Array<{ requestId: string; stepOrder: number; escalatedToRole: string }> = [];

    for (const r of pendingRows) {
      const stateRow = this.db.prepare('SELECT steps_json FROM approval_step_states WHERE request_id = ?').get(r.id) as
        | { steps_json: string }
        | undefined;
      if (!stateRow) continue;
      const steps = JSON.parse(stateRow.steps_json) as ApprovalStepState[];
      let changed = false;
      for (const s of steps) {
        if (s.status === 'PENDING' && s.dueAt <= asOfIso) {
          s.status = 'ESCALATED';
          const targetRole = s.escalateToRole ?? 'ADMIN';
          if (!s.approverRoles.includes(targetRole)) {
            s.approverRoles.push(targetRole);
          }
          escalated.push({ requestId: r.id, stepOrder: s.stepOrder, escalatedToRole: targetRole });
          changed = true;
          this.recordHistory(r.id, 'SYSTEM', 'ESCALATED', `Step ${s.stepOrder} timed out -> ${targetRole}`, '');
        }
      }
      if (changed) {
        this.db.prepare('UPDATE approval_step_states SET steps_json = ?, updated_at = ? WHERE request_id = ?').run(JSON.stringify(steps), asOfIso, r.id);
        this.db.prepare("UPDATE approval_requests SET status = 'ESCALATED' WHERE id = ?").run(r.id);
      }
    }
    return escalated;
  }

  public addComment(requestId: string, actorId: string, comment: string, attachmentRef: string = ''): void {
    const exists = this.db.prepare('SELECT id FROM approval_requests WHERE id = ?').get(requestId);
    if (!exists) throw new Error('Approval request not found');
    this.recordHistory(requestId, actorId, 'COMMENT', comment, attachmentRef);
  }

  public getPendingInbox(userId: string, userRole: string, asOfDate: string): Record<string, unknown>[] {
    const pending = this.db
      .prepare("SELECT * FROM approval_requests WHERE status IN ('PENDING', 'ESCALATED') ORDER BY created_at DESC")
      .all() as Record<string, unknown>[];
    const roleUpper = userRole.toUpperCase();

    return pending.filter((reqRow) => {
      const stateRow = this.db
        .prepare('SELECT flow_order, steps_json FROM approval_step_states WHERE request_id = ?')
        .get(String(reqRow.id)) as { flow_order: string; steps_json: string } | undefined;
      if (!stateRow) return true;
      const steps = JSON.parse(stateRow.steps_json) as ApprovalStepState[];
      const activeSteps =
        stateRow.flow_order === 'SEQUENTIAL'
          ? steps.filter((s) => s.status === 'PENDING' || s.status === 'ESCALATED').slice(0, 1)
          : steps.filter((s) => s.status === 'PENDING' || s.status === 'ESCALATED');
      return activeSteps.some((s) => this.canActOnStep(s, userId, roleUpper, asOfDate));
    });
  }

  private recordHistory(requestId: string, actorId: string, action: string, comment: string, attachmentRef: string): void {
    this.db
      .prepare('INSERT INTO approval_history (id, request_id, actor_id, action, comment, attachment_ref, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(randomUUID(), requestId, actorId, action, comment, attachmentRef, new Date().toISOString());
  }

  public getHistory(requestId: string): ApprovalCommentRecord[] {
    const rows = this.db
      .prepare('SELECT * FROM approval_history WHERE request_id = ? ORDER BY created_at ASC')
      .all(requestId) as Record<string, unknown>[];
    return rows.map((r) => ({
      id: String(r.id),
      requestId: String(r.request_id),
      actorId: String(r.actor_id),
      action: String(r.action),
      comment: String(r.comment),
      attachmentRef: String(r.attachment_ref),
      createdAt: String(r.created_at),
    }));
  }

  public addAttachment(requestId: string, attachmentRef: string, actorId: string): string[] {
    const row = this.db
      .prepare('SELECT attachment_refs_json FROM approval_step_states WHERE request_id = ?')
      .get(requestId) as { attachment_refs_json: string } | undefined;
    if (!row) throw new Error('Approval request state not found');
    const list = JSON.parse(row.attachment_refs_json || '[]') as string[];
    if (!list.includes(attachmentRef)) {
      list.push(attachmentRef);
      this.db
        .prepare('UPDATE approval_step_states SET attachment_refs_json = ?, updated_at = ? WHERE request_id = ?')
        .run(JSON.stringify(list), new Date().toISOString(), requestId);
      this.recordHistory(requestId, actorId, 'ATTACHMENT_ADDED', `Attached ${attachmentRef}`, attachmentRef);
    }
    return list;
  }

  public listAttachments(requestId: string): string[] {
    const row = this.db
      .prepare('SELECT attachment_refs_json FROM approval_step_states WHERE request_id = ?')
      .get(requestId) as { attachment_refs_json: string } | undefined;
    return row ? (JSON.parse(row.attachment_refs_json || '[]') as string[]) : [];
  }

  public listActiveDelegations(asOfDate: string): Array<{ id: string; fromUserId: string; toUserId: string; fromDate: string; toDate: string }> {
    const rows = this.db
      .prepare('SELECT * FROM approval_delegations WHERE is_active = 1 AND from_date <= ? AND to_date >= ? ORDER BY created_at DESC')
      .all(asOfDate, asOfDate) as Record<string, unknown>[];
    return rows.map((r) => ({
      id: String(r.id),
      fromUserId: String(r.from_user_id),
      toUserId: String(r.to_user_id),
      fromDate: String(r.from_date),
      toDate: String(r.to_date),
    }));
  }

  public getApprovalSlaMetrics(): {
    total: number;
    pending: number;
    escalated: number;
    approved: number;
    rejected: number;
    withdrawn: number;
    pendingTotalMinor: number;
  } {
    const rows = this.db
      .prepare('SELECT status, COUNT(*) AS cnt, COALESCE(SUM(amount_minor), 0) AS amt FROM approval_requests GROUP BY status')
      .all() as Array<{ status: string; cnt: number; amt: number }>;
    const map = new Map<string, { cnt: number; amt: number }>();
    for (const r of rows) {
      map.set(r.status, { cnt: Number(r.cnt), amt: Number(r.amt) });
    }
    const pending = map.get('PENDING') ?? { cnt: 0, amt: 0 };
    const escalated = map.get('ESCALATED') ?? { cnt: 0, amt: 0 };
    const approved = map.get('APPROVED') ?? { cnt: 0, amt: 0 };
    const rejected = map.get('REJECTED') ?? { cnt: 0, amt: 0 };
    const withdrawn = map.get('WITHDRAWN') ?? { cnt: 0, amt: 0 };
    return {
      total: pending.cnt + escalated.cnt + approved.cnt + rejected.cnt + withdrawn.cnt,
      pending: pending.cnt,
      escalated: escalated.cnt,
      approved: approved.cnt,
      rejected: rejected.cnt,
      withdrawn: withdrawn.cnt,
      pendingTotalMinor: pending.amt + escalated.amt,
    };
  }
}

export async function registerApprovalsRoutes(
  req: IncomingMessage,
  res: ServerResponse,
  method: string,
  pathname: string,
  readJsonBody: <T>(r: IncomingMessage) => Promise<T>,
  sendJson: (r: ServerResponse, status: number, payload: unknown) => void,
  db: DatabaseSync,
  actorId: string,
): Promise<boolean> {
  if (!pathname.startsWith('/api/approvals/')) return false;
  const svc = new ApprovalsWorkflowService(db);

  if (method === 'GET' && pathname === '/api/approvals/list') {
    sendJson(res, 200, { requests: db.prepare('SELECT * FROM approval_requests ORDER BY created_at DESC LIMIT 50').all() });
    return true;
  }
  if (method === 'GET' && pathname === '/api/approvals/rules') {
    sendJson(res, 200, { rules: svc.listRules(), conflicts: svc.detectRuleConflicts() });
    return true;
  }
  if (method === 'POST' && pathname === '/api/approvals/rules') {
    const body = await readJsonBody<ApprovalRuleInput>(req);
    sendJson(res, 201, svc.createAdvancedRule(body));
    return true;
  }
  if (method === 'POST' && pathname === '/api/approvals/simulate') {
    const body = await readJsonBody<{ entityType: string; amountMinor: number; costCenterId?: string; requesterId?: string }>(req);
    sendJson(res, 200, { matches: svc.simulateMatchingRules(body) });
    return true;
  }
  if (method === 'POST' && pathname === '/api/approvals/request') {
    const body = await readJsonBody<{ entityType: string; entityId: string; amountMinor: number; costCenterId?: string }>(req);
    sendJson(res, 201, svc.requestApproval(body.entityType, body.entityId, body.amountMinor, actorId, { costCenterId: body.costCenterId }));
    return true;
  }
  if (method === 'POST' && pathname === '/api/approvals/decide') {
    const body = await readJsonBody<{ id: string; decision: 'APPROVED' | 'REJECTED'; comment?: string; actorRole?: string }>(req);
    sendJson(res, 200, svc.decide(body.id, body.decision, body.comment ?? '', actorId, { actorRole: body.actorRole }));
    return true;
  }
  if (method === 'POST' && pathname === '/api/approvals/withdraw') {
    const body = await readJsonBody<{ id: string; reason?: string }>(req);
    svc.withdrawRequest(body.id, actorId, body.reason ?? '');
    sendJson(res, 200, { ok: true });
    return true;
  }
  if (method === 'POST' && pathname === '/api/approvals/resubmit') {
    const body = await readJsonBody<{ id: string; newAmountMinor?: number; comment?: string }>(req);
    svc.resubmitRequest(body.id, actorId, body.newAmountMinor, body.comment ?? '');
    sendJson(res, 200, { ok: true });
    return true;
  }
  if (method === 'POST' && pathname === '/api/approvals/delegate') {
    const body = await readJsonBody<{ toUserId: string; fromDate: string; toDate: string }>(req);
    sendJson(res, 201, svc.createDelegation(actorId, body.toUserId, body.fromDate, body.toDate));
    return true;
  }
  if (method === 'GET' && pathname === '/api/approvals/metrics') {
    sendJson(res, 200, svc.getApprovalSlaMetrics());
    return true;
  }
  if (method === 'GET' && pathname === '/api/approvals/inbox') {
    sendJson(res, 200, { items: svc.getPendingInbox(actorId, 'ADMIN', new Date().toISOString().slice(0, 10)) });
    return true;
  }
  if (method === 'POST' && pathname === '/api/approvals/attachments') {
    const body = await readJsonBody<{ requestId: string; attachmentRef: string }>(req);
    sendJson(res, 200, { attachments: svc.addAttachment(body.requestId, body.attachmentRef, actorId) });
    return true;
  }
  if (method === 'GET' && pathname.startsWith('/api/approvals/history/')) {
    const id = decodeURIComponent(pathname.slice('/api/approvals/history/'.length));
    sendJson(res, 200, { history: svc.getHistory(id) });
    return true;
  }
  return false;
}
