import { ValidateIf } from 'class-validator';
import { TransactionType } from '@prisma/client';
import { IsDateString, IsEnum, IsIn } from 'class-validator';

export class SummaryQueryDto {
  @ValidateIf((_object, value) => value !== undefined)
  @IsIn(['VND', 'USD', 'EUR'])
  currency?: string;
  @ValidateIf((_object, value) => value !== undefined)
  @IsDateString(
    { strict: true, strictSeparator: true },
    { message: 'fromDate phải đúng định dạng ISO 8601' },
  )
  fromDate?: string;

  @ValidateIf((_object, value) => value !== undefined)
  @IsDateString(
    { strict: true, strictSeparator: true },
    { message: 'toDate phải đúng định dạng ISO 8601' },
  )
  toDate?: string;
}

export class ByCategoryQueryDto extends SummaryQueryDto {
  @ValidateIf((_object, value) => value !== undefined)
  @IsEnum(TransactionType, {
    message: 'type phải là INCOME hoặc EXPENSE',
  })
  type?: TransactionType = TransactionType.EXPENSE;
}

export class CashflowQueryDto extends SummaryQueryDto {
  @ValidateIf((_object, value) => value !== undefined)
  @IsIn(['day', 'month'], { message: 'groupBy phải là day hoặc month' })
  groupBy?: 'day' | 'month' = 'day';
}
