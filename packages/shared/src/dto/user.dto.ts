import type { UserStatus } from '../enums';
import type { PaginationQuery } from './common.dto';

export interface UserSummary {
  id: string;
  username: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  status: UserStatus;
  mustChangePassword: boolean;
  lastLoginAt: string | null;
  isLocked: boolean;
  role: { id: string; key: string; name: string };
  createdAt: string;
  updatedAt: string;
}

export interface CreateUserRequest {
  username: string;
  fullName: string;
  password: string;
  roleId: string;
  email?: string | null;
  phone?: string | null;
  mustChangePassword?: boolean;
}

export interface UpdateUserRequest {
  fullName?: string;
  roleId?: string;
  email?: string | null;
  phone?: string | null;
}

export interface ResetUserPasswordRequest {
  newPassword: string;
  mustChangePassword?: boolean;
}

export interface SetUserStatusRequest {
  status: UserStatus;
}

export interface ListUsersQuery extends PaginationQuery {
  status?: UserStatus;
  roleId?: string;
  includeArchived?: boolean;
}

export interface RoleSummary {
  id: string;
  key: string;
  name: string;
  description: string | null;
  permissions: string[];
  isSystem: boolean;
  userCount?: number;
}
