import { Prisma } from '@prisma/client';
import { SOFT_DELETABLE_MODELS } from '../model-registry';

const FILTERED_OPERATIONS = new Set([
  'findFirst',
  'findFirstOrThrow',
  'findMany',
  'findUnique',
  'findUniqueOrThrow',
  'count',
  'aggregate',
  'groupBy',
  'update',
  'updateMany',
]);

/**
 * Hides soft-deleted rows by default, and blocks hard deletes on models that
 * are meant to be archived.
 *
 * Escape hatch: mention `deletedAt` explicitly in `where` and the filter is not
 * applied - e.g. `where: { deletedAt: { not: null } }` for an archive list, or
 * `where: { deletedAt: undefined }` to include everything. This is deliberate
 * rather than a hidden flag: the intent is visible at the call site.
 */
export function softDeleteExtension() {
  return Prisma.defineExtension({
    name: 'soft-delete',
    query: {
      $allModels: {
        async $allOperations({ model, operation, args, query }) {
          if (!SOFT_DELETABLE_MODELS.has(model)) {
            return query(args);
          }

          if (operation === 'delete' || operation === 'deleteMany') {
            throw new Error(
              `${model}.${operation} is blocked: ${model} is soft-deletable. ` +
                'Set deletedAt via update() instead so history is preserved.',
            );
          }

          if (!FILTERED_OPERATIONS.has(operation)) {
            return query(args);
          }

          const next = args as Record<string, unknown>;
          const where = (next.where ?? {}) as Record<string, unknown>;

          if (!('deletedAt' in where)) {
            next.where = { ...where, deletedAt: null };
          }

          return query(next);
        },
      },
    },
  });
}
