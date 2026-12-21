import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { chromium } from 'playwright';

test('Người dùng mới tạo ví, ghi chi, cảnh báo ngân sách, nhập CSV qua modal, đổi EUR và đăng xuất', async () => {
  const browser = await chromium.launch();
  try {
    const base = process.env.FINTRACK_UI_URL ?? 'http://localhost';
    const page = await browser.newPage({
      viewport: { width: 1366, height: 900 },
    });
    page.setDefaultTimeout(12000);
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));

    await page.goto(base);
    await page.getByRole('button', { name: 'Đăng ký', exact: true }).click();
    await page.getByLabel('Họ và tên').fill('Kiểm thử trình duyệt');
    const email = randomUUID() + '@example.test';
    await page.getByLabel('Email', { exact: true }).fill(email);
    await page
      .getByLabel('Mật khẩu', { exact: true })
      .fill('FinTrack-demo-2026');
    await page.getByRole('button', { name: 'Tạo tài khoản' }).click();
    await page.getByRole('heading', { name: 'Tổng quan tài chính' }).waitFor();

    await page.reload();
    await page.getByRole('heading', { name: 'Tổng quan tài chính' }).waitFor();

    await page.getByRole('link', { name: 'Ví & Chuyển tiền' }).click();
    await page.getByRole('button', { name: 'Thêm ví mới' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Tên ví').fill('Ví kiểm thử');
    await dialog.getByLabel('Số dư ban đầu').fill('100000');
    await dialog.getByRole('button', { name: 'Lưu ví' }).click();
    await page.getByRole('heading', { name: 'Ví kiểm thử' }).waitFor();

    // Thiết lập ngân sách để kiểm tra cảnh báo khi ghi chi tiêu
    await page.getByRole('link', { name: 'Ngân sách & Định kỳ' }).click();
    await page.getByRole('button', { name: 'Thiết lập ngân sách' }).click();
    await dialog.getByLabel(/Hạn mức/).fill('20000');
    await dialog.getByRole('button', { name: 'Tạo ngân sách' }).click();
    await page.getByText('100%').or(page.getByText('0%')).first().waitFor();

    await page.getByRole('link', { name: 'Sổ giao dịch' }).click();
    await page.getByRole('button', { name: 'Thêm giao dịch' }).click();
    await dialog.getByLabel('Số tiền').fill('20000');
    await dialog.getByLabel('Ghi chú').fill('Bữa trưa kiểm thử');
    await dialog.getByRole('button', { name: 'Lưu giao dịch' }).click();
    await page
      .getByRole('cell', { name: 'Bữa trưa kiểm thử', exact: true })
      .waitFor();

    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Xuất CSV' }).click();
    const file = await (await download).path();

    await page.locator('input[type=file]').setInputFiles(file);
    const previewDialog = page.getByRole('dialog', {
      name: 'Xem trước nhập CSV',
    });
    await previewDialog.getByText(/Bỏ qua 1 dòng đã nhập/).waitFor();
    const imported = page.waitForResponse(
      (r) =>
        r.url().endsWith('/transactions/import') &&
        r.request().method() === 'POST',
    );
    await previewDialog
      .getByRole('button', { name: 'Xác nhận nhập CSV' })
      .click();
    assert.equal((await (await imported).json()).data.importedCount, 0);
    await previewDialog.waitFor({ state: 'hidden' });

    await page.getByRole('link', { name: 'Tài khoản và danh mục' }).click();
    await page.getByLabel('Đồng báo cáo mặc định').selectOption('EUR');
    await page.getByRole('button', { name: 'Lưu hồ sơ' }).click();
    await page.getByRole('link', { name: 'Tổng quan', exact: true }).click();
    await page.waitForFunction(
      () =>
        document.querySelector('select[aria-label="Đồng báo cáo"]')?.value ===
        'EUR',
    );

    await page.getByRole('button', { name: 'Đăng xuất' }).click();
    await page
      .locator('form')
      .getByRole('button', { name: 'Đăng nhập' })
      .waitFor();
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});

test('Chuyển ngoại tệ, chốt sao kê, trả một phần và cách ly dữ liệu giữa 2 tài khoản', async () => {
  const browser = await chromium.launch();
  try {
    const base = process.env.FINTRACK_UI_URL ?? 'http://localhost';
    const ctxA = await browser.newContext({
      viewport: { width: 1366, height: 900 },
    });
    const page = await ctxA.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.setDefaultTimeout(12000);

    await page.goto(base);
    await page.getByRole('button', { name: 'Đăng ký', exact: true }).click();
    await page.getByLabel('Họ và tên').fill('Nghiệm thu sao kê');
    await page
      .getByLabel('Email', { exact: true })
      .fill(randomUUID() + '@example.test');
    await page
      .getByLabel('Mật khẩu', { exact: true })
      .fill('FinTrack-demo-2026');
    await page.getByRole('button', { name: 'Tạo tài khoản' }).click();
    await page.getByRole('link', { name: 'Ví & Chuyển tiền' }).click();
    const dialog = page.getByRole('dialog');

    async function add(name, currency, type, initial) {
      await page.getByRole('button', { name: 'Thêm ví mới' }).click();
      await dialog.getByLabel('Tên ví').fill(name);
      await dialog.getByLabel('Loại tiền').selectOption(currency);
      await dialog.getByLabel('Loại ví').selectOption(type);
      if (type === 'CREDIT_CARD') {
        await dialog.getByLabel('Hạn mức').fill('5000000');
        await dialog.getByLabel('Ngày chốt kỳ').fill('31');
      } else {
        await dialog.getByLabel('Số dư ban đầu').fill(initial);
      }
      await dialog.getByRole('button', { name: 'Lưu ví' }).click();
      await page.getByRole('heading', { name, exact: true }).waitFor();
    }

    await add('Ví USD', 'USD', 'BANK', '500');
    await add('Ví VND', 'VND', 'BANK', '0');
    await add('Thẻ VND', 'VND', 'CREDIT_CARD', '0');

    async function transfer(from, to, amount, fee, rate) {
      await page
        .getByRole('button', { name: 'Chuyển tiền', exact: true })
        .click();
      const source = dialog.getByLabel('Ví nguồn'),
        dest = dialog.getByLabel('Ví đích');
      await source.selectOption(
        await source
          .locator('option')
          .filter({ hasText: from })
          .first()
          .getAttribute('value'),
      );
      await dest.selectOption(
        await dest
          .locator('option')
          .filter({ hasText: to })
          .first()
          .getAttribute('value'),
      );
      await dialog.getByLabel(/Số tiền chuyển/).fill(amount);
      await dialog.getByLabel(/Phí giao dịch/).fill(fee);
      if (rate) await dialog.getByLabel(/Tỷ giá thực tế/).fill(rate);
      await dialog.getByRole('button', { name: 'Xác nhận chuyển' }).click();
      await dialog.waitFor({ state: 'hidden' });
    }

    await transfer('Ví USD', 'Ví VND', '100', '2', '25000');
    await page.getByRole('link', { name: 'Sổ giao dịch' }).click();
    await page.getByRole('button', { name: 'Thêm giao dịch' }).click();
    const wallet = dialog.getByLabel('Ví', { exact: true });
    await wallet.selectOption(
      await wallet
        .locator('option')
        .filter({ hasText: 'Thẻ VND' })
        .first()
        .getAttribute('value'),
    );
    await dialog.locator('input[type=date]').fill('2025-01-20');
    await dialog.getByLabel('Số tiền').fill('3000000');
    await dialog.getByLabel('Ghi chú').fill('Mua hàng bằng thẻ');
    await dialog.getByRole('button', { name: 'Lưu giao dịch' }).click();
    await page
      .getByRole('cell', { name: 'Mua hàng bằng thẻ', exact: true })
      .waitFor();

    await page.getByRole('link', { name: 'Ví & Chuyển tiền' }).click();
    await page.getByRole('button', { name: 'Xem sao kê thẻ' }).click();
    await page.getByLabel('Ngày chốt sao kê').fill('2025-01-31');
    await page.getByLabel('Hạn thanh toán').fill('2025-02-20');
    await page.getByLabel(/Số tiền tối thiểu trên sao kê/).fill('150000');
    await page
      .getByRole('button', { name: 'Chốt sao kê', exact: true })
      .click();
    await page.getByText('Kỳ 31/01/2025').waitFor();

    await page.getByRole('button', { name: 'Thanh toán thẻ' }).click();
    await dialog.getByLabel(/Số tiền chuyển/).fill('1000000');
    await dialog.getByRole('button', { name: 'Xác nhận chuyển' }).click();
    await dialog.waitFor({ state: 'hidden' });
    await page.getByText(/Đã trả 1\.000\.000.*Còn 2\.000\.000/).waitFor();

    // Tài khoản B hoàn toàn cách ly với ví, thẻ, sao kê và giao dịch của Tài khoản A
    const ctxB = await browser.newContext({
      viewport: { width: 1366, height: 900 },
    });
    const pageB = await ctxB.newPage();
    pageB.on('pageerror', (e) => errors.push(e.message));
    pageB.setDefaultTimeout(12000);
    await pageB.goto(base);
    await pageB.getByRole('button', { name: 'Đăng ký', exact: true }).click();
    await pageB.getByLabel('Họ và tên').fill('Tài khoản B');
    await pageB
      .getByLabel('Email', { exact: true })
      .fill(randomUUID() + '@example.test');
    await pageB
      .getByLabel('Mật khẩu', { exact: true })
      .fill('FinTrack-demo-2026');
    await pageB.getByRole('button', { name: 'Tạo tài khoản' }).click();
    await pageB.getByRole('link', { name: 'Ví & Chuyển tiền' }).click();
    await pageB.getByText(/Bạn chưa có ví nào/).waitFor();
    assert.equal(
      await pageB.getByRole('heading', { name: 'Thẻ VND' }).count(),
      0,
    );
    await pageB.getByRole('link', { name: 'Sổ giao dịch' }).click();
    await pageB.getByText('Không tìm thấy giao dịch phù hợp').waitFor();
    await ctxB.close();
    await ctxA.close();

    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});

test('Mất phản hồi chuyển tiền, tải lại trang và thử lại cùng key', async () => {
  const browser = await chromium.launch();
  try {
    const base = process.env.FINTRACK_UI_URL ?? 'http://localhost:18080';
    const page = await browser.newPage({
      viewport: { width: 1366, height: 900 },
    });
    page.setDefaultTimeout(15000);
    await page.goto(base);
    await page.getByRole('button', { name: 'Đăng ký', exact: true }).click();
    await page.getByLabel('Họ và tên').fill('Kiểm thử chuyển tiền lại');
    await page
      .getByLabel('Email', { exact: true })
      .fill(randomUUID() + '@example.test');
    await page
      .getByLabel('Mật khẩu', { exact: true })
      .fill('FinTrack-demo-2026');
    await page.getByRole('button', { name: 'Tạo tài khoản' }).click();
    await page.getByRole('link', { name: 'Ví & Chuyển tiền' }).click();
    const dialog = page.getByRole('dialog');
    for (const [name, amount] of [
      ['Ví chuyển', '1000'],
      ['Ví nhận', '0'],
    ]) {
      await page.getByRole('button', { name: 'Thêm ví mới' }).click();
      await dialog.getByLabel('Tên ví').fill(name);
      await dialog.getByLabel('Số dư ban đầu').fill(amount);
      await dialog.getByRole('button', { name: 'Lưu ví' }).click();
      await page.getByRole('heading', { name, exact: true }).waitFor();
    }
    let initialKey, result;
    const pattern = '**/api/v1/transfers';
    await page.route(pattern, async (route) => {
      if (route.request().method() !== 'POST') return route.continue();
      initialKey = route.request().headers()['idempotency-key'];
      const response = await route.fetch();
      assert.equal(response.status(), 201);
      result = (await response.json()).data;
      await route.abort('failed');
    });
    await page
      .getByRole('button', { name: 'Chuyển tiền', exact: true })
      .click();
    const source = dialog.getByLabel('Ví nguồn'),
      target = dialog.getByLabel('Ví đích');
    await source.selectOption(
      await source
        .locator('option')
        .filter({ hasText: 'Ví chuyển' })
        .getAttribute('value'),
    );
    await target.selectOption(
      await target
        .locator('option')
        .filter({ hasText: 'Ví nhận' })
        .getAttribute('value'),
    );
    await dialog.getByLabel(/Số tiền chuyển/).fill('100');
    await dialog.getByRole('button', { name: 'Xác nhận chuyển' }).click();
    await dialog
      .getByRole('heading', { name: 'Yêu cầu chuyển tiền đang chờ xác nhận' })
      .waitFor();
    await dialog
      .getByRole('button', { name: 'Thử lại yêu cầu' })
      .waitFor({ state: 'visible' });
    await page.waitForFunction(() =>
      [...document.querySelectorAll('dialog button')].some(
        (b) => b.textContent === 'Thử lại yêu cầu' && !b.disabled,
      ),
    );
    await dialog.getByRole('button', { name: 'Đóng', exact: true }).click();
    assert.ok(initialKey);
    assert.ok(result?.id);
    await page.unroute(pattern);
    await page.reload();
    await page
      .getByRole('button', { name: 'Có yêu cầu chuyển tiền cần xác nhận' })
      .click();
    const replay = page.waitForResponse(
      (r) => r.url().endsWith('/transfers') && r.request().method() === 'POST',
    );
    await dialog.getByRole('button', { name: 'Thử lại yêu cầu' }).click();
    const response = await replay;
    assert.equal(response.request().headers()['idempotency-key'], initialKey);
    assert.equal((await response.json()).data.id, result.id);
    await dialog.waitFor({ state: 'hidden' });
    await page
      .getByRole('heading', { name: 'Ví chuyển', exact: true })
      .waitFor();
    await page.getByText('900 ₫', { exact: true }).waitFor();
    assert.equal(
      await page.evaluate(
        () =>
          Object.keys(localStorage).filter((k) =>
            k.startsWith('fintrack:pending-transfer:'),
          ).length,
      ),
      0,
    );
  } finally {
    await browser.close();
  }
});
