/**
 * Domain enumerations.
 *
 * These are the single source of truth for the API contract and the frontend.
 * The Prisma schema declares matching database enums for referential integrity;
 * `apps/api/src/types/enum-parity.ts` fails compilation if the two ever drift.
 *
 * Declared as `const` objects rather than TypeScript `enum` so that the values
 * are plain strings at runtime and safe to send over the wire.
 */

export const TenantStatus = {
  ACTIVE: 'ACTIVE',
  SUSPENDED: 'SUSPENDED',
} as const;
export type TenantStatus = (typeof TenantStatus)[keyof typeof TenantStatus];

export const UserStatus = {
  ACTIVE: 'ACTIVE',
  DISABLED: 'DISABLED',
} as const;
export type UserStatus = (typeof UserStatus)[keyof typeof UserStatus];

export const SettingValueType = {
  STRING: 'STRING',
  NUMBER: 'NUMBER',
  BOOLEAN: 'BOOLEAN',
  JSON: 'JSON',
} as const;
export type SettingValueType =
  (typeof SettingValueType)[keyof typeof SettingValueType];

/**
 * Built-in role keys.
 *
 * Stored as VARCHAR rather than a database enum: custom roles are a planned
 * future capability, and adding one must not require a schema migration.
 */
export const RoleKey = {
  OWNER: 'OWNER',
  MANAGER: 'MANAGER',
  RECEPTIONIST: 'RECEPTIONIST',
} as const;
export type RoleKey = (typeof RoleKey)[keyof typeof RoleKey];

/**
 * Audit actions.
 *
 * Deliberately a VARCHAR column, not a database enum: every future module adds
 * actions here, and none of them should require a migration.
 */
export const AuditAction = {
  LOGIN: 'LOGIN',
  LOGIN_FAILED: 'LOGIN_FAILED',
  LOGOUT: 'LOGOUT',
  PASSWORD_CHANGED: 'PASSWORD_CHANGED',
  PASSWORD_RESET: 'PASSWORD_RESET',
  SESSION_REVOKED: 'SESSION_REVOKED',
  USER_CREATED: 'USER_CREATED',
  USER_UPDATED: 'USER_UPDATED',
  USER_STATUS_CHANGED: 'USER_STATUS_CHANGED',
  USER_ARCHIVED: 'USER_ARCHIVED',
  USER_RESTORED: 'USER_RESTORED',
  SETTING_UPDATED: 'SETTING_UPDATED',
  TENANT_BOOTSTRAPPED: 'TENANT_BOOTSTRAPPED',
} as const;
export type AuditAction = (typeof AuditAction)[keyof typeof AuditAction];

export const AuditEntity = {
  USER: 'User',
  ROLE: 'Role',
  SESSION: 'Session',
  SETTING: 'Setting',
  TENANT: 'Tenant',
} as const;
export type AuditEntity = (typeof AuditEntity)[keyof typeof AuditEntity];
