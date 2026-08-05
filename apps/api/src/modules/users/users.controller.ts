import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { Permission, type OkResponse } from '@gym-erp/shared';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import {
  CurrentUser,
  type CurrentUserPayload,
} from '../../common/decorators/current-user.decorator';
import { UsersService } from './users.service';
import {
  CreateUserDto,
  ListUsersQueryDto,
  ResetPasswordDto,
  SetStatusDto,
  UpdateUserDto,
  UserIdParamDto,
} from './dto/user.dto';

@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @RequirePermissions(Permission.USERS_READ)
  @Get()
  list(@Query() query: ListUsersQueryDto) {
    return this.users.list(query);
  }

  @RequirePermissions(Permission.USERS_READ)
  @Get(':id')
  findOne(@Param() params: UserIdParamDto) {
    return this.users.findOne(params.id);
  }

  @RequirePermissions(Permission.USERS_WRITE)
  @Post()
  create(@Body() dto: CreateUserDto, @CurrentUser() actor: CurrentUserPayload) {
    return this.users.create(dto, actor);
  }

  @RequirePermissions(Permission.USERS_WRITE)
  @Patch(':id')
  update(
    @Param() params: UserIdParamDto,
    @Body() dto: UpdateUserDto,
    @CurrentUser() actor: CurrentUserPayload,
  ) {
    return this.users.update(params.id, dto, actor);
  }

  @RequirePermissions(Permission.USERS_WRITE)
  @Post(':id/status')
  setStatus(
    @Param() params: UserIdParamDto,
    @Body() dto: SetStatusDto,
    @CurrentUser() actor: CurrentUserPayload,
  ) {
    return this.users.setStatus(params.id, dto, actor);
  }

  @RequirePermissions(Permission.USERS_RESET_PASSWORD)
  @Post(':id/reset-password')
  @HttpCode(HttpStatus.OK)
  async resetPassword(
    @Param() params: UserIdParamDto,
    @Body() dto: ResetPasswordDto,
    @CurrentUser() actor: CurrentUserPayload,
  ): Promise<OkResponse> {
    await this.users.resetPassword(params.id, dto, actor);
    return { ok: true };
  }

  /** Archives the user. Hard deletion is not offered: history must survive. */
  @RequirePermissions(Permission.USERS_ARCHIVE)
  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  async archive(
    @Param() params: UserIdParamDto,
    @CurrentUser() actor: CurrentUserPayload,
  ): Promise<OkResponse> {
    await this.users.archive(params.id, actor);
    return { ok: true };
  }

  @RequirePermissions(Permission.USERS_ARCHIVE)
  @Post(':id/restore')
  restore(
    @Param() params: UserIdParamDto,
    @CurrentUser() actor: CurrentUserPayload,
  ) {
    return this.users.restore(params.id, actor);
  }
}
