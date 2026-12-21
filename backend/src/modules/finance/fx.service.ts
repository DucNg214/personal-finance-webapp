import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service.js';
import {
  currencies,
  dateOnly,
  invalid,
  roundCurrency,
  vnDay,
} from '../../common/finance.js';

export interface StoredFxRateRow {
  currency: string;
  date: Date;
  perUsd: Prisma.Decimal;
  source: string;
}

export function computeCrossRate(
  from: string,
  to: string,
  rows: StoredFxRateRow[],
  fallbackDay: string,
) {
  if (![from, to].every((c) => currencies.some((valid) => valid === c))) {
    invalid('Đồng tiền không được hỗ trợ');
  }
  if (from === to) {
    return {
      rate: new Prisma.Decimal(1),
      date: fallbackDay,
      source: 'same-currency',
    };
  }
  const value = (currency: string) =>
    currency === 'USD'
      ? new Prisma.Decimal(1)
      : rows.find((r) => r.currency === currency)?.perUsd;
  const fromRate = value(from);
  const toRate = value(to);
  if (!fromRate || !toRate) {
    invalid(
      'Thiếu tỷ giá tham chiếu cho ngày đã chọn. Có thể nhập tỷ giá thực tế khi chuyển tiền.',
    );
  }
  const relevantRows = rows.filter(
    (r) => r.currency === from || r.currency === to,
  );
  const effectiveDate =
    relevantRows.length > 0
      ? relevantRows
          .map((r) => r.date.toISOString().slice(0, 10))
          .sort()[0]
      : fallbackDay;
  const source =
    relevantRows.length > 0
      ? [...new Set(relevantRows.map((r) => r.source))].join('/')
      : 'Frankfurter';
  return {
    rate: toRate.div(fromRate).toDecimalPlaces(12),
    date: effectiveDate,
    source,
  };
}

@Injectable()
export class FxService {
  private readonly logger = new Logger(FxService.name);
  private readonly pending = new Map<string, Promise<void>>();
  private readonly checkedDays = new Map<string, { expiresAt: number }>();

  constructor(private readonly prisma: PrismaService) {}

  @Cron('0 15 8 * * *', { timeZone: 'Asia/Ho_Chi_Minh' })
  async sync() {
    try {
      await this.fetchDay(vnDay(new Date()));
    } catch (error) {
      this.logger.warn(String(error));
    }
  }

  private fetchDay(day: string) {
    let request = this.pending.get(day);
    if (!request) {
      request = this.download(day)
        .then(() => {
          this.checkedDays.set(day, { expiresAt: Date.now() + 15 * 60_000 });
        })
        .catch((error) => {
          this.checkedDays.set(day, { expiresAt: Date.now() + 60_000 });
          throw error;
        })
        .finally(() => {
          this.pending.delete(day);
        });
      this.pending.set(day, request);
    }
    return request;
  }

  private async download(day: string) {
    const url = new URL('https://api.frankfurter.dev/v2/rates');
    url.search = new URLSearchParams({
      base: 'USD',
      quotes: 'VND,EUR',
      date: day,
    }).toString();
    const res = await fetch(url, { signal: AbortSignal.timeout(4000) });
    if (!res.ok) {
      throw new Error('Nguồn tỷ giá tạm thời không phản hồi');
    }
    const payload: unknown = await res.json();
    if (!Array.isArray(payload)) {
      throw new Error('Dữ liệu tỷ giá không hợp lệ');
    }
    const rows = payload as Array<{
      quote: string;
      base: string;
      date: string;
      rate: number;
    }>;
    const valid = rows.filter(
      (r) =>
        r.base === 'USD' &&
        ['VND', 'EUR'].includes(r.quote) &&
        typeof r.date === 'string' &&
        r.date <= day &&
        Number.isFinite(r.rate) &&
        r.rate > 0,
    );
    if (new Set(valid.map((r) => r.quote)).size !== 2) {
      throw new Error('Thiếu cặp tỷ giá');
    }
    await this.prisma.fxRate.createMany({
      data: valid.map((r) => ({
        currency: r.quote,
        date: dateOnly(r.date),
        perUsd: new Prisma.Decimal(String(r.rate)),
        source: 'Frankfurter',
      })),
      skipDuplicates: true,
    });
  }

  converter(to: string) {
    const rates = new Map<string, Promise<{ rate: Prisma.Decimal }>>();
    return async (amount: Prisma.Decimal, from: string, day: string) => {
      const key = `${from}/${day}`;
      let quoted = rates.get(key);
      if (!quoted) {
        quoted = this.quote(from, to, day);
        rates.set(key, quoted);
      }
      return roundCurrency(amount.mul((await quoted).rate), to);
    };
  }

  async quote(from: string, to: string, day: string) {
    if (![from, to].every((c) => currencies.some((valid) => valid === c))) {
      invalid('Đồng tiền không được hỗ trợ');
    }
    if (from === to) {
      return {
        rate: new Prisma.Decimal(1),
        date: day,
        source: 'same-currency',
      };
    }

    const targetDate = dateOnly(day);
    const load = () =>
      this.prisma.fxRate.findMany({
        where: { currency: { in: [from, to] }, date: { lte: targetDate } },
        orderBy: { date: 'desc' },
        distinct: ['currency'],
      });

    let rows = await load();
    const missingExactDay = [from, to].some(
      (c) =>
        c !== 'USD' &&
        !rows.some(
          (r) =>
            r.currency === c && r.date.getTime() === targetDate.getTime(),
        ),
    );
    const cached = this.checkedDays.get(day);
    const canFetchLive =
      process.env.APP_ENV !== 'test' &&
      day <= vnDay(new Date()) &&
      (!cached || cached.expiresAt <= Date.now());

    if (missingExactDay && canFetchLive) {
      try {
        await this.fetchDay(day);
        rows = await load();
      } catch (error) {
        this.logger.warn(String(error));
      }
    }

    return computeCrossRate(from, to, rows, day);
  }
}
