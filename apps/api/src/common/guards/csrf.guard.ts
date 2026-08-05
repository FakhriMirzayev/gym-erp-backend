import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { CSRF_HEADER, CSRF_HEADER_VALUE, ErrorCode } from '@gym-erp/shared';
import { AppException } from '../errors/app.exception';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * CSRF protection for cookie-authenticated, state-changing requests.
 *
 * Two layers, either of which would mostly do on its own:
 *   1. The session cookie is SameSite=Lax, so it is not attached to
 *      cross-site POSTs at all.
 *   2. A custom header is required. A browser will not add one to a
 *      cross-origin HTML form submission, and a cross-origin fetch that tries
 *      to is stopped by the CORS preflight.
 */
@Injectable()
export class CsrfGuard implements CanActivate {
  canActivate(ctx: ExecutionContext): boolean {
    const request = ctx.switchToHttp().getRequest<Request>();
    if (SAFE_METHODS.has(request.method)) return true;

    // Public endpoints are NOT exempt: login is public but sets a cookie, so
    // it is exactly the kind of request this guard exists to protect.
    const header = request.headers[CSRF_HEADER];
    if (header !== CSRF_HEADER_VALUE) {
      throw AppException.forbidden(
        ErrorCode.CSRF_CHECK_FAILED,
        `Missing or invalid ${CSRF_HEADER} header`,
      );
    }

    return true;
  }
}
