import { ValidateIf } from 'class-validator';
import { IsIn } from 'class-validator';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class UpdateProfileDto {
  @ValidateIf((_object, value) => value !== undefined)
  @IsString()
  @IsNotEmpty({ message: 'Họ tên không được để trống' })
  @MaxLength(100)
  fullName?: string;

  @ValidateIf((_object, value) => value !== undefined)
  @IsString()
  @IsNotEmpty({ message: 'Đơn vị tiền tệ không được để trống' })
  @MaxLength(10)
  @IsIn(['VND', 'USD', 'EUR'])
  currency?: string;
}
