import { ValidateIf } from 'class-validator';
import { IsIn } from 'class-validator';
import {
  IsEmail,
  IsNotEmpty,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

export class RegisterDto {
  @IsEmail({}, { message: 'Email không hợp lệ' })
  email: string;

  @IsString()
  @MinLength(12, { message: 'Mật khẩu phải có ít nhất 12 ký tự' })
  @MaxLength(72)
  password: string;

  @IsString()
  @IsNotEmpty({ message: 'Họ tên không được để trống' })
  @MaxLength(100)
  fullName: string;

  @ValidateIf((_object, value) => value !== undefined)
  @IsString()
  @MaxLength(10)
  @IsIn(['VND', 'USD', 'EUR'])
  currency?: string;
}
