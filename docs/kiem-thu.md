# FinTrack · Báo cáo kiểm thử và nghiệm thu

Ngày nghiệm thu bản sửa lỗi: 21/12/2026. Kiểm tra trên Windows, Node.js 26, Docker Desktop (PostgreSQL 16 và Redis 7), NestJS, Vitest, Node test runner và Playwright Chromium. Môi trường kiểm thử API dùng cổng loopback 55432/56379; cụm Docker kiểm thử giao diện độc lập dùng http://localhost:18082.

## 1. Kết quả tổng hợp

| Hạng mục | Lệnh hoặc môi trường | Kết quả thực tế |
|---|---|---|
| Lint backend | `npm run lint` | Đạt |
| Lint frontend | `npm run lint` | Đạt |
| Build backend | `npm run build` | Đạt |
| Build frontend | `npm run build` | Đạt, tách chunk theo route kể cả chi tiết thẻ |
| Unit test | `npm test` | 9/9 ca đạt, 3 tệp |
| Integration/E2E | `npm run test:e2e` | 16/16 ca đạt, 15,06 giây |
| Browser E2E | `npm run test:ui` | 3/3 luồng đạt, 10,95 giây |
| Docker Compose demo | Build và chạy từ CSDL trống | Cả bốn service khỏe mạnh |
| Docker Compose production | `config --quiet` với cấu hình mẫu hợp lệ | Đạt |
| Seed chạy lại | `npx prisma db seed` nhiều lần | Demo giữ 4 ví, 9 giao dịch, 1 sao kê |
| Đối soát sau toàn bộ luồng UI | `npm run reconcile` | 16 ví, 0 sai lệch số dư, 0 ví cần đối soát, 0 sai lệch sao kê |

Lưu ý phạm vi: các ca tự động và đối soát chạy trên cơ sở dữ liệu riêng, dữ liệu fixture được kiểm thử độc lập với dữ liệu người dùng thực. Bộ test sử dụng tỷ giá cố định để kết quả lặp lại được. Hai ca xóa cache dùng PostgreSQL/Redis thật, đồng thời giả lập lỗi và mất phản hồi của lệnh SCAN để kiểm tra chính xác giai đoạn sau commit.

## 2. Kiểm thử đơn vị

| Mã | Hạng mục | Kết quả mong đợi | Thực tế |
|---|---|---|---|
| UT-01 | Khoảng ngày Việt Nam | 20/12 tính từ 17:00 UTC ngày 19 đến trước 17:00 UTC ngày 20 | Đạt |
| UT-02 | Thời điểm có múi giờ và khoảng ngược | Giữ timestamp, từ chối khoảng ngược | Đạt |
| UT-03 | Ngày và phạm vi Decimal | Từ chối 30/02, chấp nhận 29/02 năm nhuận, kiểm tra giới hạn số tiền | Đạt |
| UT-04 | Lịch tháng và năm | Giữ ngày neo sau tháng ngắn, xử lý năm nhuận | Đạt |
| UT-05 | Chính xác và làm tròn | VND nguyên đồng, USD/EUR hai số lẻ | Đạt |
| UT-06 | Tỷ giá chéo | Tính từ tỷ giá USD, hiển thị nguồn và ngày, báo lỗi khi thiếu | Đạt |
| UT-07 | Trạng thái sao kê | Cộng tiền đã trả và hoàn tiền; xác định OPEN, OVERDUE, PAID | Đạt |
| UT-08 | Phân bổ FIFO | Phân bổ theo thời điểm, bỏ qua kỳ chưa chốt, tính lại khi xóa hoàn tiền | Đạt |
| UT-09 | AppController | Route mẫu phản hồi đúng | Đạt |

## 3. Kiểm thử tích hợp/E2E

Bộ test tạo schema PostgreSQL và prefix Redis cô lập cho mỗi lần chạy, triển khai migration phiên bản cũ trước khi nâng cấp. Fixture migration giữ nguyên số dư VND 123,45, gắn cờ ví cũ cần xem xét và tái tạo phân bổ sao kê cũ từ khoản hoàn tiền 500.000 cùng khoản trả 2.500.000.

| Mã | Ca kiểm thử | Kết quả thực tế |
|---|---|---|
| IT-01 | Chi đồng thời 80/60 trên ví 100 và xóa trùng | Một giao dịch chi thành công, một lần hoàn tác; số dư về 100 |
| IT-02 | Chuyển tiền cùng key, payload khác, khác tài khoản | Một giao dịch; payload sai trả 409, người khác trả 404 |
| IT-03 | USD sang VND và báo cáo EUR | Trích 102 USD, nhận 2.500.000 VND, phí ghi đúng một lần |
| IT-04 | Thẻ, phí, hoàn tiền, FIFO, quá hạn | Sao kê còn 1.500.000 sau hoàn tiền 500.000 và trả 1.000.000; dư nợ gồm phí 1.600.000; FIFO chính xác |
| IT-05 | Lọc ngày, sửa ghi chú, Excel/CSV, ngân sách | Không mất giao dịch cuối ngày; timestamp giữ nguyên; xuất đúng bộ lọc; import trùng bỏ qua; lô lỗi rollback |
| IT-06 | Phân quyền lịch và ngày neo | User B nhận 3 kỳ 31/1, 28/2, 31/3 đúng một lần mỗi kỳ |
| IT-07 | Cookie, refresh, logout, đổi mật khẩu và rate limit | Refresh nguyên tử, kiểm tra origin, thu hồi phiên; giới hạn IP/tài khoản trả 429 dù thay header chuyển tiếp |
| IT-08 | Lịch thiếu tiền và thử lại | Lưu lỗi, nạp tiền, hạch toán đúng một lần |
| IT-09 | Cây danh mục, ngân sách tuần, đóng ví | Chặn vòng lặp, giữ lịch sử khi ẩn danh mục, chặn đóng ví chưa đủ điều kiện |
| IT-10 | Sửa/xóa hoàn tiền, trả hết và đóng thẻ | Chi 3.000.000, hoàn 500.000, trả 2.500.000 → dư nợ 0, sao kê còn 0, PAID; chặn đóng khi sao kê chưa tất toán |
| IT-11 | Tỷ trọng khi có hoàn tiền | Chi 1.000, hoàn 500 → chi ròng 500; tỷ trọng 0–100% |
| IT-12 | Validation ngày, null, vượt giới hạn tiền | HTTP 400 cho dữ liệu sai; ghi chú null được xóa, số dư giữ đúng |
| IT-13 | Tỷ giá thay đổi, tra cứu theo key | Từ chối tỷ giá cũ 409, xác nhận lại thành công, tra cứu cách ly theo tài khoản |
| IT-14 | CSV trùng key khác nội dung và sai ngày | 409 với dòng xung đột, 400 cho ngày sai; toàn bộ lô không được ghi |
| IT-15 | Redis lỗi/chậm sau commit | Chuyển tiền thành công, thử lại trả cùng kết quả; số dư đúng dù SCAN lỗi hoặc hết hạn chờ |
| IT-16 | Hoàn tiền từ CSV và lịch định kỳ qua nhiều sao kê | Kỳ cũ được hoàn 1.000 và tất toán; kỳ tiếp theo hoàn 300, còn 400; dư nợ khớp -400 |

**Kết quả:** cả 16 ca đạt.

## 4. Kiểm thử trình duyệt

| Mã | Luồng | Kết quả |
|---|---|---|
| UI-01 | Đăng ký → reload giữ phiên → tạo ví, ngân sách, giao dịch → xuất và import CSV → đổi EUR → đăng xuất | Đạt |
| UI-02 | Đa tiền tệ → mua hàng, mở chi tiết thẻ, chốt sao kê → trả một phần → đăng nhập tài khoản khác | Đạt; sao kê còn 2.000.000 VND, dữ liệu hai tài khoản cách ly |
| UI-03 | Chặn phản hồi HTTP sau khi backend đã commit → đóng modal → reload → mở yêu cầu đang chờ → thử lại | Đạt; cùng key, cùng ID giao dịch, ví nguồn từ 1.000 còn 900, yêu cầu chờ được xóa sau xác nhận |

## 5. Cách tái hiện

Tại thư mục gốc:

```sh
docker compose -p fintrack_acceptance -f compose.test.yml up -d --wait
cd backend
npm test
npm run test:e2e
```

Trên bản demo Docker đang chạy, tại thư mục frontend trong PowerShell:

```powershell
$env:FINTRACK_UI_URL='http://localhost'
npm run test:ui
```

Lệnh đối soát và seed tại thư mục gốc:

```sh
docker compose exec backend npx prisma db seed
docker compose exec backend npm run reconcile
```

Kết quả đối soát của bản kiểm thử cuối có `discrepancies: []`, `needsReview: []` và `statementDiscrepancies: []`.
