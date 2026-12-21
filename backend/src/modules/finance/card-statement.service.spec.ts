import { Prisma } from '@prisma/client';
import { dateOnly, zero } from '../../common/finance.js';
import {
  allocateStatementCredits,
  computeStatementStatus,
} from './card-statement.service.js';
const decimal = (n: number) => new Prisma.Decimal(n);
function statement(id: number, day: string, amount: number) {
  return {
    id,
    walletId: 10,
    closeDate: dateOnly(day),
    dueDate: dateOnly('2025-04-15'),
    amount: decimal(amount),
    minimum: decimal(150),
    paid: zero,
    refundApplied: zero,
  };
}
describe('Sao kê thẻ tín dụng', () => {
  it('xác định trạng thái dựa trên thanh toán và hoàn tiền', () => {
    const base = statement(1, '2025-01-31', 3000);
    expect(computeStatementStatus(base, '2025-04-15').status).toBe('OPEN');
    expect(computeStatementStatus(base, '2025-04-16').status).toBe('OVERDUE');
    expect(
      computeStatementStatus(
        { ...base, refundApplied: decimal(150) },
        '2025-04-16',
      ).status,
    ).toBe('OPEN');
    const result = computeStatementStatus(
      { ...base, paid: decimal(2500), refundApplied: decimal(500) },
      '2025-04-16',
    );
    expect(result.status).toBe('PAID');
    expect(result.remaining.toString()).toBe('0');
  });
  it('phân bổ từng khoản theo thứ tự thời gian vào kỳ cũ nhất đã chốt', () => {
    const base = [
      statement(2, '2025-02-28', 2000),
      statement(1, '2025-01-31', 3000),
      statement(3, '2025-03-31', 500),
    ];
    const refund = {
      id: 1,
      date: new Date('2025-02-15T12:00:00+07:00'),
      amount: decimal(500),
      refund: true,
    };
    const payment = {
      id: 1,
      date: new Date('2025-03-10T12:00:00+07:00'),
      amount: decimal(3500),
      refund: false,
    };
    const [a, b, c] = allocateStatementCredits(base, [payment, refund]);
    expect(
      [a.paid, a.refundApplied, b.paid, b.refundApplied, c.paid].map(String),
    ).toEqual(['2500', '500', '1000', '0', '0']);
    const [replayed] = allocateStatementCredits(base, [payment]);
    expect(replayed.paid.toString()).toBe('3000');
    expect(replayed.refundApplied.toString()).toBe('0');
  });
});
