import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsBoolean, IsOptional, IsString, MaxLength } from 'class-validator';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';
import { TasksService } from './tasks.service';
import {
  AddDependencyDto, CreateCommentDto, CreateLabelDto, CreateSubtaskDto,
  CreateTaskDto, MoveTaskDto, UpdateTaskDto,
} from './tasks.dto';

// Decorators are required: the global ValidationPipe whitelists (strips) undecorated fields.
class SubtaskUpdateDto {
  @IsOptional() @IsString() @MaxLength(200) title?: string;
  @IsOptional() @IsBoolean() done?: boolean;
}

@ApiTags('tasks')
@ApiBearerAuth()
@Controller()
export class TasksController {
  constructor(private readonly service: TasksService) {}

  private num(v?: string) { return v ? Number(v) : undefined; }

  // Tasks within a project
  @Post('workspaces/:workspaceId/projects/:projectId/tasks')
  create(@CurrentUser() u: AuthUser, @Param('workspaceId') ws: string, @Param('projectId') pid: string, @Body() dto: CreateTaskDto) {
    return this.service.create(ws, pid, u.id, dto);
  }

  @Get('workspaces/:workspaceId/projects/:projectId/tasks')
  listProject(@CurrentUser() u: AuthUser, @Param('workspaceId') ws: string, @Param('projectId') pid: string,
    @Query() q: Record<string, string>) {
    return this.service.list(ws, pid, u.id, {
      page: this.num(q.page), limit: this.num(q.limit), status: q.status, priority: q.priority,
      assigneeId: q.assigneeId, labelId: q.labelId, search: q.search,
      mine: q.mine === 'true', overdue: q.overdue === 'true', archived: q.archived === 'true',
      dueBefore: q.dueBefore, dueAfter: q.dueAfter,
    });
  }

  // My tasks / workspace-wide
  @Get('workspaces/:workspaceId/tasks')
  listWorkspace(@CurrentUser() u: AuthUser, @Param('workspaceId') ws: string, @Query() q: Record<string, string>) {
    return this.service.list(ws, '', u.id, {
      page: this.num(q.page), limit: this.num(q.limit), status: q.status, priority: q.priority,
      assigneeId: q.assigneeId, search: q.search, mine: q.mine === 'true', createdByMe: q.createdByMe === 'true',
      overdue: q.overdue === 'true', dueBefore: q.dueBefore, dueAfter: q.dueAfter,
    });
  }

  @Get('tasks/:taskId')
  getOne(@CurrentUser() u: AuthUser, @Query('workspaceId') ws: string, @Param('taskId') id: string) {
    return this.service.getOne(ws, id, u.id);
  }

  // Task operations scoped by workspace
  @Patch('workspaces/:workspaceId/tasks/:taskId')
  update(@CurrentUser() u: AuthUser, @Param('workspaceId') ws: string, @Param('taskId') id: string, @Body() dto: UpdateTaskDto) {
    return this.service.update(ws, id, u.id, dto);
  }

  @Post('workspaces/:workspaceId/tasks/:taskId/move')
  move(@CurrentUser() u: AuthUser, @Param('workspaceId') ws: string, @Param('taskId') id: string, @Body() dto: MoveTaskDto) {
    return this.service.move(ws, id, u.id, dto);
  }

  @Post('workspaces/:workspaceId/tasks/:taskId/duplicate')
  duplicate(@CurrentUser() u: AuthUser, @Param('workspaceId') ws: string, @Param('taskId') id: string) {
    return this.service.duplicate(ws, id, u.id);
  }

  @Post('workspaces/:workspaceId/tasks/:taskId/archive')
  archive(@CurrentUser() u: AuthUser, @Param('workspaceId') ws: string, @Param('taskId') id: string) {
    return this.service.archive(ws, id, u.id);
  }

  @Post('workspaces/:workspaceId/tasks/:taskId/restore')
  restore(@CurrentUser() u: AuthUser, @Param('workspaceId') ws: string, @Param('taskId') id: string) {
    return this.service.restore(ws, id, u.id);
  }

  @Delete('workspaces/:workspaceId/tasks/:taskId')
  remove(@CurrentUser() u: AuthUser, @Param('workspaceId') ws: string, @Param('taskId') id: string) {
    return this.service.remove(ws, id, u.id);
  }

  // Subtasks
  @Post('workspaces/:workspaceId/tasks/:taskId/subtasks')
  addSub(@CurrentUser() u: AuthUser, @Param('workspaceId') ws: string, @Param('taskId') id: string, @Body() dto: CreateSubtaskDto) {
    return this.service.addSubtask(ws, id, u.id, dto.title);
  }
  @Patch('workspaces/:workspaceId/tasks/:taskId/subtasks/:subtaskId')
  updateSub(@CurrentUser() u: AuthUser, @Param('workspaceId') ws: string, @Param('taskId') id: string, @Param('subtaskId') sid: string, @Body() dto: SubtaskUpdateDto) {
    return this.service.updateSubtask(ws, id, sid, u.id, dto);
  }
  @Delete('workspaces/:workspaceId/tasks/:taskId/subtasks/:subtaskId')
  removeSub(@CurrentUser() u: AuthUser, @Param('workspaceId') ws: string, @Param('taskId') id: string, @Param('subtaskId') sid: string) {
    return this.service.removeSubtask(ws, id, sid, u.id);
  }

  // Dependencies
  @Post('workspaces/:workspaceId/tasks/:taskId/dependencies')
  addDep(@CurrentUser() u: AuthUser, @Param('workspaceId') ws: string, @Param('taskId') id: string, @Body() dto: AddDependencyDto) {
    return this.service.addDependency(ws, id, u.id, dto.dependsOnId);
  }
  @Delete('workspaces/:workspaceId/tasks/:taskId/dependencies/:dependsOnId')
  removeDep(@CurrentUser() u: AuthUser, @Param('workspaceId') ws: string, @Param('taskId') id: string, @Param('dependsOnId') dep: string) {
    return this.service.removeDependency(ws, id, u.id, dep);
  }

  // Comments
  @Get('workspaces/:workspaceId/tasks/:taskId/comments')
  comments(@CurrentUser() u: AuthUser, @Param('workspaceId') ws: string, @Param('taskId') id: string) {
    return this.service.listComments(ws, id, u.id);
  }
  @Post('workspaces/:workspaceId/tasks/:taskId/comments')
  addComment(@CurrentUser() u: AuthUser, @Param('workspaceId') ws: string, @Param('taskId') id: string, @Body() dto: CreateCommentDto) {
    return this.service.addComment(ws, id, u.id, dto);
  }
  @Delete('workspaces/:workspaceId/tasks/:taskId/comments/:commentId')
  removeComment(@CurrentUser() u: AuthUser, @Param('workspaceId') ws: string, @Param('taskId') id: string, @Param('commentId') cid: string) {
    return this.service.removeComment(ws, id, cid, u.id);
  }

  // Labels
  @Get('workspaces/:workspaceId/labels')
  labels(@CurrentUser() u: AuthUser, @Param('workspaceId') ws: string) { return this.service.listLabels(ws, u.id); }
  @Post('workspaces/:workspaceId/labels')
  createLabel(@CurrentUser() u: AuthUser, @Param('workspaceId') ws: string, @Body() dto: CreateLabelDto) {
    return this.service.createLabel(ws, u.id, dto);
  }
  @Delete('workspaces/:workspaceId/labels/:labelId')
  removeLabel(@CurrentUser() u: AuthUser, @Param('workspaceId') ws: string, @Param('labelId') lid: string) {
    return this.service.removeLabel(ws, lid, u.id);
  }
}
