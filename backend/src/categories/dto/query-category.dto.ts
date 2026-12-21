import { ValidateIf } from 'class-validator';
import { TransactionType } from '@prisma/client';
import { IsEnum } from 'class-validator';

export class QueryCategoryDto {
  @ValidateIf((_object, value) => value !== undefined)
  @IsEnum(TransactionType, {
    message: 'Loại danh mục phải là INCOME hoặc EXPENSE',
  })
  type?: TransactionType;
}
