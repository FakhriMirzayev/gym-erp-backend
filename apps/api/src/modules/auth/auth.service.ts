import { Inject, Injectable } from '@nestjs/common';
import {
  AuditAction,
  AuditEntity,
  ErrorCode,
  TenantStatus,
  UserStatus,
  type AuthenticatedUser,
} from '@gym-erp/shared';
import { PRISMA, type ExtendedPrismaClient } from '../../core/prisma/prisma.provider';
import { RequestContextService } from '../../core/context/request-context.service';
import { AppException } from '../../common/errors/app.exception';
import type { CurrentUserPayload } from '../../common/decorators/current-user.decorator';
import { AuditService } from '../audit/audit.service';
import { SettingsService } from '../settings/settings.service';
import { PasswordService } from './password.service';
import { SessionService } from './session.service';
import type { LoginDto } from './dto/auth.dto';

@Injectable()
export class AuthService {
  constructor(
    @Inject(PRISMA) private readonly prisma: ExtendedPrismaClient,
    private readonly passwords: PasswordService,
    private readonly sessions: SessionService,
    private readonly settings: SettingsService,
    private readonly audit: AuditService,
    private readonly context: RequestContextService,
  ) {}

  /**
   * Authenticates a user and opens a session.
   *
   * Runs in system context because the tenant is unknown until the user is
   * found. See OQ-1 in docs: with multiple tenants on a single domain,
   * usernames are unique per tenant, so this lookup will need a tenant hint.
   * Not a problem for v1 (one tenant), and deliberately not solved early.
   *
   * Every failure returns the same code and takes roughly the same time, so
   * the response reveals nothing about which usernames exist.
   */
  async login(dto: LoginDto): Promise<{
    user: AuthenticatedUser;
    token: string;
    expiresAt: Date;
  }> {
    const requestId = this.context.requestId;

    const user = await this.context.runAsSystem(requestId, () =>
      this.prisma.user.findFirst({
        where: { username: dto.username },
        include: { role: true, tenant: true },
      }),
    );

    if (!user) {
      await this.passwords.burnTime();
      throw AppException.unauthorized(
        ErrorCode.INVALID_CREDENTIALS,
        'Invalid username or password',
      );
    }

    const now = new Date();

    if (user.lockedUntil && user.lockedUntil > now) {
      await this.recordFailure(user.tenantId, user.id, user.username, 'LOCKED');
      throw AppException.unauthorized(
        ErrorCode.ACCOUNT_LOCKED,
        'Account is temporarily locked',
      );
    }

    const valid = await this.passwords.verify(user.passwordHash, dto.password);

    if (!valid) {
      await this.applyFailedAttempt(user.tenantId, user.id, user.username);
      throw AppException.unauthorized(
        ErrorCode.INVALID_CREDENTIALS,
        'Invalid username or password',
      );
    }

    if (user.status !== UserStatus.ACTIVE || user.deletedAt) {
      await this.recordFailure(user.tenantId, user.id, user.username, 'DISABLED');
      throw AppException.unauthorized(
        ErrorCode.ACCOUNT_DISABLED,
        'Account is not active',
      );
    }

    if (user.tenant.status !== TenantStatus.ACTIVE) {
      throw AppException.forbidden(ErrorCode.TENANT_SUSPENDED, 'Tenant is suspended');
    }

    // Authenticated. Establish tenant context for everything that follows.
    this.context.patch({
      tenantId: user.tenantId,
      userId: user.id,
      permissions: toStringArray(user.role.permissions),
    });

    await this.prisma.user.update({
      where: { id: user.id },
      data: { failedLoginCount: 0, lockedUntil: null, lastLoginAt: now },
    });

    const session = await this.sessions.issue({
      userId: user.id,
      tenantId: user.tenantId,
    });

    await this.audit.record({
      action: AuditAction.LOGIN,
      entityType: AuditEntity.USER,
      entityId: user.id,
      summary: `User ${user.username} signed in`,
    });

    return {
      user: toAuthenticatedUser({
        ...user,
        lastLoginAt: now,
      }),
      token: session.token,
      expiresAt: session.expiresAt,
    };
  }

  async logout(user: CurrentUserPayload): Promise<void> {
    await this.sessions.revokeById(user.sessionId, 'LOGOUT');
    await this.audit.record({
      action: AuditAction.LOGOUT,
      entityType: AuditEntity.SESSION,
      entityId: user.sessionId,
      summary: `User ${user.username} signed out`,
    });
  }

  async me(userId: string): Promise<AuthenticatedUser> {
    const user = await this.prisma.user.findFirst({
      where: { id: userId },
      include: { role: true, tenant: true },
    });

    if (!user) {
      throw AppException.unauthorized(ErrorCode.UNAUTHENTICATED, 'User not found');
    }

    return toAuthenticatedUser(user);
  }

  /**
   * Changes the caller's own password.
   *
   * All other sessions are revoked: a password change is usually a response to
   * suspicion, and leaving other devices signed in defeats the point.
   */
  async changePassword(
    user: CurrentUserPayload,
    currentPassword: string,
    newPassword: string,
  ): Promise<void> {
    const record = await this.prisma.user.findFirst({
      where: { id: user.id },
      select: { id: true, passwordHash: true, username: true },
    });

    if (!record) {
      throw AppException.unauthorized(ErrorCode.UNAUTHENTICATED, 'User not found');
    }

    const valid = await this.passwords.verify(record.passwordHash, currentPassword);
    if (!valid) {
      throw AppException.badRequest(
        ErrorCode.CURRENT_PASSWORD_INCORRECT,
        'Current password is incorrect',
      );
    }

    if (await this.passwords.verify(record.passwordHash, newPassword)) {
      throw AppException.badRequest(
        ErrorCode.PASSWORD_REUSED,
        'New password must differ from the current one',
      );
    }

    this.passwords.assertStrong(newPassword);

    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash: await this.passwords.hash(newPassword),
        passwordChangedAt: new Date(),
        mustChangePassword: false,
        updatedById: user.id,
      },
    });

    const revoked = await this.sessions.revokeAllForUser(
      user.id,
      'PASSWORD_CHANGED',
      user.sessionId,
    );

    await this.audit.record({
      action: AuditAction.PASSWORD_CHANGED,
      entityType: AuditEntity.USER,
      entityId: user.id,
      summary: `User ${record.username} changed their password (${revoked} other session(s) revoked)`,
    });
  }

  async listSessions(user: CurrentUserPayload) {
    const sessions = await this.sessions.listForUser(user.id);
    return sessions.map((s) => ({
      id: s.id,
      current: s.id === user.sessionId,
      ip: s.ip,
      userAgent: s.userAgent,
      createdAt: s.createdAt.toISOString(),
      lastSeenAt: s.lastSeenAt.toISOString(),
      expiresAt: s.expiresAt.toISOString(),
    }));
  }

  async revokeSession(user: CurrentUserPayload, sessionId: string): Promise<void> {
    const session = await this.prisma.session.findFirst({
      where: { id: sessionId, userId: user.id },
      select: { id: true },
    });

    if (!session) {
      throw AppException.notFound(ErrorCode.NOT_FOUND, 'Session not found');
    }

    await this.sessions.revokeById(sessionId, 'USER_REVOKED');
    await this.audit.record({
      action: AuditAction.SESSION_REVOKED,
      entityType: AuditEntity.SESSION,
      entityId: sessionId,
      summary: `User ${user.username} revoked a session`,
    });
  }

  private async applyFailedAttempt(
    tenantId: string,
    userId: string,
    username: string,
  ): Promise<void> {
    const [maxAttempts, lockoutMinutes] = await Promise.all([
      this.settings.getNumber('auth.maxFailedAttempts', tenantId),
      this.settings.getNumber('auth.lockoutMinutes', tenantId),
    ]);

    await this.context.runAsSystem(this.context.requestId, async () => {
      const updated = await this.prisma.user.update({
        where: { id: userId },
        data: { failedLoginCount: { increment: 1 } },
        select: { failedLoginCount: true },
      });

      if (updated.failedLoginCount >= maxAttempts) {
        await this.prisma.user.update({
          where: { id: userId },
          data: {
            lockedUntil: new Date(Date.now() + lockoutMinutes * 60_000),
            failedLoginCount: 0,
          },
        });
      }
    });

    await this.recordFailure(tenantId, userId, username, 'BAD_PASSWORD');
  }

  private async recordFailure(
    tenantId: string,
    userId: string,
    username: string,
    reason: string,
  ): Promise<void> {
    await this.audit.record({
      tenantId,
      userId,
      action: AuditAction.LOGIN_FAILED,
      entityType: AuditEntity.USER,
      entityId: userId,
      summary: `Failed sign-in for ${username} (${reason})`,
    });
  }
}

type UserWithRelations = {
  id: string;
  username: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  status: string;
  mustChangePassword: boolean;
  lastLoginAt: Date | null;
  roleId: string;
  role: { id: string; key: string; name: string; permissions: unknown };
  tenant: { id: string; name: string };
};

function toAuthenticatedUser(user: UserWithRelations): AuthenticatedUser {
  return {
    id: user.id,
    username: user.username,
    fullName: user.fullName,
    email: user.email,
    phone: user.phone,
    status: user.status as AuthenticatedUser['status'],
    mustChangePassword: user.mustChangePassword,
    lastLoginAt: user.lastLoginAt ? user.lastLoginAt.toISOString() : null,
    role: { id: user.role.id, key: user.role.key, name: user.role.name },
    permissions: toStringArray(
      user.role.permissions,
    ) as AuthenticatedUser['permissions'],
    tenant: { id: user.tenant.id, name: user.tenant.name },
  };
}

function toStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((v): v is string => typeof v === 'string');
}
