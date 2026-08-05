import {
  CanActivate,
  ExecutionContext,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ErrorCode } from '@gym-erp/shared';
import { AppException } from '../errors/app.exception';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import type { AuthenticatedRequest } from '../decorators/current-user.decorator';
import { AppConfigService } from '../../core/config/app-config.service';
import { RequestContextService } from '../../core/context/request-context.service';
import { SessionService } from '../../modules/auth/session.service';

/**
 * Global authentication guard.
 *
 * Registered application-wide, so every endpoint requires a session unless it
 * is explicitly marked @Public(). Defaulting to closed means a new controller
 * cannot ship accidentally unprotected.
 *
 * Also the single place where tenant identity enters the request context - and
 * it comes from the stored session, never from anything the client sent.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly sessions: SessionService,
    private readonly config: AppConfigService,
    private readonly context: RequestContextService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      ctx.getHandler(),
      ctx.getClass(),
    ]);
    if (isPublic) return true;

    const request = ctx.switchToHttp().getRequest<AuthenticatedRequest>();
    const token = request.cookies?.[this.config.sessionCookieName];

    if (typeof token !== 'string' || token.length === 0) {
      throw AppException.unauthorized(
        ErrorCode.UNAUTHENTICATED,
        'Authentication required',
      );
    }

    const resolved = await this.sessions.resolve(token);
    request.user = resolved;

    this.context.patch({
      tenantId: resolved.tenantId,
      userId: resolved.id,
      permissions: resolved.permissions,
    });

    return true;
  }
}
