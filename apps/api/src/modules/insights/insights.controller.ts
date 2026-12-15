import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';
import { InsightsService } from './insights.service';

@ApiTags('insights')
@ApiBearerAuth()
@Controller()
export class InsightsController {
  constructor(private readonly insights: InsightsService) {}

  /** Personal/workspace dashboard computed from real data. */
  @Get('workspaces/:workspaceId/dashboard')
  dashboard(@CurrentUser() u: AuthUser, @Param('workspaceId') workspaceId: string) {
    return this.insights.dashboard(workspaceId, u.id);
  }

  @Get('workspaces/:workspaceId/activity')
  activity(
    @CurrentUser() u: AuthUser, @Param('workspaceId') workspaceId: string,
    @Query('page') page?: string, @Query('limit') limit?: string, @Query('projectId') projectId?: string,
  ) {
    return this.insights.activity(workspaceId, u.id, {
      page: page ? Number(page) : 1,
      limit: limit ? Number(limit) : 20,
      projectId,
    });
  }

  /** Unified search across projects, tasks, members, comments — tenant-scoped. */
  @Get('workspaces/:workspaceId/search')
  search(@CurrentUser() u: AuthUser, @Param('workspaceId') workspaceId: string, @Query('q') q = '') {
    return this.insights.search(workspaceId, u.id, q);
  }
}
