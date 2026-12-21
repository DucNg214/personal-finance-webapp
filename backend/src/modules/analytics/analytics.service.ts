import { Injectable, Logger } from '@nestjs/common';
import { Prisma, TransactionType } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service.js';
import { dateRange, roundCurrency, vnDay, zero } from '../../common/finance.js';
import { RedisService } from '../../redis/redis.service.js';
import { FxService } from '../finance/fx.service.js';
import {
  ByCategoryQueryDto,
  CashflowQueryDto,
  SummaryQueryDto,
} from './dto/analytics-query.dto.js';

interface ReportEntry {
  day: string;
  type: TransactionType;
  amount: Prisma.Decimal;
  categoryId: number;
  categoryName: string;
  color: string | null;
  icon: string | null;
  refund: boolean;
}

function summarize(rows: ReportEntry[]) {
  let income = zero,
    grossExpense = zero,
    refund = zero;
  for (const row of rows) {
    if (row.refund) refund = refund.plus(row.amount);
    else if (row.type === 'INCOME') income = income.plus(row.amount);
    else grossExpense = grossExpense.plus(row.amount);
  }
  const expense = grossExpense.minus(refund);
  return { income, expense, grossExpense, refund, net: income.minus(expense) };
}

@Injectable()
export class AnalyticsService {
  private readonly logger = new Logger(AnalyticsService.name);
  constructor(
    private readonly prisma: PrismaService,
    private readonly fx: FxService,
    private readonly redis: RedisService,
  ) {}

  private async cached<T>(
    userId: number,
    report: string,
    query: SummaryQueryDto,
    load: () => Promise<T>,
  ) {
    const key =
      'cache:analytics:' +
      userId +
      ':v3:' +
      report +
      ':' +
      vnDay(new Date()) +
      ':' +
      JSON.stringify(query);
    try {
      const hit = await this.redis.get(key);
      if (hit) return JSON.parse(hit) as T;
    } catch (error) {
      this.logger.warn(String(error));
    }
    const result = await load();
    try {
      await this.redis.set(key, JSON.stringify(result), 60);
    } catch (error) {
      this.logger.warn(String(error));
    }
    return result;
  }

  private async entries(userId: number, query: SummaryQueryDto) {
    const currency =
      query.currency ??
      (
        await this.prisma.user.findUniqueOrThrow({
          where: { id: userId },
          select: { currency: true },
        })
      ).currency;
    const range = dateRange(query.fromDate, query.toDate);
    const [transactions, fees] = await Promise.all([
      this.prisma.transaction.findMany({
        where: { userId, deletedAt: null, transactionDate: range },
        include: { wallet: { select: { currency: true } }, category: true },
      }),
      this.prisma.transfer.findMany({
        where: { userId, transferDate: range, fee: { gt: 0 } },
        include: { fromWallet: { select: { currency: true } } },
      }),
    ]);
    const convert = this.fx.converter(currency);
    const rows: ReportEntry[] = await Promise.all(
      transactions.map(async (r) => {
        const day = vnDay(r.transactionDate);
        return {
          day,
          type: r.isCardRefund ? 'EXPENSE' : r.type,
          refund: r.isCardRefund,
          amount: await convert(r.amount, r.wallet.currency, day),
          categoryId: r.categoryId,
          categoryName: r.category.name,
          color: r.category.color,
          icon: r.category.icon,
        };
      }),
    );
    for (const fee of fees) {
      const day = vnDay(fee.transferDate);
      rows.push({
        day,
        type: 'EXPENSE',
        refund: false,
        amount: await convert(fee.fee, fee.fromWallet.currency, day),
        categoryId: 0,
        categoryName: 'Phí chuyển tiền',
        color: null,
        icon: null,
      });
    }
    return { rows, currency };
  }

  async getSummary(userId: number, query: SummaryQueryDto) {
    return this.cached(userId, 'summary', query, async () => {
      const { rows, currency } = await this.entries(userId, query);
      const wallets = await this.prisma.wallet.findMany({
        where: { userId, deletedAt: null },
      });
      const valuationDate = vnDay(new Date());
      const units = [
        ...new Set(
          wallets.filter((w) => !w.balance.isZero()).map((w) => w.currency),
        ),
      ];
      const rates = await Promise.all(
        units.map(async (c) => ({
          from: c,
          ...(await this.fx.quote(c, currency, valuationDate)),
        })),
      );
      const balances = wallets.map((w) =>
        roundCurrency(
          w.balance.mul(rates.find((r) => r.from === w.currency)?.rate ?? 1),
          currency,
        ),
      );
      const total = summarize(rows);
      return {
        currency,
        valuationDate,
        valuationRates: rates,
        totalIncome: total.income,
        totalExpense: total.expense,
        totalGrossExpense: total.grossExpense,
        totalRefund: total.refund,
        netBalance: total.net,
        totalWalletBalance: balances.reduce((s, v) => s.plus(v), zero),
      };
    });
  }

  async getByCategory(userId: number, query: ByCategoryQueryDto) {
    return this.cached(userId, 'category', query, async () => {
      const { rows, currency } = await this.entries(userId, query);
      const type = query.type ?? 'EXPENSE';
      const grouped = new Map<
        number,
        {
          categoryId: number;
          categoryName: string;
          color: string | null;
          icon: string | null;
          grossAmount: Prisma.Decimal;
          refundAmount: Prisma.Decimal;
          transactionCount: number;
        }
      >();
      for (const r of rows.filter((r) => r.type === type)) {
        const item = grouped.get(r.categoryId) ?? {
          categoryId: r.categoryId,
          categoryName: r.categoryName,
          color: r.color,
          icon: r.icon,
          grossAmount: zero,
          refundAmount: zero,
          transactionCount: 0,
        };
        if (r.refund) item.refundAmount = item.refundAmount.plus(r.amount);
        else item.grossAmount = item.grossAmount.plus(r.amount);
        item.transactionCount++;
        grouped.set(r.categoryId, item);
      }
      const groups = [...grouped.values()];
      const grossTotal = groups.reduce((n, r) => n.plus(r.grossAmount), zero);
      const refundTotal = groups.reduce((n, r) => n.plus(r.refundAmount), zero);
      const items = groups
        .sort((a, b) => b.grossAmount.cmp(a.grossAmount))
        .map((r) => ({
          ...r,
          amount: r.grossAmount.minus(r.refundAmount),
          percentage: grossTotal.gt(0)
            ? r.grossAmount
                .div(grossTotal)
                .mul(100)
                .toDecimalPlaces(2)
                .toNumber()
            : 0,
        }));
      return {
        currency,
        type,
        totalAmount: grossTotal.minus(refundTotal),
        grossTotal,
        refundTotal,
        items,
      };
    });
  }

  async getCashflow(userId: number, query: CashflowQueryDto) {
    return this.cached(userId, 'cashflow', query, async () => {
      const { rows, currency } = await this.entries(userId, query);
      const groupBy = query.groupBy ?? 'day';
      const buckets = new Map<string, ReportEntry[]>();
      for (const r of rows) {
        const key = groupBy === 'month' ? r.day.slice(0, 7) : r.day;
        const bucket = buckets.get(key) ?? [];
        bucket.push(r);
        buckets.set(key, bucket);
      }
      return {
        currency,
        groupBy,
        items: [...buckets.entries()]
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([period, entries]) => ({ period, ...summarize(entries) })),
      };
    });
  }
}
