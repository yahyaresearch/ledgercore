import { appendFileSync, existsSync, mkdirSync, renameSync, statSync } from 'node:fs';
import { dirname } from 'node:path';

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface LogEntry {
  timestamp: string;
  level: LogLevel;
  message: string;
  requestId?: string;
  userId?: string;
  meta?: Record<string, unknown>;
}

const LEVEL_RANK: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

/**
 * Structured JSON logger with size-based file rotation.
 * Keeps logs machine-parseable without pulling in external logging packages.
 */
export class StructuredLogger {
  private readonly minLevel: LogLevel;
  private readonly filePath: string | null;
  private readonly maxBytes: number;

  constructor(options: { minLevel?: LogLevel; filePath?: string | null; maxBytes?: number } = {}) {
    this.minLevel = options.minLevel ?? (process.env.LOG_LEVEL as LogLevel) ?? 'info';
    this.filePath = options.filePath ?? null;
    this.maxBytes = options.maxBytes ?? 5 * 1024 * 1024;
    if (this.filePath) {
      mkdirSync(dirname(this.filePath), { recursive: true });
    }
  }

  public log(
    level: LogLevel,
    message: string,
    context: { requestId?: string; userId?: string; meta?: Record<string, unknown> } = {},
  ): void {
    if (LEVEL_RANK[level] < LEVEL_RANK[this.minLevel]) {
      return;
    }

    const entry: LogEntry = {
      timestamp: new Date().toISOString(),
      level,
      message,
      ...(context.requestId ? { requestId: context.requestId } : {}),
      ...(context.userId ? { userId: context.userId } : {}),
      ...(context.meta ? { meta: context.meta } : {}),
    };

    const line = JSON.stringify(entry) + '\n';
    if (this.filePath) {
      this.rotateIfNeeded();
      appendFileSync(this.filePath, line, 'utf8');
    } else if (level === 'error') {
      process.stderr.write(line);
    }
  }

  public info(message: string, context?: { requestId?: string; userId?: string; meta?: Record<string, unknown> }): void {
    this.log('info', message, context);
  }

  public warn(message: string, context?: { requestId?: string; userId?: string; meta?: Record<string, unknown> }): void {
    this.log('warn', message, context);
  }

  public error(message: string, context?: { requestId?: string; userId?: string; meta?: Record<string, unknown> }): void {
    this.log('error', message, context);
  }

  private rotateIfNeeded(): void {
    if (!this.filePath || !existsSync(this.filePath)) {
      return;
    }
    const size = statSync(this.filePath).size;
    if (size >= this.maxBytes) {
      const rotated = `${this.filePath}.${Date.now()}.bak`;
      renameSync(this.filePath, rotated);
    }
  }
}

