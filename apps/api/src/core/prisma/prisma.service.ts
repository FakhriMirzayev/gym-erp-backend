import {
  Injectable,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { Prisma, PrismaClient } from '@prisma/client';
import { AppLogger } from '../logger/app-logger.service';
import { AppConfigService } from '../config/app-config.service';
import { assertModelRegistryComplete } from './model-registry';

/**
 * Unextended Prisma client.
 *
 * Not injected into services directly - `PRISMA` (the extended client) is.
 * This exists so the extensions have something to wrap, and so migrations and
 * connection lifecycle have a single owner.
 */
@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  constructor(
    private readonly logger: AppLogger,
    config: AppConfigService,
  ) {
    super({
      log: config.isDevelopment ? ['warn', 'error'] : ['error'],
      errorFormat: 'minimal',
    });
  }

  async onModuleInit(): Promise<void> {
    // Fail at startup if a model was added to the schema without deciding
    // whether it is tenant-scoped.
    assertModelRegistryComplete(Prisma.dmmf.datamodel.models.map((m) => m.name));

    await this.$connect();
    this.logger.log('Database connected', 'PrismaService');
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
