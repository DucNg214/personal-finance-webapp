# FinTrack — Quản lý tài chính cá nhân

FinTrack là ứng dụng web quản lý tài chính cá nhân hỗ trợ đa tiền tệ (`VND`, `USD`, `EUR`), thu chi theo cây danh mục, chuyển tiền giữa các ví với tỷ giá thực tế hoặc tỷ giá tham chiếu từ Frankfurter v2, ngân sách theo tuần/tháng, giao dịch định kỳ tự động và quản lý sao kê thẻ tín dụng.

- **Backend (`backend/`)**: NestJS (TypeScript `strict: true`), Prisma ORM, PostgreSQL 16, Redis 7, Vitest, Oxlint.
- **Frontend (`frontend/`)**: React 19, TypeScript, Vite, Tailwind CSS, Recharts, Playwright, Nginx.

---

## 1. Cài đặt và chuẩn bị môi trường

Tại thư mục gốc, sao chép tệp cấu hình môi trường mẫu:

- Cho môi trường local / demo: tạo `.env` từ [.env.example](.env.example).
- Cho môi trường production: tạo `.env` từ [.env.production.example](.env.production.example) và điền mật khẩu mạnh + hai `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET` khác nhau (tối thiểu 32 ký tự).

Cài đặt phụ thuộc nếu chạy kiểm thử từ máy host:

```sh
cd backend && npm ci && npx prisma generate
cd ../frontend && npm ci
```

---

## 2. Chạy bản demo bằng Docker Compose

Khởi tạo toàn bộ hệ thống (`postgres`, `redis`, `backend`, `frontend`) và nạp dữ liệu mẫu:

```sh
docker compose up -d --build --wait
docker compose exec backend npx prisma db seed
```

- **Ứng dụng web**: [http://localhost](http://localhost)
- **Tài khoản demo**: nhấn **Điền nhanh tài khoản Demo** hoặc đăng nhập với `demo@haui.edu.vn` / `123456`.
- **API Docs (Swagger)**: [http://localhost/api/docs](http://localhost/api/docs)
- **Health Check**: [http://localhost/api/v1/health](http://localhost/api/v1/health)

> **Lưu ý cài mới từ DB trống**: Migration tự động tạo 29 danh mục hệ thống (bao gồm danh mục chi tiêu `Lãi và phí thẻ`). Người dùng mới có thể đăng ký, tạo ví riêng và ghi nhận giao dịch ngay mà không cần chạy `prisma db seed`. Lệnh seed được thiết kế chạy lại an toàn (idempotent) và bị chặn nếu `APP_ENV=production`.

---

## 3. Kiểm thử đa tầng và đối soát số dư

### 3.1. Lint, Build và Unit Test

```sh
cd backend
npm run lint
npm run build
npm test
```

```sh
cd frontend
npm run lint
npm run build
```

### 3.2. Integration & E2E Test với PostgreSQL 16 + Redis 7 riêng

Khởi chạy cụm Docker kiểm thử độc lập trên cổng loopback `55432` và `56379`:

```sh
docker compose -p fintrack_acceptance -f compose.test.yml up -d --wait
cd backend
npm run test:e2e
```

Bộ `test:e2e` khởi tạo schema PostgreSQL và prefix key Redis riêng trong mỗi lần chạy. Các ca kiểm thử bao gồm nâng cấp dữ liệu cũ, tính lại phân bổ sao kê, ghi đồng thời, idempotency, xác nhận tỷ giá, CSV, lịch định kỳ, cookie HttpOnly, giới hạn đăng nhập và lỗi Redis sau commit.

### 3.3. Lệnh đối soát số dư chỉ đọc

Kiểm tra toàn bộ ví và sao kê thẻ. Kết quả gồm `discrepancies` (sai lệch số dư), `needsReview` (ví cũ cần xác nhận) và `statementDiscrepancies` (phân bổ sao kê hoặc nghĩa vụ dư nợ cần kiểm tra). Chạy sau khi backend đã build.

```sh
docker compose exec backend npm run reconcile
```

### 3.4. Kiểm thử trình duyệt Playwright (`frontend/test/finance-browser.mjs`)

Trong PowerShell tại thư mục `frontend/` (khi cụm demo đang chạy ở `http://localhost`):

```powershell
npx playwright install chromium
$env:FINTRACK_UI_URL='http://localhost'
npm run test:ui
```

---

## 4. Triển khai production

```sh
docker compose -f docker-compose.yml -f compose.production.yml up -d --build
```

Yêu cầu cấu hình tối thiểu trước khi chạy production:
- Reverse proxy TLS (HTTPS) trỏ vào cổng `80` của service `frontend`.
- Biến `APP_ORIGINS` khớp chính xác origin công khai (ví dụ `https://fintrack.example.com`).
- `POSTGRES_PASSWORD`, `JWT_ACCESS_SECRET` và `JWT_REFRESH_SECRET` riêng biệt (>= 32 ký tự).
- Backend, PostgreSQL và Redis chạy trong mạng nội bộ Compose; API truy cập qua Nginx. Backend chỉ tin một hop proxy khi `TRUST_PROXY_HOPS=1` (Compose). Khi chạy backend trực tiếp, giữ mặc định không tin header chuyển tiếp. Nginx ghi lại IP từ kết nối trực tiếp; nếu có reverse proxy TLS phía trước, cấu hình IP/CIDR proxy tin cậy tại Nginx để chuyển tiếp đúng IP thực. cookie refresh dùng `HttpOnly`, `SameSite=Strict`, `Secure=true`.

---

## 5. Hồ sơ bảo vệ bài tập lớn

- [Báo cáo kỹ thuật, phân tích nghiệp vụ & kịch bản bảo vệ](docs/bao-cao.md)
- [Báo cáo kiểm thử đa tầng & kết quả chạy thực tế](docs/kiem-thu.md)
