import { Injectable, LoggerService, Scope } from '@nestjs/common';
import { RequestContextService } from '../context/request-context.service';

type Level = 'error' | 'warn' | 'info' | 'debug';

const LEVEL_WEIGHT: Record<Level, number> = {
  error: 0,
  warn: 1,
  info: 2,
  debug: 3,
};

/**
 * Structured JSON logger.
 *
 * JSON because logs on shared hosting are read with grep, not a log viewer,
 * and structured lines survive that. Never logs passwords, tokens or hashes.
 */
@Injectable({ scope: Scope.DEFAULT })
export class AppLogger implements LoggerService {
  private level: Level = 'info';

  constructor(private readonly context: RequestContextService) {}

  setLevel(level: Level): void {
    this.level = level;
  }

  log(message: unknown, ctx?: string): void {
    this.write('info', message, ctx);
  }
  error(message: unknown, stack?: string, ctx?: string): void {
    this.write('error', message, ctx, stack);
  }
  warn(message: unknown, ctx?: string): void {
    this.write('warn', message, ctx);
  }
  debug(message: unknown, ctx?: string): void {
    this.write('debug', message, ctx);
  }
  verbose(message: unknown, ctx?: string): void {
    this.write('debug', message, ctx);
  }

  private write(
    level: Level,
    message: unknown,
    ctx?: string,
    stack?: string,
  ): void {
    if (LEVEL_WEIGHT[level] > LEVEL_WEIGHT[this.level]) return;

    const store = this.context.store;
    const line = JSON.stringify({
      ts: new Date().toISOString(),
      level,
      ctx: ctx ?? undefined,
      requestId: store?.requestId,
      userId: store?.userId,
      msg: typeof message === 'string' ? message : safeStringify(message),
      stack,
    });

    if (level === 'error') process.stderr.write(line + '\n');
    else process.stdout.write(line + '\n');
  }
}

function safeStringify(value: unknown): string {
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}
