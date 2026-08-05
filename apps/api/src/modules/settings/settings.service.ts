import { Inject, Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { createId } from '@paralleldrive/cuid2';
import {
  SETTING_DEFINITIONS,
  SETTING_KEYS,
  type SettingKey,
} from '@gym-erp/shared';
import { PRISMA, type ExtendedPrismaClient } from '../../core/prisma/prisma.provider';
import { RequestContextService } from '../../core/context/request-context.service';

/**
 * Read access to tenant settings.
 *
 * Phase 0 Lite exposes no HTTP surface for settings - the full Settings module
 * arrives in Phase 2. This service exists now because authentication genuinely
 * depends on configurable values (lockout thresholds, idle timeout), and those
 * are business decisions the gym owner must be able to change without a
 * deployment. Hardcoding them would violate the project rules.
 *
 * `tenantId` is an explicit parameter rather than being taken from context,
 * because the two callers that matter - session resolution and failed-login
 * handling - both run before a tenant context exists.
 */
@Injectable()
export class SettingsService {
  private static readonly CACHE_TTL_MS = 30_000;
  private readonly cache = new Map<string, { value: string; expiresAt: number }>();

  constructor(
    @Inject(PRISMA) private readonly prisma: ExtendedPrismaClient,
    private readonly context: RequestContextService,
  ) {}

  async getNumber(key: SettingKey, tenantId?: string): Promise<number> {
    const parsed = Number(await this.getRaw(key, tenantId));
    return Number.isFinite(parsed)
      ? parsed
      : Number(SETTING_DEFINITIONS[key].default);
  }

  async getString(key: SettingKey, tenantId?: string): Promise<string> {
    return this.getRaw(key, tenantId);
  }

  async getBoolean(key: SettingKey, tenantId?: string): Promise<boolean> {
    return (await this.getRaw(key, tenantId)) === 'true';
  }

  invalidate(tenantId?: string): void {
    if (!tenantId) {
      this.cache.clear();
      return;
    }
    for (const cacheKey of this.cache.keys()) {
      if (cacheKey.startsWith(`${tenantId}:`)) this.cache.delete(cacheKey);
    }
  }

  private async getRaw(key: SettingKey, explicitTenantId?: string): Promise<string> {
    const tenantId = explicitTenantId ?? this.context.tenantId;
    const fallback = String(SETTING_DEFINITIONS[key].default);

    if (!tenantId) return fallback;

    const cacheKey = `${tenantId}:${key}`;
    const cached = this.cache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) return cached.value;

    // tenantId is stated explicitly so the query is correct whether or not a
    // tenant context is active.
    const row = await this.prisma.setting.findFirst({
      where: { tenantId, key },
      select: { value: true },
    });

    const value = row?.value ?? fallback;
    this.cache.set(cacheKey, {
      value,
      expiresAt: Date.now() + SettingsService.CACHE_TTL_MS,
    });
    return value;
  }

  /**
   * Writes the default row for every known setting key.
   *
   * Called once by the bootstrap CLI. These are structural defaults required
   * for the application to run - not demo data. No invented gym name, no
   * invented phone number: string defaults are empty and the owner fills them in.
   */
  static async seedDefaults(
    tx: Prisma.TransactionClient,
    tenantId: string,
  ): Promise<number> {
    const rows = SETTING_KEYS.map((key) => ({
      id: createId(),
      tenantId,
      key,
      value: String(SETTING_DEFINITIONS[key].default),
      valueType: SETTING_DEFINITIONS[key].type,
    }));

    const result = await tx.setting.createMany({ data: rows, skipDuplicates: true });
    return result.count;
  }
}
