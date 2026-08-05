import { Injectable } from '@nestjs/common';
import { Algorithm, hash, verify } from '@node-rs/argon2';
import { ErrorCode, PASSWORD_POLICY } from '@gym-erp/shared';
import { AppException } from '../../common/errors/app.exception';

/**
 * Password hashing and policy.
 *
 * Argon2id via @node-rs/argon2, which ships prebuilt binaries. The native
 * `argon2` and `bcrypt` packages both require node-gyp, which frequently fails
 * to build on shared hosting; `bcryptjs` is pure JS but too slow to configure
 * safely. Prebuilt Argon2id is the option that is both strong and deployable.
 */
@Injectable()
export class PasswordService {
  /** ~19 MiB memory, 2 passes. OWASP baseline, tuned to fit shared hosting. */
  private static readonly OPTIONS = {
    algorithm: Algorithm.Argon2id,
    memoryCost: 19_456,
    timeCost: 2,
    parallelism: 1,
  } as const;

  /**
   * Hash of a throwaway value, verified when a username does not exist so that
   * a failed login costs the same time whether or not the account is real.
   * Without this, response timing leaks which usernames exist.
   */
  private dummyHash: string | null = null;

  async hash(plain: string): Promise<string> {
    return hash(plain, PasswordService.OPTIONS);
  }

  async verify(hashed: string, plain: string): Promise<boolean> {
    try {
      return await verify(hashed, plain, PasswordService.OPTIONS);
    } catch {
      // Malformed stored hash - treat as a failed attempt, never as success.
      return false;
    }
  }

  async burnTime(): Promise<void> {
    if (!this.dummyHash) {
      this.dummyHash = await this.hash('timing-equalisation-placeholder');
    }
    await this.verify(this.dummyHash, 'wrong-password');
  }

  /**
   * Policy check.
   *
   * Deliberately length-first rather than a composition rule
   * ("one uppercase, one symbol"): composition rules push people toward
   * predictable substitutions while length is what actually resists attack.
   */
  assertStrong(plain: string, options: { admin?: boolean } = {}): void {
    const min = options.admin
      ? PASSWORD_POLICY.ADMIN_MIN_LENGTH
      : PASSWORD_POLICY.MIN_LENGTH;

    const problems: string[] = [];

    if (plain.length < min) problems.push(`MIN_LENGTH_${min}`);
    if (plain.length > PASSWORD_POLICY.MAX_LENGTH) problems.push('MAX_LENGTH');
    if (/^(.)\1*$/.test(plain)) problems.push('REPEATED_CHARACTER');
    if (/^\d+$/.test(plain)) problems.push('DIGITS_ONLY');
    if (WEAK_PASSWORDS.has(plain.toLowerCase())) problems.push('COMMON_PASSWORD');

    if (problems.length > 0) {
      throw AppException.badRequest(
        ErrorCode.PASSWORD_TOO_WEAK,
        'Password does not meet the minimum policy',
        problems.map((code) => ({ field: 'password', code })),
      );
    }
  }
}

/** Short blocklist of passwords common enough to be tried first. */
const WEAK_PASSWORDS = new Set([
  'password',
  'password1',
  'password123',
  'qwerty123',
  'administrator',
  'letmein123',
  'welcome123',
  '1234567890',
  'iloveyou123',
  'gym12345678',
]);
