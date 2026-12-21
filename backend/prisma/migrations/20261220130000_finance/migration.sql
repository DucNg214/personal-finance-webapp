-- AlterTable
ALTER TABLE "users" ADD COLUMN     "session_version" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "wallets" ADD COLUMN     "closing_day" INTEGER,
ADD COLUMN     "credit_limit" DECIMAL(15,2),
ADD COLUMN     "currency" TEXT NOT NULL DEFAULT 'VND';

-- AlterTable
ALTER TABLE "transactions" ADD COLUMN     "import_id" TEXT;

-- AlterTable
ALTER TABLE "transfers" ADD COLUMN     "exchange_rate" DECIMAL(24,12),
ADD COLUMN     "idempotency_key" TEXT,
ADD COLUMN     "rate_date" DATE,
ADD COLUMN     "rate_source" TEXT,
ADD COLUMN     "received_amount" DECIMAL(15,2),
ADD COLUMN     "request_body" TEXT,
ADD COLUMN     "result_snapshot" JSONB;

-- AlterTable
ALTER TABLE "budgets" ADD COLUMN     "currency" TEXT NOT NULL DEFAULT 'VND';

-- CreateTable
CREATE TABLE "recurring_runs" (
    "id" SERIAL NOT NULL,
    "recurring_id" INTEGER NOT NULL,
    "due_date" DATE NOT NULL,
    "transaction_id" INTEGER,
    "error" TEXT,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "recurring_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fx_rates" (
    "date" DATE NOT NULL,
    "currency" TEXT NOT NULL,
    "per_usd" DECIMAL(24,12) NOT NULL,
    "source" TEXT NOT NULL,

    CONSTRAINT "fx_rates_pkey" PRIMARY KEY ("currency","date")
);

-- CreateTable
CREATE TABLE "card_statements" (
    "id" SERIAL NOT NULL,
    "wallet_id" INTEGER NOT NULL,
    "close_date" DATE NOT NULL,
    "due_date" DATE NOT NULL,
    "amount" DECIMAL(15,2) NOT NULL,
    "minimum" DECIMAL(15,2) NOT NULL,
    "paid" DECIMAL(15,2) NOT NULL DEFAULT 0,

    CONSTRAINT "card_statements_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "recurring_runs_recurring_id_due_date_key" ON "recurring_runs"("recurring_id", "due_date");

-- CreateIndex
CREATE UNIQUE INDEX "card_statements_wallet_id_close_date_key" ON "card_statements"("wallet_id", "close_date");

-- CreateIndex
CREATE UNIQUE INDEX "transactions_user_id_import_id_key" ON "transactions"("user_id", "import_id");

-- CreateIndex
CREATE UNIQUE INDEX "transfers_user_id_idempotency_key_key" ON "transfers"("user_id", "idempotency_key");

-- AddForeignKey
ALTER TABLE "recurring_runs" ADD CONSTRAINT "recurring_runs_recurring_id_fkey" FOREIGN KEY ("recurring_id") REFERENCES "recurring_transactions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "card_statements" ADD CONSTRAINT "card_statements_wallet_id_fkey" FOREIGN KEY ("wallet_id") REFERENCES "wallets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Default categories are application data, independent from the optional demo account.
INSERT INTO categories (name,type,icon,color,parent_id,updated_at) SELECT 'Ăn uống','EXPENSE'::"TransactionType",'utensils','#F97316',NULL,now() WHERE NOT EXISTS (SELECT 1 FROM categories WHERE user_id IS NULL AND name='Ăn uống' AND parent_id IS NOT DISTINCT FROM NULL AND type='EXPENSE');
INSERT INTO categories (name,type,icon,color,parent_id,updated_at) SELECT 'Ăn sáng / Trưa / Tối','EXPENSE'::"TransactionType",'bowl-food','#FB923C',(SELECT id FROM categories WHERE user_id IS NULL AND parent_id IS NULL AND name='Ăn uống' AND type='EXPENSE' ORDER BY id LIMIT 1),now() WHERE NOT EXISTS (SELECT 1 FROM categories WHERE user_id IS NULL AND name='Ăn sáng / Trưa / Tối' AND parent_id IS NOT DISTINCT FROM (SELECT id FROM categories WHERE user_id IS NULL AND parent_id IS NULL AND name='Ăn uống' AND type='EXPENSE' ORDER BY id LIMIT 1) AND type='EXPENSE');
INSERT INTO categories (name,type,icon,color,parent_id,updated_at) SELECT 'Cà phê & Đồ uống','EXPENSE'::"TransactionType",'coffee','#EA580C',(SELECT id FROM categories WHERE user_id IS NULL AND parent_id IS NULL AND name='Ăn uống' AND type='EXPENSE' ORDER BY id LIMIT 1),now() WHERE NOT EXISTS (SELECT 1 FROM categories WHERE user_id IS NULL AND name='Cà phê & Đồ uống' AND parent_id IS NOT DISTINCT FROM (SELECT id FROM categories WHERE user_id IS NULL AND parent_id IS NULL AND name='Ăn uống' AND type='EXPENSE' ORDER BY id LIMIT 1) AND type='EXPENSE');
INSERT INTO categories (name,type,icon,color,parent_id,updated_at) SELECT 'Đi chợ / Siêu thị','EXPENSE'::"TransactionType",'shopping-basket','#FDBA74',(SELECT id FROM categories WHERE user_id IS NULL AND parent_id IS NULL AND name='Ăn uống' AND type='EXPENSE' ORDER BY id LIMIT 1),now() WHERE NOT EXISTS (SELECT 1 FROM categories WHERE user_id IS NULL AND name='Đi chợ / Siêu thị' AND parent_id IS NOT DISTINCT FROM (SELECT id FROM categories WHERE user_id IS NULL AND parent_id IS NULL AND name='Ăn uống' AND type='EXPENSE' ORDER BY id LIMIT 1) AND type='EXPENSE');
INSERT INTO categories (name,type,icon,color,parent_id,updated_at) SELECT 'Di chuyển','EXPENSE'::"TransactionType",'car','#3B82F6',NULL,now() WHERE NOT EXISTS (SELECT 1 FROM categories WHERE user_id IS NULL AND name='Di chuyển' AND parent_id IS NOT DISTINCT FROM NULL AND type='EXPENSE');
INSERT INTO categories (name,type,icon,color,parent_id,updated_at) SELECT 'Xăng xe','EXPENSE'::"TransactionType",'fuel','#60A5FA',(SELECT id FROM categories WHERE user_id IS NULL AND parent_id IS NULL AND name='Di chuyển' AND type='EXPENSE' ORDER BY id LIMIT 1),now() WHERE NOT EXISTS (SELECT 1 FROM categories WHERE user_id IS NULL AND name='Xăng xe' AND parent_id IS NOT DISTINCT FROM (SELECT id FROM categories WHERE user_id IS NULL AND parent_id IS NULL AND name='Di chuyển' AND type='EXPENSE' ORDER BY id LIMIT 1) AND type='EXPENSE');
INSERT INTO categories (name,type,icon,color,parent_id,updated_at) SELECT 'Gửi xe / Cầu đường','EXPENSE'::"TransactionType",'parking','#2563EB',(SELECT id FROM categories WHERE user_id IS NULL AND parent_id IS NULL AND name='Di chuyển' AND type='EXPENSE' ORDER BY id LIMIT 1),now() WHERE NOT EXISTS (SELECT 1 FROM categories WHERE user_id IS NULL AND name='Gửi xe / Cầu đường' AND parent_id IS NOT DISTINCT FROM (SELECT id FROM categories WHERE user_id IS NULL AND parent_id IS NULL AND name='Di chuyển' AND type='EXPENSE' ORDER BY id LIMIT 1) AND type='EXPENSE');
INSERT INTO categories (name,type,icon,color,parent_id,updated_at) SELECT 'Grab / Taxi / Xe buýt','EXPENSE'::"TransactionType",'bus','#93C5FD',(SELECT id FROM categories WHERE user_id IS NULL AND parent_id IS NULL AND name='Di chuyển' AND type='EXPENSE' ORDER BY id LIMIT 1),now() WHERE NOT EXISTS (SELECT 1 FROM categories WHERE user_id IS NULL AND name='Grab / Taxi / Xe buýt' AND parent_id IS NOT DISTINCT FROM (SELECT id FROM categories WHERE user_id IS NULL AND parent_id IS NULL AND name='Di chuyển' AND type='EXPENSE' ORDER BY id LIMIT 1) AND type='EXPENSE');
INSERT INTO categories (name,type,icon,color,parent_id,updated_at) SELECT 'Nhà cửa & Hóa đơn','EXPENSE'::"TransactionType",'home','#8B5CF6',NULL,now() WHERE NOT EXISTS (SELECT 1 FROM categories WHERE user_id IS NULL AND name='Nhà cửa & Hóa đơn' AND parent_id IS NOT DISTINCT FROM NULL AND type='EXPENSE');
INSERT INTO categories (name,type,icon,color,parent_id,updated_at) SELECT 'Tiền thuê nhà','EXPENSE'::"TransactionType",'key','#A78BFA',(SELECT id FROM categories WHERE user_id IS NULL AND parent_id IS NULL AND name='Nhà cửa & Hóa đơn' AND type='EXPENSE' ORDER BY id LIMIT 1),now() WHERE NOT EXISTS (SELECT 1 FROM categories WHERE user_id IS NULL AND name='Tiền thuê nhà' AND parent_id IS NOT DISTINCT FROM (SELECT id FROM categories WHERE user_id IS NULL AND parent_id IS NULL AND name='Nhà cửa & Hóa đơn' AND type='EXPENSE' ORDER BY id LIMIT 1) AND type='EXPENSE');
INSERT INTO categories (name,type,icon,color,parent_id,updated_at) SELECT 'Điện / Nước / Internet','EXPENSE'::"TransactionType",'zap','#7C3AED',(SELECT id FROM categories WHERE user_id IS NULL AND parent_id IS NULL AND name='Nhà cửa & Hóa đơn' AND type='EXPENSE' ORDER BY id LIMIT 1),now() WHERE NOT EXISTS (SELECT 1 FROM categories WHERE user_id IS NULL AND name='Điện / Nước / Internet' AND parent_id IS NOT DISTINCT FROM (SELECT id FROM categories WHERE user_id IS NULL AND parent_id IS NULL AND name='Nhà cửa & Hóa đơn' AND type='EXPENSE' ORDER BY id LIMIT 1) AND type='EXPENSE');
INSERT INTO categories (name,type,icon,color,parent_id,updated_at) SELECT 'Sửa chữa & Đồ gia dụng','EXPENSE'::"TransactionType",'wrench','#C4B5FD',(SELECT id FROM categories WHERE user_id IS NULL AND parent_id IS NULL AND name='Nhà cửa & Hóa đơn' AND type='EXPENSE' ORDER BY id LIMIT 1),now() WHERE NOT EXISTS (SELECT 1 FROM categories WHERE user_id IS NULL AND name='Sửa chữa & Đồ gia dụng' AND parent_id IS NOT DISTINCT FROM (SELECT id FROM categories WHERE user_id IS NULL AND parent_id IS NULL AND name='Nhà cửa & Hóa đơn' AND type='EXPENSE' ORDER BY id LIMIT 1) AND type='EXPENSE');
INSERT INTO categories (name,type,icon,color,parent_id,updated_at) SELECT 'Mua sắm & Giải trí','EXPENSE'::"TransactionType",'shopping-bag','#EC4899',NULL,now() WHERE NOT EXISTS (SELECT 1 FROM categories WHERE user_id IS NULL AND name='Mua sắm & Giải trí' AND parent_id IS NOT DISTINCT FROM NULL AND type='EXPENSE');
INSERT INTO categories (name,type,icon,color,parent_id,updated_at) SELECT 'Quần áo & Phụ kiện','EXPENSE'::"TransactionType",'shirt','#F472B6',(SELECT id FROM categories WHERE user_id IS NULL AND parent_id IS NULL AND name='Mua sắm & Giải trí' AND type='EXPENSE' ORDER BY id LIMIT 1),now() WHERE NOT EXISTS (SELECT 1 FROM categories WHERE user_id IS NULL AND name='Quần áo & Phụ kiện' AND parent_id IS NOT DISTINCT FROM (SELECT id FROM categories WHERE user_id IS NULL AND parent_id IS NULL AND name='Mua sắm & Giải trí' AND type='EXPENSE' ORDER BY id LIMIT 1) AND type='EXPENSE');
INSERT INTO categories (name,type,icon,color,parent_id,updated_at) SELECT 'Phim ảnh / Du lịch','EXPENSE'::"TransactionType",'film','#DB2777',(SELECT id FROM categories WHERE user_id IS NULL AND parent_id IS NULL AND name='Mua sắm & Giải trí' AND type='EXPENSE' ORDER BY id LIMIT 1),now() WHERE NOT EXISTS (SELECT 1 FROM categories WHERE user_id IS NULL AND name='Phim ảnh / Du lịch' AND parent_id IS NOT DISTINCT FROM (SELECT id FROM categories WHERE user_id IS NULL AND parent_id IS NULL AND name='Mua sắm & Giải trí' AND type='EXPENSE' ORDER BY id LIMIT 1) AND type='EXPENSE');
INSERT INTO categories (name,type,icon,color,parent_id,updated_at) SELECT 'Quà tặng & Hiếu hỷ','EXPENSE'::"TransactionType",'gift','#F9A8D4',(SELECT id FROM categories WHERE user_id IS NULL AND parent_id IS NULL AND name='Mua sắm & Giải trí' AND type='EXPENSE' ORDER BY id LIMIT 1),now() WHERE NOT EXISTS (SELECT 1 FROM categories WHERE user_id IS NULL AND name='Quà tặng & Hiếu hỷ' AND parent_id IS NOT DISTINCT FROM (SELECT id FROM categories WHERE user_id IS NULL AND parent_id IS NULL AND name='Mua sắm & Giải trí' AND type='EXPENSE' ORDER BY id LIMIT 1) AND type='EXPENSE');
INSERT INTO categories (name,type,icon,color,parent_id,updated_at) SELECT 'Học tập & Sức khỏe','EXPENSE'::"TransactionType",'heart-pulse','#14B8A6',NULL,now() WHERE NOT EXISTS (SELECT 1 FROM categories WHERE user_id IS NULL AND name='Học tập & Sức khỏe' AND parent_id IS NOT DISTINCT FROM NULL AND type='EXPENSE');
INSERT INTO categories (name,type,icon,color,parent_id,updated_at) SELECT 'Sách vở / Khóa học','EXPENSE'::"TransactionType",'book-open','#2DD4BF',(SELECT id FROM categories WHERE user_id IS NULL AND parent_id IS NULL AND name='Học tập & Sức khỏe' AND type='EXPENSE' ORDER BY id LIMIT 1),now() WHERE NOT EXISTS (SELECT 1 FROM categories WHERE user_id IS NULL AND name='Sách vở / Khóa học' AND parent_id IS NOT DISTINCT FROM (SELECT id FROM categories WHERE user_id IS NULL AND parent_id IS NULL AND name='Học tập & Sức khỏe' AND type='EXPENSE' ORDER BY id LIMIT 1) AND type='EXPENSE');
INSERT INTO categories (name,type,icon,color,parent_id,updated_at) SELECT 'Khám chữa bệnh / Thuốc','EXPENSE'::"TransactionType",'stethoscope','#0D9488',(SELECT id FROM categories WHERE user_id IS NULL AND parent_id IS NULL AND name='Học tập & Sức khỏe' AND type='EXPENSE' ORDER BY id LIMIT 1),now() WHERE NOT EXISTS (SELECT 1 FROM categories WHERE user_id IS NULL AND name='Khám chữa bệnh / Thuốc' AND parent_id IS NOT DISTINCT FROM (SELECT id FROM categories WHERE user_id IS NULL AND parent_id IS NULL AND name='Học tập & Sức khỏe' AND type='EXPENSE' ORDER BY id LIMIT 1) AND type='EXPENSE');
INSERT INTO categories (name,type,icon,color,parent_id,updated_at) SELECT 'Thể thao / Gym','EXPENSE'::"TransactionType",'dumbbell','#5EEAD4',(SELECT id FROM categories WHERE user_id IS NULL AND parent_id IS NULL AND name='Học tập & Sức khỏe' AND type='EXPENSE' ORDER BY id LIMIT 1),now() WHERE NOT EXISTS (SELECT 1 FROM categories WHERE user_id IS NULL AND name='Thể thao / Gym' AND parent_id IS NOT DISTINCT FROM (SELECT id FROM categories WHERE user_id IS NULL AND parent_id IS NULL AND name='Học tập & Sức khỏe' AND type='EXPENSE' ORDER BY id LIMIT 1) AND type='EXPENSE');
INSERT INTO categories (name,type,icon,color,parent_id,updated_at) SELECT 'Lương & Phụ cấp','INCOME'::"TransactionType",'wallet','#10B981',NULL,now() WHERE NOT EXISTS (SELECT 1 FROM categories WHERE user_id IS NULL AND name='Lương & Phụ cấp' AND parent_id IS NOT DISTINCT FROM NULL AND type='INCOME');
INSERT INTO categories (name,type,icon,color,parent_id,updated_at) SELECT 'Lương chính','INCOME'::"TransactionType",'banknote','#34D399',(SELECT id FROM categories WHERE user_id IS NULL AND parent_id IS NULL AND name='Lương & Phụ cấp' AND type='INCOME' ORDER BY id LIMIT 1),now() WHERE NOT EXISTS (SELECT 1 FROM categories WHERE user_id IS NULL AND name='Lương chính' AND parent_id IS NOT DISTINCT FROM (SELECT id FROM categories WHERE user_id IS NULL AND parent_id IS NULL AND name='Lương & Phụ cấp' AND type='INCOME' ORDER BY id LIMIT 1) AND type='INCOME');
INSERT INTO categories (name,type,icon,color,parent_id,updated_at) SELECT 'Thưởng / Phụ cấp','INCOME'::"TransactionType",'award','#059669',(SELECT id FROM categories WHERE user_id IS NULL AND parent_id IS NULL AND name='Lương & Phụ cấp' AND type='INCOME' ORDER BY id LIMIT 1),now() WHERE NOT EXISTS (SELECT 1 FROM categories WHERE user_id IS NULL AND name='Thưởng / Phụ cấp' AND parent_id IS NOT DISTINCT FROM (SELECT id FROM categories WHERE user_id IS NULL AND parent_id IS NULL AND name='Lương & Phụ cấp' AND type='INCOME' ORDER BY id LIMIT 1) AND type='INCOME');
INSERT INTO categories (name,type,icon,color,parent_id,updated_at) SELECT 'Làm thêm / Freelance','INCOME'::"TransactionType",'laptop','#6EE7B7',(SELECT id FROM categories WHERE user_id IS NULL AND parent_id IS NULL AND name='Lương & Phụ cấp' AND type='INCOME' ORDER BY id LIMIT 1),now() WHERE NOT EXISTS (SELECT 1 FROM categories WHERE user_id IS NULL AND name='Làm thêm / Freelance' AND parent_id IS NOT DISTINCT FROM (SELECT id FROM categories WHERE user_id IS NULL AND parent_id IS NULL AND name='Lương & Phụ cấp' AND type='INCOME' ORDER BY id LIMIT 1) AND type='INCOME');
INSERT INTO categories (name,type,icon,color,parent_id,updated_at) SELECT 'Đầu tư & Lãi suất','INCOME'::"TransactionType",'trending-up','#22C55E',NULL,now() WHERE NOT EXISTS (SELECT 1 FROM categories WHERE user_id IS NULL AND name='Đầu tư & Lãi suất' AND parent_id IS NOT DISTINCT FROM NULL AND type='INCOME');
INSERT INTO categories (name,type,icon,color,parent_id,updated_at) SELECT 'Lãi tiết kiệm','INCOME'::"TransactionType",'piggy-bank','#4ADE80',(SELECT id FROM categories WHERE user_id IS NULL AND parent_id IS NULL AND name='Đầu tư & Lãi suất' AND type='INCOME' ORDER BY id LIMIT 1),now() WHERE NOT EXISTS (SELECT 1 FROM categories WHERE user_id IS NULL AND name='Lãi tiết kiệm' AND parent_id IS NOT DISTINCT FROM (SELECT id FROM categories WHERE user_id IS NULL AND parent_id IS NULL AND name='Đầu tư & Lãi suất' AND type='INCOME' ORDER BY id LIMIT 1) AND type='INCOME');
INSERT INTO categories (name,type,icon,color,parent_id,updated_at) SELECT 'Cổ tức / Chứng khoán','INCOME'::"TransactionType",'line-chart','#16A34A',(SELECT id FROM categories WHERE user_id IS NULL AND parent_id IS NULL AND name='Đầu tư & Lãi suất' AND type='INCOME' ORDER BY id LIMIT 1),now() WHERE NOT EXISTS (SELECT 1 FROM categories WHERE user_id IS NULL AND name='Cổ tức / Chứng khoán' AND parent_id IS NOT DISTINCT FROM (SELECT id FROM categories WHERE user_id IS NULL AND parent_id IS NULL AND name='Đầu tư & Lãi suất' AND type='INCOME' ORDER BY id LIMIT 1) AND type='INCOME');
INSERT INTO categories (name,type,icon,color,parent_id,updated_at) SELECT 'Thu nhập khác','INCOME'::"TransactionType",'plus-circle','#86EFAC',(SELECT id FROM categories WHERE user_id IS NULL AND parent_id IS NULL AND name='Đầu tư & Lãi suất' AND type='INCOME' ORDER BY id LIMIT 1),now() WHERE NOT EXISTS (SELECT 1 FROM categories WHERE user_id IS NULL AND name='Thu nhập khác' AND parent_id IS NOT DISTINCT FROM (SELECT id FROM categories WHERE user_id IS NULL AND parent_id IS NULL AND name='Đầu tư & Lãi suất' AND type='INCOME' ORDER BY id LIMIT 1) AND type='INCOME');
