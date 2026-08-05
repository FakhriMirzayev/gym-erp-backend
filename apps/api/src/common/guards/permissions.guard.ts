import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ErrorCode, hasPermission, type Permission } from '@gym-erp/shared';
import { AppException } from '../errors/app.exception';
import { PERMISSIONS_KEY } from '../decorators/permissions.decorator';
import type { AuthenticatedRequest } from '../decorators/current-user.decorator';

/**
 * Enforces @RequirePermissions on the server.
 *
 * The frontend hides what a user cannot do, but hiding is presentation. This
 * is the enforcement point, and it is the only one that counts.
 */
@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(ctx: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<Permission[] | undefined>(
      PERMISSIONS_KEY,
      [ctx.getHandler(), ctx.getClass()],
    );

    if (!required || required.length === 0) return true;

    const request = ctx.switchToHttp().getRequest<AuthenticatedRequest>();
    const grants = request.user?.permissions ?? [];

    const missing = required.filter((p) => !hasPermission(grants, p));
    if (missing.length > 0) {
      throw AppException.forbidden(
        ErrorCode.MISSING_PERMISSION,
        'Missing required permission',
        missing.map((p) => ({ code: 'MISSING_PERMISSION', message: p })),
      );
    }

    return true;
  }
}
