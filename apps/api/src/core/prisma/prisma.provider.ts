import { PrismaClient } from '@prisma/client';
import { RequestContextService } from '../context/request-context.service';
import { tenantExtension } from './extensions/tenant.extension';
import { softDeleteExtension } from './extensions/soft-delete.extension';

/**
 * Builds the extended client every service uses.
 *
 * Order matters: soft-delete first, tenant scope second, so the tenant filter
 * is the outermost guarantee.
 */
export function createExtendedPrisma(
  base: PrismaClient,
  context: RequestContextService,
) {
  return base.$extends(softDeleteExtension()).$extends(tenantExtension(context));
}

export type ExtendedPrismaClient = ReturnType<typeof createExtendedPrisma>;

/** Injection token for the extended client. */
export const PRISMA = Symbol('PRISMA_EXTENDED_CLIENT');

/**
 * Transaction client type.
 *
 * `$transaction` on an extended client yields a client carrying the same
 * extensions, so tenant scoping continues to apply inside transactions.
 */
export type PrismaTransaction = Omit<
  ExtendedPrismaClient,
  '$connect' | '$disconnect' | '$on' | '$transaction' | '$extends'
>;
