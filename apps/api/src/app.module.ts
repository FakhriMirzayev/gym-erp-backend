import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';

import { AppConfigModule } from './core/config/config.module';
import { ContextModule } from './core/context/context.module';
import { RequestContextMiddleware } from './core/context/request-context.middleware';
import { LoggerModule } from './core/logger/logger.module';
import { PrismaModule } from './core/prisma/prisma.module';

import { GlobalExceptionFilter } from './common/filters/global-exception.filter';
import { AuthGuard } from './common/guards/auth.guard';
import { CsrfGuard } from './common/guards/csrf.guard';
import { PermissionsGuard } from './common/guards/permissions.guard';

import { AuditModule } from './modules/audit/audit.module';
import { AuthModule } from './modules/auth/auth.module';
import { RolesModule } from './modules/roles/roles.module';
import { SettingsModule } from './modules/settings/settings.module';
import { SystemModule } from './modules/system/system.module';
import { UsersModule } from './modules/users/users.module';

@Module({
  imports: [
    // Core - order matters: config and context before anything that reads them.
    AppConfigModule,
    ContextModule,
    LoggerModule,
    PrismaModule,

    ThrottlerModule.forRoot([{ name: 'default', ttl: 60_000, limit: 120 }]),

    // Cross-cutting
    SettingsModule,
    AuditModule,
    AuthModule,

    // Feature modules
    UsersModule,
    RolesModule,
    SystemModule,
  ],
  providers: [
    { provide: APP_FILTER, useClass: GlobalExceptionFilter },

    // Guard order is the security model, and it is intentional:
    //   throttle -> reject floods before any database work
    //   csrf     -> reject forged state changes before authenticating
    //   auth     -> establish identity and tenant context
    //   perms    -> authorise the specific action
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: CsrfGuard },
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_GUARD, useClass: PermissionsGuard },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RequestContextMiddleware).forRoutes('*');
  }
}
