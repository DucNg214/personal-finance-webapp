import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { cp, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import ExcelJS from 'exceljs';
import { PrismaClient } from '@prisma/client';

const schema = 'acceptance_' + randomUUID().replaceAll('-', '');
Object.assign(process.env, {
  DATABASE_URL:
    'postgresql://fintrack_test:test_only@127.0.0.1:55432/fintrack_test?schema=' +
    schema,
  REDIS_HOST: '127.0.0.1',
  REDIS_PORT: '56379',
  REDIS_KEY_PREFIX: schema + ':',
  APP_ENV: 'test',
  JWT_ACCESS_SECRET: randomUUID(),
  JWT_REFRESH_SECRET: randomUUID(),
});
const db = new PrismaClient();
let app, base, a, b, expense, income, interestCategory;
const post = (u, p, d, headers = {}) => request(u, p, 'POST', d, headers);
async function request(u, p, method = 'GET', body, headers = {}) {
  const res = await fetch(base + p, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(u ? { Authorization: 'Bearer ' + u.accessToken } : {}),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await res.json();
  return {
    status: res.status,
    data: json.data,
    message: json.message,
    headers: res.headers,
  };
}
async function ok(p) {
  const r = await p;
  assert.ok(r.status >= 200 && r.status < 300, JSON.stringify(r));
  return r.data;
}
async function user(currency = 'VND') {
  const credentials = {
    email: randomUUID() + '@example.test',
    password: 'test-password-2026',
    fullName: 'Test',
    currency,
  };
  await ok(post(null, '/auth/register', credentials));
  const auth = await ok(post(null, '/auth/login', credentials));
  return { ...auth, credentials };
}
const wallet = (u, initialBalance = 0, extra = {}) =>
  ok(
    post(u, '/wallets', {
      name: 'Test wallet',
      type: 'BANK',
      initialBalance,
      ...extra,
    }),
  );
const debit = (w, amount, extra = {}) =>
  post(a, '/transactions', {
    walletId: w.id,
    categoryId: expense.id,
    type: 'EXPENSE',
    amount,
    ...extra,
  });
const balance = async (w) =>
  (
    await db.wallet.findUniqueOrThrow({ where: { id: w.id } })
  ).balance.toString();
const migrate = (file) =>
  execFileSync(
    process.execPath,
    [
      'node_modules/prisma/build/index.js',
      'migrate',
      'deploy',
      '--schema',
      file,
    ],
    { stdio: 'pipe' },
  );

before(async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'fintrack-migrations-'));
  try {
    await cp('prisma/schema.prisma', path.join(dir, 'schema.prisma'));
    await cp('prisma/migrations', path.join(dir, 'migrations'), {
      recursive: true,
      filter: (s) => !/2026122[01]/.test(s),
    });
    migrate(path.join(dir, 'schema.prisma'));
    await db.$executeRaw`INSERT INTO users(email,password_hash,full_name,currency,updated_at) VALUES ('legacy-vnd@example.test','fixture','Legacy VND','VND',now()), ('legacy-usd@example.test','fixture','Legacy USD','USD',now())`;
    await db.$executeRaw`INSERT INTO wallets(user_id,name,type,balance,initial_balance,updated_at) VALUES (1,'Legacy VND','BANK',123.45,123.45,now()), (1,'Legacy Card','CREDIT_CARD',-500,0,now()), (2,'Legacy Mismatch','CASH',99,99,now())`;
    await cp('prisma/migrations', path.join(dir, 'migrations'), {
      recursive: true,
      filter: (s) => !s.includes('20261221'),
    });
    migrate(path.join(dir, 'schema.prisma'));
    await db.$executeRaw`INSERT INTO wallets(user_id,name,type,balance,initial_balance,credit_limit,closing_day,updated_at) VALUES (1,'Legacy Refund','CREDIT_CARD',0,0,5000000,31,now()),(1,'Legacy Payment','BANK',0,2500000,NULL,NULL,now())`;
    await db.$executeRaw`INSERT INTO transactions(user_id,wallet_id,category_id,type,amount,transaction_date,is_card_refund,updated_at) SELECT 1,4,id,'EXPENSE',3000000,'2025-01-20 05:00:00',false,now() FROM categories WHERE type='EXPENSE' AND user_id IS NULL LIMIT 1`;
    await db.$executeRaw`INSERT INTO transactions(user_id,wallet_id,category_id,type,amount,transaction_date,is_card_refund,updated_at) SELECT 1,4,id,'INCOME',500000,'2025-02-10 05:00:00',true,now() FROM categories WHERE type='EXPENSE' AND user_id IS NULL LIMIT 1`;
    await db.$executeRaw`INSERT INTO transfers(user_id,from_wallet_id,to_wallet_id,amount,fee,transfer_date) VALUES(1,5,4,2500000,0,'2025-02-15 05:00:00')`;
    await db.$executeRaw`INSERT INTO card_statements(wallet_id,close_date,due_date,amount,minimum,paid) VALUES(4,'2025-01-31','2025-02-20',3000000,150000,2500000)`;
    migrate('prisma/schema.prisma');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }

  assert.equal(await balance({ id: 1 }), '123.45');
  const upgraded = await db.wallet.findMany({ orderBy: { id: 'asc' } });
  assert.equal(upgraded[0].reviewRequired, false);
  assert.equal(upgraded[1].reviewRequired, true);
  assert.equal(upgraded[2].reviewRequired, true);
  const migratedStatement = await db.cardStatement.findFirstOrThrow({
    where: { walletId: 4 },
  });
  assert.equal(migratedStatement.amount.toString(), '3000000');
  assert.equal(migratedStatement.paid.toString(), '2500000');
  assert.equal(migratedStatement.refundApplied.toString(), '500000');

  const { createApp } = await import('../dist/bootstrap.js');
  app = await createApp();
  await app.listen(0, '127.0.0.1');
  base = (await app.getUrl()) + '/api/v1';
  a = await user();
  b = await user();
  expense = await db.category.findFirstOrThrow({
    where: { userId: null, type: 'EXPENSE', parentId: null },
  });
  income = await db.category.findFirstOrThrow({
    where: { userId: null, type: 'INCOME' },
  });
  interestCategory = await db.category.findFirstOrThrow({
    where: { userId: null, name: 'Lãi và phí thẻ', type: 'EXPENSE' },
  });
});

after(async () => {
  await app?.close();
  await db.$executeRawUnsafe('DROP SCHEMA IF EXISTS "' + schema + '" CASCADE');
  await db.$disconnect();
});

void test('concurrent spending and double reversal preserve balance', async () => {
  const w = await wallet(a, 100);
  const pair = await Promise.all([debit(w, 80), debit(w, 60)]);
  assert.deepEqual(
    pair.map((r) => r.status).sort((x, y) => x - y),
    [201, 400],
  );
  const entry = pair.find((r) => r.status === 201).data;
  assert.equal(await balance(w), String(100 - Number(entry.amount)));
  const results = await Promise.all(
    [1, 2].map(() => request(a, '/transactions/' + entry.id, 'DELETE')),
  );
  assert.deepEqual(
    results.map((r) => r.status).sort((x, y) => x - y),
    [200, 404],
  );
  assert.equal(await balance(w), '100');
});

void test('duplicate transfer, lost response, payload conflict and distinct owners', async () => {
  const src = await wallet(a, 500),
    dst = await wallet(a);
  const dto = { fromWalletId: src.id, toWalletId: dst.id, amount: 100, fee: 2 };
  const key = { 'Idempotency-Key': randomUUID() };
  const results = await Promise.all(
    [1, 2].map(() => ok(post(a, '/transfers', dto, key))),
  );
  assert.deepEqual(results[0], results[1]);
  assert.equal(await balance(src), '398');
  assert.equal(await balance(dst), '100');
  assert.equal(
    (await post(a, '/transfers', { ...dto, amount: 99 }, key)).status,
    409,
  );
  assert.equal((await post(b, '/transfers', dto, key)).status, 404);
});

void test('foreign exchange posts both native amounts, counts fee once, and converts reporting to EUR', async () => {
  const src = await wallet(a, 500, { currency: 'USD' }),
    dst = await wallet(a);
  const day = '2024-02-05';
  await db.fxRate.createMany({
    data: [
      {
        currency: 'VND',
        date: new Date(day),
        perUsd: 25000,
        source: 'Test fixture',
      },
      {
        currency: 'EUR',
        date: new Date(day),
        perUsd: 0.9,
        source: 'Test fixture',
      },
    ],
    skipDuplicates: true,
  });
  const quote = await ok(request(a, `/fx/quote?from=USD&to=EUR&date=${day}`));
  assert.equal(quote.rate, '0.9');

  await ok(
    post(a, '/transfers', {
      fromWalletId: src.id,
      toWalletId: dst.id,
      amount: 100,
      fee: 2,
      exchangeRate: 25000,
      transferDate: day + 'T10:00:00+07:00',
    }),
  );
  assert.equal(await balance(src), '398');
  assert.equal(await balance(dst), '2500000');

  const flowVnd = await ok(
    request(
      a,
      `/analytics/cashflow?currency=VND&fromDate=${day}&toDate=${day}`,
    ),
  );
  assert.equal(flowVnd.items[0].expense, '50000');

  const flowEur = await ok(
    request(
      a,
      `/analytics/cashflow?currency=EUR&fromDate=${day}&toDate=${day}`,
    ),
  );
  assert.equal(flowEur.items[0].expense, '1.8');
  assert.equal(await balance(src), '398');
});

void test('card statement, partial payment, FIFO allocation, refunds, fees and overdue status', async () => {
  const card = await wallet(a, 0, {
    type: 'CREDIT_CARD',
    creditLimit: 5000000,
    closingDay: 31,
  });
  const purchase = await ok(
    debit(card, 3000000, { transactionDate: '2025-01-20T10:00:00+07:00' }),
  );
  assert.equal((await debit(card, 3000000)).status, 400);

  await ok(
    post(a, `/wallets/${card.id}/statements`, {
      closeDate: '2025-01-31',
      dueDate: '2025-02-20',
      minimum: 150000,
    }),
  );

  // Fee/interest and refund recorded in period 2
  await ok(
    post(a, '/transactions', {
      walletId: card.id,
      categoryId: interestCategory.id,
      type: 'EXPENSE',
      amount: 100000,
      transactionDate: '2025-02-10T10:00:00+07:00',
    }),
  );
  await ok(
    post(a, '/transactions', {
      walletId: card.id,
      categoryId: expense.id,
      type: 'INCOME',
      amount: 500000,
      transactionDate: '2025-02-12T10:00:00+07:00',
    }),
  );

  const src = await wallet(a, 4000000);
  await ok(
    post(a, '/transfers', {
      fromWalletId: src.id,
      toWalletId: card.id,
      amount: 1000000,
      transferDate: '2025-02-15T10:00:00+07:00',
    }),
  );
  const [s1] = await ok(request(a, `/wallets/${card.id}/statements`));
  assert.equal(s1.remaining, '1500000');
  assert.equal(s1.refundApplied, '500000');
  assert.equal(s1.paid, '1000000');
  assert.equal(s1.overdue, false);
  assert.equal(await balance(card), '-1600000');
  assert.equal(
    (await request(a, '/transactions/' + purchase.id, 'DELETE')).status,
    400,
  );
  assert.deepEqual(await ok(request(b, `/wallets/${card.id}/statements`)), []);

  // Second overdue statement + FIFO payment covering S1 first
  const card2 = await wallet(a, 0, {
    type: 'CREDIT_CARD',
    creditLimit: 5000000,
    closingDay: 28,
  });
  await ok(
    debit(card2, 1000000, { transactionDate: '2025-01-10T10:00:00+07:00' }),
  );
  await ok(
    post(a, `/wallets/${card2.id}/statements`, {
      closeDate: '2025-01-28',
      dueDate: '2025-02-15',
      minimum: 200000,
    }),
  );
  await ok(
    debit(card2, 800000, { transactionDate: '2025-02-10T10:00:00+07:00' }),
  );
  await ok(
    post(a, `/wallets/${card2.id}/statements`, {
      closeDate: '2025-02-28',
      dueDate: '2025-03-15',
      minimum: 200000,
    }),
  );
  await ok(
    post(a, '/transfers', {
      fromWalletId: src.id,
      toWalletId: card2.id,
      amount: 1100000,
      transferDate: '2025-03-20T10:00:00+07:00',
    }),
  );
  const stmts2 = await ok(request(a, `/wallets/${card2.id}/statements`));
  assert.equal(stmts2[1].paid, '1000000');
  assert.equal(stmts2[1].status, 'PAID');
  assert.equal(stmts2[0].paid, '100000');
  assert.equal(stmts2[0].overdue, true);
});

void test('Vietnamese day boundaries, note edit preserves timestamp, Excel filters, budget thresholds and CSV import', async () => {
  const w = await wallet(a, 1000, {
    name: 'Ví ngày VN ' + randomUUID().slice(0, 6),
  });
  await ok(
    post(a, '/budgets', {
      categoryId: expense.id,
      amount: 100,
      period: 'MONTHLY',
      startDate: '2024-03-01',
      endDate: '2024-03-31',
    }),
  );
  let lastCreated;
  for (const [amount, time, pct] of [
    [80, '00:00:00', 80],
    [20, '23:59:59', 100],
  ]) {
    lastCreated = await ok(
      debit(w, amount, {
        transactionDate: '2024-03-20T' + time + '+07:00',
        note: 'VN-filter-hit',
      }),
    );
    assert.equal(lastCreated.budgetAlert.percentage, pct);
  }
  await ok(
    debit(w, 1, {
      transactionDate: '2024-03-21T00:00:00+07:00',
      note: 'VN-next-day',
    }),
  );

  // Edit note only -> timestamp must remain identical
  const edited = await ok(
    request(a, '/transactions/' + lastCreated.id, 'PUT', {
      note: 'VN-filter-hit-updated',
    }),
  );
  assert.equal(edited.transactionDate, lastCreated.transactionDate);

  const filter = `fromDate=2024-03-20&toDate=2024-03-20&walletId=${w.id}`;
  assert.equal(
    (await ok(request(a, '/transactions?' + filter))).items.length,
    2,
  );

  // Excel export applies exact type + keyword + date filters
  const xlsxRes = await fetch(
    `${base}/transactions/export?format=xlsx&${filter}&type=EXPENSE&keyword=updated`,
    { headers: { Authorization: 'Bearer ' + a.accessToken } },
  );
  assert.equal(xlsxRes.status, 200);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(Buffer.from(await xlsxRes.arrayBuffer()));
  const sheet = workbook.getWorksheet('Transactions');
  assert.equal(sheet.rowCount, 2); // header + 1 matched row

  const result = await fetch(
    base + '/transactions/export?format=csv&' + filter,
    {
      headers: { Authorization: 'Bearer ' + a.accessToken },
    },
  );
  const csv = await result.text();
  async function upload(text) {
    const form = new FormData();
    form.append('file', new Blob([text]), 'transactions.csv');
    return fetch(base + '/transactions/import', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + a.accessToken },
      body: form,
    });
  }
  assert.equal((await (await upload(csv)).json()).data.importedCount, 0);

  // Legacy 6-column CSV using wallet name & category name
  const legacyCsv = `transactionDate,type,amount,walletId,categoryId,note\n2024-03-22,EXPENSE,10,${w.name},${expense.name},Legacy name map`;
  assert.equal((await (await upload(legacyCsv)).json()).data.importedCount, 1);

  const broken =
    'transactionDate,type,amount,walletId,categoryId,note\n2024-03-22,EXPENSE,10,' +
    w.id +
    ',' +
    expense.id +
    ',a\n2024-03-22,EXPENSE,9000,' +
    w.id +
    ',' +
    expense.id +
    ',b';
  assert.equal((await upload(broken)).status, 400);
  assert.equal(await balance(w), '889');
});

void test('manual execution is owner scoped and month-end runs once per due date', async () => {
  const wb = await wallet(b);
  const schedule = await ok(
    post(b, '/recurring-transactions', {
      walletId: wb.id,
      categoryId: income.id,
      type: 'INCOME',
      amount: 10,
      startDate: '2025-01-31',
      endDate: '2025-03-31',
      frequency: 'MONTHLY',
    }),
  );
  await ok(post(a, '/recurring-transactions/run-now', {}));
  assert.equal(await balance(wb), '0');
  await Promise.all(
    [1, 2].map(() => ok(post(b, '/recurring-transactions/run-now', {}))),
  );
  assert.equal(await balance(wb), '30');
  const history = await ok(
    request(b, `/recurring-transactions/${schedule.id}/history`),
  );
  assert.deepEqual(history.map((r) => r.dueDate.slice(0, 10)).sort(), [
    '2025-01-31',
    '2025-02-28',
    '2025-03-31',
  ]);
});

void test('refresh cookie is HttpOnly, origin checked, single use, logout revokes, and rate limit enforces 429', async () => {
  const credentials = {
    email: randomUUID() + '@example.test',
    password: 'session-test-2026',
    fullName: 'Cookie test',
  };
  await ok(post(null, '/auth/register', credentials));
  const endpoint = base + '/auth/';
  const web = {
    'Content-Type': 'application/json',
    'X-FinTrack-Client': 'web',
    Origin: 'http://localhost',
  };
  const login = await fetch(endpoint + 'login', {
    method: 'POST',
    headers: web,
    body: JSON.stringify(credentials),
  });
  const cookie = login.headers.getSetCookie()[0];
  assert.match(cookie, /HttpOnly/i);
  const old = (await login.json()).data;
  assert.equal(old.refreshToken, undefined);

  const refresh = (stored, origin = 'http://localhost') =>
    fetch(endpoint + 'refresh', {
      method: 'POST',
      headers: { ...web, Origin: origin, Cookie: stored.split(';')[0] },
      body: '{}',
    });
  assert.equal((await refresh(cookie, 'https://outside.example')).status, 403);
  const pair = await Promise.all([refresh(cookie), refresh(cookie)]);
  assert.deepEqual(
    pair.map((r) => r.status).sort((x, y) => x - y),
    [200, 401],
  );
  const refreshedJson = await pair.find((r) => r.status === 200).json();
  const replacement = pair
    .find((r) => r.status === 200)
    .headers.getSetCookie()[0];

  // Logout via web endpoint revokes both access token & refresh cookie
  const logoutRes = await fetch(endpoint + 'logout', {
    method: 'POST',
    headers: {
      ...web,
      Authorization: 'Bearer ' + refreshedJson.data.accessToken,
      Cookie: replacement.split(';')[0],
    },
    body: '{}',
  });
  assert.equal(logoutRes.status, 200);
  assert.equal((await refresh(replacement)).status, 401);
  assert.equal(
    (
      await request(
        { accessToken: refreshedJson.data.accessToken },
        '/users/me',
      )
    ).status,
    401,
  );

  // Re-login and verify password change revokes all sessions
  const relogin = await fetch(endpoint + 'login', {
    method: 'POST',
    headers: web,
    body: JSON.stringify(credentials),
  });
  const reloginCookie = relogin.headers.getSetCookie()[0];
  const reloginData = (await relogin.json()).data;
  await ok(
    request(reloginData, '/users/me/password', 'PATCH', {
      currentPassword: credentials.password,
      newPassword: 'replacement-test-2026',
    }),
  );
  assert.equal((await refresh(reloginCookie)).status, 401);
  assert.equal((await request(reloginData, '/users/me')).status, 401);

  // Account limit holds even when callers send different forwarded IPs.
  let hit429 = false;
  for (let i = 0; i < 22; i++) {
    const res = await fetch(endpoint + 'login', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Forwarded-For': '203.0.113.' + (i + 1),
      },
      body: JSON.stringify({
        email: credentials.email,
        password: 'wrong-password',
      }),
    });
    if (res.status === 429) {
      hit429 = true;
      break;
    }
  }
  assert.equal(hit429, true);
  let ipLimited = false;
  for (let i = 0; i < 22; i++) {
    const attempt = await post(
      null,
      '/auth/login',
      { email: randomUUID() + '@example.test', password: 'wrong-password' },
      { 'X-Forwarded-For': '198.51.100.' + (i + 1) },
    );
    if (attempt.status === 429) {
      ipLimited = true;
      break;
    }
    assert.equal(attempt.status, 401);
  }
  assert.equal(ipLimited, true);
});

void test('recurring shortage leaves an auditable, retryable period', async () => {
  const w = await wallet(a);
  const day = '2025-06-01';
  const item = await ok(
    post(a, '/recurring-transactions', {
      walletId: w.id,
      categoryId: expense.id,
      type: 'EXPENSE',
      amount: 50,
      startDate: day,
      endDate: day,
      frequency: 'DAILY',
    }),
  );
  assert.equal(
    (await ok(post(a, '/recurring-transactions/run-now', {}))).failed,
    1,
  );
  const url = `/recurring-transactions/${item.id}/history`;
  assert.ok((await ok(request(a, url)))[0].error);
  await ok(
    post(a, '/transactions', {
      walletId: w.id,
      categoryId: income.id,
      type: 'INCOME',
      amount: 50,
    }),
  );
  await ok(post(a, '/recurring-transactions/run-now', {}));
  const history = await ok(request(a, url));
  assert.equal(history.length, 1);
  assert.ok(history[0].transactionId);
  assert.equal(await balance(w), '0');
});

void test('private categories reject cycles, history survives hiding, weekly budget works, and wallet closing enforces balance 0 & inactive recurring', async () => {
  const w = await wallet(a, 100);
  const parent = await ok(
    post(a, '/categories', { name: 'Parent', type: 'EXPENSE' }),
  );
  const child = await ok(
    post(a, '/categories', {
      name: 'Child',
      type: 'EXPENSE',
      parentId: parent.id,
    }),
  );
  assert.equal(
    (
      await request(a, `/categories/${parent.id}`, 'PUT', {
        parentId: child.id,
      })
    ).status,
    400,
  );
  assert.equal(
    (await request(b, `/categories/${child.id}`, 'PUT', { name: 'Other' }))
      .status,
    404,
  );
  // Weekly budget Mon 2025-07-07 .. Sun 2025-07-13
  const budget = await ok(
    post(a, '/budgets', {
      categoryId: parent.id,
      amount: 100,
      period: 'WEEKLY',
      startDate: '2025-07-07',
      endDate: '2025-07-13',
    }),
  );
  await ok(
    debit(w, 30, { categoryId: child.id, transactionDate: '2025-07-09' }),
  );
  await ok(request(a, `/categories/${child.id}`, 'DELETE'));
  assert.equal(
    (await ok(request(a, '/budgets'))).find((r) => r.id === budget.id)
      .spentAmount,
    '30',
  );
  assert.equal((await request(a, `/wallets/${w.id}`, 'DELETE')).status, 400);

  // Zero out balance, verify active recurring blocks archive/close, then close cleanly
  const rec = await ok(
    post(a, '/recurring-transactions', {
      walletId: w.id,
      categoryId: expense.id,
      type: 'EXPENSE',
      amount: 10,
      startDate: '2099-01-01',
      frequency: 'MONTHLY',
    }),
  );
  await ok(debit(w, 70, { transactionDate: '2025-07-10' }));
  assert.equal(
    (await request(a, `/wallets/${w.id}`, 'PUT', { isArchived: true })).status,
    400,
  );
  assert.equal((await request(a, `/wallets/${w.id}`, 'DELETE')).status, 400);
  await ok(request(a, `/recurring-transactions/${rec.id}/toggle`, 'PATCH'));
  await ok(request(a, `/wallets/${w.id}`, 'PUT', { isArchived: true }));
  const archivedHistory = await ok(
    request(a, `/transactions?walletId=${w.id}`),
  );
  assert.equal(archivedHistory.items.length, 2);
  await ok(request(a, `/wallets/${w.id}`, 'DELETE'));
});

void test('refund edits, deletion, full settlement and card closure preserve statement obligations', async () => {
  const card = await wallet(a, 0, {
    type: 'CREDIT_CARD',
    creditLimit: 5000000,
    closingDay: 31,
  });
  const cash = await wallet(a, 3000000);
  await ok(
    debit(card, 3000000, { transactionDate: '2023-01-20T12:00:00+07:00' }),
  );
  await ok(
    post(a, `/wallets/${card.id}/statements`, {
      closeDate: '2023-01-31',
      dueDate: '2023-02-20',
      minimum: 150000,
    }),
  );
  const list = () => ok(request(a, `/wallets/${card.id}/statements`));
  const refundPayload = {
    walletId: card.id,
    categoryId: expense.id,
    type: 'INCOME',
    amount: 300000,
    transactionDate: '2023-02-10T12:00:00+07:00',
  };
  let refund = await ok(post(a, '/transactions', refundPayload));
  assert.equal((await list())[0].refundApplied, '300000');
  refund = await ok(
    request(a, '/transactions/' + refund.id, 'PUT', { amount: 500000 }),
  );
  assert.equal((await list())[0].remaining, '2500000');
  await ok(request(a, '/transactions/' + refund.id, 'DELETE'));
  assert.equal((await list())[0].refundApplied, '0');
  await ok(post(a, '/transactions', { ...refundPayload, amount: 500000 }));
  await ok(
    post(a, '/transfers', {
      fromWalletId: cash.id,
      toWalletId: card.id,
      amount: 2500000,
      transferDate: '2023-02-15T12:00:00+07:00',
    }),
  );
  const settled = (await list())[0];
  assert.equal(settled.remaining, '0');
  assert.equal(settled.paid, '2500000');
  assert.equal(settled.refundApplied, '500000');
  assert.equal(settled.status, 'PAID');
  assert.equal(await balance(card), '0');
  // A migrated/stale obligation must block closing even when the balance is zero.
  await db.cardStatement.update({
    where: { id: settled.id },
    data: { refundApplied: 0 },
  });
  assert.equal((await request(a, '/wallets/' + card.id, 'DELETE')).status, 400);
  await db.cardStatement.update({
    where: { id: settled.id },
    data: { refundApplied: 500000 },
  });
  await ok(request(a, '/wallets/' + card.id, 'DELETE'));
  const positive = await wallet(a, 0, {
    type: 'CREDIT_CARD',
    creditLimit: 1000,
    closingDay: 31,
  });
  await ok(
    post(a, '/transactions', {
      ...refundPayload,
      walletId: positive.id,
      amount: 1,
    }),
  );
  assert.equal(await balance(positive), '1');
  assert.equal(
    (await request(a, '/wallets/' + positive.id, 'DELETE')).status,
    400,
  );
});

void test('refunds have separate nonnegative chart totals and preserve net expense', async () => {
  const card = await wallet(a, 0, {
    type: 'CREDIT_CARD',
    creditLimit: 10000,
    closingDay: 31,
  });
  const cash = await wallet(a, 10000);
  const other = await db.category.findFirstOrThrow({
    where: { userId: null, type: 'EXPENSE', id: { not: expense.id } },
  });
  await ok(debit(card, 1000, { transactionDate: '2023-06-15T12:00:00+07:00' }));
  await ok(
    post(a, '/transactions', {
      walletId: card.id,
      type: 'INCOME',
      categoryId: expense.id,
      amount: 500,
      transactionDate: '2023-07-15T12:00:00+07:00',
    }),
  );
  await ok(
    debit(cash, 1000, {
      categoryId: other.id,
      transactionDate: '2023-07-15T12:00:00+07:00',
    }),
  );
  const period = 'currency=VND&fromDate=2023-07-01&toDate=2023-07-31';
  const category = await ok(
    request(a, '/analytics/by-category?type=EXPENSE&' + period),
  );
  assert.equal(category.totalAmount, '500');
  assert.equal(category.grossTotal, '1000');
  assert.equal(category.refundTotal, '500');
  assert.equal(
    category.items.reduce((n, r) => n + r.percentage, 0),
    100,
  );
  assert.ok(
    category.items.every((r) => r.percentage >= 0 && r.percentage <= 100),
  );
  const flow = (await ok(request(a, '/analytics/cashflow?' + period))).items[0];
  assert.deepEqual(
    [flow.grossExpense, flow.refund, flow.expense],
    ['1000', '500', '500'],
  );
});

void test('invalid calendar dates, null fields and monetary overflow are rejected without balance mutations', async () => {
  const w = await wallet(a, 10);
  const badDate = await debit(w, 1, {
    transactionDate: '2025-02-30T12:00:00+07:00',
  });
  assert.equal(badDate.status, 400);
  assert.equal(
    (await request(a, '/transactions?fromDate=2025-02-30')).status,
    400,
  );
  const entry = await ok(debit(w, 1, { note: 'old' }));
  assert.equal(
    (await request(a, '/transactions/' + entry.id, 'PUT', { amount: null }))
      .status,
    400,
  );
  assert.equal(
    (await request(a, '/transactions/' + entry.id, 'PUT', { walletId: null }))
      .status,
    400,
  );
  assert.equal(
    (await ok(request(a, '/transactions/' + entry.id, 'PUT', { note: null })))
      .note,
    null,
  );
  assert.equal(
    (
      await post(a, '/transactions', {
        walletId: w.id,
        categoryId: income.id,
        type: 'INCOME',
        amount: 10000000000000,
      })
    ).status,
    400,
  );
  assert.equal(await balance(w), '9');
  const max = await wallet(a, 9999999999999);
  assert.equal(
    (
      await post(a, '/transactions', {
        walletId: max.id,
        categoryId: income.id,
        type: 'INCOME',
        amount: 1,
      })
    ).status,
    400,
  );
  assert.equal(await balance(max), '9999999999999');
});

void test('reference quote is confirmed, mismatched quotes roll back and by-key status is isolated', async () => {
  const src = await wallet(a, 100, { currency: 'USD' }),
    dst = await wallet(a);
  const day = '2023-12-01';
  await db.fxRate.create({
    data: {
      currency: 'VND',
      date: new Date(day),
      perUsd: 24000,
      source: 'Test fixture',
    },
  });
  const payload = {
    fromWalletId: src.id,
    toWalletId: dst.id,
    amount: 10,
    transferDate: day + 'T12:00:00+07:00',
  };
  const key = { 'Idempotency-Key': randomUUID() };
  const displayed = await ok(
    request(a, '/fx/quote?from=USD&to=VND&date=' + day),
  );
  assert.equal(displayed.rate, '24000');
  await db.fxRate.update({
    where: { currency_date: { currency: 'VND', date: new Date(day) } },
    data: { perUsd: 25000 },
  });
  const changed = await post(
    a,
    '/transfers',
    { ...payload, expectedReferenceRate: displayed.rate },
    key,
  );
  assert.equal(changed.status, 409);
  assert.equal(await balance(src), '100');
  assert.equal(
    (await request(a, '/transfers/by-key', 'GET', undefined, key)).status,
    404,
  );
  const result = await ok(
    post(a, '/transfers', { ...payload, expectedReferenceRate: '25000' }, key),
  );
  assert.equal(result.receivedAmount, '250000');
  assert.equal(result.rateSource, 'Test fixture');
  assert.deepEqual(
    await ok(request(a, '/transfers/by-key', 'GET', undefined, key)),
    result,
  );
  assert.equal(
    (await request(b, '/transfers/by-key', 'GET', undefined, key)).status,
    404,
  );
  assert.deepEqual(
    await ok(
      post(
        a,
        '/transfers',
        { ...payload, expectedReferenceRate: '25000' },
        key,
      ),
    ),
    result,
  );
  assert.equal(await balance(src), '90');
});

void test('CSV key collision reports conflict, rolls back and identical content skips', async () => {
  const w = await wallet(a, 1000);
  const header =
    'transactionDate,type,amount,walletId,categoryId,note,importId';
  const row = (amount, key) =>
    `2023-09-10,EXPENSE,${amount},${w.id},${expense.id},csv row,${key}`;
  const key = randomUUID();
  async function upload(rows, preview = false) {
    const form = new FormData();
    form.append(
      'file',
      new Blob([[header, ...rows].join('\n')]),
      'regression.csv',
    );
    const res = await fetch(
      base + '/transactions/import' + (preview ? '?preview=true' : ''),
      {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + a.accessToken },
        body: form,
      },
    );
    return { status: res.status, ...(await res.json()) };
  }
  assert.equal((await upload([row(10, key)])).data.importedCount, 1);
  assert.equal((await upload([row(10, key)])).data.skipped, 1);
  const conflict = await upload([row(20, randomUUID()), row(99, key)]);
  assert.equal(conflict.status, 409);
  assert.match(conflict.message, /2|3/);
  assert.equal(await balance(w), '990');
  assert.equal(
    (await upload([row(1, randomUUID()).replace('2023-09-10', '2023-02-30')]))
      .status,
    400,
  );
  const duplicateKey = randomUUID();
  assert.equal(
    (await upload([row(1, duplicateKey), row(2, duplicateKey)], true)).status,
    409,
  );
  assert.equal(await balance(w), '990');
});

void test('committed transfer survives a failed or slow Redis invalidation command', async () => {
  const { RedisService } = await import('../dist/redis/redis.service.js');
  const client = app.get(RedisService).client;
  const original = client.scan;
  const source = await wallet(a, 100),
    target = await wallet(a);
  const body = { fromWalletId: source.id, toWalletId: target.id, amount: 10 };
  try {
    client.scan = async () => {
      throw Error('simulated Redis scan failure');
    };
    const key = { 'Idempotency-Key': randomUUID() };
    const result = await ok(post(a, '/transfers', body, key));
    assert.deepEqual(await ok(post(a, '/transfers', body, key)), result);
    let resolveScan;
    client.scan = () =>
      new Promise((resolve) => {
        resolveScan = resolve;
      });
    const slow = { 'Idempotency-Key': randomUUID() };
    const begin = Date.now();
    const second = await ok(post(a, '/transfers', body, slow));
    assert.ok(Date.now() - begin < 3000);
    resolveScan?.(['0', []]);
    assert.deepEqual(
      await ok(request(a, '/transfers/by-key', 'GET', undefined, slow)),
      second,
    );
    assert.equal(await balance(source), '80');
    assert.equal(await balance(target), '20');
  } finally {
    client.scan = original;
  }
});

void test('CSV and recurring refunds settle multiple statement periods in FIFO order', async () => {
  const card = await wallet(a, 0, {
    type: 'CREDIT_CARD',
    creditLimit: 5000,
    closingDay: 31,
  });
  await ok(debit(card, 1000, { transactionDate: '2022-01-20T12:00:00+07:00' }));
  await ok(
    post(a, `/wallets/${card.id}/statements`, {
      closeDate: '2022-01-31',
      dueDate: '2022-02-20',
      minimum: 50,
    }),
  );
  await ok(debit(card, 700, { transactionDate: '2022-02-20T12:00:00+07:00' }));
  await ok(
    post(a, `/wallets/${card.id}/statements`, {
      closeDate: '2022-02-28',
      dueDate: '2022-03-20',
      minimum: 50,
    }),
  );
  const form = new FormData();
  form.append(
    'file',
    new Blob([
      `transactionDate,type,amount,walletId,categoryId,note,importId\n2022-03-05,INCOME,1200,${card.id},${expense.id},refund,${randomUUID()}`,
    ]),
    'refund.csv',
  );
  const response = await fetch(base + '/transactions/import', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + a.accessToken },
    body: form,
  });
  assert.equal(response.status, 201);
  await ok(
    post(a, '/recurring-transactions', {
      walletId: card.id,
      categoryId: expense.id,
      type: 'INCOME',
      amount: 100,
      startDate: '2022-03-10',
      endDate: '2022-03-10',
      frequency: 'DAILY',
    }),
  );
  await ok(post(a, '/recurring-transactions/run-now', {}));
  const [second, first] = await ok(
    request(a, `/wallets/${card.id}/statements`),
  );
  assert.equal(first.refundApplied, '1000');
  assert.equal(first.status, 'PAID');
  assert.equal(second.refundApplied, '300');
  assert.equal(second.remaining, '400');
  assert.equal(await balance(card), '-400');
});
