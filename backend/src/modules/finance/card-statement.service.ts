import { Injectable } from '@nestjs/common';
import { CardStatement, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service.js';
import {
  checkPrecision,
  checkMoneyRange,
  dateOnly,
  dateRange,
  invalid,
  lockWallets,
  vnDay,
  zero,
} from '../../common/finance.js';

export type StatementStatus = 'PAID' | 'OVERDUE' | 'OPEN';
export interface StatementView extends CardStatement {
  remaining: Prisma.Decimal;
  overdue: boolean;
  status: StatementStatus;
}
export function computeStatementStatus(
  statement: CardStatement,
  todayDay: string,
): StatementView {
  const settled = statement.paid.plus(statement.refundApplied);
  const remaining = Prisma.Decimal.max(zero, statement.amount.minus(settled));
  const overdue =
    !remaining.isZero() &&
    vnDay(statement.dueDate) < todayDay &&
    settled.lt(statement.minimum);
  return {
    ...statement,
    remaining,
    overdue,
    status: remaining.isZero() ? 'PAID' : overdue ? 'OVERDUE' : 'OPEN',
  };
}

interface SettlementEntry {
  id: number;
  date: Date;
  amount: Prisma.Decimal;
  refund: boolean;
}
type SettlementStatement = Pick<
  CardStatement,
  'id' | 'closeDate' | 'amount' | 'paid' | 'refundApplied'
>;

// Replaying the immutable ledger also handles changes to a refund, including
// moving it to a different card, and retroactive payments.
export function allocateStatementCredits<T extends SettlementStatement>(
  statements: T[],
  entries: SettlementEntry[],
): T[] {
  const result = [...statements]
    .sort((a, b) => +a.closeDate - +b.closeDate || a.id - b.id)
    .map((s) => ({ ...s, paid: zero, refundApplied: zero }));
  const ordered = [...entries].sort(
    (a, b) =>
      +a.date - +b.date || Number(a.refund) - Number(b.refund) || a.id - b.id,
  );
  for (const entry of ordered) {
    let available = entry.amount;
    const paymentDay = dateOnly(vnDay(entry.date));
    for (const statement of result) {
      if (available.lte(0) || statement.closeDate >= paymentDay) break;
      const outstanding = Prisma.Decimal.max(
        zero,
        statement.amount.minus(statement.paid).minus(statement.refundApplied),
      );
      const part = Prisma.Decimal.min(available, outstanding);
      if (part.isZero()) continue;
      if (entry.refund)
        statement.refundApplied = statement.refundApplied.plus(part);
      else statement.paid = statement.paid.plus(part);
      available = available.minus(part);
    }
  }
  return result;
}

export async function readSettlementEntries(
  tx: Prisma.TransactionClient,
  walletId: number,
): Promise<SettlementEntry[]> {
  const [payments, refunds] = await Promise.all([
    tx.transfer.findMany({
      where: { toWalletId: walletId },
      select: {
        id: true,
        transferDate: true,
        amount: true,
        receivedAmount: true,
      },
    }),
    tx.transaction.findMany({
      where: { walletId, isCardRefund: true, deletedAt: null },
      select: { id: true, transactionDate: true, amount: true },
    }),
  ]);
  return [
    ...payments.map((p) => ({
      id: p.id,
      date: p.transferDate,
      amount: p.receivedAmount ?? p.amount,
      refund: false,
    })),
    ...refunds.map((r) => ({
      id: r.id,
      date: r.transactionDate,
      amount: r.amount,
      refund: true,
    })),
  ];
}

// The caller holds the wallet row lock throughout the ledger mutation and replay.
export async function rebuildStatementAllocations(
  tx: Prisma.TransactionClient,
  walletId: number,
) {
  const statements = await tx.cardStatement.findMany({ where: { walletId } });
  if (!statements.length) return statements;
  const entries = await readSettlementEntries(tx, walletId);
  const rebuilt = allocateStatementCredits(statements, entries);
  const prior = new Map(statements.map((s) => [s.id, s]));
  for (const s of rebuilt) {
    const old = prior.get(s.id)!;
    if (!s.paid.eq(old.paid) || !s.refundApplied.eq(old.refundApplied)) {
      await tx.cardStatement.update({
        where: { id: s.id },
        data: { paid: s.paid, refundApplied: s.refundApplied },
      });
    }
  }
  return rebuilt;
}

@Injectable()
export class CardStatementService {
  constructor(private readonly prisma: PrismaService) {}

  async listStatements(
    userId: number,
    walletId: number,
  ): Promise<StatementView[]> {
    const today = vnDay(new Date());
    const rows = await this.prisma.cardStatement.findMany({
      where: { walletId, wallet: { userId, deletedAt: null } },
      orderBy: { closeDate: 'desc' },
    });
    return rows.map((s) => computeStatementStatus(s, today));
  }

  async closeStatement(
    userId: number,
    walletId: number,
    input: { closeDate: string; dueDate: string; minimum: number },
  ): Promise<StatementView> {
    const closeDate = dateOnly(input.closeDate),
      dueDate = dateOnly(input.dueDate);
    const day = closeDate.toISOString().slice(0, 10),
      today = vnDay(new Date());
    if (day > today || dueDate <= closeDate)
      invalid('Kiểm tra ngày chốt và ngày đến hạn');
    return this.prisma.$transaction(async (tx) => {
      const wallet = (await lockWallets(tx, userId, [walletId])).get(walletId)!;
      if (
        wallet.type !== 'CREDIT_CARD' ||
        !wallet.closingDay ||
        !wallet.creditLimit ||
        wallet.isArchived ||
        wallet.reviewRequired
      )
        invalid('Ví chưa có cấu hình thẻ hoạt động');
      const lastDay = new Date(
        Date.UTC(closeDate.getUTCFullYear(), closeDate.getUTCMonth() + 1, 0),
      ).getUTCDate();
      if (closeDate.getUTCDate() !== Math.min(lastDay, wallet.closingDay))
        invalid('Ngày chốt không khớp cấu hình thẻ');
      const previous = await tx.cardStatement.findMany({ where: { walletId } });
      if (previous.some((s) => s.closeDate >= closeDate)) invalid('Kỳ đã chốt');

      // Reconstruct the balance as of the close date from native-currency entries.
      const through = dateRange(undefined, day);
      const [transactions, incoming, outgoing, entries] = await Promise.all([
        tx.transaction.groupBy({
          by: ['type'],
          where: { walletId, deletedAt: null, transactionDate: through },
          _sum: { amount: true },
        }),
        tx.transfer.findMany({
          where: { toWalletId: walletId, transferDate: through },
          select: { receivedAmount: true, amount: true },
        }),
        tx.transfer.aggregate({
          where: { fromWalletId: walletId, transferDate: through },
          _sum: { amount: true, fee: true },
        }),
        readSettlementEntries(tx, walletId),
      ]);
      const balanceAtClose = transactions
        .reduce(
          (balance, r) =>
            r.type === 'INCOME'
              ? balance.plus(r._sum.amount ?? zero)
              : balance.minus(r._sum.amount ?? zero),
          wallet.initialBalance,
        )
        .plus(
          incoming.reduce(
            (sum, r) => sum.plus(r.receivedAmount ?? r.amount),
            zero,
          ),
        )
        .minus(outgoing._sum.amount ?? zero)
        .minus(outgoing._sum.fee ?? zero);
      const priorAtClose = allocateStatementCredits(
        previous,
        entries.filter((e) => vnDay(e.date) <= day),
      );
      const outstanding = priorAtClose.reduce(
        (sum, s) => sum.plus(s.amount.minus(s.paid).minus(s.refundApplied)),
        zero,
      );
      const amount = Prisma.Decimal.max(
        zero,
        balanceAtClose.neg().minus(outstanding),
      );
      const minimum = new Prisma.Decimal(input.minimum.toString());
      checkMoneyRange(amount);
      checkPrecision(minimum, wallet.currency);
      if (minimum.gt(amount)) invalid('Khoản tối thiểu vượt số tiền sao kê');

      const created = await tx.cardStatement.create({
        data: { walletId, closeDate, dueDate, amount, minimum },
      });
      const rebuilt = await rebuildStatementAllocations(tx, walletId);
      return computeStatementStatus(
        rebuilt.find((s) => s.id === created.id)!,
        today,
      );
    });
  }
}
