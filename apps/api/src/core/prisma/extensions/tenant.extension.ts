import { Prisma } from '@prisma/client';
import { RequestContextService } from '../../context/request-context.service';
import { TENANT_SCOPED_MODELS } from '../model-registry';

const READ_OPERATIONS = new Set([
  'findFirst',
  'findFirstOrThrow',
  'findMany',
  'findUnique',
  'findUniqueOrThrow',
  'count',
  'aggregate',
  'groupBy',
]);

const WHERE_WRITE_OPERATIONS = new Set([
  'update',
  'updateMany',
  'delete',
  'deleteMany',
]);

/**
 * Injects `tenantId` into every query touching a tenant-scoped model.
 *
 * The point is that tenant isolation is not a rule developers must remember on
 * every query - it is a property of the client. A service that forgets the
 * filter still cannot read another gym's rows.
 *
 * Requires Prisma 5+, where `findUnique` accepts additional non-unique filters
 * alongside the unique selector.
 */
export function tenantExtension(context: RequestContextService) {
  return Prisma.defineExtension({
    name: 'tenant-scope',
    query: {
      $allModels: {
        async $allOperations({ model, operation, args, query }) {
          if (!TENANT_SCOPED_MODELS.has(model)) {
            return query(args);
          }

          // Bootstrap CLI and scheduled jobs operate across tenants by design.
          if (context.isSystem) {
            return query(args);
          }

          const tenantId = context.tenantId;
          if (!tenantId) {
            throw new Error(
              `Tenant context missing for ${model}.${operation}. ` +
                'Queries on tenant-scoped models require an authenticated ' +
                'request, or an explicit RequestContextService.runAsSystem() block.',
            );
          }

          const next = args as Record<string, unknown>;

          if (READ_OPERATIONS.has(operation) || WHERE_WRITE_OPERATIONS.has(operation)) {
            next.where = { ...(next.where as object | undefined), tenantId };
            return query(next);
          }

          if (operation === 'create') {
            next.data = { ...(next.data as object | undefined), tenantId };
            return query(next);
          }

          if (operation === 'createMany') {
            const data = next.data;
            next.data = Array.isArray(data)
              ? data.map((row) => ({ ...(row as object), tenantId }))
              : { ...(data as object), tenantId };
            return query(next);
          }

          if (operation === 'upsert') {
            next.where = { ...(next.where as object | undefined), tenantId };
            next.create = { ...(next.create as object | undefined), tenantId };
            return query(next);
          }

          return query(next);
        },
      },
    },
  });
}
