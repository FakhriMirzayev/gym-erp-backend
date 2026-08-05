import { Inject, Injectable } from '@nestjs/common';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { createId } from '@paralleldrive/cuid2';
import { ErrorCode, TenantStatus, UserStatus } from '@gym-erp/shared';
import { PRISMA, type ExtendedPrismaClient } from '../../core/prisma/prisma.provider';
import { AppConfigService } from '../../core/config/app-config.service';
import { RequestContextService } from '../../core/context/request-context.service';
import { AppException } from '../../common/errors/app.exception';
import type { CurrentUserPayload } from '../../common/decorators/current-user.decorator';
import { SettingsService } from '../settings/settings.service';

/**
 * Opaque, database-backed sessions.
 *
 * Chosen over JWT deliberately. For a single-deployment admin panel a JWT buys
 * nothing and costs real capability: it cannot be revoked before it expires,
 * so "disable this user now" and "log out all devices" become approximations.
 * A random token hashed at rest gives instant revocation, a listable session
 * history, and materially simpler code.
 */
@Injectable()
export class SessionService {
  private static readonly TOKEN_BYTES = 32; // 256 bits
  private static readonly LAST_SEEN_THROTTLE_MS = 60_000;

  constructor(
    @Inject(PRISMA) private readonly prisma: ExtendedPrismaClient,
    private readonly config: AppConfigService,
    private readonly context: RequestContextService,
    private readonly settings: SettingsService,
  ) {}

  /** Returns the raw token, which is stored only in the user's cookie. */
  async issue(params: {
    userId: string;
    tenantId: string;
  }): Promise<{ token: string; sessionId: string; expiresAt: Date }> {
    const token = randomBytes(SessionService.TOKEN_BYTES).toString('base64url');
    const now = new Date();
    const expiresAt = new Date(now.getTime() + this.config.sessionTtlMs);
    const store = this.context.store;
    const sessionId = createId();

    await this.prisma.session.create({
      data: {
        id: sessionId,
        tenantId: params.tenantId,
        userId: params.userId,
        tokenHash: hashToken(token),
        expiresAt,
        lastSeenAt: now,
        ip: store?.ip ?? null,
        userAgent: store?.userAgent ?? null,
      },
    });

    return { token, sessionId, expiresAt };
  }

  /**
   * Validates a raw token and returns the authenticated principal.
   *
   * Runs as system context: the tenant is not known until the session is
   * resolved, so it cannot be used to scope the lookup that resolves it.
   * Safe because the lookup key is a 256-bit unique token hash.
   */
  async resolve(token: string): Promise<CurrentUserPayload> {
    const tokenHash = hashToken(token);

    const session = await this.context.runAsSystem(
      this.context.requestId,
      () =>
        this.prisma.session.findUnique({
          where: { tokenHash },
          include: {
            user: { include: { role: true, tenant: true } },
          },
        }),
    );

    if (!session) {
      throw AppException.unauthorized(
        ErrorCode.UNAUTHENTICATED,
        'Session not found',
      );
    }

    const now = new Date();

    if (session.revokedAt || session.expiresAt <= now) {
      throw AppException.unauthorized(
        ErrorCode.SESSION_EXPIRED,
        'Session is no longer valid',
      );
    }

    // Tenant stated explicitly: this runs before a tenant context exists.
    const idleTimeoutMinutes = await this.settings.getNumber(
      'session.idleTimeoutMinutes',
      session.tenantId,
    );
    const idleDeadline = new Date(
      session.lastSeenAt.getTime() + idleTimeoutMinutes * 60_000,
    );

    if (idleDeadline <= now) {
      await this.revokeById(session.id, 'IDLE_TIMEOUT');
      throw AppException.unauthorized(
        ErrorCode.SESSION_EXPIRED,
        'Session expired through inactivity',
      );
    }

    const { user } = session;

    if (user.deletedAt || user.status !== UserStatus.ACTIVE) {
      await this.revokeById(session.id, 'USER_INACTIVE');
      throw AppException.unauthorized(
        ErrorCode.ACCOUNT_DISABLED,
        'Account is not active',
      );
    }

    if (user.tenant.status !== TenantStatus.ACTIVE) {
      throw AppException.forbidden(
        ErrorCode.TENANT_SUSPENDED,
        'Tenant is suspended',
      );
    }

    // Sliding expiry, throttled so a busy session does not write on every request.
    if (
      now.getTime() - session.lastSeenAt.getTime() >
      SessionService.LAST_SEEN_THROTTLE_MS
    ) {
      await this.context.runAsSystem(this.context.requestId, () =>
        this.prisma.session.update({
          where: { id: session.id },
          data: { lastSeenAt: now },
        }),
      );
    }

    return {
      id: user.id,
      tenantId: user.tenantId,
      username: user.username,
      fullName: user.fullName,
      roleId: user.roleId,
      roleKey: user.role.key,
      roleName: user.role.name,
      permissions: toPermissionArray(user.role.permissions),
      mustChangePassword: user.mustChangePassword,
      sessionId: session.id,
    };
  }

  async revokeById(sessionId: string, reason: string): Promise<void> {
    await this.context.runAsSystem(this.context.requestId, () =>
      this.prisma.session.updateMany({
        where: { id: sessionId, revokedAt: null },
        data: { revokedAt: new Date(), revokedReason: reason.slice(0, 64) },
      }),
    );
  }

  async revokeAllForUser(
    userId: string,
    reason: string,
    exceptSessionId?: string,
  ): Promise<number> {
    const result = await this.prisma.session.updateMany({
      where: {
        userId,
        revokedAt: null,
        ...(exceptSessionId ? { id: { not: exceptSessionId } } : {}),
      },
      data: { revokedAt: new Date(), revokedReason: reason.slice(0, 64) },
    });
    return result.count;
  }

  async listForUser(userId: string) {
    return this.prisma.session.findMany({
      where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { lastSeenAt: 'desc' },
      select: {
        id: true,
        ip: true,
        userAgent: true,
        createdAt: true,
        lastSeenAt: true,
        expiresAt: true,
      },
    });
  }
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/** Constant-time comparison helper, kept here for use by future token checks. */
export function safeCompare(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

function toPermissionArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((v): v is string => typeof v === 'string');
}
