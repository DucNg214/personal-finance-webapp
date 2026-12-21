import { Max } from 'class-validator';
import { ValidateIf } from 'class-validator';
import { BudgetPeriod } from '@prisma/client';
import { Transform } from 'class-transformer';
import {
  IsDateString,
  IsEnum,
  IsInt,
  IsNumber,
  IsPositive,
  Min,
} from 'class-validator';

import { IsIn } from 'class-validator';
export class CreateBudgetDto {
  @ValidateIf((_object, value) => value !== undefined)
  @IsIn(['VND', 'USD', 'EUR'])
  currency?: string;
  @Transform(({ value }) =>
    typeof value === 'string' && /^-?\d+(?:\.\d{1,2})?$/.test(value) ? Number(value) : value,
  )
  @IsInt({ message: 'categoryId phải là số nguyên dương' })
  @Min(1)
  @Max(2147483647)
  categoryId: number;

  @Transform(({ value }) =>
    typeof value === 'string' && /^-?\d+(?:\.\d{1,2})?$/.test(value) ? Number(value) : value,
  )
  @IsNumber(
    { maxDecimalPlaces: 2 },
    {
      message:
        'Hạn mức ngân sách phải là số hợp lệ (tối đa 2 chữ số thập phân)',
    },
  )
  @IsPositive({ message: 'Hạn mức ngân sách phải lớn hơn 0' })
  amount: number;

  @IsEnum(BudgetPeriod, {
    message: 'Chu kỳ ngân sách phải là WEEKLY hoặc MONTHLY',
  })
  period: BudgetPeriod;

  @IsDateString(
    { strict: true, strictSeparator: true },
    { message: 'startDate phải đúng định dạng ngày (YYYY-MM-DD)' },
  )
  startDate: string;

  @IsDateString(
    { strict: true, strictSeparator: true },
    { message: 'endDate phải đúng định dạng ngày (YYYY-MM-DD)' },
  )
  endDate: string;
}
