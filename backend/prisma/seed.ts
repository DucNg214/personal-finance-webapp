import { PrismaClient, Prisma } from '@prisma/client';
import bcrypt from 'bcryptjs';
const db = new PrismaClient();
try {
  if (process.env.APP_ENV === 'production')
    throw new Error('Demo seed chỉ dành cho môi trường demo');
  const passwordHash = await bcrypt.hash('123456', 10);
  await db.$transaction(async (tx) => {
    const user = await tx.user.upsert({
      where: { email: 'demo@haui.edu.vn' },
      update: {},
      create: {
        email: 'demo@haui.edu.vn',
        fullName: 'Người dùng Demo',
        passwordHash,
      },
    });
    await tx.$queryRaw`SELECT id FROM users WHERE id=${user.id} FOR UPDATE`;
    const today = new Date();
    const day = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Ho_Chi_Minh',
    }).format(today);
    const date = new Date(day + 'T00:00:00Z');
    const previous = new Date(date);
    previous.setUTCDate(0);
    const due = new Date(previous);
    due.setUTCDate(due.getUTCDate() + 25);
    const demoDate = new Date(
      previous.toISOString().slice(0, 10) + 'T12:00:00+07:00',
    );
    for (const [name, currency, initial, type] of [
      ['Ví tiền mặt', 'VND', '2000000', 'CASH'],
      ['Ví USD', 'USD', '500', 'BANK'],
      ['Ví EUR', 'EUR', '100', 'BANK'],
      ['Thẻ demo', 'VND', '0', 'CREDIT_CARD'],
    ] as const) {
      if (await tx.wallet.findFirst({ where: { userId: user.id, name } }))
        continue;
      const card = type === 'CREDIT_CARD';
      const wallet = await tx.wallet.create({
        data: {
          userId: user.id,
          name,
          type,
          currency,
          initialBalance: initial,
          balance: card ? '-3000000' : initial,
          creditLimit: card ? '15000000' : null,
          closingDay: card ? 31 : null,
        },
      });
      if (card) {
        const category = await tx.category.findFirstOrThrow({
          where: { userId: null, type: 'EXPENSE' },
        });
        await tx.transaction.create({
          data: {
            userId: user.id,
            walletId: wallet.id,
            categoryId: category.id,
            type: 'EXPENSE',
            amount: 3000000,
            transactionDate: demoDate,
            note: 'Chi tiêu trên sao kê mẫu',
          },
        });
        await tx.cardStatement.create({
          data: {
            walletId: wallet.id,
            amount: 3000000,
            minimum: 150000,
            closeDate: previous,
            dueDate: due,
          },
        });
      }
    }
    const usd = await tx.wallet.findFirstOrThrow({
      where: { userId: user.id, name: 'Ví USD' },
    });
    const cash = await tx.wallet.findFirstOrThrow({
      where: { userId: user.id, name: 'Ví tiền mặt' },
    });
    for (const [type, w, value, note] of [
      ['INCOME', usd, 100, 'Thu nhập USD'],
      ['EXPENSE', cash, 50000, 'Bữa trưa'],
    ] as const) {
      const importId = 'demo-' + type;
      if (
        await tx.transaction.findFirst({ where: { userId: user.id, importId } })
      )
        continue;
      const category = await tx.category.findFirstOrThrow({
        where: { userId: null, type },
      });
      await tx.transaction.create({
        data: {
          userId: user.id,
          walletId: w.id,
          categoryId: category.id,
          amount: value,
          type,
          importId,
          note,
          transactionDate: today,
        },
      });
      await tx.wallet.update({
        where: { id: w.id },
        data: { balance: { increment: type === 'INCOME' ? value : -value } },
      });
    }
    const samples = [
      {
        name: 'Lương & Phụ cấp',
        type: 'INCOME',
        amount: 3500000,
        days: 6,
        note: 'Lương mẫu',
      },
      {
        name: 'Ăn uống',
        type: 'EXPENSE',
        amount: 125000,
        days: 5,
        note: 'Ăn uống',
      },
      {
        name: 'Di chuyển',
        type: 'EXPENSE',
        amount: 70000,
        days: 4,
        note: 'Đi lại',
      },
      {
        name: 'Mua sắm & Giải trí',
        type: 'EXPENSE',
        amount: 260000,
        days: 3,
        note: 'Mua sắm',
      },
      {
        name: 'Nhà cửa & Hóa đơn',
        type: 'EXPENSE',
        amount: 450000,
        days: 2,
        note: 'Tiền điện nước',
      },
      {
        name: 'Học tập & Sức khỏe',
        type: 'EXPENSE',
        amount: 180000,
        days: 1,
        note: 'Sách và sức khỏe',
      },
    ] as const;
    await tx.$queryRaw`SELECT id FROM wallets WHERE id=${cash.id} FOR UPDATE`;
    for (const [index, sample] of samples.entries()) {
      const importId = 'demo-detail-v2-' + index;
      if (
        await tx.transaction.findFirst({ where: { userId: user.id, importId } })
      )
        continue;
      const wallet = await tx.wallet.findUniqueOrThrow({
        where: { id: cash.id },
      });
      if (
        wallet.deletedAt ||
        wallet.isArchived ||
        wallet.reviewRequired ||
        wallet.currency !== 'VND'
      )
        continue;
      const category = await tx.category.findFirst({
        where: {
          userId: null,
          name: sample.name,
          type: sample.type,
          deletedAt: null,
        },
      });
      if (!category) continue;
      const delta = new Prisma.Decimal(
        sample.type === 'INCOME' ? sample.amount : -sample.amount,
      );
      if (wallet.balance.plus(delta).lt(0)) continue;
      const on = new Date(date);
      on.setUTCDate(Math.max(1, date.getUTCDate() - sample.days));
      const transactionDate = new Date(
        on.toISOString().slice(0, 10) + 'T12:00:00+07:00',
      );
      await tx.transaction.create({
        data: {
          userId: user.id,
          walletId: cash.id,
          categoryId: category.id,
          type: sample.type,
          amount: sample.amount,
          note: sample.note,
          transactionDate,
          importId,
        },
      });
      await tx.wallet.update({
        where: { id: cash.id },
        data: { balance: { increment: delta } },
      });
    }
    for (const when of [date, previous])
      for (const [currency, value] of [
        ['EUR', '0.9'],
        ['VND', '25000'],
      ]) {
        await tx.fxRate.createMany({
          data: [
            {
              date: when,
              currency,
              perUsd: new Prisma.Decimal(value),
              source: 'Demo fixture',
            },
          ],
          skipDuplicates: true,
        });
      }
  });
} finally {
  await db.$disconnect();
}
