import { SettingValueType } from '../enums';

export const API_PREFIX = 'api';
export const API_VERSION = 'v1';
export const API_BASE_PATH = `/${API_PREFIX}/${API_VERSION}`;

/**
 * Header the frontend must send on state-changing requests.
 *
 * Combined with SameSite=Lax cookies this blocks cross-site form submissions:
 * a browser will not attach a custom header to a cross-origin form post, and
 * a cross-origin fetch that tries to would be stopped by CORS preflight.
 */
export const CSRF_HEADER = 'x-requested-with';
export const CSRF_HEADER_VALUE = 'XMLHttpRequest';
export const REQUEST_ID_HEADER = 'x-request-id';
export const CRON_TOKEN_HEADER = 'x-cron-token';

export const PAGINATION = {
  DEFAULT_PAGE: 1,
  DEFAULT_PAGE_SIZE: 25,
  MAX_PAGE_SIZE: 100,
} as const;

export const PASSWORD_POLICY = {
  MIN_LENGTH: 10,
  MAX_LENGTH: 128,
  /** Bootstrap owner account is held to a higher bar than day-to-day staff. */
  ADMIN_MIN_LENGTH: 12,
} as const;

export const USERNAME_POLICY = {
  MIN_LENGTH: 3,
  MAX_LENGTH: 48,
  /** Lowercase letters, digits, dot, underscore, hyphen. */
  PATTERN: /^[a-z0-9][a-z0-9._-]{2,47}$/,
} as const;

export const TENANT_SLUG_PATTERN = /^[a-z0-9][a-z0-9-]{1,79}$/;

/** Fixed for v1. Kept as constants so nothing downstream hardcodes them inline. */
export const DEFAULT_TIMEZONE = 'Asia/Baku';
export const DEFAULT_LOCALE = 'az';
export const DEFAULT_CURRENCY = 'AZN';
export const CURRENCY_MINOR_UNIT_SCALE = 100; // 1 AZN = 100 qəpik

/**
 * Setting keys with their type and default.
 *
 * The key, its type and its default live in code because they are structure.
 * The value lives in the database because it is business data the gym owner
 * owns and edits. Only keys needed by the modules built so far appear here.
 */
export const SETTING_DEFINITIONS = {
  'gym.name': { type: SettingValueType.STRING, default: '' },
  'gym.phone': { type: SettingValueType.STRING, default: '' },
  'gym.address': { type: SettingValueType.STRING, default: '' },
  'gym.logoKey': { type: SettingValueType.STRING, default: '' },
  locale: { type: SettingValueType.STRING, default: DEFAULT_LOCALE },
  timezone: { type: SettingValueType.STRING, default: DEFAULT_TIMEZONE },
  currency: { type: SettingValueType.STRING, default: DEFAULT_CURRENCY },
  'auth.maxFailedAttempts': { type: SettingValueType.NUMBER, default: 5 },
  'auth.lockoutMinutes': { type: SettingValueType.NUMBER, default: 15 },
  'session.idleTimeoutMinutes': { type: SettingValueType.NUMBER, default: 120 },
  'audit.retentionDays': { type: SettingValueType.NUMBER, default: 365 },
} as const;

export type SettingKey = keyof typeof SETTING_DEFINITIONS;
export const SETTING_KEYS = Object.keys(SETTING_DEFINITIONS) as SettingKey[];
