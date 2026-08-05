import { Injectable, NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { createId } from '@paralleldrive/cuid2';
import { REQUEST_ID_HEADER } from '@gym-erp/shared';
import { RequestContextService } from './request-context.service';

/**
 * Opens an async context for every request and stamps it with a trace id.
 *
 * The trace id is returned on the response and included in every log line and
 * error body, so a user's screenshot can be tied to a specific log entry.
 */
@Injectable()
export class RequestContextMiddleware implements NestMiddleware {
  constructor(private readonly context: RequestContextService) {}

  use(req: Request, res: Response, next: NextFunction): void {
    const requestId = createId().slice(0, 16);
    res.setHeader(REQUEST_ID_HEADER, requestId);

    this.context.run(
      {
        requestId,
        ip: extractIp(req),
        userAgent: truncate(req.headers['user-agent'], 255),
      },
      () => next(),
    );
  }
}

function extractIp(req: Request): string | undefined {
  // Behind cPanel/LiteSpeed the real client address arrives in X-Forwarded-For.
  // `trust proxy` is enabled in main.ts, so req.ip already honours it.
  return truncate(req.ip ?? req.socket.remoteAddress ?? undefined, 64);
}

function truncate(value: unknown, max: number): string | undefined {
  if (typeof value !== 'string' || value.length === 0) return undefined;
  return value.length > max ? value.slice(0, max) : value;
}
