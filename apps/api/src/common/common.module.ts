import { Global, Module } from '@nestjs/common';
import { PrismaService } from './prisma.service';
import { RbacService } from './rbac/rbac.service';
import { MailerService } from './services/mailer.service';
import { StorageService } from './services/storage.service';

@Global()
@Module({
  providers: [PrismaService, RbacService, MailerService, StorageService],
  exports: [PrismaService, RbacService, MailerService, StorageService],
})
export class CommonModule {}
