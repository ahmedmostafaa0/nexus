import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';
import { ProjectsService } from './projects.service';
import { CreateProjectDto, UpdateProjectDto } from './projects.dto';

@ApiTags('projects')
@ApiBearerAuth()
@Controller('workspaces/:workspaceId/projects')
export class ProjectsController {
  constructor(private readonly service: ProjectsService) {}

  @Post() create(@CurrentUser() u: AuthUser, @Param('workspaceId') ws: string, @Body() dto: CreateProjectDto) {
    return this.service.create(ws, u.id, dto);
  }
  @Get() list(@CurrentUser() u: AuthUser, @Param('workspaceId') ws: string, @Query('archived') archived?: string, @Query('search') search?: string) {
    return this.service.list(ws, u.id, { archived: archived === 'true', search });
  }
  @Get(':projectId') getOne(@CurrentUser() u: AuthUser, @Param('workspaceId') ws: string, @Param('projectId') id: string) {
    return this.service.getOne(ws, u.id, id);
  }
  @Patch(':projectId') update(@CurrentUser() u: AuthUser, @Param('workspaceId') ws: string, @Param('projectId') id: string, @Body() dto: UpdateProjectDto) {
    return this.service.update(ws, u.id, id, dto);
  }
  @Post(':projectId/archive') archive(@CurrentUser() u: AuthUser, @Param('workspaceId') ws: string, @Param('projectId') id: string) {
    return this.service.archive(ws, u.id, id);
  }
  @Post(':projectId/restore') restore(@CurrentUser() u: AuthUser, @Param('workspaceId') ws: string, @Param('projectId') id: string) {
    return this.service.restore(ws, u.id, id);
  }
  @Delete(':projectId') remove(@CurrentUser() u: AuthUser, @Param('workspaceId') ws: string, @Param('projectId') id: string) {
    return this.service.remove(ws, u.id, id);
  }
}
