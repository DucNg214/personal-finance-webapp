import { HttpStatus, Injectable } from '@nestjs/common';
import { Prisma, Wallet } from '@prisma/client';
import { BusinessException } from '../common/exceptions/business.exception.js';
import { ErrorCode } from '../common/exceptions/error-codes.enum.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { CreateWalletDto } from './dto/create-wallet.dto.js';
import { UpdateWalletDto } from './dto/update-wallet.dto.js';

import { checkPrecision, invalid, lockWallets } from '../common/finance.js';
import { RedisService } from '../redis/redis.service.js';
@Injectable()
export class WalletsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  async create(userId: number, dto: CreateWalletDto): Promise<Wallet> {
    const initialBalance = new Prisma.Decimal(
      (dto.initialBalance ?? 0).toString(),
    );

    const currency = dto.currency ?? 'VND';
    checkPrecision(initialBalance, currency);
    if (
      dto.type === 'CREDIT_CARD' &&
      (!dto.creditLimit || !dto.closingDay || !initialBalance.isZero())
    )
      invalid('Thẻ mới cần hạn mức, ngày chốt và số dư ban đầu bằng 0');
    if (dto.type !== 'CREDIT_CARD' && (dto.creditLimit || dto.closingDay))
      invalid('Cấu hình tín dụng chỉ dành cho thẻ');
    if (dto.creditLimit)
      checkPrecision(new Prisma.Decimal(dto.creditLimit), currency);
    const created = await this.prisma.wallet.create({
      data: {
        userId,
        name: dto.name.trim(),
        type: dto.type,
        currency,
        creditLimit: dto.creditLimit,
        closingDay: dto.closingDay,
        initialBalance,
        balance: initialBalance,
      },
    });
    await this.redis.delByPattern(`cache:analytics:${userId}:*`);
    return created;
  }

  async findAll(userId: number): Promise<Wallet[]> {
    return this.prisma.wallet.findMany({
      where: {
        userId,
        deletedAt: null,
      },
      orderBy: {
        id: 'asc',
      },
    });
  }

  async findOne(userId: number, id: number): Promise<Wallet> {
    const wallet = await this.prisma.wallet.findFirst({
      where: {
        id,
        userId,
        deletedAt: null,
      },
    });

    if (!wallet) {
      throw new BusinessException(
        ErrorCode.WALLET_NOT_FOUND,
        `Không tìm thấy ví với id ${id}`,
        HttpStatus.NOT_FOUND,
      );
    }

    return wallet;
  }

  async update(
    userId: number,
    id: number,
    dto: UpdateWalletDto,
  ): Promise<Wallet> {
    const updated = await this.prisma.$transaction(async (tx) => {
      const wallet = (await lockWallets(tx, userId, [id])).get(id)!;
      if (
        dto.type &&
        dto.type !== wallet.type &&
        (dto.type === 'CREDIT_CARD' || wallet.type === 'CREDIT_CARD')
      )
        invalid('Không thể chuyển đổi giữa ví và thẻ đã lập');
      if (
        dto.isArchived &&
        (await tx.recurringTransaction.count({
          where: { walletId: id, isActive: true },
        }))
      )
        invalid('Tạm dừng lịch định kỳ trước khi lưu trữ');
      if (dto.creditLimit !== undefined || dto.closingDay !== undefined) {
        if (wallet.type !== 'CREDIT_CARD') invalid('Chọn ví thẻ tín dụng');
        if (dto.creditLimit !== undefined) {
          const limit = new Prisma.Decimal(dto.creditLimit);
          checkPrecision(limit, wallet.currency);
          if (limit.lt(wallet.balance.neg())) invalid('Hạn mức thấp hơn dư nợ');
        }
      }
      if (
        dto.confirmLegacyVnd &&
        wallet.type === 'CREDIT_CARD' &&
        (!(wallet.creditLimit || dto.creditLimit) ||
          !(wallet.closingDay || dto.closingDay))
      )
        invalid('Cần thiết lập hạn mức và ngày chốt trước');
      return tx.wallet.update({
        where: { id },
        data: {
          reviewRequired: dto.confirmLegacyVnd ? false : undefined,
          type: dto.type,
          creditLimit: dto.creditLimit,
          closingDay: dto.closingDay,
          isArchived: dto.isArchived,
          name: dto.name?.trim(),
        },
      });
    });
    await this.redis.delByPattern(`cache:analytics:${userId}:*`);
    return updated;
  }

  async remove(
    userId: number,
    id: number,
  ): Promise<{ id: number; deletedAt: Date }> {
    const deletedAt = new Date();
    await this.prisma.$transaction(async (tx) => {
      const wallet = (await lockWallets(tx, userId, [id])).get(id)!;
      if (
        !wallet.balance.isZero() ||
        (await tx.recurringTransaction.count({
          where: { walletId: id, isActive: true },
        }))
      )
        invalid('Chỉ đóng ví có số dư bằng 0 và không còn lịch hoạt động');
      if (wallet.type === 'CREDIT_CARD') {
        const statements = await tx.cardStatement.findMany({
          where: { walletId: id },
        });
        if (statements.some((s) => s.amount.gt(s.paid.plus(s.refundApplied))))
          invalid('Thẻ còn sao kê chưa tất toán');
      }
      await tx.wallet.update({ where: { id }, data: { deletedAt } });
    });
    await this.redis.delByPattern(`cache:analytics:${userId}:*`);
    return { id, deletedAt };
  }
}
