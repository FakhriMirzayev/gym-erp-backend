import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { RequestContextService } from '../core/context/request-context.service';
import { runBootstrap } from './bootstrap.command';
import { runResetPassword } from './reset-password.command';

const COMMANDS = {
  bootstrap: runBootstrap,
  'reset-password': runResetPassword,
} as const;

type CommandName = keyof typeof COMMANDS;

async function main(): Promise<void> {
  const name = process.argv[2] as CommandName | undefined;

  if (!name || !(name in COMMANDS)) {
    process.stdout.write(
      '\nGym ERP CLI\n\n' +
        'Usage: pnpm cli <command>\n\n' +
        'Commands:\n' +
        '  bootstrap                 Create the tenant, roles, settings and owner account\n' +
        '  reset-password [username] Reset a user password and revoke their sessions\n\n',
    );
    process.exit(name ? 1 : 0);
  }

  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  });

  try {
    const context = app.get(RequestContextService);
    // CLI work spans tenants by definition, so it runs outside tenant scoping.
    // This is the only place besides scheduled jobs where that is permitted.
    await context.runAsSystem('cli', async () => {
      await COMMANDS[name](app);
    });
  } finally {
    await app.close();
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`\nError: ${message}\n\n`);
  process.exit(1);
});
