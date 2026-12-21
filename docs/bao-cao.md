# FinTrack · Hồ sơ kỹ thuật & Phân tích thiết kế

## 1. Tổng quan bài toán và tác nhân

**FinTrack** là hệ thống quản lý tài chính cá nhân đa tiền tệ (`VND`, `USD`, `EUR`), hỗ trợ hạch toán thu/chi theo cây danh mục, chuyển tiền nội bộ & quy đổi ngoại tệ, theo dõi ngân sách tuần/tháng, thực thi giao dịch định kỳ và quản lý sao kê thẻ tín dụng. Toàn bộ nghiệp vụ thời gian chuẩn hóa theo múi giờ **`Asia/Ho_Chi_Minh` (`UTC+7`)**, mọi phép tính tiền tệ sử dụng `Prisma.Decimal` với lưu trữ `@db.Decimal(15, 2)` cho số tiền và `@db.Decimal(24, 12)` cho tỷ giá.

### 1.1. Tác nhân hệ thống
- **Người dùng (`User`)**: Đăng ký, đăng nhập, quản lý ví/thẻ, ghi nhận thu/chi, chuyển tiền, nhập/xuất CSV & Excel, thiết lập ngân sách, quản lý lịch định kỳ, chốt và thanh toán sao kê thẻ, xem báo cáo quy đổi.
- **Bộ lập lịch nội bộ (`NestJS Cron`)**: Chạy tự động hằng ngày để đồng bộ tỷ giá tham chiếu (`08:15` giờ Việt Nam) và hạch toán các giao dịch định kỳ đến hạn (`00:05` giờ Việt Nam).
- **Dịch vụ tỷ giá ngoại vi (`Frankfurter v2`)**: Cung cấp tỷ giá lịch sử và hằng ngày theo gốc `USD` cho cả `VND` và `EUR` trong một truy vấn.

---

## 2. Yêu cầu nghiệp vụ (Business Requirements)

### 2.1. Yêu cầu chức năng (FR)
1. **FR-01 · Toàn vẹn sổ cái và ghi đồng thời**: Mọi thao tác tạo/sửa/xóa giao dịch, chuyển tiền, import CSV và lịch định kỳ dùng chung cơ chế khóa dòng ví theo thứ tự `id` tăng dần (`SELECT ... FOR UPDATE`) và hàm cập nhật số dư `applyDelta`. Khi sửa hoặc xóa, khóa cả giao dịch gốc và kiểm tra số dư/hạn mức cuối cùng.
2. **FR-02 · Chống trùng chuyển tiền**: Lưu `Idempotency-Key`, nội dung chuẩn hóa (`request_body`) và bản chụp kết quả (`result_snapshot`) trong cùng transaction PostgreSQL với khóa duy nhất `(user_id, idempotency_key)` và `pg_advisory_xact_lock`. Gửi lại cùng key + cùng nội dung trả kết quả cũ; khác nội dung trả `409 Conflict`. Trình duyệt lưu yêu cầu chưa xác định theo tài khoản trước khi gửi; API `GET /transfers/by-key` với header `Idempotency-Key` cho phép kiểm tra kết quả của tài khoản hiện tại.
3. **FR-03 · Đa tiền tệ & Tỷ giá (Frankfurter v2)**: Hỗ trợ cố định `VND` (số nguyên đồng), `USD` và `EUR` (tối đa 2 chữ số thập phân). Mỗi ví có 1 đồng tiền cố định. Chuyển ngoại tệ cho phép lấy tỷ giá tham chiếu lịch sử/mới nhất từ Frankfurter v2 (hoặc fallback ngày gần nhất đã lưu khi gián đoạn), hoặc nhập tỷ giá thực tế. Khi chọn tỷ giá tham chiếu, frontend gửi tỷ giá đã xác nhận trong `expectedReferenceRate`; nếu thay đổi, backend yêu cầu xác nhận lại trước khi ghi tiền. Giao diện hiển thị rõ số tiền chuyển, phí theo đồng nguồn, tổng trích, tỷ giá `1 nguồn = X đích` và số tiền nhận sau làm tròn.
4. **FR-04 · Thẻ tín dụng & Sao kê**: Thẻ có hạn mức (`creditLimit`) và ngày chốt kỳ (`closingDay`). Mua hàng tăng dư nợ và ghi chi tiêu; hoàn tiền (`isCardRefund`) giảm dư nợ và điều chỉnh giảm chi tiêu; trả nợ thẻ là chuyển tiền từ ví thanh toán sang thẻ. Thanh toán và hoàn tiền được phân bổ theo thời gian vào kỳ cũ nhất đã chốt trước ngày ghi nhận; lưu riêng `paid` và `refundApplied`. Khoản hoàn tiền được tính vào nghĩa vụ tối thiểu theo quy tắc đồ án. Số tiền gốc và hạn trả của sao kê cố định. Cho phép số dư có trên thẻ, chặn đóng khi còn số dư hoặc sao kê chưa tất toán; lãi/phí ghi thành giao dịch chi tiêu riêng (danh mục hệ thống `Lãi và phí thẻ`).
5. **FR-05 · Danh mục phân cấp & Ngân sách**: Chặn vòng lặp danh mục cha–con trong transaction; ẩn danh mục vẫn giữ lịch sử chi tiêu. Ngân sách theo tuần (`Thứ Hai → Chủ Nhật`) hoặc tháng dương lịch, có đồng tiền riêng, quy đổi chi tiêu theo tỷ giá lịch sử ngày ghi sổ, cộng gộp cả danh mục con và phát cảnh báo ở ngưỡng `80%` và `100%`.
6. **FR-06 · Giao dịch định kỳ**: Nút `"Chạy ngay"` chỉ thực thi lịch của người dùng đang đăng nhập; cron quét toàn hệ thống. Khóa duy nhất `(recurring_id, due_date)` đảm bảo mỗi kỳ chỉ hạch toán tối đa 1 lần. Giữ ngày neo gốc (ví dụ `31/01 → 28/02 → 31/03`), xử lý bù các kỳ bị gián đoạn theo thứ tự và lưu lý do lỗi để thử lại nếu thiếu tiền.
7. **FR-07 · Nhập/Xuất CSV & Excel**: Hỗ trợ tải CSV mẫu, xem trước 20 dòng, ánh xạ tên/ID ví và danh mục trên giao diện, nhận diện giao dịch trùng qua `importId` ổn định và so sánh nội dung chuẩn hóa (cùng nội dung bỏ qua, khác nội dung trả 409), tương thích mẫu 6 cột cũ, một dòng lỗi hủy cả lô. Xuất Excel áp dụng đúng toàn bộ bộ lọc (ngày, ví, danh mục, loại giao dịch, từ khóa).
8. **FR-08 · Phiên đăng nhập & Đối soát**: Web giữ access token trong bộ nhớ và refresh token trong cookie `HttpOnly` (`SameSite=Strict`, `Secure` ở production), kiểm tra `Origin` + header `X-FinTrack-Client: web`, đổi refresh token nguyên tử qua Redis `DEL`, thu hồi toàn bộ phiên khi đổi mật khẩu qua `sessionVersion`, và giới hạn tần suất đăng nhập (20 lần/phút theo IP, 10 lần/phút theo tài khoản). Lệnh `npm run reconcile` chạy chỉ đọc để giải thích số dư và kiểm tra phân bổ sao kê.

### 2.2. Yêu cầu phi chức năng (NFR)
- **Độ chính xác tài chính**: Không dùng kiểu `float` cho tính toán tiền tệ; dùng `Prisma.Decimal` ở backend và `decimal.js-light` ở frontend.
- **Định dạng API thống nhất**: Prefix `/api/v1`, mọi phản hồi chuẩn hóa `{ code, message, data }`.
- **Cách ly đa người dùng**: Mọi truy vấn tài nguyên lọc theo `userId` từ JWT đã xác thực.
- **Khả năng truy cập & Hiệu năng**: Tách trang theo route (`React.lazy`), modal dùng `<dialog>` chuẩn hỗ trợ phím `Escape`, gắn `aria-label` cho nút biểu tượng.

---

## 3. Sơ đồ và Đặc tả Use Case

```mermaid
flowchart LR
  U(["Người dùng"]) --> UC1("UC-01: Đăng nhập & Bảo mật phiên")
  U --> UC2("UC-02: Quản lý ví & Đóng/Lưu trữ ví")
  U --> UC3("UC-03: Ghi thu/chi & Nhập/Xuất CSV/Excel")
  U --> UC4("UC-04: Chuyển ngoại tệ & Idempotency")
  U --> UC5("UC-05: Chốt sao kê & Thanh toán thẻ tín dụng")
  U --> UC6("UC-06: Quản lý danh mục & Ngân sách")
  U --> UC7("UC-07: Lịch định kỳ & Chạy thử ngay")
  U --> UC8("UC-08: Xem Dashboard đa tiền tệ & Đối soát")
  Cron(["Bộ lập lịch nội bộ"]) --> UC7
  Cron --> UC9("UC-09: Đồng bộ tỷ giá hằng ngày")
  FX(["Frankfurter v2"]) --> UC4
  FX --> UC8
  FX --> UC9
```

| Mã UC | Tên Use Case | Tác nhân | Tiền điều kiện | Kết quả chính & Ngoại lệ |
| :--- | :--- | :--- | :--- | :--- |
| `UC-01` | Đăng nhập, làm mới & thu hồi phiên | Người dùng | Có tài khoản hợp lệ | Cấp access token (bộ nhớ) + refresh cookie `HttpOnly`; đổi mật khẩu tăng `sessionVersion`; quá 20 lần/phút trả `429`. |
| `UC-02` | Tạo, sửa, lưu trữ, đóng ví | Người dùng | Đã đăng nhập | Cố định đồng tiền khi tạo; lưu trữ/đóng ví chỉ thành công khi hết lịch hoạt động và số dư đóng bằng `0`. |
| `UC-03` | Ghi thu/chi & CSV/Excel | Người dùng | Có ví hoạt động (không chờ đối soát) | Cập nhật số dư an toàn đồng thời; sửa ghi chú giữ nguyên timestamp; CSV xem trước + ánh xạ, lỗi 1 dòng rollback cả lô. |
| `UC-04` | Chuyển tiền & Ngoại tệ | Người dùng | Có ít nhất 2 ví hợp lệ | Gửi kèm `Idempotency-Key`; hiển thị phí, tổng trích, tỷ giá `1 nguồn = X đích`, số tiền nhận; trùng key khác payload trả `409`. |
| `UC-05` | Chốt sao kê & Trả thẻ | Người dùng | Có ví `CREDIT_CARD` | Chốt kỳ lưu dư nợ, hạn trả, tối thiểu; thanh toán và hoàn tiền phân bổ FIFO kỳ cũ nhất; phát sinh lãi/phí hoặc điều chỉnh sau chốt ghi ở kỳ mới. |
| `UC-06` | Danh mục & Ngân sách | Người dùng | Đã đăng nhập | Chặn vòng lặp cây danh mục; ẩn danh mục vẫn giữ lịch sử; cảnh báo ngân sách 80%/100% tính cả danh mục con. |
| `UC-07` | Giao dịch định kỳ | Người dùng, Cron | Có lịch hoạt động | Nút chạy tay chỉ chạy lịch của user hiện tại; giữ ngày neo cuối tháng; thiếu tiền lưu lỗi trong `recurring_runs` để thử lại. |
| `UC-08` | Dashboard đa tiền tệ & Đối soát | Người dùng, Admin | Có dữ liệu giao dịch | Quy đổi thu/chi theo ngày ghi sổ, tài sản theo tỷ giá mới nhất; lệnh `npm run reconcile` giải thích số dư mọi ví. |

---

## 4. Kiến trúc hệ thống

```mermaid
flowchart LR
  Browser["Trình duyệt (React 19 + Vite)"] -->|"HTTPS / HTTP :80"| Nginx["Nginx Reverse Proxy & Static"]
  Nginx -->|"/api/v1/*"| API["NestJS Backend API :3000"]
  API -->|"Prisma ORM (FOR UPDATE / Tx)"| DB[("PostgreSQL 16 (Internal Network)")]
  API -->|"Session, Rate Limit, Cache 60s"| Cache[("Redis 7 (Internal Network)")]
  Cron["NestJS Schedule (@Cron)"] --> API
  API -->|"GET /v2/rates?base=USD&quotes=VND,EUR"| FX["Frankfurter v2 API"]
```

- **Tầng trình duyệt**: Access token chỉ giữ trong biến bộ nhớ JavaScript (`axiosClient.ts`); tự động làm mới im lặng qua cookie `HttpOnly` và header `X-FinTrack-Client: web`. Các trang được tách theo route bằng `React.lazy`.
- **Tầng Nginx**: Phục vụ SPA tĩnh và proxy toàn bộ `/api/` về backend, chuyển tiếp `X-Real-IP` và `X-Forwarded-For`.
- **Tầng Backend**: Tuân thủ `ValidationPipe({ whitelist: true, transform: true })`, chuẩn hóa JSON qua `TransformInterceptor` và `HttpExceptionFilter`. Redis lưu refresh token ID, bộ đếm rate limit theo IP và cache báo cáo `60s` (lỗi xóa cache sau commit được ghi log cảnh báo và không làm hỏng giao dịch đã commit).
- **Tầng dữ liệu nội bộ**: PostgreSQL 16 và Redis 7 đặt hoàn toàn trong mạng nội bộ Docker Compose, không mở cổng ra host ở cấu hình demo/production.

---

## 5. Mô hình thực thể kết hợp (ERD)

```mermaid
erDiagram
  USER ||--o{ WALLET : owns
  USER ||--o{ CATEGORY : defines
  CATEGORY o|--o{ CATEGORY : parent
  WALLET ||--o{ TRANSACTION : records
  CATEGORY ||--o{ TRANSACTION : classifies
  CATEGORY ||--o{ BUDGET : limits
  WALLET ||--o{ TRANSFER : source
  WALLET ||--o{ TRANSFER : destination
  WALLET ||--o{ CARD_STATEMENT : bills
  WALLET ||--o{ RECURRING_TRANSACTION : schedules
  RECURRING_TRANSACTION ||--o{ RECURRING_RUN : executes
  RECURRING_TRANSACTION o|--o{ TRANSACTION : generates

  USER {
    int id PK
    string email UK
    int session_version
    string password_hash
    string full_name
    string currency
  }
  WALLET {
    int id PK
    int user_id FK
    string name
    enum type
    string currency
    boolean review_required
    decimal credit_limit
    int closing_day
    decimal initial_balance
    decimal balance
    boolean is_archived
    datetime deleted_at
  }
  CATEGORY {
    int id PK
    int user_id FK
    int parent_id FK
    string name
    enum type
    datetime deleted_at
  }
  TRANSACTION {
    int id PK
    int user_id FK
    int wallet_id FK
    int category_id FK
    enum type
    decimal amount
    string note
    datetime transaction_date
    boolean is_card_refund
    string import_id
    int recurring_id FK
    datetime deleted_at
  }
  TRANSFER {
    int id PK
    int user_id FK
    int from_wallet_id FK
    int to_wallet_id FK
    decimal amount
    decimal fee
    decimal received_amount
    decimal exchange_rate
    date rate_date
    string rate_source
    string idempotency_key
    string request_body
    json result_snapshot
    datetime transfer_date
  }
  BUDGET {
    int id PK
    int user_id FK
    int category_id FK
    decimal amount
    string currency
    enum period
    date start_date
    date end_date
  }
  RECURRING_TRANSACTION {
    int id PK
    int user_id FK
    int wallet_id FK
    int category_id FK
    enum type
    decimal amount
    enum frequency
    date start_date
    date end_date
    date next_run_date
    boolean is_active
  }
  RECURRING_RUN {
    int id PK
    int recurring_id FK
    date due_date
    int transaction_id
    string error
  }
  CARD_STATEMENT {
    int id PK
    int wallet_id FK
    date close_date
    date due_date
    decimal amount
    decimal minimum
    decimal paid
    decimal refundApplied
  }
  FX_RATE {
    string currency PK
    date date PK
    decimal per_usd
    string source
  }
```

---

## 6. Sơ đồ tuần tự các luồng trọng yếu

### 6.1. Luồng đăng nhập, làm mới phiên và đăng xuất / thu hồi

```mermaid
sequenceDiagram
  participant W as Trình duyệt
  participant A as Auth API
  participant P as PostgreSQL
  participant R as Redis
  W->>A: POST /auth/login (email, password, X-FinTrack-Client: web)
  A->>R: countWindow("login:" + ip, 60s)
  alt Vượt ngưỡng 20 lần/phút
    A-->>W: 429 Too Many Requests
  else Hợp lệ
    A->>P: Đọc user, kiểm tra bcrypt & session_version
    A->>R: SET refresh_token:{userId}:{tokenId}
    A-->>W: Access token (RAM) + Set-Cookie HttpOnly (fintrack_refresh)
  end
  W->>A: POST /auth/refresh (Cookie + Origin check)
  A->>R: DEL refresh_token:{userId}:{tokenId} (Nguyên tử)
  alt Token đã bị dùng hoặc session_version lệch
    A-->>W: 401 Unauthorized
  else Hợp lệ
    A->>P: Kiểm tra session_version
    A->>R: Lưu tokenId mới
    A-->>W: Access token mới + Cookie mới
  end
  W->>A: PATCH /users/me/password hoặc POST /auth/logout
  A->>P: Tăng session_version (nếu đổi mật khẩu)
  A->>R: Blacklist access jti / Xóa refresh key
  A-->>W: Xóa cookie fintrack_refresh
```

### 6.2. Luồng chuyển ngoại tệ & thanh toán thẻ (Idempotency + Khóa ví)

```mermaid
sequenceDiagram
  participant U as Người dùng / UI
  participant T as TransfersService
  participant FX as FxService
  participant P as PostgreSQL
  U->>T: POST /transfers (from, to, amount, fee, rate?, Idempotency-Key)
  T->>T: Chuẩn hóa request_body
  alt Không nhập tỷ giá thực tế
    T->>FX: quote(fromCurrency, toCurrency, vnDay)
    FX-->>T: Trả tỷ giá, ngày hiệu lực, nguồn
  end
  T->>P: BEGIN + pg_advisory_xact_lock(userId, hashtext(key))
  P-->>T: Kiểm tra tồn tại (userId, idempotency_key)
  alt Đã tồn tại key
    alt Khác request_body
      T-->>U: 409 Conflict
    else Trùng request_body
      T-->>U: Trả lại result_snapshot ban đầu
    end
  else Yêu cầu mới
    T->>P: SELECT wallets ORDER BY id ASC FOR UPDATE
    T->>P: Kiểm tra số dư khả dụng, trừ ví nguồn (amount+fee), cộng ví đích (received)
    opt Ví đích là CREDIT_CARD
      T->>P: Phân bổ FIFO vào card_statements (close_date < paymentDay)
    end
    T->>P: Lưu transfer + result_snapshot, COMMIT
    T-->>U: Kết quả giao dịch chuyển tiền
  end
```

### 6.3. Luồng thực thi giao dịch định kỳ

```mermaid
sequenceDiagram
  participant J as Cron (00:05) hoặc Nút "Chạy ngay"
  participant S as RecurringService
  participant P as PostgreSQL
  J->>S: executeDue(userId? nếu chạy tay)
  S->>P: Tìm lịch is_active=true và next_run_date <= today (lọc userId nếu chạy tay)
  loop Từng kỳ đến hạn (catch-up theo ngày)
    S->>P: BEGIN + SELECT recurring_transactions FOR UPDATE
    S->>P: Khóa ví (FOR UPDATE), kiểm tra danh mục & số dư
    alt Đủ điều kiện
      S->>P: Ghi Transaction + upsert RecurringRun(transactionId) + dịch next_run_date từ startDate
      S->>P: COMMIT
    else Thiếu tiền / Lỗi nghiệp vụ
      S->>P: ROLLBACK giao dịch tiền + ghi lỗi vào recurring_runs (giữ nguyên next_run_date)
    end
  end
  S-->>J: Tổng kết { processed, succeeded, failed }
```

---

## 7. Quy tắc ghi sổ và kịch bản bảo vệ

### 7.1. Quy tắc đối soát bất biến
- Với mỗi ví: `balance = initial_balance + SUM(income) - SUM(expense) + SUM(transfer_in) - SUM(transfer_out) - SUM(fee)`.
- Ví thường (`CASH`, `BANK`, `E_WALLET`) không được âm (`balance >= 0`); ví thẻ tín dụng (`CREDIT_CARD`) mang số dư âm biểu thị dư nợ (`balance >= -creditLimit`).
- Ví lưu trữ (`isArchived = true`) giữ nguyên toàn bộ lịch sử và vẫn tính vào tổng tài sản thực có; đóng/xóa ví chỉ được phép khi `balance == 0` và không còn lịch định kỳ hoạt động.

### 7.2. Kịch bản bảo vệ trực tiếp (5 bước)
1. **Đăng nhập & Đối soát đầu phiên**: Đăng nhập `demo@haui.edu.vn` / `123456` tại [http://localhost](http://localhost). Đối chiếu số dư ban đầu (`Ví tiền mặt`, `Ví USD: 600 USD`, `Ví EUR: 100 EUR`, `Thẻ demo: -3.000.000 VND`).
2. **Thu USD & Chuyển ngoại tệ sang VND**: Mở `Sổ giao dịch`, ghi khoản thu `100 USD` vào `Ví USD` (số dư lên `700 USD`). Mở `Ví & Chuyển tiền`, chuyển `100 USD` sang `Ví tiền mặt` (VND) với phí `2 USD` và tỷ giá thực tế `25000`. Xác nhận giao diện hiển thị trích `102 USD`, nhận `2.500.000 VND`; sau khi xác nhận, `Ví USD` giảm còn `598 USD` và `Ví tiền mặt` tăng thêm `2.500.000 VND`.
3. **Thẻ tín dụng & Trả một phần**: Kiểm tra `Thẻ demo` có sao kê `3.000.000 VND` (hoặc thực hiện mua hàng & chốt sao kê). Nhấn **Thanh toán thẻ**, chuyển `1.000.000 VND` từ ví thanh toán vào thẻ. Xác nhận sao kê hiển thị `Đã trả 1.000.000 ₫ · Hoàn tiền 0 ₫ · Còn 2.000.000 ₫` và tổng chi mua hàng không bị tính trùng khoản trả nợ.
4. **Báo cáo EUR, Xuất Excel & Nhập lại CSV**: Trên `Tổng quan`, chọn đồng báo cáo `EUR` (quan sát ngày định giá & nguồn tỷ giá, tỷ lệ `Demo fixture` hoặc `Frankfurter`). Vào `Sổ giao dịch`, lọc theo ngày/loại/từ khóa, xuất `Excel` & `CSV`, sau đó nạp lại tệp `CSV` vừa xuất qua modal xem trước để chứng minh các dòng có `importId` trùng và nội dung giống nhau được bỏ qua an toàn.
5. **Đối soát & Bằng chứng kiểm thử**: Chạy `docker compose exec backend npm run reconcile` để chứng minh số dư mọi ví giải thích được từ sổ cái (`discrepancy = "0.00"`), kết hợp trình diễn hai ca test trong `finance.e2e.mjs` cho ghi đồng thời (`[201, 400]` & hoàn tác 1 lần) và gửi lại cùng `Idempotency-Key` (cùng payload trả cùng giao dịch, đổi số tiền trả `409`). Chi tiết kết quả chạy thật xem tại [Báo cáo kiểm thử](kiem-thu.md).

## 8. Quy tắc kiểm tra hồi quy

- Validation từ chối ngày không tồn tại, số tiền ngoài phạm vi Decimal(15,2), tỷ giá không hợp lệ và giá trị null sai kiểu trước khi ghi sổ. Ghi chú nullable có thể xóa bằng null.
- Báo cáo trả tổng chi trước hoàn tiền, khoản hoàn tiền và chi ròng. Donut dùng chi trước hoàn tiền; dòng tiền ròng và ngân sách dùng chi ròng.
- Giữ nguyên key và nội dung chuyển tiền chưa nhận phản hồi khi tải lại trình duyệt. Phân loại lỗi xảy ra trước commit và trạng thái chưa xác định do kết nối.
- Migration sao kê tính lại các khoản phân bổ từ sổ ghi nhận, bao gồm giao dịch hoàn tiền cũ; số tiền gốc và ngày đến hạn được giữ lại. Lệnh đối soát liệt kê sai lệch sao kê.
- Tác vụ xóa cache sau commit có thời hạn chờ 750 ms; nếu lỗi, dữ liệu sổ vẫn được trả về và cache tự hết hạn.
