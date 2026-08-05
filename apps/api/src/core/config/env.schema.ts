import { z } from 'zod';

/**
 * Environment schema.
 *
 * Validated once at startup. A production process that boots with a missing or
 * weak secret is worse than one that refuses to boot, so there are no silent
 * fallbacks for security-relevant values.
 */
export const envSchema = z
  .object({
    NODE_ENV: z
      .enum(['development', 'production', 'test'])
      .default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    APP_URL: z.string().url(),

    DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),

    SESSION_SECRET: z
      .string()
      .min(32, 'SESSION_SECRET must be at least 32 characters'),
    SESSION_COOKIE_NAME: z.string().min(1).default('gymerp_session'),
    SESSION_TTL_HOURS: z.coerce.number().int().min(1).max(720).default(12),

    CRON_SECRET: z.string().min(32).optional(),

    STORAGE_DRIVER: z.enum(['local']).default('local'),
    STORAGE_LOCAL_PATH: z.string().min(1).default('./storage'),

    LOG_LEVEL: z
      .enum(['error', 'warn', 'info', 'debug'])
      .default('info'),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV !== 'production') return;

    // Guard against a placeholder secret reaching production.
    const weak = ['changeme', 'secret', 'password', 'CHANGE_ME'];
    if (weak.some((w) => env.SESSION_SECRET.toLowerCase().includes(w))) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['SESSION_SECRET'],
        message: 'SESSION_SECRET looks like a placeholder value',
      });
    }
    if (!env.APP_URL.startsWith('https://')) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['APP_URL'],
        message: 'APP_URL must use https in production',
      });
    }
  });

export type Env = z.infer<typeof envSchema>;

export function validateEnv(raw: Record<string, unknown>): Env {
  const result = envSchema.safeParse(raw);
  if (!result.success) {
    const lines = result.error.issues.map(
      (i) => `  - ${i.path.join('.') || '(root)'}: ${i.message}`,
    );
    throw new Error(
      `Invalid environment configuration:\n${lines.join('\n')}\n\n` +
        'See .env.example for the full list of required values.',
    );
  }
  return result.data;
}
