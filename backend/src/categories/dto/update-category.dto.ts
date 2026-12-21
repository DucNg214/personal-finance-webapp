import { Max } from 'class-validator';
import { ValidateIf } from 'class-validator';
import { Transform } from 'class-transformer';
import {
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';

export class UpdateCategoryDto {
  @ValidateIf((_object, value) => value !== undefined)
  @IsString()
  @IsNotEmpty({ message: 'Tên danh mục không được để trống' })
  @MaxLength(100)
  name?: string;

  @IsOptional()
  @Transform(({ value }) =>
    typeof value === 'string' && /^-?\d+(?:\.\d{1,2})?$/.test(value) ? Number(value) : value,
  )
  @IsInt({ message: 'parentId phải là số nguyên dương' })
  @Min(1, { message: 'parentId phải lớn hơn hoặc bằng 1' })
  @Max(2147483647)
  parentId?: number | null;

  @ValidateIf((_object, value) => value !== undefined)
  @IsString()
  @MaxLength(50)
  icon?: string;

  @ValidateIf((_object, value) => value !== undefined)
  @IsString()
  @MaxLength(20)
  color?: string;
}
