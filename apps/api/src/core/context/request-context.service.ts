import { Injectable } from '@nestjs/common';
import { AsyncLocalStorage } from 'node:async_hooks';

export interface RequestContextStore {
  requestId: string;
  tenantId?: string;
  userId?: string;
  permissions?: readonly string[];
  ip?: string;
  userAgent?: string;
  /**
   * True only for the bootstrap CLI and scheduled jobs. Tenant scoping is
   * skipped in this mode, so it must never be reachable from an HTTP request.
   */
  isSystem?: boolean;
}

/**
 * Ambient per-request state, carried through async calls without threading a
 * parameter through every function signature.
 *
 * This is the mechanism the Prisma tenant extension reads from. Tenant identity
 * enters here from the authenticated session only - never from a header, a
 * query parameter or a request body.
 */
@Injectable()
export class RequestContextService {
  private readonly als = new AsyncLocalStorage<RequestContextStore>();

  run<T>(store: RequestContextStore, callback: () => T): T {
    return this.als.run(store, callback);
  }

  /** Runs a callback outside tenant scoping. CLI and scheduled jobs only. */
  runAsSystem<T>(requestId: string, callback: () => T): T {
    return this.als.run({ requestId, isSystem: true }, callback);
  }

  get store(): RequestContextStore | undefined {
    return this.als.getStore();
  }

  get requestId(): string {
    return this.store?.requestId ?? 'no-context';
  }

  get tenantId(): string | undefined {
    return this.store?.tenantId;
  }

  get userId(): string | undefined {
    return this.store?.userId;
  }

  get permissions(): readonly string[] {
    return this.store?.permissions ?? [];
  }

  get isSystem(): boolean {
    return this.store?.isSystem === true;
  }

  /**
   * Mutates the active store. Called by the auth guard once the session has
   * been resolved, and by the login flow once the user's tenant is known.
   */
  patch(patch: Partial<RequestContextStore>): void {
    const store = this.store;
    if (!store) return;
    Object.assign(store, patch);
  }
}
