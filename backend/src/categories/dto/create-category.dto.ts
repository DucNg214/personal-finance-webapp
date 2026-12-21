import { Max } from 'class-validator';
import { ValidateIf } from 'class-validator';
import { TransactionType } from '@prisma/client';
import { Transform } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';

export class CreateCategoryDto {
  @IsString()
  @IsNotEmpty({ message: 'Tên danh mục không được để trống' })
  @MaxLength(100)
  name: string;

  @IsEnum(TransactionType, {
    message: 'Loại danh mục phải là INCOME hoặc EXPENSE',
  })
  type: TransactionType;

  @ValidateIf((_object, value) => value !== undefined)
  @Transform(({ value }) =>
    typeof value === 'string' && /^-?\d+(?:\.\d{1,2})?$/.test(value) ? Number(value) : value,
  )
  @IsInt({ message: 'parentId phải là số nguyên dương' })
  @Min(1, { message: 'parentId phải lớn hơn hoặc bằng 1' })
  @Max(2147483647)
  parentId?: number;

  @ValidateIf((_object, value) => value !== undefined)
  @IsString()
  @MaxLength(50)
  icon?: string;

  @ValidateIf((_object, value) => value !== undefined)
  @IsString()
  @MaxLength(20)
  color?: string;
}
