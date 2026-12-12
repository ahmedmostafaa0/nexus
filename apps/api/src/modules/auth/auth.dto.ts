import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsOptional, IsString, MinLength, MaxLength } from 'class-validator';

export class RegisterDto {
  @ApiProperty() @IsEmail() email!: string;
  @ApiProperty() @IsString() @MinLength(8) @MaxLength(128) password!: string;
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(80) name!: string;
}

export class LoginDto {
  @ApiProperty() @IsEmail() email!: string;
  @ApiProperty() @IsString() password!: string;
}

export class RefreshDto { @ApiProperty() @IsString() refreshToken!: string }
export class ForgotPasswordDto { @ApiProperty() @IsEmail() email!: string }
export class ResetPasswordDto {
  @ApiProperty() @IsString() token!: string;
  @ApiProperty() @MinLength(8) password!: string;
}
export class VerifyEmailDto { @ApiProperty() @IsString() token!: string }
export class ResendVerificationDto { @ApiProperty() @IsEmail() email!: string }
