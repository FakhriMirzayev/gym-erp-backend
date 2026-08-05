import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from './env.schema';

/**
 * Typed accessor over validated environment values.
 * Nothing in the codebase reads `process.env` directly.
 */
@Injectable()
export class AppConfigService {
  constructor(private readonly config: ConfigService<Env, true>) {}

  private get<K extends keyof Env>(key: K): Env[K] {
    return this.config.get(key, { infer: true });
  }

  get nodeEnv(): Env['NODE_ENV'] {
    return this.get('NODE_ENV');
  }
  get isProduction(): boolean {
    return this.nodeEnv === 'production';
  }
  get isDevelopment(): boolean {
    return this.nodeEnv === 'development';
  }
  get port(): number {
    return this.get('PORT');
  }
  get appUrl(): string {
    return this.get('APP_URL');
  }
  get logLevel(): Env['LOG_LEVEL'] {
    return this.get('LOG_LEVEL');
  }
  get sessionCookieName(): string {
    return this.get('SESSION_COOKIE_NAME');
  }
  get sessionTtlHours(): number {
    return this.get('SESSION_TTL_HOURS');
  }
  get sessionTtlMs(): number {
    return this.sessionTtlHours * 60 * 60 * 1000;
  }
  get storageLocalPath(): string {
    return this.get('STORAGE_LOCAL_PATH');
  }
  get cronSecret(): string | undefined {
    return this.get('CRON_SECRET');
  }
}
