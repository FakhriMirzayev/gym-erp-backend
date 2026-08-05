import { Global, Module } from '@nestjs/common';
import { PrismaService } from './prisma.service';
import { RequestContextService } from '../context/request-context.service';
import { createExtendedPrisma, PRISMA } from './prisma.provider';

@Global()
@Module({
  providers: [
    PrismaService,
    {
      provide: PRISMA,
      inject: [PrismaService, RequestContextService],
      useFactory: (base: PrismaService, context: RequestContextService) =>
        createExtendedPrisma(base, context),
    },
  ],
  exports: [PRISMA, PrismaService],
})
export class PrismaModule {}
