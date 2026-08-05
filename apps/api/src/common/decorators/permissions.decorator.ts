import { SetMetadata } from '@nestjs/common';
import type { Permission } from '@gym-erp/shared';

export const PERMISSIONS_KEY = 'auth:permissions';

/** Requires the caller to hold every listed permission. */
export const RequirePermissions = (...permissions: Permission[]) =>
  SetMetadata(PERMISSIONS_KEY, permissions);
