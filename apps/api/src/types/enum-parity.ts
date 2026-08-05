/**
 * Compile-time guard that the shared enums and the database enums agree.
 *
 * The shared package cannot import @prisma/client (the frontend depends on
 * shared too), so the two definitions are separate by necessity. This file
 * fails the build the moment they drift, which is cheaper than discovering it
 * from a production constraint violation.
 *
 * Pure type-level: nothing here runs.
 */
import type {
  SettingValueType as DbSettingValueType,
  TenantStatus as DbTenantStatus,
  UserStatus as DbUserStatus,
} from '@prisma/client';
import type {
  SettingValueType as SharedSettingValueType,
  TenantStatus as SharedTenantStatus,
  UserStatus as SharedUserStatus,
} from '@gym-erp/shared';

type AssertEqual<A, B> = [A] extends [B]
  ? [B] extends [A]
    ? true
    : { error: 'shared enum has members the database enum lacks'; A: A; B: B }
  : { error: 'database enum has members the shared enum lacks'; A: A; B: B };

export type _TenantStatusParity = AssertEqual<
  SharedTenantStatus,
  DbTenantStatus
>;
export type _UserStatusParity = AssertEqual<SharedUserStatus, DbUserStatus>;
export type _SettingValueTypeParity = AssertEqual<
  SharedSettingValueType,
  DbSettingValueType
>;

const _assertions: [
  _TenantStatusParity,
  _UserStatusParity,
  _SettingValueTypeParity,
] = [true, true, true];

void _assertions;
