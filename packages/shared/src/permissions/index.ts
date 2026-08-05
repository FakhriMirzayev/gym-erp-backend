import { RoleKey } from '../enums';

/**
 * Permission catalogue.
 *
 * Every protected endpoint declares one of these keys. Keys for modules that
 * do not exist yet are intentionally absent — they are added by the module
 * that introduces them, so this list never describes capabilities the system
 * cannot actually perform.
 */
export const Permission = {
  // Users & roles
  USERS_READ: 'users.read',
  USERS_WRITE: 'users.write',
  USERS_ARCHIVE: 'users.archive',
  USERS_RESET_PASSWORD: 'users.reset_password',
  ROLES_READ: 'roles.read',

  // Settings
  SETTINGS_READ: 'settings.read',
  SETTINGS_WRITE: 'settings.write',

  // Audit
  AUDIT_READ: 'audit.read',
} as const;

export type Permission = (typeof Permission)[keyof typeof Permission];

export const ALL_PERMISSIONS: readonly Permission[] = Object.values(Permission);

/**
 * Wildcard held by OWNER. Checked explicitly by the permissions guard so that
 * a new permission added in a future module is granted to the owner without a
 * data migration.
 */
export const WILDCARD_PERMISSION = '*';

export type PermissionGrant = Permission | typeof WILDCARD_PERMISSION;

/**
 * Default permission sets for the built-in roles.
 *
 * Seeded into `Role.permissions` at bootstrap. Stored in the database rather
 * than read from code at runtime, so an administrator can adjust a role later
 * without a deployment.
 */
export const DEFAULT_ROLE_PERMISSIONS: Record<RoleKey, PermissionGrant[]> = {
  [RoleKey.OWNER]: [WILDCARD_PERMISSION],
  [RoleKey.MANAGER]: [
    Permission.USERS_READ,
    Permission.ROLES_READ,
    Permission.SETTINGS_READ,
    Permission.AUDIT_READ,
  ],
  [RoleKey.RECEPTIONIST]: [],
};

export const DEFAULT_ROLE_DEFINITIONS: ReadonlyArray<{
  key: RoleKey;
  name: string;
  description: string;
  sortOrder: number;
}> = [
  {
    key: RoleKey.OWNER,
    name: 'Sahib',
    description: 'Tam sistem girişi',
    sortOrder: 10,
  },
  {
    key: RoleKey.MANAGER,
    name: 'Menecer',
    description: 'Gündəlik idarəetmə',
    sortOrder: 20,
  },
  {
    key: RoleKey.RECEPTIONIST,
    name: 'Resepşn',
    description: 'Qeydiyyat və giriş nəzarəti',
    sortOrder: 30,
  },
];

export function hasPermission(
  grants: readonly string[],
  required: Permission,
): boolean {
  return grants.includes(WILDCARD_PERMISSION) || grants.includes(required);
}
