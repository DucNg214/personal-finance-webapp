import { Max } from 'class-validator';
import { ValidateIf } from 'class-validator';
import { TransactionType } from '@prisma/client';
import { Transform } from 'class-transformer';
import {
  IsDateString,
  IsEnum,
  IsIn,
  IsInt,
  IsNumber,
  IsString,
  Min,
} from 'class-validator';

export class ExportTransactionDto {
  @ValidateIf((_object, value) => value !== undefined)
  @IsEnum(TransactionType)
  type?: TransactionType;

  @ValidateIf((_object, value) => value !== undefined)
  @IsString()
  keyword?: string;

  @ValidateIf((_object, value) => value !== undefined)
  @IsIn(['xlsx', 'csv'], { message: 'format phải là xlsx hoặc csv' })
  format?: 'xlsx' | 'csv' = 'xlsx';

  @ValidateIf((_object, value) => value !== undefined)
  @Transform(({ value }) =>
    typeof value === 'string' && /^-?\d+(?:\.\d{1,2})?$/.test(value) ? Number(value) : value,
  )
  @IsInt()
  @Min(1)
  @Max(2147483647)
  walletId?: number;

  @ValidateIf((_object, value) => value !== undefined)
  @Transform(({ value }) =>
    typeof value === 'string' && /^-?\d+(?:\.\d{1,2})?$/.test(value) ? Number(value) : value,
  )
  @IsInt()
  @Min(1)
  @Max(2147483647)
  categoryId?: number;

  @ValidateIf((_object, value) => value !== undefined)
  @IsDateString({ strict: true, strictSeparator: true })
  fromDate?: string;

  @ValidateIf((_object, value) => value !== undefined)
  @IsDateString({ strict: true, strictSeparator: true })
  toDate?: string;

  @ValidateIf((_object, value) => value !== undefined)
  @Transform(({ value }) =>
    typeof value === 'string' && /^-?\d+(?:\.\d{1,2})?$/.test(value) ? Number(value) : value,
  )
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  minAmount?: number;

  @ValidateIf((_object, value) => value !== undefined)
  @Transform(({ value }) =>
    typeof value === 'string' && /^-?\d+(?:\.\d{1,2})?$/.test(value) ? Number(value) : value,
  )
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  maxAmount?: number;
}
