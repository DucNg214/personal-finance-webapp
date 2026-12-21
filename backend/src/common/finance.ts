import { HttpStatus } from '@nestjs/common';
import { Prisma, Wallet } from '@prisma/client';
import { isISO8601 } from 'class-validator';
import { BusinessException } from './exceptions/business.exception.js';
import { ErrorCode } from './exceptions/error-codes.enum.js';

export const currencies = ['VND', 'USD', 'EUR'] as const;
export const zero = new Prisma.Decimal(0);
const maxMoney = new Prisma.Decimal('9999999999999.99');
const maxRate = new Prisma.Decimal('999999999999.999999999999');
const dayPattern = /^\d{4}-\d{2}-\d{2}$/;

export type Db = Prisma.TransactionClient;
export function invalid(message: string): never {
  throw new BusinessException(
    ErrorCode.VALIDATION_ERROR,
    message,
    HttpStatus.BAD_REQUEST,
  );
}
export function vnDay(date: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(date);
}

export function financialDate(raw: string): Date {
  if (
    typeof raw !== 'string' ||
    !isISO8601(raw, { strict: true, strictSeparator: true }) ||
    !/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,9})?)?(?:Z|[+-]\d{2}:\d{2})?)?$/.test(
      raw,
    )
  ) {
    invalid('Ngày hoặc thời điểm không hợp lệ');
  }
  const normalized = dayPattern.test(raw)
    ? raw + 'T00:00:00+07:00'
    : /(?:Z|[+-]\d{2}:\d{2})$/.test(raw)
      ? raw
      : raw + '+07:00';
  const date = new Date(normalized);
  if (!Number.isFinite(+date)) invalid('Ngày hoặc thời điểm không hợp lệ');
  return date;
}
export function dateOnly(day: string): Date {
  financialDate(day);
  if (!dayPattern.test(day)) invalid('Ngày phải có định dạng YYYY-MM-DD');
  return new Date(day + 'T00:00:00Z');
}
export function dateRange(from?: string, to?: string): Prisma.DateTimeFilter {
  const start = from ? financialDate(from) : undefined;
  const end = to ? financialDate(to) : undefined;
  const exclusive = end && dayPattern.test(to!);
  const boundary = exclusive ? new Date(+end + 86400000) : end;
  if (start && boundary && (exclusive ? start >= boundary : start > boundary))
    invalid('Khoảng ngày không hợp lệ');
  return {
    ...(start && { gte: start }),
    ...(boundary && (exclusive ? { lt: boundary } : { lte: boundary })),
  };
}
export function precisionFor(currency: string): number {
  return currency === 'VND' ? 0 : 2;
}
export function checkMoneyRange(value: Prisma.Decimal) {
  if (!value.isFinite() || value.abs().gt(maxMoney))
    invalid('Số tiền vượt giới hạn lưu trữ');
}
export function checkPrecision(value: Prisma.Decimal, currency: string) {
  checkMoneyRange(value);
  if (value.decimalPlaces() > precisionFor(currency))
    invalid('Số chữ số thập phân không phù hợp với loại tiền');
}
export function checkRate(value: Prisma.Decimal) {
  if (
    !value.isFinite() ||
    value.lte(0) ||
    value.gt(maxRate) ||
    value.decimalPlaces() > 12
  )
    invalid('Tỷ giá không hợp lệ');
}
export function roundCurrency(
  value: Prisma.Decimal,
  currency: string,
): Prisma.Decimal {
  return value.toDecimalPlaces(precisionFor(currency));
}
export async function lockWallets(db: Db, userId: number, ids: number[]) {
  const unique = [...new Set(ids)].sort((a, b) => a - b);
  if (unique.length === 0) return new Map<number, Wallet>();
  await db.$queryRaw`SELECT id FROM wallets WHERE user_id = ${userId} AND id IN (${Prisma.join(unique)}) ORDER BY id FOR UPDATE`;
  const wallets = await db.wallet.findMany({
    where: { userId, id: { in: unique }, deletedAt: null },
  });
  if (wallets.length !== unique.length)
    throw new BusinessException(
      ErrorCode.WALLET_NOT_FOUND,
      'Không tìm thấy ví',
      404,
    );
  return new Map(wallets.map((w) => [w.id, w]));
}
export async function applyDelta(
  db: Db,
  wallet: Wallet,
  delta: Prisma.Decimal,
  date: Date,
  preview = false,
) {
  if (wallet.reviewRequired)
    invalid('Cần đối soát ví cũ trước khi ghi thêm giao dịch');
  if (wallet.isArchived) invalid('Ví đã lưu trữ');
  const balance = wallet.balance.plus(delta);
  // Old VND data may contain cents. Preserve those amounts while checking range.
  checkMoneyRange(balance);
  if (wallet.type === 'CREDIT_CARD') {
    if (!wallet.creditLimit)
      invalid('Thẻ cũ cần đối soát và thiết lập hạn mức');
    const closed = await db.cardStatement.findFirst({
      where: { walletId: wallet.id, closeDate: { gte: dateOnly(vnDay(date)) } },
    });
    if (closed) invalid('Kỳ sao kê đã chốt. Hãy ghi điều chỉnh ở kỳ hiện tại');
  }
  if (balance.lt(wallet.creditLimit?.neg() ?? zero))
    throw new BusinessException(
      ErrorCode.INSUFFICIENT_BALANCE,
      'Số dư hoặc hạn mức khả dụng không đủ',
      400,
    );
  if (!preview)
    await db.wallet.update({ where: { id: wallet.id }, data: { balance } });
  wallet.balance = balance;
}
