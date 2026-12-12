import { Body, Controller, Delete, Get, Param, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';
import { WorkspacesService } from './workspaces.service';
import {
  AcceptInvitationDto, CreateWorkspaceDto, InviteDto, UpdateMemberRoleDto, UpdateWorkspaceDto,
} from './workspaces.dto';

@ApiTags('workspaces')
@ApiBearerAuth()
@Controller()
export class WorkspacesController {
  constructor(private readonly service: WorkspacesService) {}

  @Post('workspaces') create(@CurrentUser() user: AuthUser, @Body() dto: CreateWorkspaceDto) {
    return this.service.create(user.id, dto);
  }

  @Get('workspaces') list(@CurrentUser() user: AuthUser) { return this.service.listForUser(user.id); }

  @Post('invitations/accept') accept(@CurrentUser() user: AuthUser, @Body() dto: AcceptInvitationDto) {
    return this.service.acceptInvitation(dto.token, user.id);
  }

  @Get('workspaces/:workspaceId') getOne(@CurrentUser() user: AuthUser, @Param('workspaceId') id: string) {
    return this.service.getOne(id, user.id);
  }

  @Patch('workspaces/:workspaceId') update(@CurrentUser() user: AuthUser, @Param('workspaceId') id: string, @Body() dto: UpdateWorkspaceDto) {
    return this.service.update(id, user.id, dto);
  }

  @Delete('workspaces/:workspaceId') remove(@CurrentUser() user: AuthUser, @Param('workspaceId') id: string) {
    return this.service.remove(id, user.id);
  }

  @Get('workspaces/:workspaceId/members') members(@CurrentUser() user: AuthUser, @Param('workspaceId') id: string) {
    return this.service.listMembers(id, user.id);
  }

  @Patch('workspaces/:workspaceId/members/:memberId')
  updateMember(@CurrentUser() user: AuthUser, @Param('workspaceId') ws: string, @Param('memberId') member: string, @Body() dto: UpdateMemberRoleDto) {
    return this.service.updateMemberRole(ws, user.id, member, dto.role);
  }

  @Delete('workspaces/:workspaceId/members/:memberId')
  removeMember(@CurrentUser() user: AuthUser, @Param('workspaceId') ws: string, @Param('memberId') member: string) {
    return this.service.removeMember(ws, user.id, member);
  }

  @Post('workspaces/:workspaceId/members/:memberId/leave')
  leave(@CurrentUser() user: AuthUser, @Param('workspaceId') ws: string, @Param('memberId') member: string) {
    if (member !== user.id) return { ok: false, error: 'You can only remove yourself via this endpoint' };
    return this.service.leave(ws, user.id);
  }

  @Get('workspaces/:workspaceId/invitations') invitations(@CurrentUser() user: AuthUser, @Param('workspaceId') id: string) {
    return this.service.listInvitations(id, user.id);
  }

  @Post('workspaces/:workspaceId/invitations')
  invite(@CurrentUser() user: AuthUser, @Param('workspaceId') id: string, @Body() dto: InviteDto) {
    return this.service.invite(id, user.id, dto.email, dto.role);
  }

  @Delete('workspaces/:workspaceId/invitations/:invitationId')
  cancelInvitation(@CurrentUser() user: AuthUser, @Param('workspaceId') ws: string, @Param('invitationId') invId: string) {
    return this.service.cancelInvitation(ws, user.id, invId);
  }
}
