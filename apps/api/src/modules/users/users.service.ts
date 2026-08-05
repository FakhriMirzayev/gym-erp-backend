import { Inject, Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { createId } from '@paralleldrive/cuid2';
import {
  AuditAction,
  AuditEntity,
  ErrorCode,
  RoleKey,
  UserStatus,
  type UserSummary,
} from '@gym-erp/shared';
import { PRISMA, type ExtendedPrismaClient } from '../../core/prisma/prisma.provider';
import { AppException } from '../../common/errors/app.exception';
import { paginated } from '../../common/dto/pagination-query.dto';
import type { CurrentUserPayload } from '../../common/decorators/current-user.decorator';
import { AuditService, diffChanges } from '../audit/audit.service';
import { PasswordService } from '../auth/password.service';
import { SessionService } from '../auth/session.service';
import type {
  CreateUserDto,
  ListUsersQueryDto,
  ResetPasswordDto,
  SetStatusDto,
  UpdateUserDto,
} from './dto/user.dto';

const USER_SELECT = {
  id: true,
  username: true,
  fullName: true,
  email: true,
  phone: true,
  status: true,
  mustChangePassword: true,
  lastLoginAt: true,
  lockedUntil: true,
  createdAt: true,
  updatedAt: true,
  deletedAt: true,
  role: { select: { id: true, key: true, name: true } },
} satisfies Prisma.UserSelect;

const SORTABLE_FIELDS = new Set([
  'username',
  'fullName',
  'status',
  'lastLoginAt',
  'createdAt',
]);

@Injectable()
export class UsersService {
  constructor(
    @Inject(PRISMA) private readonly prisma: ExtendedPrismaClient,
    private readonly passwords: PasswordService,
    private readonly sessions: SessionService,
    private readonly audit: AuditService,
  ) {}

  async list(query: ListUsersQueryDto) {
    const where: Prisma.UserWhereInput = {};

    if (query.status) where.status = query.status;
    if (query.roleId) where.roleId = query.roleId;

    // Explicit `deletedAt` disables the soft-delete extension's default filter.
    if (query.includeArchived) where.deletedAt = undefined;

    if (query.q) {
      where.OR = [
        { username: { contains: query.q } },
        { fullName: { contains: query.q } },
        { email: { contains: query.q } },
      ];
    }

    const sortField = query.sort && SORTABLE_FIELDS.has(query.sort)
      ? query.sort
      : 'createdAt';

    const [rows, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        select: USER_SELECT,
        orderBy: { [sortField]: query.order },
        skip: query.skip,
        take: query.pageSize,
      }),
      this.prisma.user.count({ where }),
    ]);

    return paginated(
      rows.map(toUserSummary),
      total,
      query.page,
      query.pageSize,
    );
  }

  async findOne(id: string): Promise<UserSummary> {
    const user = await this.prisma.user.findFirst({
      where: { id },
      select: USER_SELECT,
    });

    if (!user) {
      throw AppException.notFound(ErrorCode.USER_NOT_FOUND, 'User not found');
    }

    return toUserSummary(user);
  }

  async create(dto: CreateUserDto, actor: CurrentUserPayload): Promise<UserSummary> {
    this.passwords.assertStrong(dto.password);

    await this.assertUsernameAvailable(dto.username);
    await this.assertRoleExists(dto.roleId);

    const passwordHash = await this.passwords.hash(dto.password);

    const created = await this.prisma.user.create({
      data: {
        id: createId(),
        username: dto.username,
        fullName: dto.fullName,
        passwordHash,
        roleId: dto.roleId,
        email: dto.email ?? null,
        phone: dto.phone ?? null,
        // Defaults to true: a password the administrator knows should not
        // remain the user's long-term credential.
        mustChangePassword: dto.mustChangePassword ?? true,
        passwordChangedAt: new Date(),
        createdById: actor.id,
        updatedById: actor.id,
      },
      select: USER_SELECT,
    });

    await this.audit.record({
      action: AuditAction.USER_CREATED,
      entityType: AuditEntity.USER,
      entityId: created.id,
      summary: `Created user ${created.username} with role ${created.role.name}`,
    });

    return toUserSummary(created);
  }

  async update(
    id: string,
    dto: UpdateUserDto,
    actor: CurrentUserPayload,
  ): Promise<UserSummary> {
    const existing = await this.prisma.user.findFirst({
      where: { id },
      select: { ...USER_SELECT, roleId: true },
    });

    if (!existing) {
      throw AppException.notFound(ErrorCode.USER_NOT_FOUND, 'User not found');
    }

    if (dto.roleId && dto.roleId !== existing.roleId) {
      await this.assertRoleExists(dto.roleId);

      if (id === actor.id) {
        // Self-demotion can strip the only account able to restore access.
        throw AppException.forbidden(
          ErrorCode.CANNOT_MODIFY_SELF,
          'You cannot change your own role',
        );
      }

      if (existing.role.key === RoleKey.OWNER) {
        await this.assertNotLastOwner(id);
      }
    }

    const changes = diffChanges(
      {
        fullName: existing.fullName,
        email: existing.email,
        phone: existing.phone,
        roleId: existing.roleId,
      },
      dto,
      ['fullName', 'email', 'phone', 'roleId'],
    );

    const updated = await this.prisma.user.update({
      where: { id },
      data: {
        ...(dto.fullName !== undefined ? { fullName: dto.fullName } : {}),
        ...(dto.roleId !== undefined ? { roleId: dto.roleId } : {}),
        ...(dto.email !== undefined ? { email: dto.email } : {}),
        ...(dto.phone !== undefined ? { phone: dto.phone } : {}),
        updatedById: actor.id,
      },
      select: USER_SELECT,
    });

    if (changes) {
      await this.audit.record({
        action: AuditAction.USER_UPDATED,
        entityType: AuditEntity.USER,
        entityId: id,
        summary: `Updated user ${updated.username}`,
        changes,
      });
    }

    return toUserSummary(updated);
  }

  async setStatus(
    id: string,
    dto: SetStatusDto,
    actor: CurrentUserPayload,
  ): Promise<UserSummary> {
    if (id === actor.id) {
      throw AppException.forbidden(
        ErrorCode.CANNOT_MODIFY_SELF,
        'You cannot change your own status',
      );
    }

    const existing = await this.prisma.user.findFirst({
      where: { id },
      select: { id: true, username: true, status: true, role: { select: { key: true } } },
    });

    if (!existing) {
      throw AppException.notFound(ErrorCode.USER_NOT_FOUND, 'User not found');
    }

    if (
      dto.status === UserStatus.DISABLED &&
      existing.role.key === RoleKey.OWNER
    ) {
      await this.assertNotLastOwner(id);
    }

    const updated = await this.prisma.user.update({
      where: { id },
      data: { status: dto.status, updatedById: actor.id },
      select: USER_SELECT,
    });

    // A disabled account must lose access immediately, not when its session
    // happens to expire.
    if (dto.status === UserStatus.DISABLED) {
      await this.sessions.revokeAllForUser(id, 'USER_DISABLED');
    }

    await this.audit.record({
      action: AuditAction.USER_STATUS_CHANGED,
      entityType: AuditEntity.USER,
      entityId: id,
      summary: `Set user ${existing.username} to ${dto.status}`,
      changes: { status: { from: existing.status, to: dto.status } },
    });

    return toUserSummary(updated);
  }

  async resetPassword(
    id: string,
    dto: ResetPasswordDto,
    actor: CurrentUserPayload,
  ): Promise<void> {
    this.passwords.assertStrong(dto.newPassword);

    const existing = await this.prisma.user.findFirst({
      where: { id },
      select: { id: true, username: true },
    });

    if (!existing) {
      throw AppException.notFound(ErrorCode.USER_NOT_FOUND, 'User not found');
    }

    await this.prisma.user.update({
      where: { id },
      data: {
        passwordHash: await this.passwords.hash(dto.newPassword),
        passwordChangedAt: new Date(),
        mustChangePassword: dto.mustChangePassword ?? true,
        failedLoginCount: 0,
        lockedUntil: null,
        updatedById: actor.id,
      },
    });

    await this.sessions.revokeAllForUser(id, 'PASSWORD_RESET');

    await this.audit.record({
      action: AuditAction.PASSWORD_RESET,
      entityType: AuditEntity.USER,
      entityId: id,
      summary: `Password reset for ${existing.username} by ${actor.username}`,
    });
  }

  async archive(id: string, actor: CurrentUserPayload): Promise<void> {
    if (id === actor.id) {
      throw AppException.forbidden(
        ErrorCode.CANNOT_MODIFY_SELF,
        'You cannot archive your own account',
      );
    }

    const existing = await this.prisma.user.findFirst({
      where: { id },
      select: { id: true, username: true, role: { select: { key: true } } },
    });

    if (!existing) {
      throw AppException.notFound(ErrorCode.USER_NOT_FOUND, 'User not found');
    }

    if (existing.role.key === RoleKey.OWNER) {
      await this.assertNotLastOwner(id);
    }

    // Soft delete: the user's audit history and, later, the sales they
    // recorded must remain attributable. Hard deletion is blocked by the
    // soft-delete extension.
    await this.prisma.user.update({
      where: { id },
      data: {
        deletedAt: new Date(),
        status: UserStatus.DISABLED,
        updatedById: actor.id,
      },
    });

    await this.sessions.revokeAllForUser(id, 'USER_ARCHIVED');

    await this.audit.record({
      action: AuditAction.USER_ARCHIVED,
      entityType: AuditEntity.USER,
      entityId: id,
      summary: `Archived user ${existing.username}`,
    });
  }

  async restore(id: string, actor: CurrentUserPayload): Promise<UserSummary> {
    const existing = await this.prisma.user.findFirst({
      where: { id, deletedAt: { not: null } },
      select: { id: true, username: true },
    });

    if (!existing) {
      throw AppException.notFound(
        ErrorCode.USER_NOT_FOUND,
        'Archived user not found',
      );
    }

    // The username may have been reused while this account was archived.
    await this.assertUsernameAvailable(existing.username, id);

    const restored = await this.prisma.user.update({
      where: { id },
      data: { deletedAt: null, status: UserStatus.ACTIVE, updatedById: actor.id },
      select: USER_SELECT,
    });

    await this.audit.record({
      action: AuditAction.USER_RESTORED,
      entityType: AuditEntity.USER,
      entityId: id,
      summary: `Restored user ${existing.username}`,
    });

    return toUserSummary(restored);
  }

  /**
   * Uniqueness is enforced here rather than by a database constraint.
   *
   * MySQL treats NULLs as distinct in unique indexes, so a composite unique
   * including a nullable `deletedAt` silently stops enforcing anything. The
   * database constraint covers live rows; this check also considers archived
   * ones so a restore cannot collide.
   */
  private async assertUsernameAvailable(
    username: string,
    excludeId?: string,
  ): Promise<void> {
    const clash = await this.prisma.user.findFirst({
      where: {
        username,
        deletedAt: undefined,
        ...(excludeId ? { id: { not: excludeId } } : {}),
      },
      select: { id: true },
    });

    if (clash) {
      throw AppException.conflict(
        ErrorCode.USERNAME_TAKEN,
        'Username is already in use',
        [{ field: 'username', code: 'TAKEN' }],
      );
    }
  }

  private async assertRoleExists(roleId: string): Promise<void> {
    const role = await this.prisma.role.findFirst({
      where: { id: roleId },
      select: { id: true },
    });

    if (!role) {
      throw AppException.badRequest(ErrorCode.ROLE_NOT_FOUND, 'Role not found', [
        { field: 'roleId', code: 'NOT_FOUND' },
      ]);
    }
  }

  /**
   * Prevents the gym from locking itself out of its own system - the single
   * most damaging self-inflicted failure this module can allow.
   */
  private async assertNotLastOwner(excludeUserId: string): Promise<void> {
    const remaining = await this.prisma.user.count({
      where: {
        id: { not: excludeUserId },
        status: UserStatus.ACTIVE,
        role: { key: RoleKey.OWNER },
      },
    });

    if (remaining === 0) {
      throw AppException.conflict(
        ErrorCode.LAST_OWNER_PROTECTED,
        'The last active owner account cannot be disabled, archived or demoted',
      );
    }
  }
}

type UserRow = Prisma.UserGetPayload<{ select: typeof USER_SELECT }>;

function toUserSummary(user: UserRow): UserSummary {
  return {
    id: user.id,
    username: user.username,
    fullName: user.fullName,
    email: user.email,
    phone: user.phone,
    status: user.status as UserSummary['status'],
    mustChangePassword: user.mustChangePassword,
    lastLoginAt: user.lastLoginAt ? user.lastLoginAt.toISOString() : null,
    isLocked: user.lockedUntil !== null && user.lockedUntil > new Date(),
    role: user.role,
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString(),
  };
}
