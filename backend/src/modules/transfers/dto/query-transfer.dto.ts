import { ValidateIf } from 'class-validator';
import { Transform } from 'class-transformer';
import { IsDateString, IsInt, Max, Min } from 'class-validator';

export class QueryTransferDto {
  @ValidateIf((_object, value) => value !== undefined)
  @Transform(({ value }) =>
    typeof value === 'string' && /^-?\d+(?:\.\d{1,2})?$/.test(value) ? Number(value) : value,
  )
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ValidateIf((_object, value) => value !== undefined)
  @Transform(({ value }) =>
    typeof value === 'string' && /^-?\d+(?:\.\d{1,2})?$/.test(value) ? Number(value) : value,
  )
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 20;

  @ValidateIf((_object, value) => value !== undefined)
  @Transform(({ value }) =>
    typeof value === 'string' && /^-?\d+(?:\.\d{1,2})?$/.test(value) ? Number(value) : value,
  )
  @IsInt()
  @Min(1)
  @Max(2147483647)
  walletId?: number;

  @ValidateIf((_object, value) => value !== undefined)
  @IsDateString({ strict: true, strictSeparator: true })
  fromDate?: string;

  @ValidateIf((_object, value) => value !== undefined)
  @IsDateString({ strict: true, strictSeparator: true })
  toDate?: string;
}
