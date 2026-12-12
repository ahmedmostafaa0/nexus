import { ApiProperty } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { IsEmail, IsEnum, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class CreateWorkspaceDto {
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(80) name!: string;
  @ApiProperty({ required: false }) @IsOptional() @IsString() description?: string;
  @ApiProperty({ required: false }) @IsOptional() @IsString() color?: string;
}

export class UpdateWorkspaceDto {
  @ApiProperty({ required: false }) @IsOptional() @IsString() @MaxLength(80) name?: string;
  @ApiProperty({ required: false }) @IsOptional() @IsString() description?: string;
  @ApiProperty({ required: false }) @IsOptional() @IsString() color?: string;
}

export class InviteDto {
  @ApiProperty() @IsEmail() email!: string;
  @ApiProperty({ enum: Role, default: Role.MEMBER }) @IsEnum(Role) role: Role = Role.MEMBER;
}

export class AcceptInvitationDto { @ApiProperty() @IsString() token!: string }

export class UpdateMemberRoleDto { @ApiProperty({ enum: Role }) @IsEnum(Role) role!: Role }
