import { Controller, Get } from '@nestjs/common';
import { Public } from '../../common/decorators/public.decorator';
import { PrismaService } from '../../core/prisma/prisma.service';
import { AppConfigService } from '../../core/config/app-config.service';

@Controller('system')
export class SystemController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfigService,
  ) {}

  /**
   * Liveness + database reachability.
   *
   * Public and deliberately terse: it must not disclose version numbers,
   * table names or configuration to an unauthenticated caller.
   */
  @Public()
  @Get('health')
  async health(): Promise<{ status: 'ok' | 'degraded'; database: boolean }> {
    let database = false;
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      database = true;
    } catch {
      database = false;
    }

    void this.config;
    return { status: database ? 'ok' : 'degraded', database };
  }
}
