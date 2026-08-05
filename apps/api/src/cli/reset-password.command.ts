import type { INestApplicationContext } from '@nestjs/common';
import { AuditAction, AuditEntity, UserStatus } from '@gym-erp/shared';
import { PrismaService } from '../core/prisma/prisma.service';
import { PasswordService } from '../modules/auth/password.service';
import { ask, askConfirm, askPassword } from './prompt';

/**
 * Recovery path for a locked-out administrator.
 *
 * Requires shell access to the server, which is the point: it is the escape
 * hatch that removes any argument for a default account or a backdoor.
 */
export async function runResetPassword(
  app: INestApplicationContext,
): Promise<void> {
  const prisma = app.get(PrismaService);
  const passwords = app.get(PasswordService);

  const username = (
    process.argv[3] ?? (await ask('Username to reset', { required: true }))
  )
    .trim()
    .toLowerCase();

  const user = await prisma.user.findFirst({
    where: { username },
    select: {
      id: true,
      tenantId: true,
      username: true,
      fullName: true,
      deletedAt: true,
      role: { select: { key: true, name: true } },
    },
  });

  if (!user) {
    throw new Error(`No user found with username "${username}".`);
  }

  process.stdout.write(
    `\nFound: ${user.fullName} (${user.username}) - role ${user.role.name}` +
      `${user.deletedAt ? ' [ARCHIVED]' : ''}\n\n`,
  );

  if (!(await askConfirm('Reset this account\u2019s password?'))) {
    process.stdout.write('Cancelled. Nothing was changed.\n');
    return;
  }

  const password = await askPassword('New password');
  const confirmation = await askPassword('Confirm password');
  if (password !== confirmation) throw new Error('Passwords do not match.');

  passwords.assertStrong(password, { admin: user.role.key === 'OWNER' });

  const passwordHash = await passwords.hash(password);

  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: user.id },
      data: {
        passwordHash,
        passwordChangedAt: new Date(),
        mustChangePassword: false,
        failedLoginCount: 0,
        lockedUntil: null,
        // A reset also clears the archive/disable flags, since this command
        // exists precisely to restore access.
        deletedAt: null,
        status: UserStatus.ACTIVE,
      },
    });

    // Every existing session is invalidated: if the account was compromised,
    // leaving sessions alive would defeat the reset.
    await tx.session.updateMany({
      where: { userId: user.id, revokedAt: null },
      data: { revokedAt: new Date(), revokedReason: 'CLI_PASSWORD_RESET' },
    });

    await tx.auditLog.create({
      data: {
        tenantId: user.tenantId,
        userId: user.id,
        action: AuditAction.PASSWORD_RESET,
        entityType: AuditEntity.USER,
        entityId: user.id,
        summary: `Password reset via server CLI for ${user.username}`,
      },
    });
  });

  process.stdout.write('\nPassword reset. All existing sessions were revoked.\n\n');
}
