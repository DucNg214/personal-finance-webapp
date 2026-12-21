import { ValidateIf } from 'class-validator';
import { BudgetPeriod } from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsDateString, IsEnum, IsNumber, IsPositive } from 'class-validator';

export class UpdateBudgetDto {
  @ValidateIf((_object, value) => value !== undefined)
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
  amount?: number;

  @ValidateIf((_object, value) => value !== undefined)
  @IsEnum(BudgetPeriod, {
    message: 'Chu kỳ ngân sách phải là WEEKLY hoặc MONTHLY',
  })
  period?: BudgetPeriod;

  @ValidateIf((_object, value) => value !== undefined)
  @IsDateString(
    { strict: true, strictSeparator: true },
    { message: 'startDate phải đúng định dạng ngày (YYYY-MM-DD)' },
  )
  startDate?: string;

  @ValidateIf((_object, value) => value !== undefined)
  @IsDateString(
    { strict: true, strictSeparator: true },
    { message: 'endDate phải đúng định dạng ngày (YYYY-MM-DD)' },
  )
  endDate?: string;
}
