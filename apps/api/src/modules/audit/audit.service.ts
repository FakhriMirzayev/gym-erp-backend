import { Inject, Injectable } from '@nestjs/common';
import type { AuditAction, AuditEntity } from '@gym-erp/shared';
import { PRISMA, type ExtendedPrismaClient } from '../../core/prisma/prisma.provider';
import { RequestContextService } from '../../core/context/request-context.service';
import { AppLogger } from '../../core/logger/app-logger.service';

export interface AuditEntry {
  action: AuditAction;
  summary: string;
  entityType?: AuditEntity;
  entityId?: string;
  changes?: Record<string, { from: unknown; to: unknown }>;
  /** Explicit actor. Pass null for an anonymous event. */
  userId?: string | null;
  /** Required when there is no tenant context, e.g. a failed sign-in. */
  tenantId?: string;
}

/**
 * Audit write path.
 *
 * No HTTP surface yet - the viewer is Phase 7. Writes are explicit service
 * calls rather than an interceptor: at this stage explicit is clearer and
 * captures intent ("password reset by admin") that a generic interceptor
 * cannot infer from the HTTP verb.
 *
 * Never throws. An audit failure must not roll back the business operation
 * that succeeded; it is logged as an error instead.
 */
@Injectable()
export class AuditService {
  constructor(
    @Inject(PRISMA) private readonly prisma: ExtendedPrismaClient,
    private readonly context: RequestContextService,
    private readonly logger: AppLogger,
  ) {}

  async record(entry: AuditEntry): Promise<void> {
    // Captured before entering system context, which starts a fresh store.
    const store = this.context.store;
    const requestId = this.context.requestId;
    const tenantId = entry.tenantId ?? this.context.tenantId;
    const userId =
      entry.userId === null ? null : (entry.userId ?? this.context.userId ?? null);

    if (!tenantId) {
      this.logger.warn(
        `Audit entry skipped, no tenant could be determined: ${entry.action}`,
        'AuditService',
      );
      return;
    }

    try {
      // Written in system context with an explicit tenantId. A failed sign-in
      // has no tenant context by definition, and that is precisely the event
      // the audit trail must not lose.
      await this.context.runAsSystem(requestId, () =>
        this.prisma.auditLog.create({
          data: {
            tenantId,
            userId,
            action: entry.action,
            entityType: entry.entityType ?? null,
            entityId: entry.entityId ?? null,
            summary: entry.summary.slice(0, 255),
            changes: entry.changes ? (entry.changes as object) : undefined,
            ip: store?.ip ?? null,
            userAgent: store?.userAgent ?? null,
            requestId: store?.requestId ?? null,
          },
        }),
      );
    } catch (error) {
      this.logger.error(
        `Failed to write audit entry ${entry.action}: ${
          error instanceof Error ? error.message : String(error)
        }`,
        error instanceof Error ? error.stack : undefined,
        'AuditService',
      );
    }
  }
}

/**
 * Builds a change map containing only fields that actually changed.
 *
 * Storing whole row snapshots on every edit would bloat the database on shared
 * hosting within months, and makes the log harder to read.
 */
export function diffChanges<T extends Record<string, unknown>>(
  before: T,
  after: Partial<T>,
  fields: (keyof T)[],
  redact: (keyof T)[] = [],
): Record<string, { from: unknown; to: unknown }> | undefined {
  const changes: Record<string, { from: unknown; to: unknown }> = {};

  for (const field of fields) {
    if (!(field in after)) continue;
    const from = before[field];
    const to = after[field];
    if (from === to) continue;

    changes[String(field)] = redact.includes(field)
      ? { from: '[redacted]', to: '[redacted]' }
      : { from, to };
  }

  return Object.keys(changes).length > 0 ? changes : undefined;
}
