import { Prisma } from '@prisma/client';
import {
  checkPrecision,
  checkMoneyRange,
  financialDate,
  dateOnly,
  dateRange,
  roundCurrency,
  vnDay,
} from './finance.js';
import { advanceDate } from './recurrence.js';
import { computeCrossRate } from '../modules/finance/fx.service.js';

describe('Lịch, tiền tệ và quy đổi tỷ giá', () => {
  it('lấy mốc cuối loại trừ theo ngày Việt Nam', () => {
    const range = dateRange('2026-12-20', '2026-12-20');
    expect(range.gte).toEqual(new Date('2026-12-19T17:00:00Z'));
    expect(range.lt).toEqual(new Date('2026-12-20T17:00:00Z'));
    expect(vnDay(new Date('2026-12-19T17:00:00Z'))).toBe('2026-12-20');
    expect(vnDay(new Date('2026-12-20T16:59:59Z'))).toBe('2026-12-20');
  });

  it('giữ thời điểm chỉ định rõ múi giờ và chặn khoảng ngày ngược', () => {
    expect(dateRange(undefined, '2026-12-20T12:30:00+07:00').lte).toEqual(
      new Date('2026-12-20T05:30:00Z'),
    );
    expect(() => dateRange('2026-12-21', '2026-12-20')).toThrow();
  });

  it('từ chối ngày không tồn tại và số dư vượt phạm vi lưu trữ',()=>{
    expect(()=>financialDate('2025-02-30')).toThrow();
    expect(financialDate('2024-02-29').toISOString()).toBe('2024-02-28T17:00:00.000Z');
    expect(()=>dateRange('2026-12-20T12:00:00+07:00','2026-12-20')).not.toThrow();
    expect(()=>checkMoneyRange(new Prisma.Decimal('9999999999999.99'))).not.toThrow();
    expect(()=>checkMoneyRange(new Prisma.Decimal('10000000000000'))).toThrow();
  });

  it('giữ ngày neo sau tháng ngắn (thường và nhuận)', () => {
    const janLeap = new Date('2024-01-31');
    const febLeap = advanceDate(janLeap, 'MONTHLY', janLeap);
    expect(febLeap).toEqual(new Date('2024-02-29'));
    expect(advanceDate(febLeap, 'MONTHLY', janLeap)).toEqual(
      new Date('2024-03-31'),
    );

    const janNormal = new Date('2025-01-31');
    const febNormal = advanceDate(janNormal, 'MONTHLY', janNormal);
    expect(febNormal).toEqual(new Date('2025-02-28'));
    expect(advanceDate(febNormal, 'MONTHLY', janNormal)).toEqual(
      new Date('2025-03-31'),
    );

    expect(
      advanceDate(new Date('2027-02-28'), 'YEARLY', febLeap),
    ).toEqual(new Date('2028-02-29'));
  });

  it('kiểm tra độ chính xác và làm tròn theo từng loại tiền', () => {
    const amount = new Prisma.Decimal('1.23');
    expect(() => checkPrecision(amount, 'VND')).toThrow();
    expect(() => checkPrecision(amount, 'USD')).not.toThrow();
    expect(() => checkPrecision(new Prisma.Decimal('0.001'), 'EUR')).toThrow();

    expect(
      roundCurrency(new Prisma.Decimal('25000.5'), 'VND').toString(),
    ).toBe('25001');
    expect(
      roundCurrency(new Prisma.Decimal('10.125'), 'USD').toString(),
    ).toBe('10.13');
    expect(
      roundCurrency(new Prisma.Decimal('10.124'), 'EUR').toString(),
    ).toBe('10.12');
  });

  it('tính tỷ giá chéo qua USD và trả về ngày hiệu lực gần nhất', () => {
    const rows = [
      {
        currency: 'VND',
        date: dateOnly('2026-12-18'),
        perUsd: new Prisma.Decimal('25000'),
        source: 'Frankfurter',
      },
      {
        currency: 'EUR',
        date: dateOnly('2026-12-18'),
        perUsd: new Prisma.Decimal('0.9'),
        source: 'Frankfurter',
      },
    ];

    const same = computeCrossRate('USD', 'USD', rows, '2026-12-20');
    expect(same.rate.toString()).toBe('1');
    expect(same.source).toBe('same-currency');

    const eurToVnd = computeCrossRate('EUR', 'VND', rows, '2026-12-20');
    expect(eurToVnd.date).toBe('2026-12-18');
    expect(eurToVnd.source).toBe('Frankfurter');
    expect(
      roundCurrency(new Prisma.Decimal('90').mul(eurToVnd.rate), 'VND').toString(),
    ).toBe('2500000');

    expect(() => computeCrossRate('USD', 'VND', [], '2026-12-20')).toThrow();
  });
});
