import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Download,
  FileSpreadsheet,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
} from 'react';
import { categoriesApi, transactionsApi, walletsApi } from '../api/services';
import CsvImportModal from '../components/CsvImportModal';
import TransactionFormModal from '../components/TransactionFormModal';
import { useToast } from '../context/toastContextStore';
import type {
  BudgetAlert,
  CategoryTreeNode,
  PaginationMeta,
  Transaction,
  TransactionType,
  Wallet,
} from '../types';
import {
  extractErrorMessage,
  flattenCategories,
  formatCurrency,
  formatDateVN,
  getTodayVN,
} from '../utils/format';

export default function TransactionsPage() {
  const [items, setItems] = useState<Transaction[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta>({
    page: 1,
    limit: 10,
    totalItems: 0,
    totalPages: 1,
  });
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [categoryTree, setCategoryTree] = useState<CategoryTreeNode[]>([]);
  const [loading, setLoading] = useState(true);
  const [recentAlert, setRecentAlert] = useState<BudgetAlert | null>(null);
  const [metaRevision, setMetaRevision] = useState(0);
  const [txRevision, setTxRevision] = useState(0);

  // Filters
  const [page, setPage] = useState(1);
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [walletFilter, setWalletFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState<'' | TransactionType>('');
  const [keyword, setKeyword] = useState('');

  // Modals
  const [modalOpen, setModalOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [csvFile, setCsvFile] = useState<File | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const { showToast } = useToast();

  const flatCategories = useMemo(
    () => flattenCategories(categoryTree),
    [categoryTree],
  );

  const refreshAll = useCallback(async () => {
    setMetaRevision((v) => v + 1);
    setTxRevision((v) => v + 1);
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([walletsApi.list(), categoriesApi.list()])
      .then(([wList, cTree]) => {
        if (!active) return;
        setWallets(wList);
        setCategoryTree(cTree);
      })
      .catch((err) => {
        if (active) {
          showToast(
            'error',
            'Không thể tải ví/danh mục',
            extractErrorMessage(err),
          );
        }
      });
    return () => {
      active = false;
    };
  }, [showToast, metaRevision]);

  useEffect(() => {
    let active = true;
    transactionsApi
      .list({
        page,
        limit: 10,
        fromDate: fromDate || undefined,
        toDate: toDate || undefined,
        walletId: walletFilter ? Number(walletFilter) : undefined,
        categoryId: categoryFilter ? Number(categoryFilter) : undefined,
        type: typeFilter || undefined,
        keyword: keyword.trim() || undefined,
      })
      .then((res) => {
        if (!active) return;
        setItems(res.items);
        setPagination(res.pagination);
      })
      .catch((err) => {
        if (active) {
          showToast(
            'error',
            'Không thể tải giao dịch',
            extractErrorMessage(err),
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [
    page,
    fromDate,
    toDate,
    walletFilter,
    categoryFilter,
    typeFilter,
    keyword,
    showToast,
    txRevision,
  ]);

  const handleDelete = async (tx: Transaction) => {
    if (
      !window.confirm(
        'Bạn có chắc muốn xóa giao dịch này? Số dư ví sẽ được hoàn tác.',
      )
    ) {
      return;
    }
    try {
      await transactionsApi.remove(tx.id);
      showToast('success', 'Đã xóa giao dịch và hoàn tác số dư ví');
      await refreshAll();
    } catch (err) {
      showToast('error', 'Xóa giao dịch thất bại', extractErrorMessage(err));
    }
  };

  const handleExport = async (format: 'xlsx' | 'csv' = 'xlsx') => {
    try {
      const response = await transactionsApi.exportFile({
        format,
        type: typeFilter || undefined,
        keyword: keyword.trim() || undefined,
        fromDate: fromDate || undefined,
        toDate: toDate || undefined,
        walletId: walletFilter ? Number(walletFilter) : undefined,
        categoryId: categoryFilter ? Number(categoryFilter) : undefined,
      });
      const blob = new Blob([response.data], {
        type:
          format === 'csv'
            ? 'text/csv;charset=utf-8'
            : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `transactions_${getTodayVN()}.${format}`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('success', 'Đã tải xuống báo cáo');
    } catch (err) {
      showToast('error', 'Xuất báo cáo thất bại', extractErrorMessage(err));
    }
  };

  const handlePickCsv = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) setCsvFile(file);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Sổ giao dịch</h1>
          <p className="text-sm text-slate-500">
            Theo dõi, lọc đa điều kiện, xuất Excel và nhập CSV hàng loạt
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleExport('xlsx')}
            className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-4 w-4 text-emerald-600" />
            <span>Xuất Excel</span>
          </button>

          <button
            type="button"
            onClick={() => void handleExport('csv')}
            className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
            <span>Xuất CSV</span>
          </button>

          <a
            href="/transactions-template.csv"
            download
            className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            CSV mẫu
          </a>

          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,text/csv"
            aria-label="Chọn file CSV để nhập"
            onChange={handlePickCsv}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Upload className="h-4 w-4 text-blue-600" />
            <span>Nhập CSV</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setEditingTx(null);
              setModalOpen(true);
            }}
            className="flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700"
          >
            <Plus className="h-4 w-4" />
            <span>Thêm giao dịch</span>
          </button>
        </div>
      </div>

      {/* Inline Budget Alert Banner */}
      {recentAlert && (
        <div
          className={`flex items-start justify-between gap-3 rounded-2xl border p-4 ${
            recentAlert.isExceeded
              ? 'border-rose-300 bg-rose-50 text-rose-950'
              : 'border-amber-300 bg-amber-50 text-amber-950'
          }`}
        >
          <div className="flex items-start gap-3">
            <AlertTriangle
              className={`mt-0.5 h-5 w-5 shrink-0 ${
                recentAlert.isExceeded ? 'text-rose-600' : 'text-amber-600'
              }`}
            />
            <div>
              <p className="text-sm font-bold">{recentAlert.message}</p>
              <p className="mt-0.5 text-xs opacity-90">
                Đã chi{' '}
                {formatCurrency(recentAlert.spentAmount, recentAlert.currency)}{' '}
                / Hạn mức{' '}
                {formatCurrency(recentAlert.budgetAmount, recentAlert.currency)}{' '}
                ({recentAlert.percentage}%)
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Đóng cảnh báo ngân sách"
            onClick={() => setRecentAlert(null)}
            className="rounded p-1 opacity-60 hover:opacity-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Filters */}
      <div className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs sm:grid-cols-2 lg:grid-cols-6">
        <div className="relative lg:col-span-2">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            aria-label="Tìm theo ghi chú"
            type="text"
            placeholder="Tìm theo ghi chú..."
            value={keyword}
            onChange={(e) => {
              setKeyword(e.target.value);
              setPage(1);
            }}
            className="w-full rounded-xl border border-slate-200 py-2 pl-9 pr-3 text-sm outline-none focus:border-emerald-500"
          />
        </div>

        <select
          aria-label="Lọc theo ví"
          value={walletFilter}
          onChange={(e) => {
            setWalletFilter(e.target.value);
            setPage(1);
          }}
          className="rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-emerald-500"
        >
          <option value="">Tất cả ví</option>
          {wallets.map((w) => (
            <option key={w.id} value={w.id}>
              {w.name}
            </option>
          ))}
        </select>

        <select
          aria-label="Lọc theo danh mục"
          value={categoryFilter}
          onChange={(e) => {
            setCategoryFilter(e.target.value);
            setPage(1);
          }}
          className="rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-emerald-500"
        >
          <option value="">Tất cả danh mục</option>
          {flatCategories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label}
            </option>
          ))}
        </select>

        <select
          aria-label="Lọc theo loại giao dịch"
          value={typeFilter}
          onChange={(e) => {
            setTypeFilter(e.target.value as '' | TransactionType);
            setPage(1);
          }}
          className="rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-emerald-500"
        >
          <option value="">Thu & Chi</option>
          <option value="EXPENSE">Chi tiêu</option>
          <option value="INCOME">Thu nhập</option>
        </select>

        <div className="flex gap-1.5">
          <input
            aria-label="Từ ngày"
            type="date"
            value={fromDate}
            onChange={(e) => {
              setFromDate(e.target.value);
              setPage(1);
            }}
            className="w-1/2 rounded-xl border border-slate-200 px-2 py-2 text-xs outline-none focus:border-emerald-500"
          />
          <input
            aria-label="Đến ngày"
            type="date"
            value={toDate}
            onChange={(e) => {
              setToDate(e.target.value);
              setPage(1);
            }}
            className="w-1/2 rounded-xl border border-slate-200 px-2 py-2 text-xs outline-none focus:border-emerald-500"
          />
        </div>
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-100 bg-slate-50/70 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Ngày</th>
                <th className="px-4 py-3">Danh mục</th>
                <th className="px-4 py-3">Ví</th>
                <th className="px-4 py-3">Ghi chú</th>
                <th className="px-4 py-3 text-right">Số tiền</th>
                <th className="px-4 py-3 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-400">
                    Đang tải giao dịch...
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-400">
                    Không tìm thấy giao dịch phù hợp
                  </td>
                </tr>
              ) : (
                items.map((tx) => (
                  <tr key={tx.id} className="hover:bg-slate-50/70">
                    <td className="whitespace-nowrap px-4 py-3 text-slate-500">
                      {formatDateVN(tx.transactionDate)}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold"
                        style={{
                          backgroundColor: `${tx.category.color || '#64748b'}18`,
                          color: tx.category.color || '#334155',
                        }}
                      >
                        {tx.category.name}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-medium text-slate-700">
                      {tx.wallet.name}
                    </td>
                    <td className="max-w-xs truncate px-4 py-3 text-slate-500">
                      {tx.note || '—'}
                    </td>
                    <td
                      className={`whitespace-nowrap px-4 py-3 text-right font-bold tabular-nums ${
                        tx.type === 'INCOME'
                          ? 'text-emerald-600'
                          : 'text-rose-600'
                      }`}
                    >
                      {tx.type === 'INCOME' ? '+' : '-'}
                      {formatCurrency(tx.amount, tx.wallet.currency)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      <button
                        type="button"
                        aria-label={`Chỉnh sửa giao dịch ${tx.note || tx.id}`}
                        onClick={() => {
                          setEditingTx(tx);
                          setModalOpen(true);
                        }}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Xóa giao dịch ${tx.note || tx.id}`}
                        onClick={() => void handleDelete(tx)}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3 text-xs text-slate-500">
          <span>
            Tổng {pagination.totalItems} giao dịch — Trang {pagination.page}/
            {Math.max(pagination.totalPages, 1)}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              aria-label="Trang trước"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded-lg border border-slate-200 p-1.5 hover:bg-slate-50 disabled:opacity-40"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              aria-label="Trang sau"
              disabled={page >= pagination.totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="rounded-lg border border-slate-200 p-1.5 hover:bg-slate-50 disabled:opacity-40"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {modalOpen && (
        <TransactionFormModal
          editingTx={editingTx}
          wallets={wallets}
          flatCategories={flatCategories}
          onDismiss={() => setModalOpen(false)}
          onSaved={async (alert) => {
            if (alert) setRecentAlert(alert);
            await refreshAll();
          }}
        />
      )}

      {csvFile && (
        <CsvImportModal
          file={csvFile}
          wallets={wallets}
          categories={flatCategories}
          onDismiss={() => setCsvFile(null)}
          onImported={refreshAll}
        />
      )}
    </div>
  );
}
