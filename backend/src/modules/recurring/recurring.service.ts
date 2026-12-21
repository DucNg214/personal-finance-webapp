import { advanceDate } from '../../common/recurrence.js';
import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Cron } from '@nestjs/schedule';
import { Prisma, TransactionType } from '@prisma/client';
import { BusinessException } from '../../common/exceptions/business.exception.js';
import { ErrorCode } from '../../common/exceptions/error-codes.enum.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { RedisService } from '../../redis/redis.service.js';
import { CreateRecurringDto } from './dto/create-recurring.dto.js';
import { UpdateRecurringDto } from './dto/update-recurring.dto.js';
import {
  RECURRING_EVENTS,
  type RecurringExecutedEvent,
  type RecurringFailedEvent,
} from './events/recurring.events.js';

import {
  applyDelta,
  checkPrecision,
  dateOnly,
  invalid,
  lockWallets,
  vnDay,
} from '../../common/finance.js';

import { rebuildStatementAllocations } from '../finance/card-statement.service.js';
@Injectable()
export class RecurringService {
  private readonly logger = new Logger(RecurringService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly redisService: RedisService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  async create(userId: number, dto: CreateRecurringDto) {
    return this.prisma.$transaction(async (tx) => {
      const startDate = this.toDateOnly(dto.startDate);
      const endDate = dto.endDate ? this.toDateOnly(dto.endDate) : null;

      if (endDate && endDate.getTime() < startDate.getTime()) {
        throw new BusinessException(
          ErrorCode.INVALID_BUDGET_PERIOD,
          'Ngày kết thúc (endDate) phải lớn hơn hoặc bằng ngày bắt đầu (startDate)',
          HttpStatus.BAD_REQUEST,
        );
      }

      const currency = await this.validateWalletAndCategory(
        tx,
        userId,
        dto.walletId,
        dto.categoryId,
        dto.type,
      );

      checkPrecision(new Prisma.Decimal(dto.amount), currency);
      return tx.recurringTransaction.create({
        data: {
          userId,
          walletId: dto.walletId,
          categoryId: dto.categoryId,
          type: dto.type,
          amount: new Prisma.Decimal(dto.amount.toString()),
          note: dto.note?.trim() ?? null,
          frequency: dto.frequency,
          startDate,
          endDate,
          nextRunDate: startDate,
          isActive: true,
        },
        include: {
          wallet: true,
          category: true,
        },
      });
    });
  }

  async findAll(userId: number) {
    return this.prisma.recurringTransaction.findMany({
      where: { userId },
      include: {
        wallet: true,
        category: true,
      },
      orderBy: [{ isActive: 'desc' }, { nextRunDate: 'asc' }, { id: 'desc' }],
    });
  }

  async update(userId: number, id: number, dto: UpdateRecurringDto) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM recurring_transactions WHERE user_id=${userId} AND id=${id} FOR UPDATE`;
      const existing = await this.findOwnedOrThrow(userId, id, tx);

      const walletId = dto.walletId ?? existing.walletId;
      const categoryId = dto.categoryId ?? existing.categoryId;
      const type = dto.type ?? existing.type;
      const startDate = dto.startDate
        ? this.toDateOnly(dto.startDate)
        : existing.startDate;
      const endDate =
        dto.endDate !== undefined
          ? dto.endDate
            ? this.toDateOnly(dto.endDate)
            : null
          : existing.endDate;
      const nextRunDate = dto.nextRunDate
        ? this.toDateOnly(dto.nextRunDate)
        : dto.startDate && existing.nextRunDate < startDate
          ? startDate
          : existing.nextRunDate;

      if (endDate && endDate.getTime() < startDate.getTime()) {
        throw new BusinessException(
          ErrorCode.INVALID_BUDGET_PERIOD,
          'Ngày kết thúc (endDate) phải lớn hơn hoặc bằng ngày bắt đầu (startDate)',
          HttpStatus.BAD_REQUEST,
        );
      }

      if (
        nextRunDate < startDate ||
        (endDate && nextRunDate > endDate && existing.isActive)
      )
        invalid('Kỳ chạy tiếp theo nằm ngoài thời gian hiệu lực');
      const currency = await this.validateWalletAndCategory(
        tx,
        userId,
        walletId,
        categoryId,
        type,
      );
      checkPrecision(
        new Prisma.Decimal(dto.amount ?? existing.amount),
        currency,
      );

      return tx.recurringTransaction.update({
        where: { id: existing.id },
        data: {
          walletId,
          categoryId,
          type,
          ...(dto.amount !== undefined
            ? { amount: new Prisma.Decimal(dto.amount.toString()) }
            : {}),
          ...(dto.note !== undefined ? { note: dto.note?.trim() || null } : {}),
          ...(dto.frequency !== undefined ? { frequency: dto.frequency } : {}),
          startDate,
          endDate,
          nextRunDate,
        },
        include: {
          wallet: true,
          category: true,
        },
      });
    });
  }

  async toggle(userId: number, id: number) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM recurring_transactions WHERE user_id=${userId} AND id=${id} FOR UPDATE`;
      const existing = await this.findOwnedOrThrow(userId, id, tx);

      if (!existing.isActive) {
        if (existing.endDate && existing.nextRunDate > existing.endDate)
          invalid('Lịch đã kết thúc');
        await this.validateWalletAndCategory(
          tx,
          userId,
          existing.walletId,
          existing.categoryId,
          existing.type,
        );
      }
      return tx.recurringTransaction.update({
        where: { id: existing.id },
        data: { isActive: !existing.isActive },
        include: {
          wallet: true,
          category: true,
        },
      });
    });
  }

  async remove(userId: number, id: number) {
    const existing = await this.findOwnedOrThrow(userId, id);
    await this.prisma.recurringTransaction.delete({
      where: { id: existing.id },
    });
    return { id: existing.id, deleted: true };
  }

  @Cron('0 5 0 * * *', { timeZone: 'Asia/Ho_Chi_Minh' })
  async handleDailyRecurringCron(): Promise<void> {
    await this.executeDue();
  }

  runNow(userId: number) {
    return this.executeDue(userId);
  }
  async history(userId: number, id: number) {
    await this.findOwnedOrThrow(userId, id);
    return this.prisma.recurringRun.findMany({
      where: { recurringId: id },
      orderBy: { dueDate: 'desc' },
    });
  }

  private async executeDue(userId?: number) {
    const date = vnDay(new Date()),
      today = dateOnly(date);
    const schedules = await this.prisma.recurringTransaction.findMany({
      where: {
        ...(userId !== undefined ? { userId } : {}),
        isActive: true,
        nextRunDate: { lte: today },
      },
      select: {
        id: true,
        userId: true,
        walletId: true,
        type: true,
        amount: true,
      },
      orderBy: { id: 'asc' },
    });
    let succeeded = 0,
      failed = 0;
    for (const schedule of schedules) {
      for (;;) {
        let attempted: Date | undefined;
        try {
          const outcome = await this.prisma.$transaction(async (tx) => {
            await tx.$queryRaw`SELECT id FROM recurring_transactions WHERE id=${schedule.id} AND user_id=${schedule.userId} FOR UPDATE`;
            const item = await tx.recurringTransaction.findUnique({
              where: { id: schedule.id },
            });
            if (!item || !item.isActive || item.nextRunDate > today) return;
            const due = item.nextRunDate;
            if (item.endDate && due > item.endDate) {
              await tx.recurringTransaction.update({
                where: { id: item.id },
                data: { isActive: false },
              });
              return;
            }
            attempted = due;
            const wallet = (
              await lockWallets(tx, item.userId, [item.walletId])
            ).get(item.walletId)!;
            const category = await tx.category.findFirst({
              where: {
                id: item.categoryId,
                deletedAt: null,
                type: wallet.type === 'CREDIT_CARD' ? 'EXPENSE' : item.type,
                OR: [{ userId: item.userId }, { userId: null }],
              },
            });
            if (!category) invalid('Danh mục không còn hoạt động');
            checkPrecision(item.amount, wallet.currency);
            const transactionDate = new Date(
              due.toISOString().slice(0, 10) + 'T00:00:00+07:00',
            );
            const key = { recurringId: item.id, dueDate: due };
            const prior = await tx.recurringRun.findUnique({
              where: { recurringId_dueDate: key },
            });
            let transactionId = prior?.transactionId;
            if (!transactionId) {
              await applyDelta(
                tx,
                wallet,
                item.type === 'INCOME' ? item.amount : item.amount.neg(),
                transactionDate,
              );
              const entry = await tx.transaction.create({
                data: {
                  userId: item.userId,
                  walletId: item.walletId,
                  categoryId: item.categoryId,
                  type: item.type,
                  isCardRefund:
                    wallet.type === 'CREDIT_CARD' && item.type === 'INCOME',
                  amount: item.amount,
                  note: item.note,
                  recurringId: item.id,
                  transactionDate,
                },
              });
              if (wallet.type === 'CREDIT_CARD')
                await rebuildStatementAllocations(tx, wallet.id);
              transactionId = entry.id;
              await tx.recurringRun.upsert({
                where: { recurringId_dueDate: key },
                create: { ...key, transactionId: entry.id },
                update: { transactionId: entry.id, error: null },
              });
            }
            const next = advanceDate(due, item.frequency, item.startDate);
            await tx.recurringTransaction.update({
              where: { id: item.id },
              data: {
                nextRunDate: next,
                isActive: !item.endDate || next <= item.endDate,
              },
            });
            return {
              recurringId: item.id,
              transactionId,
              userId: item.userId,
              walletId: item.walletId,
              type: item.type,
              amount: item.amount.toString(),
              nextRunDate: next.toISOString().slice(0, 10),
              isActive: !item.endDate || next <= item.endDate,
            } satisfies RecurringExecutedEvent;
          });
          if (!outcome) break;
          succeeded++;
          this.eventEmitter.emit(RECURRING_EVENTS.EXECUTED, outcome);
        } catch (error) {
          failed++;
          if (attempted) {
            const message =
              error instanceof BusinessException
                ? error.message
                : 'Không thể ghi kỳ giao dịch';
            await this.prisma
              .$executeRaw`INSERT INTO recurring_runs (recurring_id,due_date,error,updated_at)
              SELECT id,${attempted}::date,${message},now() FROM recurring_transactions WHERE id=${schedule.id}
              ON CONFLICT (recurring_id,due_date) DO UPDATE SET error=EXCLUDED.error,updated_at=now() WHERE recurring_runs.transaction_id IS NULL`;
          }
          this.eventEmitter.emit(RECURRING_EVENTS.FAILED, {
            ...schedule,
            recurringId: schedule.id,
            amount: schedule.amount.toString(),
            reason:
              error instanceof BusinessException
                ? error.message
                : 'Kỳ chưa thực hiện được',
          } satisfies RecurringFailedEvent);
          break;
        }
      }
      await this.redisService.delByPattern(
        `cache:analytics:${schedule.userId}:*`,
      );
    }
    return {
      date,
      skippedByLock: false,
      processed: succeeded + failed,
      succeeded,
      failed,
    };
  }

  private async findOwnedOrThrow(
    userId: number,
    id: number,
    db: Prisma.TransactionClient = this.prisma,
  ) {
    const existing = await db.recurringTransaction.findFirst({
      where: { id, userId },
    });

    if (!existing) {
      throw new BusinessException(
        ErrorCode.RECURRING_TRANSACTION_NOT_FOUND,
        `Không tìm thấy lịch giao dịch định kỳ với id ${id}`,
        HttpStatus.NOT_FOUND,
      );
    }

    return existing;
  }

  private async validateWalletAndCategory(
    tx: Prisma.TransactionClient,
    userId: number,
    walletId: number,
    categoryId: number,
    type: TransactionType,
  ): Promise<string> {
    const wallet = (await lockWallets(tx, userId, [walletId])).get(walletId)!;
    if (wallet.isArchived || wallet.reviewRequired)
      invalid('Ví chưa sẵn sàng ghi sổ');
    const category = await tx.category.findFirst({
      where: {
        id: categoryId,
        deletedAt: null,
        OR: [{ userId: null }, { userId }],
      },
      select: { id: true, name: true, type: true },
    });

    if (!category) {
      throw new BusinessException(
        ErrorCode.CATEGORY_NOT_FOUND,
        `Không tìm thấy danh mục với id ${categoryId}`,
        HttpStatus.NOT_FOUND,
      );
    }

    if (category.type !== (wallet.type === 'CREDIT_CARD' ? 'EXPENSE' : type)) {
      throw new BusinessException(
        ErrorCode.CATEGORY_TYPE_MISMATCH,
        `Danh mục "${category.name}" có loại ${category.type}, không khớp với giao dịch ${type}`,
        HttpStatus.BAD_REQUEST,
      );
    }
    return wallet.currency;
  }

  private toDateOnly(raw: string): Date {
    return dateOnly(raw);
  }
}
