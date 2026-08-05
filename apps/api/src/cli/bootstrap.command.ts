import { createId } from '@paralleldrive/cuid2';
import {
  AuditAction,
  AuditEntity,
  DEFAULT_ROLE_DEFINITIONS,
  DEFAULT_ROLE_PERMISSIONS,
  RoleKey,
  TENANT_SLUG_PATTERN,
  USERNAME_POLICY,
} from '@gym-erp/shared';
import type { INestApplicationContext } from '@nestjs/common';
import { PrismaService } from '../core/prisma/prisma.service';
import { PasswordService } from '../modules/auth/password.service';
import { SettingsService } from '../modules/settings/settings.service';
import { ask, askConfirm, askPassword } from './prompt';

/**
 * Creates the tenant, its system roles, its default settings and the first
 * owner account.
 *
 * There is no default administrator and no seeded password. Credentials are
 * either prompted for interactively (preferred - nothing touches disk or shell
 * history) or read from BOOTSTRAP_* environment variables for automation.
 *
 * What this command creates is system reference data required for the
 * application to run. It creates no members, no products, no sales and no
 * statistics.
 */
export async function runBootstrap(app: INestApplicationContext): Promise<void> {
  const prisma = app.get(PrismaService);
  const passwords = app.get(PasswordService);

  const existingTenant = await prisma.tenant.findFirst({ select: { id: true, name: true } });
  if (existingTenant) {
    process.stdout.write(
      `\nA tenant already exists ("${existingTenant.name}"). Bootstrap has already been run.\n` +
        'Use `cli reset-password` if you have lost access to the owner account.\n\n',
    );
    return;
  }

  process.stdout.write('\n=== Gym ERP bootstrap ===\n\n');

  const interactive = !process.env.BOOTSTRAP_ADMIN_PASSWORD;

  const tenantName =
    process.env.BOOTSTRAP_TENANT_NAME ??
    (await ask('Gym name', { required: true }));

  const tenantSlug = (
    process.env.BOOTSTRAP_TENANT_SLUG ??
    (await ask('Gym slug (lowercase, url-safe)', {
      required: true,
      default: slugify(tenantName),
    }))
  ).toLowerCase();

  if (!TENANT_SLUG_PATTERN.test(tenantSlug)) {
    throw new Error(
      'Slug must be lowercase letters, digits and hyphens, starting with a letter or digit.',
    );
  }

  const username = (
    process.env.BOOTSTRAP_ADMIN_USERNAME ??
    (await ask('Owner username', { required: true }))
  )
    .trim()
    .toLowerCase();

  if (!USERNAME_POLICY.PATTERN.test(username)) {
    throw new Error(
      'Username must be 3-48 characters: lowercase letters, digits, dot, underscore or hyphen.',
    );
  }

  const fullName =
    process.env.BOOTSTRAP_ADMIN_FULLNAME ??
    (await ask('Owner full name', { required: true }));

  let password: string;
  if (process.env.BOOTSTRAP_ADMIN_PASSWORD) {
    password = process.env.BOOTSTRAP_ADMIN_PASSWORD;
  } else {
    password = await askPassword('Owner password');
    const confirmation = await askPassword('Confirm password');
    if (password !== confirmation) {
      throw new Error('Passwords do not match.');
    }
  }

  // Owner accounts are held to the higher length bar.
  passwords.assertStrong(password, { admin: true });

  if (interactive) {
    process.stdout.write(
      `\nAbout to create:\n` +
        `  Gym:      ${tenantName} (${tenantSlug})\n` +
        `  Owner:    ${fullName} (${username})\n\n`,
    );
    if (!(await askConfirm('Proceed?'))) {
      process.stdout.write('Cancelled. Nothing was written.\n');
      return;
    }
  }

  const passwordHash = await passwords.hash(password);
  const tenantId = createId();
  const now = new Date();

  // One transaction: a half-created tenant with roles but no owner, or an
  // owner with no settings, would be worse than a clean failure.
  await prisma.$transaction(async (tx) => {
    await tx.tenant.create({
      data: { id: tenantId, name: tenantName, slug: tenantSlug },
    });

    const roleIds = new Map<string, string>();
    for (const definition of DEFAULT_ROLE_DEFINITIONS) {
      const id = createId();
      roleIds.set(definition.key, id);
      await tx.role.create({
        data: {
          id,
          tenantId,
          key: definition.key,
          name: definition.name,
          description: definition.description,
          permissions: DEFAULT_ROLE_PERMISSIONS[definition.key],
          isSystem: true,
          sortOrder: definition.sortOrder,
        },
      });
    }

    const ownerRoleId = roleIds.get(RoleKey.OWNER);
    if (!ownerRoleId) throw new Error('Owner role was not created.');

    const settingsCount = await SettingsService.seedDefaults(
      tx as never,
      tenantId,
    );

    const ownerId = createId();
    await tx.user.create({
      data: {
        id: ownerId,
        tenantId,
        roleId: ownerRoleId,
        username,
        fullName,
        passwordHash,
        passwordChangedAt: now,
        mustChangePassword: false,
      },
    });

    await tx.auditLog.create({
      data: {
        tenantId,
        userId: ownerId,
        action: AuditAction.TENANT_BOOTSTRAPPED,
        entityType: AuditEntity.TENANT,
        entityId: tenantId,
        summary: `Bootstrapped tenant ${tenantName} with owner ${username}`,
      },
    });

    process.stdout.write(
      `\nCreated tenant, ${DEFAULT_ROLE_DEFINITIONS.length} roles, ${settingsCount} settings and the owner account.\n`,
    );
  });

  process.stdout.write(
    'Bootstrap complete. Sign in with the owner username you just chose.\n' +
      'Gym name, phone and address are empty by design - set them in Settings.\n\n',
  );
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}
