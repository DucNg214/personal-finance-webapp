import { Max, Matches } from 'class-validator';
import { ValidateIf } from 'class-validator';
import { Transform } from 'class-transformer';
import {
  IsDateString,
  IsInt,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';

export class CreateTransferDto {
  @ValidateIf((_object, value) => value !== undefined)
  @Transform(({ value }) =>
    typeof value === 'number' && Number.isFinite(value) ? String(value) : value,
  )
  @IsString()
  @Matches(/^\d{1,12}(?:\.\d{1,12})?(?:e-\d+)?$/i)
  exchangeRate?: string;

  @ValidateIf((_object, value) => value !== undefined)
  @IsString()
  @Matches(/^\d{1,12}(?:\.\d{1,12})?$/)
  expectedReferenceRate?: string;

  @Transform(({ value }) =>
    typeof value === 'string' && /^-?\d+(?:\.\d{1,2})?$/.test(value) ? Number(value) : value,
  )
  @IsInt({ message: 'fromWalletId phải là số nguyên dương' })
  @Min(1)
  @Max(2147483647)
  fromWalletId: number;

  @Transform(({ value }) =>
    typeof value === 'string' && /^-?\d+(?:\.\d{1,2})?$/.test(value) ? Number(value) : value,
  )
  @IsInt({ message: 'toWalletId phải là số nguyên dương' })
  @Min(1)
  @Max(2147483647)
  toWalletId: number;

  @Transform(({ value }) =>
    typeof value === 'string' && /^-?\d+(?:\.\d{1,2})?$/.test(value) ? Number(value) : value,
  )
  @IsNumber(
    { maxDecimalPlaces: 2 },
    { message: 'Số tiền chuyển phải là số hợp lệ (tối đa 2 chữ số thập phân)' },
  )
  @IsPositive({ message: 'Số tiền chuyển phải lớn hơn 0' })
  amount: number;

  @ValidateIf((_object, value) => value !== undefined)
  @Transform(({ value }) =>
    typeof value === 'string' && /^-?\d+(?:\.\d{1,2})?$/.test(value) ? Number(value) : value,
  )
  @IsNumber(
    { maxDecimalPlaces: 2 },
    { message: 'Phí chuyển phải là số hợp lệ (tối đa 2 chữ số thập phân)' },
  )
  @Min(0, { message: 'Phí chuyển không được nhỏ hơn 0' })
  fee?: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string | null;

  @ValidateIf((_object, value) => value !== undefined)
  @IsDateString(
    { strict: true, strictSeparator: true },
    { message: 'transferDate phải đúng định dạng ISO 8601' },
  )
  transferDate?: string;
}
