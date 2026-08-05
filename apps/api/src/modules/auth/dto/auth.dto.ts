import { Transform } from 'class-transformer';
import { IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { PASSWORD_POLICY, USERNAME_POLICY } from '@gym-erp/shared';

export class LoginDto {
  @IsString()
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @MinLength(USERNAME_POLICY.MIN_LENGTH)
  @MaxLength(USERNAME_POLICY.MAX_LENGTH)
  username!: string;

  // No pattern check on login: the policy applies when a password is SET, not
  // when one is offered. Rejecting a malformed attempt early would tell an
  // attacker something about the password format.
  @IsString()
  @MinLength(1)
  @MaxLength(PASSWORD_POLICY.MAX_LENGTH)
  password!: string;
}

export class ChangePasswordDto {
  @IsString()
  @MinLength(1)
  @MaxLength(PASSWORD_POLICY.MAX_LENGTH)
  currentPassword!: string;

  @IsString()
  @MinLength(PASSWORD_POLICY.MIN_LENGTH)
  @MaxLength(PASSWORD_POLICY.MAX_LENGTH)
  newPassword!: string;
}

export class SessionIdParamDto {
  @IsString()
  @Matches(/^[a-z0-9]{20,32}$/)
  id!: string;
}
