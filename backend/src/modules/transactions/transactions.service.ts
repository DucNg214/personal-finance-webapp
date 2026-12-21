import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { Prisma, TransactionType } from '@prisma/client';
import { BusinessException } from '../../common/exceptions/business.exception.js';
import { ErrorCode } from '../../common/exceptions/error-codes.enum.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { RedisService } from '../../redis/redis.service.js';
import { BudgetsService } from '../budgets/budgets.service.js';
import { CreateTransactionDto } from './dto/create-transaction.dto.js';
import { QueryTransactionDto } from './dto/query-transaction.dto.js';
import { UpdateTransactionDto } from './dto/update-transaction.dto.js';

import {
  applyDelta,
  checkPrecision,
  dateRange,
  financialDate,
  lockWallets,
  zero,
} from '../../common/finance.js';

import { rebuildStatementAllocations } from '../finance/card-statement.service.js';
@Injectable()
export class TransactionsService {
  private readonly logger = new Logger(TransactionsService.name);
  constructor(
    private readonly prisma: PrismaService,
    private readonly budgetsService: BudgetsService,
    private readonly redisService: RedisService,
  ) {}

  async create(userId: number, dto: CreateTransactionDto) {
    const amount = new Prisma.Decimal(dto.amount.toString());
    const transactionDate = dto.transactionDate
      ? financialDate(dto.transactionDate)
      : new Date();

    const created = await this.prisma.$transaction(async (tx) => {
      const wallet = (await lockWallets(tx, userId, [dto.walletId])).get(
        dto.walletId,
      )!;
      await this.validateCategory(
        tx,
        userId,
        dto.categoryId,
        wallet.type === 'CREDIT_CARD' ? 'EXPENSE' : dto.type,
      );
      checkPrecision(amount, wallet.currency);
      await applyDelta(
        tx,
        wallet,
        dto.type === 'INCOME' ? amount : amount.neg(),
        transactionDate,
      );

      const entry = await tx.transaction.create({
        data: {
          userId,
          walletId: wallet.id,
          isCardRefund: wallet.type === 'CREDIT_CARD' && dto.type === 'INCOME',
          categoryId: dto.categoryId,
          type: dto.type,
          amount,
          note: dto.note?.trim() ?? null,
          transactionDate,
        },
        include: {
          wallet: true,
          category: true,
        },
      });
      if (wallet.type === 'CREDIT_CARD')
        await rebuildStatementAllocations(tx, wallet.id);
      return entry;
    });

    await this.invalidateAnalyticsCache(userId);

    if (created.type === TransactionType.EXPENSE) {
      const budgetAlert = await this.budgetsService
        .checkBudgetAlert(userId, created.categoryId, created.transactionDate)
        .catch((error) => {
          this.logger.warn(
            'Không thể tải cảnh báo sau ghi sổ: ' + String(error),
          );
          return null;
        });
      if (budgetAlert) {
        return { ...created, budgetAlert };
      }
    }

    return created;
  }

  async findAll(userId: number, query: QueryTransactionDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const where: Prisma.TransactionWhereInput = {
      userId,
      deletedAt: null,
      ...(query.walletId !== undefined ? { walletId: query.walletId } : {}),
      ...(query.categoryId !== undefined
        ? { categoryId: query.categoryId }
        : {}),
      ...(query.type !== undefined ? { type: query.type } : {}),
    };

    if (query.fromDate || query.toDate) {
      where.transactionDate = dateRange(query.fromDate, query.toDate);
    }

    if (query.minAmount !== undefined || query.maxAmount !== undefined) {
      where.amount = {
        ...(query.minAmount !== undefined
          ? { gte: new Prisma.Decimal(query.minAmount.toString()) }
          : {}),
        ...(query.maxAmount !== undefined
          ? { lte: new Prisma.Decimal(query.maxAmount.toString()) }
          : {}),
      };
    }

    if (query.keyword && query.keyword.trim().length > 0) {
      where.note = {
        contains: query.keyword.trim(),
        mode: 'insensitive',
      };
    }

    const sortBy = query.sortBy ?? 'transactionDate';
    const order = query.order ?? 'desc';

    const [items, totalItems] = await Promise.all([
      this.prisma.transaction.findMany({
        where,
        include: {
          wallet: true,
          category: true,
        },
        orderBy: [{ [sortBy]: order }, { id: 'desc' }],
        skip,
        take: limit,
      }),
      this.prisma.transaction.count({ where }),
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

  async update(userId: number, id: number, dto: UpdateTransactionDto) {
    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM transactions WHERE id=${id} AND user_id=${userId} FOR UPDATE`;
      const existing = await tx.transaction.findFirst({
        where: {
          id,
          userId,
          deletedAt: null,
        },
      });

      if (!existing) {
        throw new BusinessException(
          ErrorCode.TRANSACTION_NOT_FOUND,
          `Không tìm thấy giao dịch với id ${id}`,
          HttpStatus.NOT_FOUND,
        );
      }

      const targetWalletId = dto.walletId ?? existing.walletId;
      const targetCategoryId = dto.categoryId ?? existing.categoryId;
      const targetType = dto.type ?? existing.type;
      const targetAmount =
        dto.amount !== undefined
          ? new Prisma.Decimal(dto.amount.toString())
          : existing.amount;
      const targetNote =
        dto.note !== undefined ? dto.note?.trim() || null : existing.note;
      const targetDate =
        dto.transactionDate !== undefined
          ? financialDate(dto.transactionDate)
          : existing.transactionDate;

      const wallets = await lockWallets(tx, userId, [
        existing.walletId,
        targetWalletId,
      ]);
      const oldWallet = wallets.get(existing.walletId)!;
      const target = wallets.get(targetWalletId)!;
      const legacyIncome =
        existing.type === 'INCOME' &&
        !existing.isCardRefund &&
        targetType === 'INCOME' &&
        targetWalletId === existing.walletId;
      const refund =
        target.type === 'CREDIT_CARD' &&
        targetType === 'INCOME' &&
        !legacyIncome;
      await this.validateCategory(
        tx,
        userId,
        targetCategoryId,
        refund ? 'EXPENSE' : targetType,
      );
      if (!targetAmount.eq(existing.amount) || target.id !== oldWallet.id)
        checkPrecision(targetAmount, target.currency);
      const undo =
        existing.type === 'INCOME' ? existing.amount.neg() : existing.amount;
      const next = targetType === 'INCOME' ? targetAmount : targetAmount.neg();
      if (oldWallet.id === target.id) {
        await applyDelta(tx, oldWallet, zero, existing.transactionDate);
        await applyDelta(tx, target, undo.plus(next), targetDate);
      } else {
        await applyDelta(tx, oldWallet, undo, existing.transactionDate);
        await applyDelta(tx, target, next, targetDate);
      }

      const entry = await tx.transaction.update({
        where: { id: existing.id },
        data: {
          walletId: targetWalletId,
          isCardRefund: refund,
          categoryId: targetCategoryId,
          type: targetType,
          amount: targetAmount,
          note: targetNote,
          transactionDate: targetDate,
        },
        include: {
          wallet: true,
          category: true,
        },
      });
      for (const wallet of wallets.values())
        if (wallet.type === 'CREDIT_CARD')
          await rebuildStatementAllocations(tx, wallet.id);
      return entry;
    });

    await this.invalidateAnalyticsCache(userId);

    if (updated.type === TransactionType.EXPENSE) {
      const budgetAlert = await this.budgetsService
        .checkBudgetAlert(userId, updated.categoryId, updated.transactionDate)
        .catch((error) => {
          this.logger.warn(
            'Không thể tải cảnh báo sau ghi sổ: ' + String(error),
          );
          return null;
        });
      if (budgetAlert) {
        return { ...updated, budgetAlert };
      }
    }

    return updated;
  }

  async remove(userId: number, id: number) {
    const result = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM transactions WHERE id=${id} AND user_id=${userId} FOR UPDATE`;
      const existing = await tx.transaction.findFirst({
        where: {
          id,
          userId,
          deletedAt: null,
        },
      });

      if (!existing) {
        throw new BusinessException(
          ErrorCode.TRANSACTION_NOT_FOUND,
          `Không tìm thấy giao dịch với id ${id}`,
          HttpStatus.NOT_FOUND,
        );
      }

      const wallet = (await lockWallets(tx, userId, [existing.walletId])).get(
        existing.walletId,
      )!;
      await applyDelta(
        tx,
        wallet,
        existing.type === 'INCOME' ? existing.amount.neg() : existing.amount,
        existing.transactionDate,
      );
      const deletedAt = new Date();
      await tx.transaction.update({
        where: { id: existing.id },
        data: { deletedAt },
      });

      if (wallet.type === 'CREDIT_CARD')
        await rebuildStatementAllocations(tx, wallet.id);
      return { id: existing.id, deletedAt };
    });

    await this.invalidateAnalyticsCache(userId);
    return result;
  }

  private async invalidateAnalyticsCache(userId: number): Promise<void> {
    await this.redisService.delByPattern(`cache:analytics:${userId}:*`);
  }

  private async validateCategory(
    tx: Prisma.TransactionClient,
    userId: number,
    categoryId: number,
    expectedType: TransactionType,
  ): Promise<void> {
    const category = await tx.category.findFirst({
      where: {
        id: categoryId,
        deletedAt: null,
        OR: [{ userId: null }, { userId }],
      },
    });

    if (!category) {
      throw new BusinessException(
        ErrorCode.CATEGORY_NOT_FOUND,
        `Không tìm thấy danh mục với id ${categoryId}`,
        HttpStatus.NOT_FOUND,
      );
    }

    if (category.type !== expectedType) {
      throw new BusinessException(
        ErrorCode.CATEGORY_TYPE_MISMATCH,
        `Danh mục "${category.name}" có loại ${category.type}, không khớp với giao dịch ${expectedType}`,
        HttpStatus.BAD_REQUEST,
      );
    }
  }
}
