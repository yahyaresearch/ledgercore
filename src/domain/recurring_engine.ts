import { createHash, randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';

export type RecurringFrequency =
  | 'DAILY'
  | 'WEEKLY'
  | 'MONTHLY'
  | 'MONTHLY_LAST_DAY'
  | 'MONTHLY_NTH_WEEKDAY'
  | 'QUARTERLY'
  | 'YEARLY'
  | 'CUSTOM_INTERVAL';

export type RecurringKind = 'JOURNAL' | 'INVOICE' | 'BILL';
export type RecurringStatus = 'ACTIVE' | 'PAUSED' | 'COMPLETED' | 'CANCELLED';
export type EndRuleType = 'NEVER' | 'AFTER_COUNT' | 'UNTIL_DATE';
export type HolidayShiftPolicy = 'NONE' | 'NEXT_BUSINESS_DAY' | 'PREVIOUS_BUSINESS_DAY';
export type CatchUpMode = 'ONCE' | 'ALL_WITH_CAP' | 'NONE';

export interface HolidayRule {
  date: string;
  label: string;
}

export interface RetryPolicy {
  maxRetries: number;
  backoffMinutes: number;
}

export interface ScheduleRuleConfig {
  frequency: RecurringFrequency;
  anchorDay?: number;
  weekdays?: number[];
  nthWeek?: number;
  nthWeekday?: number;
  customIntervalDays?: number;
  endRule?: EndRuleType;
  maxOccurrences?: number;
  endDate?: string;
  holidayShift?: HolidayShiftPolicy;
  skipWeekends?: boolean;
  catchUpMode?: CatchUpMode;
  maxCatchUp?: number;
  fiscalStartMonth?: number;
  retryPolicy?: RetryPolicy;
  status?: RecurringStatus;
  occurrencesCompleted?: number;
}

export interface RecurringScheduleInput {
  kind: RecurringKind;
  name: string;
  frequency: RecurringFrequency;
  nextRunDate: string;
  payload: unknown;
  config?: Partial<ScheduleRuleConfig>;
}

export interface RecurringTemplateRecord {
  id: string;
  kind: RecurringKind;
  name: string;
  frequency: RecurringFrequency;
  nextRunDate: string;
  payload: unknown;
  config: ScheduleRuleConfig;
  isActive: boolean;
  status: RecurringStatus;
  createdAt: string;
}

export interface RecurringRunRecord {
  id: string;
  templateId: string;
  occurrenceDate: string;
  scheduledDate: string;
  occurrenceIndex: number;
  idempotencyKey: string;
  status: 'SUCCESS' | 'FAILED' | 'SKIPPED';
  retryAttempt: number;
  resolvedPayloadJson: string;
  errorMessage: string;
  executedAt: string;
}

export interface ScheduleValidationError {
  field: string;
  code: string;
  message: string;
}

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function isIsoDate(iso: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const d = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso;
}

export function parseUtcDate(iso: string): Date {
  if (!isIsoDate(iso)) {
    throw new Error(`Invalid ISO date: ${iso}`);
  }
  return new Date(`${iso}T00:00:00Z`);
}

export function formatUtcDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function daysInUtcMonth(year: number, monthIndex0: number): number {
  return new Date(Date.UTC(year, monthIndex0 + 1, 0)).getUTCDate();
}

export function addUtcDays(iso: string, deltaDays: number): string {
  const d = parseUtcDate(iso);
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return formatUtcDate(d);
}

export function addUtcMonthsClamped(iso: string, deltaMonths: number, anchorDay?: number): string {
  const d = parseUtcDate(iso);
  const startYear = d.getUTCFullYear();
  const startMonth = d.getUTCMonth();
  const targetDay = anchorDay ?? d.getUTCDate();

  const totalMonths = startYear * 12 + startMonth + deltaMonths;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth = ((totalMonths % 12) + 12) % 12;
  const maxDay = daysInUtcMonth(targetYear, targetMonth);
  const clampedDay = Math.min(Math.max(1, targetDay), maxDay);

  return formatUtcDate(new Date(Date.UTC(targetYear, targetMonth, clampedDay)));
}

export function lastDayOfMonthIso(year: number, monthIndex0: number): string {
  const maxDay = daysInUtcMonth(year, monthIndex0);
  return formatUtcDate(new Date(Date.UTC(year, monthIndex0, maxDay)));
}

export function nthWeekdayOfMonthIso(
  year: number,
  monthIndex0: number,
  nthWeek: number,
  weekday0Sun: number,
): string {
  const maxDay = daysInUtcMonth(year, monthIndex0);
  if (nthWeek === -1) {
    for (let day = maxDay; day >= 1; day -= 1) {
      const candidate = new Date(Date.UTC(year, monthIndex0, day));
      if (candidate.getUTCDay() === weekday0Sun) {
        return formatUtcDate(candidate);
      }
    }
  }

  let count = 0;
  for (let day = 1; day <= maxDay; day += 1) {
    const candidate = new Date(Date.UTC(year, monthIndex0, day));
    if (candidate.getUTCDay() === weekday0Sun) {
      count += 1;
      if (count === nthWeek) {
        return formatUtcDate(candidate);
      }
    }
  }
  // Fall back to last matching weekday in month when 5th occurrence does not exist
  for (let day = maxDay; day >= 1; day -= 1) {
    const candidate = new Date(Date.UTC(year, monthIndex0, day));
    if (candidate.getUTCDay() === weekday0Sun) {
      return formatUtcDate(candidate);
    }
  }
  return lastDayOfMonthIso(year, monthIndex0);
}

export function nextWeeklyOccurrence(currentIso: string, weekdays: number[]): string {
  const validDays = [...new Set(weekdays.filter((w) => w >= 0 && w <= 6))].sort((a, b) => a - b);
  if (validDays.length === 0) {
    return addUtcDays(currentIso, 7);
  }
  for (let step = 1; step <= 7; step += 1) {
    const nextIso = addUtcDays(currentIso, step);
    const dow = parseUtcDate(nextIso).getUTCDay();
    if (validDays.includes(dow)) {
      return nextIso;
    }
  }
  return addUtcDays(currentIso, 7);
}

export function isBusinessDay(iso: string, holidays: Set<string>, skipWeekends: boolean): boolean {
  if (holidays.has(iso)) return false;
  if (skipWeekends) {
    const dow = parseUtcDate(iso).getUTCDay();
    if (dow === 0 || dow === 6) return false;
  }
  return true;
}

export function adjustForHolidayPolicy(
  iso: string,
  policy: HolidayShiftPolicy,
  holidays: Set<string>,
  skipWeekends: boolean,
): string {
  if (policy === 'NONE') return iso;
  let cursor = iso;
  const delta = policy === 'NEXT_BUSINESS_DAY' ? 1 : -1;
  // Cap shifts at 14 days so misconfigured all-holiday ranges cannot infinite-loop
  for (let guard = 0; guard < 14; guard += 1) {
    if (isBusinessDay(cursor, holidays, skipWeekends)) {
      return cursor;
    }
    cursor = addUtcDays(cursor, delta);
  }
  return cursor;
}

export function computeNextRunDate(
  currentIso: string,
  frequency: RecurringFrequency,
  config?: Partial<ScheduleRuleConfig>,
): string {
  const d = parseUtcDate(currentIso);
  if (frequency === 'DAILY') return addUtcDays(currentIso, 1);
  if (frequency === 'WEEKLY') {
    if (config?.weekdays && config.weekdays.length > 0) {
      return nextWeeklyOccurrence(currentIso, config.weekdays);
    }
    return addUtcDays(currentIso, 7);
  }
  if (frequency === 'MONTHLY') {
    return addUtcMonthsClamped(currentIso, 1, config?.anchorDay ?? d.getUTCDate());
  }
  if (frequency === 'MONTHLY_LAST_DAY') {
    const total = d.getUTCFullYear() * 12 + d.getUTCMonth() + 1;
    return lastDayOfMonthIso(Math.floor(total / 12), total % 12);
  }
  if (frequency === 'MONTHLY_NTH_WEEKDAY') {
    const total = d.getUTCFullYear() * 12 + d.getUTCMonth() + 1;
    return nthWeekdayOfMonthIso(
      Math.floor(total / 12),
      total % 12,
      config?.nthWeek ?? 1,
      config?.nthWeekday ?? d.getUTCDay(),
    );
  }
  if (frequency === 'QUARTERLY') {
    return addUtcMonthsClamped(currentIso, 3, config?.anchorDay ?? d.getUTCDate());
  }
  if (frequency === 'YEARLY') {
    return addUtcMonthsClamped(currentIso, 12, config?.anchorDay ?? d.getUTCDate());
  }
  const interval = Math.max(1, config?.customIntervalDays ?? 1);
  return addUtcDays(currentIso, interval);
}

export function computeFiscalYearLabel(iso: string, fiscalStartMonth: number = 4): string {
  const d = parseUtcDate(iso);
  const year = d.getUTCFullYear();
  const month1 = d.getUTCMonth() + 1;
  if (fiscalStartMonth === 1) {
    return `FY${year}`;
  }
  const startYear = month1 >= fiscalStartMonth ? year : year - 1;
  const endShort = String(startYear + 1).slice(-2);
  return `FY${startYear}-${endShort}`;
}

export function resolveSchedulePlaceholders(
  payload: unknown,
  occurrenceIso: string,
  occurrenceIndex: number,
  fiscalStartMonth: number = 4,
): unknown {
  const d = parseUtcDate(occurrenceIso);
  const monthIdx = d.getUTCMonth();
  const replacements: Record<string, string> = {
    '{date}': occurrenceIso,
    '{year}': String(d.getUTCFullYear()),
    '{month}': String(monthIdx + 1).padStart(2, '0'),
    '{month_name}': MONTH_NAMES[monthIdx],
    '{month_short}': SHORT_MONTHS[monthIdx],
    '{fy}': computeFiscalYearLabel(occurrenceIso, fiscalStartMonth),
    '{occurrence}': String(occurrenceIndex),
  };

  const replaceString = (str: string): string => {
    let out = str;
    for (const [token, val] of Object.entries(replacements)) {
      out = out.split(token).join(val);
    }
    return out;
  };

  if (typeof payload === 'string') return replaceString(payload);
  if (Array.isArray(payload)) {
    return payload.map((item) => resolveSchedulePlaceholders(item, occurrenceIso, occurrenceIndex, fiscalStartMonth));
  }
  if (payload && typeof payload === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(payload as Record<string, unknown>)) {
      out[k] = resolveSchedulePlaceholders(v, occurrenceIso, occurrenceIndex, fiscalStartMonth);
    }
    return out;
  }
  return payload;
}

export function buildOccurrenceIdempotencyKey(templateId: string, occurrenceDate: string): string {
  const digest = createHash('sha256').update(`${templateId}:${occurrenceDate}`).digest('hex').slice(0, 16);
  return `rec:${templateId}:${occurrenceDate}:${digest}`;
}

export function validateScheduleSpec(input: Partial<RecurringScheduleInput>): ScheduleValidationError[] {
  const errors: ScheduleValidationError[] = [];
  if (!input.name || input.name.trim().length < 2) {
    errors.push({ field: 'name', code: 'INVALID_NAME', message: 'Schedule name must be at least 2 characters' });
  }
  if (!input.kind || !['JOURNAL', 'INVOICE', 'BILL'].includes(input.kind)) {
    errors.push({ field: 'kind', code: 'INVALID_KIND', message: 'Kind must be JOURNAL, INVOICE, or BILL' });
  }
  const validFreqs: RecurringFrequency[] = [
    'DAILY',
    'WEEKLY',
    'MONTHLY',
    'MONTHLY_LAST_DAY',
    'MONTHLY_NTH_WEEKDAY',
    'QUARTERLY',
    'YEARLY',
    'CUSTOM_INTERVAL',
  ];
  if (!input.frequency || !validFreqs.includes(input.frequency)) {
    errors.push({ field: 'frequency', code: 'INVALID_FREQUENCY', message: 'Unsupported schedule frequency' });
  }
  if (!input.nextRunDate || !isIsoDate(input.nextRunDate)) {
    errors.push({ field: 'nextRunDate', code: 'INVALID_DATE', message: 'nextRunDate must be YYYY-MM-DD' });
  }

  const cfg = input.config ?? {};
  if (cfg.endRule === 'AFTER_COUNT' && (!cfg.maxOccurrences || cfg.maxOccurrences < 1)) {
    errors.push({ field: 'config.maxOccurrences', code: 'INVALID_COUNT', message: 'maxOccurrences must be >= 1' });
  }
  if (cfg.endRule === 'UNTIL_DATE' && (!cfg.endDate || !isIsoDate(cfg.endDate))) {
    errors.push({ field: 'config.endDate', code: 'INVALID_END_DATE', message: 'endDate must be YYYY-MM-DD' });
  }
  if (cfg.endRule === 'UNTIL_DATE' && cfg.endDate && input.nextRunDate && isIsoDate(input.nextRunDate)) {
    if (cfg.endDate < input.nextRunDate) {
      errors.push({ field: 'config.endDate', code: 'END_BEFORE_START', message: 'endDate cannot precede nextRunDate' });
    }
  }
  if (input.frequency === 'CUSTOM_INTERVAL' && (!cfg.customIntervalDays || cfg.customIntervalDays < 1)) {
    errors.push({ field: 'config.customIntervalDays', code: 'INVALID_INTERVAL', message: 'customIntervalDays must be >= 1' });
  }
  if (cfg.weekdays && cfg.weekdays.some((d) => d < 0 || d > 6 || !Number.isInteger(d))) {
    errors.push({ field: 'config.weekdays', code: 'INVALID_WEEKDAYS', message: 'weekdays must contain integers 0..6' });
  }
  if (cfg.anchorDay !== undefined && (cfg.anchorDay < 1 || cfg.anchorDay > 31 || !Number.isInteger(cfg.anchorDay))) {
    errors.push({ field: 'config.anchorDay', code: 'INVALID_ANCHOR_DAY', message: 'anchorDay must be 1..31' });
  }
  if (cfg.nthWeek !== undefined && cfg.nthWeek !== -1 && (cfg.nthWeek < 1 || cfg.nthWeek > 5)) {
    errors.push({ field: 'config.nthWeek', code: 'INVALID_NTH_WEEK', message: 'nthWeek must be 1..5 or -1' });
  }
  if (cfg.retryPolicy) {
    if (cfg.retryPolicy.maxRetries < 0 || cfg.retryPolicy.maxRetries > 10) {
      errors.push({ field: 'config.retryPolicy.maxRetries', code: 'INVALID_RETRIES', message: 'maxRetries must be 0..10' });
    }
    if (cfg.retryPolicy.backoffMinutes < 1) {
      errors.push({ field: 'config.retryPolicy.backoffMinutes', code: 'INVALID_BACKOFF', message: 'backoffMinutes must be >= 1' });
    }
  }
  return errors;
}

export class RecurringEngine {
  private readonly db: DatabaseSync;

  constructor(db: DatabaseSync) {
    this.db = db;
    this.ensureSchema();
  }

  private ensureSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS recurring_run_history (
        id TEXT PRIMARY KEY,
        template_id TEXT NOT NULL,
        occurrence_date TEXT NOT NULL,
        scheduled_date TEXT NOT NULL,
        occurrence_index INTEGER NOT NULL,
        idempotency_key TEXT NOT NULL UNIQUE,
        status TEXT NOT NULL,
        retry_attempt INTEGER NOT NULL DEFAULT 0,
        resolved_payload_json TEXT NOT NULL,
        error_message TEXT NOT NULL DEFAULT '',
        executed_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS recurring_holidays (
        holiday_date TEXT PRIMARY KEY,
        label TEXT NOT NULL
      );
    `);
  }

  private unpackPayloadAndConfig(rawPayloadJson: string, frequency: RecurringFrequency, nextRunDate: string): {
    payload: unknown;
    config: ScheduleRuleConfig;
  } {
    const parsed = JSON.parse(rawPayloadJson || '{}') as Record<string, unknown>;
    const defaultCfg: ScheduleRuleConfig = {
      frequency,
      anchorDay: isIsoDate(nextRunDate) ? parseUtcDate(nextRunDate).getUTCDate() : 1,
      endRule: 'NEVER',
      holidayShift: 'NONE',
      skipWeekends: false,
      catchUpMode: 'ONCE',
      maxCatchUp: 12,
      fiscalStartMonth: 4,
      retryPolicy: { maxRetries: 2, backoffMinutes: 15 },
      status: 'ACTIVE',
      occurrencesCompleted: 0,
    };

    if (parsed && typeof parsed === 'object' && '__ruleConfig' in parsed) {
      const cfg = (parsed.__ruleConfig ?? {}) as Partial<ScheduleRuleConfig>;
      return {
        payload: parsed.__documentPayload ?? {},
        config: { ...defaultCfg, ...cfg, frequency },
      };
    }
    return { payload: parsed, config: defaultCfg };
  }

  private packPayloadAndConfig(payload: unknown, config: ScheduleRuleConfig): string {
    return JSON.stringify({
      __ruleConfig: config,
      __documentPayload: payload ?? {},
    });
  }

  public addHoliday(date: string, label: string): void {
    if (!isIsoDate(date)) throw new Error(`Invalid holiday date: ${date}`);
    this.db
      .prepare('INSERT OR REPLACE INTO recurring_holidays (holiday_date, label) VALUES (?, ?)')
      .run(date, label.trim());
  }

  public removeHoliday(date: string): void {
    this.db.prepare('DELETE FROM recurring_holidays WHERE holiday_date = ?').run(date);
  }

  public listHolidays(): HolidayRule[] {
    const rows = this.db.prepare('SELECT holiday_date, label FROM recurring_holidays ORDER BY holiday_date ASC').all() as Array<{
      holiday_date: string;
      label: string;
    }>;
    return rows.map((r) => ({ date: r.holiday_date, label: r.label }));
  }

  private getHolidaySet(): Set<string> {
    return new Set(this.listHolidays().map((h) => h.date));
  }

  public createSchedule(input: RecurringScheduleInput): { id: string } {
    const errors = validateScheduleSpec(input);
    if (errors.length > 0) {
      throw new Error(errors.map((e) => `${e.field}: ${e.message}`).join('; '));
    }

    const id = randomUUID();
    const anchorDay = input.config?.anchorDay ?? parseUtcDate(input.nextRunDate).getUTCDate();
    const fullConfig: ScheduleRuleConfig = {
      frequency: input.frequency,
      anchorDay,
      weekdays: input.config?.weekdays,
      nthWeek: input.config?.nthWeek,
      nthWeekday: input.config?.nthWeekday,
      customIntervalDays: input.config?.customIntervalDays,
      endRule: input.config?.endRule ?? 'NEVER',
      maxOccurrences: input.config?.maxOccurrences,
      endDate: input.config?.endDate,
      holidayShift: input.config?.holidayShift ?? 'NONE',
      skipWeekends: input.config?.skipWeekends ?? false,
      catchUpMode: input.config?.catchUpMode ?? 'ONCE',
      maxCatchUp: input.config?.maxCatchUp ?? 12,
      fiscalStartMonth: input.config?.fiscalStartMonth ?? 4,
      retryPolicy: input.config?.retryPolicy ?? { maxRetries: 2, backoffMinutes: 15 },
      status: 'ACTIVE',
      occurrencesCompleted: 0,
    };

    this.db
      .prepare('INSERT INTO recurring_templates (id, kind, name, frequency, next_run_date, payload_json, is_active, created_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?)')
      .run(
        id,
        input.kind,
        input.name.trim(),
        input.frequency,
        input.nextRunDate,
        this.packPayloadAndConfig(input.payload, fullConfig),
        new Date().toISOString(),
      );
    return { id };
  }

  public getSchedule(id: string): RecurringTemplateRecord | null {
    const row = this.db.prepare('SELECT * FROM recurring_templates WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    if (!row) return null;
    const freq = row.frequency as RecurringFrequency;
    const nextRunDate = String(row.next_run_date);
    const { payload, config } = this.unpackPayloadAndConfig(String(row.payload_json), freq, nextRunDate);
    const isActive = Number(row.is_active) === 1;
    const status = config.status ?? (isActive ? 'ACTIVE' : 'PAUSED');
    return {
      id: String(row.id),
      kind: row.kind as RecurringKind,
      name: String(row.name),
      frequency: freq,
      nextRunDate,
      payload,
      config,
      isActive,
      status,
      createdAt: String(row.created_at),
    };
  }

  public listSchedules(): RecurringTemplateRecord[] {
    const rows = this.db.prepare('SELECT id FROM recurring_templates ORDER BY next_run_date ASC').all() as Array<{ id: string }>;
    return rows.map((r) => this.getSchedule(r.id)).filter((x): x is RecurringTemplateRecord => x !== null);
  }

  public updateSchedule(id: string, patch: Partial<RecurringScheduleInput>): RecurringTemplateRecord {
    const existing = this.getSchedule(id);
    if (!existing) throw new Error('Recurring template not found');
    if (existing.status === 'CANCELLED') throw new Error('Cancelled schedule cannot be updated');

    const merged: RecurringScheduleInput = {
      kind: patch.kind ?? existing.kind,
      name: patch.name ?? existing.name,
      frequency: patch.frequency ?? existing.frequency,
      nextRunDate: patch.nextRunDate ?? existing.nextRunDate,
      payload: patch.payload !== undefined ? patch.payload : existing.payload,
      config: { ...existing.config, ...(patch.config ?? {}), frequency: patch.frequency ?? existing.frequency },
    };

    const errors = validateScheduleSpec(merged);
    if (errors.length > 0) {
      throw new Error(errors.map((e) => `${e.field}: ${e.message}`).join('; '));
    }

    const nextConfig: ScheduleRuleConfig = {
      ...existing.config,
      ...(patch.config ?? {}),
      frequency: merged.frequency,
    };

    this.db
      .prepare('UPDATE recurring_templates SET kind = ?, name = ?, frequency = ?, next_run_date = ?, payload_json = ? WHERE id = ?')
      .run(
        merged.kind,
        merged.name.trim(),
        merged.frequency,
        merged.nextRunDate,
        this.packPayloadAndConfig(merged.payload, nextConfig),
        id,
      );

    return this.getSchedule(id)!;
  }

  public setPaused(id: string, paused: boolean): void {
    const rec = this.getSchedule(id);
    if (!rec) throw new Error('Recurring template not found');
    if (rec.status === 'CANCELLED') throw new Error('Cannot pause/resume a cancelled schedule');
    const nextStatus: RecurringStatus = paused ? 'PAUSED' : 'ACTIVE';
    const nextConfig: ScheduleRuleConfig = { ...rec.config, status: nextStatus };
    this.db
      .prepare('UPDATE recurring_templates SET is_active = ?, payload_json = ? WHERE id = ?')
      .run(paused ? 0 : 1, this.packPayloadAndConfig(rec.payload, nextConfig), id);
  }

  public resume(id: string): void {
    this.setPaused(id, false);
  }

  public cancelSchedule(id: string): void {
    const rec = this.getSchedule(id);
    if (!rec) throw new Error('Recurring template not found');
    const nextConfig: ScheduleRuleConfig = { ...rec.config, status: 'CANCELLED' };
    this.db
      .prepare('UPDATE recurring_templates SET is_active = 0, payload_json = ? WHERE id = ?')
      .run(this.packPayloadAndConfig(rec.payload, nextConfig), id);
  }

  public listDue(asOfDate: string): Record<string, unknown>[] {
    return this.db
      .prepare('SELECT * FROM recurring_templates WHERE is_active = 1 AND next_run_date <= ? ORDER BY next_run_date ASC')
      .all(asOfDate) as Record<string, unknown>[];
  }

  private isEndReached(config: ScheduleRuleConfig, candidateDate: string, nextOccurrenceIndex: number): boolean {
    if (config.endRule === 'AFTER_COUNT' && config.maxOccurrences !== undefined) {
      if (nextOccurrenceIndex > config.maxOccurrences) return true;
    }
    if (config.endRule === 'UNTIL_DATE' && config.endDate) {
      if (candidateDate > config.endDate) return true;
    }
    return false;
  }

  public previewNextRuns(id: string, count: number = 12): Array<{
    occurrenceIndex: number;
    nominalDate: string;
    adjustedDate: string;
    idempotencyKey: string;
    resolvedPayload: unknown;
  }> {
    const rec = this.getSchedule(id);
    if (!rec) throw new Error('Recurring template not found');
    if (rec.status === 'CANCELLED' || rec.status === 'COMPLETED') return [];

    const holidays = this.getHolidaySet();
    const out: Array<{
      occurrenceIndex: number;
      nominalDate: string;
      adjustedDate: string;
      idempotencyKey: string;
      resolvedPayload: unknown;
    }> = [];

    let nominal = rec.nextRunDate;
    let occIdx = (rec.config.occurrencesCompleted ?? 0) + 1;
    const limit = Math.min(Math.max(1, count), 60);

    for (let i = 0; i < limit; i += 1) {
      if (this.isEndReached(rec.config, nominal, occIdx)) break;
      const adjusted = adjustForHolidayPolicy(
        nominal,
        rec.config.holidayShift ?? 'NONE',
        holidays,
        Boolean(rec.config.skipWeekends),
      );
      out.push({
        occurrenceIndex: occIdx,
        nominalDate: nominal,
        adjustedDate: adjusted,
        idempotencyKey: buildOccurrenceIdempotencyKey(rec.id, nominal),
        resolvedPayload: resolveSchedulePlaceholders(
          rec.payload,
          adjusted,
          occIdx,
          rec.config.fiscalStartMonth ?? 4,
        ),
      });
      nominal = computeNextRunDate(nominal, rec.frequency, rec.config);
      occIdx += 1;
    }
    return out;
  }

  public advanceSchedule(id: string): { nextRunDate: string } {
    const rec = this.getSchedule(id);
    if (!rec) throw new Error('Recurring template not found');
    const nextRunDate = computeNextRunDate(rec.nextRunDate, rec.frequency, rec.config);
    const nextCompleted = (rec.config.occurrencesCompleted ?? 0) + 1;
    const completed = this.isEndReached(rec.config, nextRunDate, nextCompleted + 1);
    const nextConfig: ScheduleRuleConfig = {
      ...rec.config,
      occurrencesCompleted: nextCompleted,
      status: completed ? 'COMPLETED' : rec.config.status,
    };

    this.db
      .prepare('UPDATE recurring_templates SET next_run_date = ?, is_active = ?, payload_json = ? WHERE id = ?')
      .run(nextRunDate, completed ? 0 : rec.isActive ? 1 : 0, this.packPayloadAndConfig(rec.payload, nextConfig), id);
    return { nextRunDate };
  }

  public executeOccurrence(
    id: string,
    asOfDate?: string,
    handler?: (resolvedPayload: unknown, run: { occurrenceDate: string; idempotencyKey: string }) => void,
  ): { runs: RecurringRunRecord[]; nextRunDate: string; status: RecurringStatus } {
    const rec = this.getSchedule(id);
    if (!rec) throw new Error('Recurring template not found');
    if (rec.status !== 'ACTIVE') {
      throw new Error(`Schedule ${rec.name} is ${rec.status} and cannot run`);
    }

    const effectiveAsOf = asOfDate ?? rec.nextRunDate;
    const holidays = this.getHolidaySet();
    const mode = rec.config.catchUpMode ?? 'ONCE';
    const maxCatchUp = mode === 'ALL_WITH_CAP' ? Math.max(1, rec.config.maxCatchUp ?? 12) : 1;

    const runs: RecurringRunRecord[] = [];
    let currentNominal = rec.nextRunDate;
    let completedCount = rec.config.occurrencesCompleted ?? 0;

    if (mode === 'NONE' && currentNominal < effectiveAsOf) {
      while (currentNominal < effectiveAsOf && !this.isEndReached(rec.config, currentNominal, completedCount + 1)) {
        const key = buildOccurrenceIdempotencyKey(rec.id, currentNominal);
        this.recordRun({
          templateId: rec.id,
          occurrenceDate: currentNominal,
          scheduledDate: currentNominal,
          occurrenceIndex: completedCount + 1,
          idempotencyKey: key,
          status: 'SKIPPED',
          retryAttempt: 0,
          resolvedPayload: {},
          errorMessage: 'Skipped missed run under catchUpMode=NONE',
        });
        currentNominal = computeNextRunDate(currentNominal, rec.frequency, rec.config);
        completedCount += 1;
      }
    }

    for (let step = 0; step < maxCatchUp; step += 1) {
      if (currentNominal > effectiveAsOf) break;
      const occIndex = completedCount + 1;
      if (this.isEndReached(rec.config, currentNominal, occIndex)) break;

      const key = buildOccurrenceIdempotencyKey(rec.id, currentNominal);
      const existingRun = this.getRunByIdempotencyKey(key);
      if (existingRun) {
        runs.push(existingRun);
        currentNominal = computeNextRunDate(currentNominal, rec.frequency, rec.config);
        completedCount += 1;
        continue;
      }

      const adjusted = adjustForHolidayPolicy(
        currentNominal,
        rec.config.holidayShift ?? 'NONE',
        holidays,
        Boolean(rec.config.skipWeekends),
      );
      const resolved = resolveSchedulePlaceholders(
        rec.payload,
        adjusted,
        occIndex,
        rec.config.fiscalStartMonth ?? 4,
      );

      let runStatus: 'SUCCESS' | 'FAILED' = 'SUCCESS';
      let errMsg = '';
      let attemptsUsed = 0;
      const maxRetries = rec.config.retryPolicy?.maxRetries ?? 0;

      for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
        attemptsUsed = attempt;
        try {
          handler?.(resolved, { occurrenceDate: adjusted, idempotencyKey: key });
          runStatus = 'SUCCESS';
          errMsg = '';
          break;
        } catch (err) {
          runStatus = 'FAILED';
          errMsg = err instanceof Error ? err.message : 'Execution error';
        }
      }

      const recorded = this.recordRun({
        templateId: rec.id,
        occurrenceDate: adjusted,
        scheduledDate: currentNominal,
        occurrenceIndex: occIndex,
        idempotencyKey: key,
        status: runStatus,
        retryAttempt: attemptsUsed,
        resolvedPayload: resolved,
        errorMessage: errMsg,
      });
      runs.push(recorded);

      if (runStatus === 'FAILED') {
        break;
      }

      currentNominal = computeNextRunDate(currentNominal, rec.frequency, rec.config);
      completedCount += 1;

      if (mode === 'ONCE') {
        if (currentNominal < effectiveAsOf) {
          while (currentNominal < effectiveAsOf && !this.isEndReached(rec.config, currentNominal, completedCount + 1)) {
            currentNominal = computeNextRunDate(currentNominal, rec.frequency, rec.config);
            completedCount += 1;
          }
        }
        break;
      }
    }

    const done = this.isEndReached(rec.config, currentNominal, completedCount + 1);
    const finalStatus: RecurringStatus = done ? 'COMPLETED' : 'ACTIVE';
    const nextCfg: ScheduleRuleConfig = {
      ...rec.config,
      occurrencesCompleted: completedCount,
      status: finalStatus,
    };

    this.db
      .prepare('UPDATE recurring_templates SET next_run_date = ?, is_active = ?, payload_json = ? WHERE id = ?')
      .run(currentNominal, finalStatus === 'ACTIVE' ? 1 : 0, this.packPayloadAndConfig(rec.payload, nextCfg), rec.id);

    return { runs, nextRunDate: currentNominal, status: finalStatus };
  }

  private getRunByIdempotencyKey(key: string): RecurringRunRecord | null {
    const r = this.db.prepare('SELECT * FROM recurring_run_history WHERE idempotency_key = ?').get(key) as
      | Record<string, unknown>
      | undefined;
    return r ? this.mapRunRow(r) : null;
  }

  private recordRun(params: {
    templateId: string;
    occurrenceDate: string;
    scheduledDate: string;
    occurrenceIndex: number;
    idempotencyKey: string;
    status: 'SUCCESS' | 'FAILED' | 'SKIPPED';
    retryAttempt: number;
    resolvedPayload: unknown;
    errorMessage: string;
  }): RecurringRunRecord {
    const existing = this.getRunByIdempotencyKey(params.idempotencyKey);
    if (existing) return existing;

    const id = randomUUID();
    const executedAt = new Date().toISOString();
    const payloadJson = JSON.stringify(params.resolvedPayload ?? {});

    this.db
      .prepare(
        `INSERT INTO recurring_run_history (
          id, template_id, occurrence_date, scheduled_date, occurrence_index,
          idempotency_key, status, retry_attempt, resolved_payload_json, error_message, executed_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        params.templateId,
        params.occurrenceDate,
        params.scheduledDate,
        params.occurrenceIndex,
        params.idempotencyKey,
        params.status,
        params.retryAttempt,
        payloadJson,
        params.errorMessage,
        executedAt,
      );

    return {
      id,
      templateId: params.templateId,
      occurrenceDate: params.occurrenceDate,
      scheduledDate: params.scheduledDate,
      occurrenceIndex: params.occurrenceIndex,
      idempotencyKey: params.idempotencyKey,
      status: params.status,
      retryAttempt: params.retryAttempt,
      resolvedPayloadJson: payloadJson,
      errorMessage: params.errorMessage,
      executedAt,
    };
  }

  private mapRunRow(r: Record<string, unknown>): RecurringRunRecord {
    return {
      id: String(r.id),
      templateId: String(r.template_id),
      occurrenceDate: String(r.occurrence_date),
      scheduledDate: String(r.scheduled_date),
      occurrenceIndex: Number(r.occurrence_index),
      idempotencyKey: String(r.idempotency_key),
      status: r.status as 'SUCCESS' | 'FAILED' | 'SKIPPED',
      retryAttempt: Number(r.retry_attempt),
      resolvedPayloadJson: String(r.resolved_payload_json),
      errorMessage: String(r.error_message),
      executedAt: String(r.executed_at),
    };
  }

  public getRunHistory(templateId?: string, limit: number = 50): RecurringRunRecord[] {
    const safeLimit = Math.min(Math.max(1, limit), 500);
    const rows = templateId
      ? (this.db
          .prepare('SELECT * FROM recurring_run_history WHERE template_id = ? ORDER BY executed_at DESC LIMIT ?')
          .all(templateId, safeLimit) as Record<string, unknown>[])
      : (this.db
          .prepare('SELECT * FROM recurring_run_history ORDER BY executed_at DESC LIMIT ?')
          .all(safeLimit) as Record<string, unknown>[]);
    return rows.map((r) => this.mapRunRow(r));
  }

  public computeRetryDelayMinutes(policy: RetryPolicy, attemptNumber: number): number {
    const exponent = Math.max(0, attemptNumber - 1);
    return policy.backoffMinutes * Math.pow(2, exponent);
  }
}

export async function registerRecurringRoutes(
  req: IncomingMessage,
  res: ServerResponse,
  method: string,
  pathname: string,
  readJsonBody: <T>(r: IncomingMessage) => Promise<T>,
  sendJson: (r: ServerResponse, status: number, payload: unknown) => void,
  db: DatabaseSync,
): Promise<boolean> {
  if (!pathname.startsWith('/api/recurring/')) return false;
  const eng = new RecurringEngine(db);

  if (method === 'GET' && pathname === '/api/recurring/list') {
    sendJson(res, 200, { templates: eng.listSchedules() });
    return true;
  }
  if (method === 'POST' && pathname === '/api/recurring/create') {
    const body = await readJsonBody<RecurringScheduleInput>(req);
    sendJson(res, 201, eng.createSchedule(body));
    return true;
  }
  if (method === 'PUT' && pathname === '/api/recurring/update') {
    const body = await readJsonBody<{ id: string } & Partial<RecurringScheduleInput>>(req);
    sendJson(res, 200, { template: eng.updateSchedule(body.id, body) });
    return true;
  }
  if (method === 'POST' && pathname === '/api/recurring/pause') {
    const body = await readJsonBody<{ id: string; paused?: boolean }>(req);
    eng.setPaused(body.id, body.paused ?? true);
    sendJson(res, 200, { ok: true });
    return true;
  }
  if (method === 'POST' && pathname === '/api/recurring/resume') {
    const body = await readJsonBody<{ id: string }>(req);
    eng.resume(body.id);
    sendJson(res, 200, { ok: true });
    return true;
  }
  if (method === 'POST' && pathname === '/api/recurring/cancel') {
    const body = await readJsonBody<{ id: string }>(req);
    eng.cancelSchedule(body.id);
    sendJson(res, 200, { ok: true });
    return true;
  }
  if (method === 'POST' && pathname === '/api/recurring/run-now') {
    const body = await readJsonBody<{ id: string; asOfDate?: string }>(req);
    sendJson(res, 200, eng.executeOccurrence(body.id, body.asOfDate));
    return true;
  }
  if (method === 'POST' && pathname === '/api/recurring/advance') {
    const body = await readJsonBody<{ id: string }>(req);
    sendJson(res, 200, eng.advanceSchedule(body.id));
    return true;
  }
  if (method === 'GET' && pathname.startsWith('/api/recurring/preview/')) {
    const id = decodeURIComponent(pathname.slice('/api/recurring/preview/'.length));
    sendJson(res, 200, { runs: eng.previewNextRuns(id, 12) });
    return true;
  }
  if (method === 'GET' && pathname === '/api/recurring/history') {
    sendJson(res, 200, { history: eng.getRunHistory(undefined, 100) });
    return true;
  }
  if (method === 'GET' && pathname.startsWith('/api/recurring/history/')) {
    const id = decodeURIComponent(pathname.slice('/api/recurring/history/'.length));
    sendJson(res, 200, { history: eng.getRunHistory(id, 100) });
    return true;
  }
  return false;
}
