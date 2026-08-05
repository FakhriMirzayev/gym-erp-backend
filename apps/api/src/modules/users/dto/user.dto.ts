import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { PASSWORD_POLICY, USERNAME_POLICY, UserStatus } from '@gym-erp/shared';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

const emptyToNull = ({ value }: { value: unknown }) => {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed.length === 0 ? null : trimmed;
};

export class CreateUserDto {
  @IsString()
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @Matches(USERNAME_POLICY.PATTERN, {
    message: 'username must be lowercase letters, digits, dot, underscore or hyphen',
  })
  username!: string;

  @IsString()
  @Transform(trim)
  @MinLength(2)
  @MaxLength(160)
  fullName!: string;

  @IsString()
  @MinLength(PASSWORD_POLICY.MIN_LENGTH)
  @MaxLength(PASSWORD_POLICY.MAX_LENGTH)
  password!: string;

  @IsString()
  @Matches(/^[a-z0-9]{20,32}$/)
  roleId!: string;

  @IsOptional()
  @Transform(emptyToNull)
  @IsEmail()
  @MaxLength(160)
  email?: string | null;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(20)
  phone?: string | null;

  /** Defaults to true: a password chosen by an admin should not stay in use. */
  @IsOptional()
  @IsBoolean()
  mustChangePassword?: boolean;
}

export class UpdateUserDto {
  @IsOptional()
  @IsString()
  @Transform(trim)
  @MinLength(2)
  @MaxLength(160)
  fullName?: string;

  @IsOptional()
  @IsString()
  @Matches(/^[a-z0-9]{20,32}$/)
  roleId?: string;

  @IsOptional()
  @Transform(emptyToNull)
  @IsEmail()
  @MaxLength(160)
  email?: string | null;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(20)
  phone?: string | null;
}

export class ResetPasswordDto {
  @IsString()
  @MinLength(PASSWORD_POLICY.MIN_LENGTH)
  @MaxLength(PASSWORD_POLICY.MAX_LENGTH)
  newPassword!: string;

  @IsOptional()
  @IsBoolean()
  mustChangePassword?: boolean;
}

export class SetStatusDto {
  @IsIn([UserStatus.ACTIVE, UserStatus.DISABLED])
  status!: (typeof UserStatus)[keyof typeof UserStatus];
}

export class ListUsersQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsIn([UserStatus.ACTIVE, UserStatus.DISABLED])
  status?: (typeof UserStatus)[keyof typeof UserStatus];

  @IsOptional()
  @IsString()
  @Matches(/^[a-z0-9]{20,32}$/)
  roleId?: string;

  @IsOptional()
  @Type(() => Boolean)
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  includeArchived?: boolean;
}

export class UserIdParamDto {
  @IsString()
  @Matches(/^[a-z0-9]{20,32}$/)
  id!: string;
}
