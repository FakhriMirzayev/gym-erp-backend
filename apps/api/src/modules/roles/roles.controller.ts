import { Controller, Get, Param } from '@nestjs/common';
import { Permission } from '@gym-erp/shared';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { IdParamDto } from '../../common/dto/id-param.dto';
import { RolesService } from './roles.service';

@Controller('roles')
export class RolesController {
  constructor(private readonly roles: RolesService) {}

  @RequirePermissions(Permission.ROLES_READ)
  @Get()
  list() {
    return this.roles.list();
  }

  @RequirePermissions(Permission.ROLES_READ)
  @Get('permissions')
  listPermissions() {
    return this.roles.listPermissions();
  }

  @RequirePermissions(Permission.ROLES_READ)
  @Get(':id')
  findOne(@Param() params: IdParamDto) {
    return this.roles.findOne(params.id);
  }
}
