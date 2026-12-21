import { HttpStatus, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { BusinessException } from '../../common/exceptions/business.exception.js';
import { ErrorCode } from '../../common/exceptions/error-codes.enum.js';
import {
  applyDelta,
  checkPrecision,
  checkRate,
  financialDate,
  dateOnly,
  dateRange,
  invalid,
  lockWallets,
  roundCurrency,
  vnDay,
} from '../../common/finance.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { RedisService } from '../../redis/redis.service.js';
import { rebuildStatementAllocations } from '../finance/card-statement.service.js';
import { FxService } from '../finance/fx.service.js';
import { CreateTransferDto } from './dto/create-transfer.dto.js';
import { QueryTransferDto } from './dto/query-transfer.dto.js';

@Injectable()
export class TransfersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redisService: RedisService,
    private readonly fx: FxService,
  ) {}

  async create(
    userId: number,
    dto: CreateTransferDto,
    idempotencyKey?: string,
  ) {
    if (dto.fromWalletId === dto.toWalletId) {
      throw new BusinessException(
        ErrorCode.INVALID_TRANSFER,
        'Ví nguồn và ví đích không được trùng nhau',
        HttpStatus.BAD_REQUEST,
      );
    }

    const key = idempotencyKey?.trim() || null;
    if (key && key.length > 160) {
      invalid('Idempotency-Key quá dài');
    }

    const amount = new Prisma.Decimal(dto.amount.toString());
    const fee = new Prisma.Decimal((dto.fee ?? 0).toString());
    const normalizedNote = dto.note?.trim() || null;
    const bodyParts: (string | number | null)[] = [
      dto.fromWalletId,
      dto.toWalletId,
      amount.toString(),
      fee.toString(),
      normalizedNote,
      dto.transferDate ? financialDate(dto.transferDate).toISOString() : null,
      dto.exchangeRate
        ? new Prisma.Decimal(dto.exchangeRate.toString()).toString()
        : null,
    ];
    if (dto.expectedReferenceRate !== undefined)
      bodyParts.push(new Prisma.Decimal(dto.expectedReferenceRate).toString());
    const body = JSON.stringify(bodyParts);

    const replay = (stored: {
      requestBody: string | null;
      resultSnapshot: Prisma.JsonValue;
    }) => {
      if (stored.requestBody !== body) {
        throw new BusinessException(
          ErrorCode.INVALID_TRANSFER,
          'Khóa đã dùng cho nội dung khác',
          HttpStatus.CONFLICT,
        );
      }
      return stored.resultSnapshot;
    };

    if (key) {
      const previous = await this.prisma.transfer.findUnique({
        where: { userId_idempotencyKey: { userId, idempotencyKey: key } },
      });
      if (previous) {
        return replay(previous);
      }
    }

    const transferDate = dto.transferDate
      ? financialDate(dto.transferDate)
      : new Date();
    const metadata = await this.prisma.wallet.findMany({
      where: {
        userId,
        deletedAt: null,
        id: { in: [dto.fromWalletId, dto.toWalletId] },
      },
      select: { id: true, currency: true },
    });
    if (metadata.length !== 2) {
      throw new BusinessException(
        ErrorCode.WALLET_NOT_FOUND,
        'Không tìm thấy ví',
        HttpStatus.NOT_FOUND,
      );
    }

    const fromCurrency = metadata.find(
      (w) => w.id === dto.fromWalletId,
    )!.currency;
    const toCurrency = metadata.find((w) => w.id === dto.toWalletId)!.currency;
    if (
      fromCurrency === toCurrency &&
      dto.exchangeRate !== undefined &&
      !new Prisma.Decimal(dto.exchangeRate.toString()).eq(1)
    ) {
      invalid('Cùng loại tiền phải dùng tỷ giá 1');
    }

    const day = vnDay(transferDate);
    if (
      dto.exchangeRate !== undefined &&
      dto.expectedReferenceRate !== undefined
    )
      invalid('Chỉ chọn một loại tỷ giá');
    const quote =
      dto.exchangeRate !== undefined
        ? {
            rate: new Prisma.Decimal(dto.exchangeRate.toString()),
            date: day,
            source: 'manual',
          }
        : await this.fx.quote(fromCurrency, toCurrency, day);

    checkRate(quote.rate);
    const received = roundCurrency(amount.mul(quote.rate), toCurrency);
    if (received.lte(0)) {
      invalid('Số tiền nhận sau làm tròn phải dương');
    }
    checkPrecision(amount, fromCurrency);
    checkPrecision(fee, fromCurrency);
    checkPrecision(received, toCurrency);

    const result = await this.prisma.$transaction(async (tx) => {
      if (key) {
        await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(${userId}::integer, hashtext(${key}))`;
        const previous = await tx.transfer.findUnique({
          where: { userId_idempotencyKey: { userId, idempotencyKey: key } },
        });
        if (previous) {
          return replay(previous);
        }
      }

      if (
        dto.expectedReferenceRate !== undefined &&
        !quote.rate.eq(new Prisma.Decimal(dto.expectedReferenceRate))
      ) {
        throw new BusinessException(
          ErrorCode.TRANSFER_QUOTE_CHANGED,
          'Tỷ giá đã thay đổi. Vui lòng xác nhận lại.',
          HttpStatus.CONFLICT,
        );
      }
      const wallets = await lockWallets(tx, userId, [
        dto.fromWalletId,
        dto.toWalletId,
      ]);
      const source = wallets.get(dto.fromWalletId)!;
      const target = wallets.get(dto.toWalletId)!;
      if (source.type === 'CREDIT_CARD') {
        invalid('Chọn ví tiền làm nguồn thanh toán');
      }
      if (target.type === 'CREDIT_CARD' && received.gt(target.balance.neg())) {
        invalid('Khoản trả vượt dư nợ thẻ');
      }

      await applyDelta(tx, source, amount.plus(fee).neg(), transferDate);
      await applyDelta(tx, target, received, transferDate);

      const record = await tx.transfer.create({
        data: {
          userId,
          fromWalletId: source.id,
          toWalletId: target.id,
          amount,
          fee,
          receivedAmount: received,
          exchangeRate: quote.rate,
          rateDate: dateOnly(quote.date),
          rateSource: quote.source,
          note: normalizedNote,
          transferDate,
          idempotencyKey: key,
          requestBody: key ? body : null,
        },
        include: { fromWallet: true, toWallet: true },
      });

      if (target.type === 'CREDIT_CARD')
        await rebuildStatementAllocations(tx, target.id);
      const {
        requestBody: _request,
        idempotencyKey: _key,
        resultSnapshot: _snapshot,
        ...response
      } = record;
      if (key) {
        await tx.transfer.update({
          where: { id: record.id },
          data: {
            resultSnapshot: JSON.parse(
              JSON.stringify(response),
            ) as Prisma.InputJsonObject,
          },
        });
      }
      return response;
    });

    await this.redisService.delByPattern(`cache:analytics:${userId}:*`);
    return result;
  }

  async findByKey(userId: number, key: string) {
    const normalized = key?.trim();
    if (!normalized || normalized.length > 160)
      invalid('Idempotency-Key không hợp lệ');
    const transfer = await this.prisma.transfer.findUnique({
      where: { userId_idempotencyKey: { userId, idempotencyKey: normalized } },
    });
    if (!transfer)
      throw new BusinessException(
        ErrorCode.RESOURCE_NOT_FOUND,
        'Chưa tìm thấy giao dịch với khóa này',
        404,
      );
    return transfer.resultSnapshot;
  }

  async findAll(userId: number, query: QueryTransferDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const where: Prisma.TransferWhereInput = {
      userId,
      ...(query.walletId !== undefined
        ? {
            OR: [
              { fromWalletId: query.walletId },
              { toWalletId: query.walletId },
            ],
          }
        : {}),
    };

    if (query.fromDate || query.toDate) {
      where.transferDate = dateRange(query.fromDate, query.toDate);
    }

    const [items, totalItems] = await Promise.all([
      this.prisma.transfer.findMany({
        where,
        omit: { requestBody: true, resultSnapshot: true, idempotencyKey: true },
        include: {
          fromWallet: true,
          toWallet: true,
        },
        orderBy: [{ transferDate: 'desc' }, { id: 'desc' }],
        skip,
        take: limit,
      }),
      this.prisma.transfer.count({ where }),
    ]);

    return {
      items,
      pagination: {
        page,
        limit,
        totalItems,
        totalPages: Math.ceil(totalItems / limit),
      },
    };
  }
}
