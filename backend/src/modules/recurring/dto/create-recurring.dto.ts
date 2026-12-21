import { Max } from 'class-validator';
import { ValidateIf } from 'class-validator';
import { RecurringFrequency, TransactionType } from '@prisma/client';
import { Transform } from 'class-transformer';
import {
  IsDateString,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';

export class CreateRecurringDto {
  @Transform(({ value }) =>
    typeof value === 'string' && /^-?\d+(?:\.\d{1,2})?$/.test(value) ? Number(value) : value,
  )
  @IsInt({ message: 'walletId phải là số nguyên dương' })
  @Min(1)
  @Max(2147483647)
  walletId: number;

  @Transform(({ value }) =>
    typeof value === 'string' && /^-?\d+(?:\.\d{1,2})?$/.test(value) ? Number(value) : value,
  )
  @IsInt({ message: 'categoryId phải là số nguyên dương' })
  @Min(1)
  @Max(2147483647)
  categoryId: number;

  @IsEnum(TransactionType, {
    message: 'Loại giao dịch phải là INCOME hoặc EXPENSE',
  })
  type: TransactionType;

  @Transform(({ value }) =>
    typeof value === 'string' && /^-?\d+(?:\.\d{1,2})?$/.test(value) ? Number(value) : value,
  )
  @IsNumber(
    { maxDecimalPlaces: 2 },
    { message: 'Số tiền phải là số hợp lệ (tối đa 2 chữ số thập phân)' },
  )
  @IsPositive({ message: 'Số tiền phải lớn hơn 0' })
  amount: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string | null;

  @IsEnum(RecurringFrequency, {
    message: 'Tần suất phải là DAILY, WEEKLY, MONTHLY hoặc YEARLY',
  })
  frequency: RecurringFrequency;

  @IsDateString(
    { strict: true, strictSeparator: true },
    { message: 'startDate phải đúng định dạng ngày (YYYY-MM-DD)' },
  )
  startDate: string;

  @ValidateIf((_object, value) => value !== undefined)
  @IsDateString(
    { strict: true, strictSeparator: true },
    { message: 'endDate phải đúng định dạng ngày (YYYY-MM-DD)' },
  )
  endDate?: string;
}
