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

export class UpdateRecurringDto {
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
  @IsEnum(TransactionType)
  type?: TransactionType;

  @ValidateIf((_object, value) => value !== undefined)
  @Transform(({ value }) =>
    typeof value === 'string' && /^-?\d+(?:\.\d{1,2})?$/.test(value) ? Number(value) : value,
  )
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  amount?: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string | null;

  @ValidateIf((_object, value) => value !== undefined)
  @IsEnum(RecurringFrequency)
  frequency?: RecurringFrequency;

  @ValidateIf((_object, value) => value !== undefined)
  @IsDateString({ strict: true, strictSeparator: true })
  startDate?: string;

  @IsOptional()
  @IsDateString({ strict: true, strictSeparator: true })
  endDate?: string | null;

  @ValidateIf((_object, value) => value !== undefined)
  @IsDateString({ strict: true, strictSeparator: true })
  nextRunDate?: string;
}
