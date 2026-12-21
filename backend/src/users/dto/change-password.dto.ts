import { IsNotEmpty, IsString, MaxLength, MinLength } from 'class-validator';

export class ChangePasswordDto {
  @IsString()
  @IsNotEmpty({ message: 'Mật khẩu hiện tại không được để trống' })
  currentPassword: string;

  @IsString()
  @MinLength(12, { message: 'Mật khẩu mới phải có ít nhất 12 ký tự' })
  @MaxLength(72)
  newPassword: string;
}
