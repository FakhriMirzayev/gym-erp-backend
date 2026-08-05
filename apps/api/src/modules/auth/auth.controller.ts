import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Res,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import type { LoginResponse, OkResponse, SessionSummary } from '@gym-erp/shared';
import { Public } from '../../common/decorators/public.decorator';
import {
  CurrentUser,
  type CurrentUserPayload,
} from '../../common/decorators/current-user.decorator';
import { AppConfigService } from '../../core/config/app-config.service';
import { AuthService } from './auth.service';
import { ChangePasswordDto, LoginDto, SessionIdParamDto } from './dto/auth.dto';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly config: AppConfigService,
  ) {}

  /**
   * Rate limited independently of the global default: brute force is the
   * threat this endpoint exists to resist.
   */
  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(
    @Body() dto: LoginDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<LoginResponse> {
    const { user, token, expiresAt } = await this.auth.login(dto);

    res.cookie(this.config.sessionCookieName, token, {
      httpOnly: true,
      secure: this.config.isProduction,
      sameSite: 'lax',
      path: '/',
      expires: expiresAt,
    });

    return { user };
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  async logout(
    @CurrentUser() user: CurrentUserPayload,
    @Res({ passthrough: true }) res: Response,
  ): Promise<OkResponse> {
    await this.auth.logout(user);
    res.clearCookie(this.config.sessionCookieName, { path: '/' });
    return { ok: true };
  }

  @Get('me')
  async me(@CurrentUser('id') userId: string) {
    return this.auth.me(userId);
  }

  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('change-password')
  @HttpCode(HttpStatus.OK)
  async changePassword(
    @CurrentUser() user: CurrentUserPayload,
    @Body() dto: ChangePasswordDto,
  ): Promise<OkResponse> {
    await this.auth.changePassword(user, dto.currentPassword, dto.newPassword);
    return { ok: true };
  }

  @Get('sessions')
  async sessions(
    @CurrentUser() user: CurrentUserPayload,
  ): Promise<SessionSummary[]> {
    return this.auth.listSessions(user);
  }

  @Delete('sessions/:id')
  @HttpCode(HttpStatus.OK)
  async revokeSession(
    @CurrentUser() user: CurrentUserPayload,
    @Param() params: SessionIdParamDto,
  ): Promise<OkResponse> {
    await this.auth.revokeSession(user, params.id);
    return { ok: true };
  }
}
