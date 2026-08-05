/**
 * Registry of which models participate in tenant scoping and soft deletion.
 *
 * Adding a model to the schema without adding it here is the one mistake the
 * extensions cannot catch, so `assertModelRegistryComplete()` is called at
 * startup and fails loudly if a tenant-scoped table was forgotten.
 */

export const TENANT_SCOPED_MODELS = new Set<string>([
  'Role',
  'User',
  'Session',
  'Setting',
  'AuditLog',
]);

/** Models carrying a `deletedAt` column. */
export const SOFT_DELETABLE_MODELS = new Set<string>(['Role', 'User']);

/** Models deliberately outside tenant scoping. */
export const GLOBAL_MODELS = new Set<string>(['Tenant']);

export function assertModelRegistryComplete(modelNames: string[]): void {
  const unregistered = modelNames.filter(
    (name) => !TENANT_SCOPED_MODELS.has(name) && !GLOBAL_MODELS.has(name),
  );

  if (unregistered.length > 0) {
    throw new Error(
      `Prisma models are not registered for tenant scoping: ${unregistered.join(', ')}.\n` +
        'Add each model to TENANT_SCOPED_MODELS (it has a tenantId column) or to ' +
        'GLOBAL_MODELS (it is deliberately global) in core/prisma/model-registry.ts.',
    );
  }
}
