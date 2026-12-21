import { ValidateIf } from 'class-validator';
import { WalletType } from '@prisma/client';
import { Transform } from 'class-transformer';
import {
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';

import { IsIn, IsInt, IsPositive, Max } from 'class-validator';
import { currencies } from '../../common/finance.js';
export class CreateWalletDto {
  @ValidateIf((_object, value) => value !== undefined)
  @IsIn(currencies)
  currency?: string;
  @ValidateIf((_object, value) => value !== undefined)
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  creditLimit?: number;
  @ValidateIf((_object, value) => value !== undefined)
  @IsInt()
  @Min(1)
  @Max(31)
  closingDay?: number;
  @IsString()
  @IsNotEmpty({ message: 'Tên ví không được để trống' })
  @MaxLength(100)
  name: string;

  @IsEnum(WalletType, {
    message: 'Loại ví phải là CASH, BANK, E_WALLET hoặc CREDIT_CARD',
  })
  type: WalletType;

  @ValidateIf((_object, value) => value !== undefined)
  @Transform(({ value }) =>
    typeof value === 'string' && /^-?\d+(?:\.\d{1,2})?$/.test(value) ? Number(value) : value,
  )
  @IsNumber(
    { maxDecimalPlaces: 2 },
    { message: 'Số dư ban đầu phải là số hợp lệ (tối đa 2 chữ số thập phân)' },
  )
  @Min(0, { message: 'Số dư ban đầu không được nhỏ hơn 0' })
  initialBalance?: number;
}
