import { Inject, Injectable } from '@nestjs/common';
import { ALL_PERMISSIONS, ErrorCode, type RoleSummary } from '@gym-erp/shared';
import { PRISMA, type ExtendedPrismaClient } from '../../core/prisma/prisma.provider';
import { AppException } from '../../common/errors/app.exception';

/**
 * Read-only in v1.
 *
 * Roles are seeded at bootstrap from DEFAULT_ROLE_PERMISSIONS. Custom roles are
 * a planned capability - the schema already supports them - but building the
 * editor now would be inventing a feature that was not requested.
 */
@Injectable()
export class RolesService {
  constructor(@Inject(PRISMA) private readonly prisma: ExtendedPrismaClient) {}

  async list(): Promise<RoleSummary[]> {
    const roles = await this.prisma.role.findMany({
      orderBy: { sortOrder: 'asc' },
      select: {
        id: true,
        key: true,
        name: true,
        description: true,
        permissions: true,
        isSystem: true,
        _count: { select: { users: true } },
      },
    });

    return roles.map((role) => ({
      id: role.id,
      key: role.key,
      name: role.name,
      description: role.description,
      permissions: toStringArray(role.permissions),
      isSystem: role.isSystem,
      userCount: role._count.users,
    }));
  }

  async findOne(id: string): Promise<RoleSummary> {
    const role = await this.prisma.role.findFirst({
      where: { id },
      select: {
        id: true,
        key: true,
        name: true,
        description: true,
        permissions: true,
        isSystem: true,
      },
    });

    if (!role) {
      throw AppException.notFound(ErrorCode.ROLE_NOT_FOUND, 'Role not found');
    }

    return {
      id: role.id,
      key: role.key,
      name: role.name,
      description: role.description,
      permissions: toStringArray(role.permissions),
      isSystem: role.isSystem,
    };
  }

  /** Permission catalogue, so the frontend can render role detail meaningfully. */
  listPermissions(): { key: string; module: string }[] {
    return ALL_PERMISSIONS.map((key) => ({
      key,
      module: key.split('.')[0] ?? key,
    }));
  }
}

function toStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((v): v is string => typeof v === 'string');
}
