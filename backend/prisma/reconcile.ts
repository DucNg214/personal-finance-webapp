import { PrismaClient, Prisma } from '@prisma/client';

import {
  allocateStatementCredits,
  readSettlementEntries,
} from '../dist/modules/finance/card-statement.service.js';
import { zero } from '../dist/common/finance.js';
const db = new PrismaClient();

interface WalletReconcileRow {
  id: number;
  userId: number;
  name: string;
  type: string;
  currency: string;
  isArchived: boolean;
  deletedAt: Date | null;
  reviewRequired: boolean;
  initialBalance: string;
  income: string;
  expense: string;
  transferIn: string;
  transferOut: string;
  fee: string;
  expectedBalance: string;
  actualBalance: string;
  discrepancy: string;
  hasDiscrepancy: boolean;
}

try {
  const rows = await db.$queryRaw<WalletReconcileRow[]>`
    WITH tx_agg AS (
      SELECT
        wallet_id AS id,
        COALESCE(SUM(CASE WHEN type = 'INCOME' THEN amount ELSE 0::numeric(15,2) END), 0::numeric(15,2)) AS income,
        COALESCE(SUM(CASE WHEN type = 'EXPENSE' THEN amount ELSE 0::numeric(15,2) END), 0::numeric(15,2)) AS expense
      FROM transactions
      WHERE deleted_at IS NULL
      GROUP BY wallet_id
    ),
    tr_in AS (
      SELECT
        to_wallet_id AS id,
        COALESCE(SUM(COALESCE(received_amount, amount)), 0::numeric(15,2)) AS transfer_in
      FROM transfers
      GROUP BY to_wallet_id
    ),
    tr_out AS (
      SELECT
        from_wallet_id AS id,
        COALESCE(SUM(amount), 0::numeric(15,2)) AS transfer_out,
        COALESCE(SUM(fee), 0::numeric(15,2)) AS fee
      FROM transfers
      GROUP BY from_wallet_id
    ),
    computed AS (
      SELECT
        w.id,
        w.user_id AS "userId",
        w.name,
        w.type::text AS type,
        w.currency,
        w.is_archived AS "isArchived",
        w.deleted_at AS "deletedAt",
        w.review_required AS "reviewRequired",
        w.initial_balance AS initial_num,
        COALESCE(tx.income, 0::numeric(15,2)) AS income_num,
        COALESCE(tx.expense, 0::numeric(15,2)) AS expense_num,
        COALESCE(ti.transfer_in, 0::numeric(15,2)) AS transfer_in_num,
        COALESCE(to_w.transfer_out, 0::numeric(15,2)) AS transfer_out_num,
        COALESCE(to_w.fee, 0::numeric(15,2)) AS fee_num,
        (
          w.initial_balance
          + COALESCE(tx.income, 0::numeric(15,2))
          - COALESCE(tx.expense, 0::numeric(15,2))
          + COALESCE(ti.transfer_in, 0::numeric(15,2))
          - COALESCE(to_w.transfer_out, 0::numeric(15,2))
          - COALESCE(to_w.fee, 0::numeric(15,2))
        )::numeric(15,2) AS expected_num,
        w.balance AS actual_num
      FROM wallets w
      LEFT JOIN tx_agg tx ON tx.id = w.id
      LEFT JOIN tr_in ti ON ti.id = w.id
      LEFT JOIN tr_out to_w ON to_w.id = w.id
    )
    SELECT
      id,
      "userId",
      name,
      type,
      currency,
      "isArchived",
      "deletedAt",
      "reviewRequired",
      initial_num::text AS "initialBalance",
      income_num::text AS income,
      expense_num::text AS expense,
      transfer_in_num::text AS "transferIn",
      transfer_out_num::text AS "transferOut",
      fee_num::text AS fee,
      expected_num::text AS "expectedBalance",
      actual_num::text AS "actualBalance",
      (actual_num - expected_num)::numeric(15,2)::text AS discrepancy,
      (actual_num <> expected_num) AS "hasDiscrepancy"
    FROM computed
    ORDER BY id ASC
  `;

  const wallets = rows.map(({ hasDiscrepancy: _flag, ...wallet }) => wallet);
  const discrepancies = rows
    .filter((w) => w.hasDiscrepancy)
    .map((w) => ({
      id: w.id,
      userId: w.userId,
      name: w.name,
      currency: w.currency,
      actual: w.actualBalance,
      expected: w.expectedBalance,
      discrepancy: w.discrepancy,
    }));

  const needsReview = await db.wallet.findMany({
    where: {
      deletedAt: null,
      OR: [
        { reviewRequired: true },
        { type: 'CREDIT_CARD', creditLimit: null },
        { user: { currency: { notIn: ['VND', 'USD', 'EUR'] } } },
      ],
    },
    select: {
      id: true,
      userId: true,
      name: true,
      type: true,
      currency: true,
      reviewRequired: true,
    },
    orderBy: { id: 'asc' },
  });

  const statementDiscrepancies = [];
  const cards = await db.wallet.findMany({
    where: { type: 'CREDIT_CARD' },
    include: { statements: true },
  });
  for (const card of cards) {
    const expected = allocateStatementCredits(
      card.statements,
      await readSettlementEntries(db, card.id),
    );
    const remaining = card.statements.reduce(
      (sum, s) => sum.plus(s.amount.minus(s.paid).minus(s.refundApplied)),
      zero,
    );
    const debt = Prisma.Decimal.max(zero, card.balance.neg());
    const allocationMismatch = expected.some((s) => {
      const old = card.statements.find((p) => p.id === s.id)!;
      return !s.paid.eq(old.paid) || !s.refundApplied.eq(old.refundApplied);
    });
    if (
      allocationMismatch ||
      remaining.gt(debt) ||
      remaining.lt(0) ||
      (card.deletedAt && !remaining.isZero())
    ) {
      statementDiscrepancies.push({
        walletId: card.id,
        remaining: remaining.toString(),
        debt: debt.toString(),
        allocationMismatch,
      });
    }
  }
  console.log(
    JSON.stringify(
      { wallets, discrepancies, needsReview, statementDiscrepancies },
      null,
      2,
    ),
  );
  if (
    discrepancies.length > 0 ||
    needsReview.length > 0 ||
    statementDiscrepancies.length > 0
  ) {
    process.exitCode = 1;
  }
} finally {
  await db.$disconnect();
}
