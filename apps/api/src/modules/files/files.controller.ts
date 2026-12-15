import {
  BadRequestException, Controller, Delete, Get, InternalServerErrorException, Logger,
  NotFoundException, Param, Post, Res, UploadedFile, UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../common/prisma.service';
import { RbacService } from '../../common/rbac/rbac.service';
import { StorageService } from '../../common/services/storage.service';
import { BillingService } from '../billing/billing.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';

const MAX_BYTES = 25 * 1024 * 1024;
const ALLOWED_MIME = new Set([
  'image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/svg+xml',
  'application/pdf', 'text/plain', 'text/markdown',
  'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint', 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/zip',
]);

@ApiTags('files')
@ApiBearerAuth()
@Controller('workspaces/:workspaceId')
export class FilesController {
  private readonly logger = new Logger(FilesController.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly rbac: RbacService,
    private readonly storage: StorageService,
    private readonly billing: BillingService,
    private readonly realtime: RealtimeGateway,
  ) {}

  @Post('tasks/:taskId/attachments')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_BYTES } }))
  async upload(
    @CurrentUser() u: AuthUser, @Param('workspaceId') ws: string, @Param('taskId') taskId: string,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    await this.rbac.assert(ws, u.id, 'file:upload');
    if (!file) throw new BadRequestException('No file provided');
    if (!ALLOWED_MIME.has(file.mimetype)) {
      throw new BadRequestException(`File type not allowed: ${file.mimetype}`);
    }
    const task = await this.prisma.task.findFirst({ where: { id: taskId, workspaceId: ws } });
    if (!task) throw new NotFoundException('Task not found');
    await this.billing.assertWithinLimit(ws, 'storage', file.size);
    const key = this.storage.generateKey(ws, file.originalname);
    try {
      await this.storage.save(key, file.buffer);
    } catch (err) {
      // e.g. Cloudinary rejects the upload (plan file-size limit, network).
      // Log the provider message server-side; return a generic client error.
      this.logger.error(`storage save failed for workspace=${ws}: ${(err as Error).message}`);
      throw new InternalServerErrorException('File upload to storage failed');
    }
    let attachment;
    try {
      attachment = await this.prisma.attachment.create({
        data: {
          taskId, workspaceId: ws, filename: file.originalname, storageKey: key,
          mimeType: file.mimetype, size: file.size, uploadedById: u.id,
        },
        include: { uploadedBy: { select: { id: true, name: true } } },
      });
    } catch (err) {
      // The row failed to persist — remove the just-stored blob so it is not
      // orphaned in storage with no database reference.
      await this.storage.delete(key);
      throw err;
    }
    this.realtime.emitToWorkspace(ws, 'task:updated', { id: taskId, attachment });
    return attachment;
  }

  @Get('files/:fileId/download')
  async download(@CurrentUser() u: AuthUser, @Param('workspaceId') ws: string, @Param('fileId') fileId: string, @Res() res: Response) {
    await this.rbac.getMembership(ws, u.id);
    const file = await this.prisma.attachment.findFirst({ where: { id: fileId, workspaceId: ws } });
    if (!file) throw new NotFoundException('File not found');
    let buffer: Buffer;
    try {
      buffer = await this.storage.read(file.storageKey);
    } catch (err) {
      this.logger.error(`storage read failed for file=${fileId}: ${(err as Error).message}`);
      throw new InternalServerErrorException('File download from storage failed');
    }
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(file.filename)}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(buffer);
  }

  @Delete('files/:fileId')
  async remove(@CurrentUser() u: AuthUser, @Param('workspaceId') ws: string, @Param('fileId') fileId: string) {
    await this.rbac.assert(ws, u.id, 'file:delete');
    const file = await this.prisma.attachment.findFirst({ where: { id: fileId, workspaceId: ws } });
    if (!file) throw new NotFoundException('File not found');
    // Row first, then blob: if the row delete fails the file stays reachable
    // instead of pointing at a deleted blob (StorageService.delete never throws).
    await this.prisma.attachment.delete({ where: { id: fileId } });
    await this.storage.delete(file.storageKey);
    return { ok: true };
  }
}
