import { ApiProperty } from '@nestjs/swagger';
import { TaskPriority, TaskStatus } from '@prisma/client';
import {
  ArrayUnique, IsArray, IsEnum, IsNumber, IsOptional, IsString, MaxLength, MinLength,
} from 'class-validator';

export class CreateTaskDto {
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(200) title!: string;
  @ApiProperty({ required: false }) @IsOptional() @IsString() description?: string;
  @ApiProperty({ required: false, enum: TaskStatus }) @IsOptional() @IsEnum(TaskStatus) status?: TaskStatus;
  @ApiProperty({ required: false, enum: TaskPriority }) @IsOptional() @IsEnum(TaskPriority) priority?: TaskPriority;
  @ApiProperty({ required: false }) @IsOptional() @IsString() dueDate?: string;
  @ApiProperty({ required: false }) @IsOptional() @IsString() startDate?: string;
  @ApiProperty({ required: false, type: [String] }) @IsOptional() @IsArray() @ArrayUnique() @IsString({ each: true }) assigneeIds?: string[];
  @ApiProperty({ required: false, type: [String] }) @IsOptional() @IsArray() @ArrayUnique() @IsString({ each: true }) labelIds?: string[];
  @ApiProperty({ required: false, type: [String] }) @IsOptional() @IsArray() @ArrayUnique() @IsString({ each: true }) dependsOnIds?: string[];
}

export class UpdateTaskDto {
  @ApiProperty({ required: false }) @IsOptional() @IsString() @MaxLength(200) title?: string;
  @ApiProperty({ required: false }) @IsOptional() @IsString() description?: string;
  @ApiProperty({ required: false, enum: TaskStatus }) @IsOptional() @IsEnum(TaskStatus) status?: TaskStatus;
  @ApiProperty({ required: false, enum: TaskPriority }) @IsOptional() @IsEnum(TaskPriority) priority?: TaskPriority;
  @ApiProperty({ required: false }) @IsOptional() @IsString() dueDate?: string;
  @ApiProperty({ required: false }) @IsOptional() @IsString() startDate?: string;
  @ApiProperty({ required: false }) @IsOptional() @IsNumber() position?: number;
  @ApiProperty({ required: false, type: [String] }) @IsOptional() @IsArray() @ArrayUnique() @IsString({ each: true }) assigneeIds?: string[];
  @ApiProperty({ required: false, type: [String] }) @IsOptional() @IsArray() @ArrayUnique() @IsString({ each: true }) labelIds?: string[];
}

export class MoveTaskDto {
  @ApiProperty({ enum: TaskStatus }) @IsEnum(TaskStatus) status!: TaskStatus;
  @ApiProperty({ required: false }) @IsOptional() @IsNumber() position?: number;
}

export class CreateSubtaskDto {
  @ApiProperty() @IsString() @MinLength(1) title!: string;
}

export class CreateCommentDto {
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(5000) body!: string;
  @ApiProperty({ required: false }) @IsOptional() @IsString() parentId?: string;
}

export class CreateLabelDto {
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(40) name!: string;
  @ApiProperty({ required: false }) @IsOptional() @IsString() color?: string;
}

export class AddDependencyDto {
  @ApiProperty() @IsString() dependsOnId!: string;
}
